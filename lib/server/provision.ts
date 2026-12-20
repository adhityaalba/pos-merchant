import pg from "pg";
import { randomBytes } from "node:crypto";
import { directory, seal, unseal, tenantPool, throttle } from "./directory";
import { transaction } from "./db";
import { email, password, Problem, isUuid, value } from "./input";
import { hash, passwordHash, passwordMatches } from "./secrets";
import { activateRemote, saveInstallation } from "./license";
import { migrate } from "./migrations";

function maintenanceUrl() {
  if (!process.env.MERCHANT_PROVISION_URL)
    throw new Error("Konfigurasi pembuatan database belum tersedia.");
  return new URL(process.env.MERCHANT_PROVISION_URL);
}
function tenantDatabaseName(businessName: string, code: string) {
  const prefix = "pos_merchant_";
  const suffix = "_kl" + code.slice(3);
  const slug = businessName.normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  // The normalized identifier is ASCII, so one character is one PostgreSQL byte.
  const label = slug.slice(0, 63 - prefix.length - suffix.length).replace(/_+$/, "");
  return prefix + (label || "usaha") + suffix;
}
function newTenantUrl(id: string, businessName: string, code: string) {
  if (!isUuid(id)) throw Error("Identitas bisnis platform tidak valid.");
  const name = tenantDatabaseName(businessName, code);
  const url = maintenanceUrl();
  url.pathname = "/" + name;
  url.username = "merchant_" + id.replaceAll("-", "") + "_app";
  url.password = randomBytes(32).toString("hex");
  return url;
}
async function ensureDatabase(id: string, sealed: string, businessName: string, code: string) {
  const url = new URL(unseal(id, sealed));
  const legacyName = "merchant_" + id.replaceAll("-", "");
  const name = url.pathname.slice(1);
  // Existing imported/reserved databases are already provisioned by the operator.
  if (url.username !== legacyName + "_app") return;
  const role = url.username;
  if (
    (name !== legacyName && name !== tenantDatabaseName(businessName, code)) ||
    !/^[a-z0-9_]{1,63}$/.test(name) ||
    !/^[0-9a-f]{64}$/.test(url.password)
  )
    throw Error("Konfigurasi tenant tidak valid.");
  const admin = new pg.Client({ connectionString: maintenanceUrl().href });
  await admin.connect();
  try {
    await admin.query("BEGIN");
    if (
      !(await admin.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [role]))
        .rowCount
    ) {
      await admin.query(
        `CREATE ROLE "${role}" LOGIN PASSWORD '${url.password}'`,
      );
      await admin.query(`GRANT "${role}" TO CURRENT_USER`);
    }
    await admin.query("COMMIT");
    const {
      rows: [existing],
    } = await admin.query(
      "SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=$1",
      [name],
    );
    if (!existing)
      await admin.query(`CREATE DATABASE "${name}" OWNER "${role}"`);
    else if (existing.owner !== role) throw Error("Pemilik database berbeda.");
    await admin.query(`REVOKE CONNECT ON DATABASE "${name}" FROM PUBLIC`);
  } finally {
    await admin.end();
  }
}
export async function activateMerchant(form: FormData) {
  const address = email(form.get("email")),
    pass = form.get("password");
  const code = value(form.get("code"), "Kode aktivasi");
  if (!/^act_[\w-]{43}$/.test(code))
    throw new Problem(400, "Kode aktivasi tidak valid.");
  if (!(await throttle("activation")))
    throw new Problem(429, "Coba lagi setelah satu menit.");
  const central = directory();
  const lock = await central.connect();
  const codeHash = hash(code);
  try {
    await lock.query("SELECT pg_advisory_lock(hashtextextended($1,71))", [
      codeHash,
    ]);
    const {
      rows: [account],
    } = await lock.query("SELECT * FROM accounts WHERE email=$1", [address]);
    if (typeof pass !== "string" || pass.length > 256)
      throw new Problem(400, "Kata sandi tidak valid.");
    if (!account) password(pass);
    if (account && !(await passwordMatches(pass, account.password_hash)))
      throw new Problem(
        401,
        "Gunakan kata sandi akun pemilik yang sudah terdaftar.",
      );
    await lock.query(
      "INSERT INTO activation_requests VALUES ($1,$2,now()) ON CONFLICT DO NOTHING",
      [codeHash, randomBytes(32).toString("hex")],
    );
    const {
      rows: [attempt],
    } = await lock.query(
      "SELECT request_key FROM activation_requests WHERE code_hash=$1",
      [codeHash],
    );
    const remote = await activateRemote(code, undefined, {
      owner_email: address,
      request_key: attempt.request_key,
    });
    const id = remote.client_id;
    if (
      !isUuid(id) ||
      !/^KL-[0-9]+$/.test(remote.client_code) ||
      remote.entitlements?.client_id !== id
    )
      throw Error("Perbarui API platform terlebih dahulu.");
    await lock.query("SELECT pg_advisory_lock(hashtextextended($1,72))", [id]);
    let {
      rows: [merchant],
    } = await lock.query("SELECT * FROM merchants WHERE client_id=$1", [id]);
    if (!merchant) {
      const url = newTenantUrl(id, remote.business_name, remote.client_code);
      ({
        rows: [merchant],
      } = await lock.query(
        `INSERT INTO merchants(client_id,code,name,db_name,sealed_connection,state)
        VALUES($1,$2,$3,$4,$5,'preparing') RETURNING *`,
        [
          id,
          remote.client_code,
          remote.business_name,
          url.pathname.slice(1),
          seal(id, url.href),
        ],
      ));
    }
    if (merchant.state === "ready")
      throw new Problem(409, "Usaha sudah aktif. Silakan masuk.");
    await ensureDatabase(id, merchant.sealed_connection, merchant.name, merchant.code);
    const pool = tenantPool(merchant),
      version = await migrate(pool);
    const pwdHash = account?.password_hash ?? (await passwordHash(pass));
    await lock.query(
      "INSERT INTO accounts(email,password_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING",
      [address, pwdHash],
    );
    const {
      rows: [a],
    } = await lock.query("SELECT * FROM accounts WHERE email=$1", [address]);
    if (!(await passwordMatches(pass, a.password_hash)))
      throw new Problem(401, "Gunakan kata sandi akun yang sudah terdaftar.");
    const staff = await transaction(pool, async (db) => {
      const {
        rows: [current],
      } = await db.query("SELECT client_id FROM business FOR UPDATE");
      if (current && current.client_id !== id)
        throw Error("Database sudah terikat pada usaha lain.");
      await saveInstallation(db, remote);
      await db.query(
        "INSERT INTO staff(email,password_hash) VALUES ($1,$2) ON CONFLICT(email) DO NOTHING",
        [address, "directory-managed"],
      );
      const {
        rows: [local],
      } = await db.query(
        "SELECT id FROM staff WHERE email=$1 AND branch_id IS NULL",
        [address],
      );
      if (!local) throw new Problem(409, "Periksa akun pemilik aktivasi.");
      return local.id;
    });
    // Use this same connection: the two session locks stay held until publication.
    await lock.query("BEGIN");
    await lock.query("INSERT INTO memberships VALUES ($1,$2,$3)", [
      a.id,
      id,
      staff,
    ]);
    await lock.query(
      "UPDATE merchants SET state='ready',name=$2,schema_version=$3 WHERE client_id=$1",
      [id, remote.business_name, version],
    );
    await lock.query("DELETE FROM activation_requests WHERE code_hash=$1", [
      codeHash,
    ]);
    await lock.query("COMMIT");
    return id;
  } catch (error) {
    await lock.query("ROLLBACK");
    throw error;
  } finally {
    try {
      await lock.query("SELECT pg_advisory_unlock_all()");
    } finally {
      lock.release();
    }
  }
}
