import type { PoolClient } from "pg";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { directory, tenantPool, throttle } from "./directory";
import { transaction } from "./db";
import { activeRights, refreshLicense } from "./license";
import { Problem, email, value, isUuid } from "./input";
import { hash, secret, passwordMatches } from "./secrets";

export const ownerCookie = "pos_owner_v1";
export const cashierCookie = "pos_cashier_v1";
export const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.COOKIE_SECURE === "true",
  path: "/",
  maxAge: 28800,
};

export async function signInCashier(
  code: unknown,
  address: unknown,
  pass: unknown,
  previous?: string,
) {
  const login = email(address);
  const {
    rows: [m],
  } = await directory().query(
    "SELECT * FROM merchants WHERE code=$1 AND state='ready'",
    [value(code, "Kode usaha", 50).toUpperCase()],
  );
  if (!m) throw new Problem(401, "Data login tidak sesuai.");
  const pool = tenantPool(m);
  if (typeof pass !== "string" || !pass.length || pass.length > 256)
    throw new Problem(401, "Data login tidak sesuai.");
  const {
    rows: [window],
  } = await pool.query(
    `INSERT INTO login_window VALUES ($1,date_trunc('minute',now()),1)
    ON CONFLICT(owner) DO UPDATE SET bucket=excluded.bucket,
    attempts=CASE WHEN login_window.bucket=excluded.bucket THEN login_window.attempts+1 ELSE 1 END
    RETURNING attempts`,
    [false],
  );
  if (window.attempts > 60)
    throw new Problem(429, "Tunggu satu menit sebelum mencoba lagi.");
  const {
    rows: [staff],
  } = await pool.query(
    "SELECT * FROM staff WHERE email=$1 AND branch_id IS NOT NULL",
    [login],
  );
  if (!(await passwordMatches(pass, staff?.password_hash)) || !staff)
    throw new Problem(401, "Data login tidak sesuai.");
  await refreshLicense(pool);
  const token = secret("pos_" + m.client_id);
  await transaction(pool, async (db) => {
    let slot = null;
    {
      const rights = await activeRights(db);
      const {
        rows: [branch],
      } = await db.query("SELECT slot FROM branches WHERE id=$1", [
        staff.branch_id,
      ]);
      if (branch.slot > (rights.limits.branches ?? 0))
        throw new Problem(403, "Cabang melebihi kuota.");
      await db.query(
        "DELETE FROM sessions WHERE expires_at<=now() OR token_hash=$1",
        [hash(previous ?? "")],
      );
      const {
        rows: [available],
      } = await db.query(
        `SELECT candidate FROM
        (SELECT 1 AS candidate UNION SELECT terminal_slot+1 FROM sessions WHERE terminal_slot IS NOT NULL) n
        WHERE candidate <= $1 AND NOT EXISTS (SELECT 1 FROM sessions WHERE terminal_slot=candidate)
        ORDER BY candidate LIMIT 1`,
        [rights.limits.terminals ?? 0],
      );
      if (!available)
        throw new Problem(
          403,
          "Kuota terminal penuh. Keluar dari terminal lain atau ubah paket.",
        );
      slot = available.candidate;
    }
    const current = await db.query(
      "SELECT 1 FROM staff WHERE id=$1 AND password_hash=$2 AND email=$3 FOR SHARE",
      [staff.id, staff.password_hash, staff.email],
    );
    if (!current.rowCount)
      throw new Problem(
        401,
        "Data login sudah berubah. Silakan masuk kembali.",
      );
    await db.query(
      "INSERT INTO sessions VALUES ($1,$2,now()+interval '8 hours',$3)",
      [hash(token), staff.id, slot],
    );
  });
  return token;
}
export async function cashierPool(token: string) {
  const id = token.match(/^pos_([a-f0-9-]{36})_[\w-]{43}$/)?.[1];
  if (!isUuid(id)) throw new Problem(401, "Silakan masuk kembali.");
  const {
    rows: [m],
  } = await directory().query(
    "SELECT * FROM merchants WHERE client_id=$1 AND state='ready'",
    [id],
  );
  if (!m) throw new Problem(401, "Silakan masuk kembali.");
  return tenantPool(m);
}
export async function signInOwner(
  identifier: unknown,
  pass: unknown,
  preferred?: string,
) {
  const login = value(identifier, "Email atau username", 200).toLowerCase();
  if (!(await throttle("owner")))
    throw new Problem(429, "Coba lagi setelah satu menit.");
  const {
    rows: [account],
  } = await directory().query(
    "SELECT id,password_hash FROM accounts WHERE email=$1 OR username=$1",
    [login],
  );
  if (
    typeof pass !== "string" ||
    !pass.length ||
    pass.length > 256 ||
    !(await passwordMatches(pass, account?.password_hash)) ||
    !account
  )
    throw new Problem(401, "Data login tidak sesuai.");
  const { rows } = await directory().query(
    "SELECT m.client_id FROM merchants m JOIN memberships u USING(client_id) WHERE account_id=$1 AND state='ready'",
    [account.id],
  );
  if (!rows.length)
    throw new Problem(403, "Belum ada usaha aktif untuk akun ini.");
  const id =
    rows.find((r) => r.client_id === preferred)?.client_id ??
    (rows.length === 1 ? rows[0].client_id : null);
  const token = secret("owner");
  await directory().query("DELETE FROM owner_sessions WHERE expires_at<=now()");
  await directory().query(
    "INSERT INTO owner_sessions VALUES($1,$2,$3,now()+interval '8 hours')",
    [hash(token), account.id, id],
  );
  return { token, selected: !!id };
}
export async function ownerSession() {
  const cookie = (await cookies()).get(ownerCookie)?.value;
  if (!cookie) return null;
  const {
    rows: [session],
  } = await directory().query(
    "SELECT account_id,client_id FROM owner_sessions WHERE token_hash=$1 AND expires_at>now()",
    [hash(cookie)],
  );
  return session;
}
export async function ownerIdentity() {
  const session = await ownerSession();
  if (!session?.client_id) return null;
  const {
    rows: [m],
  } = await directory().query(
    `SELECT m.*,u.staff_id,a.email FROM merchants m JOIN memberships u USING(client_id)
    JOIN accounts a ON a.id=u.account_id WHERE u.account_id=$1 AND m.client_id=$2 AND state='ready'`,
    [session.account_id, session.client_id],
  );
  if (!m) return null;
  return {
    id: m.staff_id,
    merchantId: m.client_id,
    merchantName: m.name,
    ownerName: m.email,
    code: m.code,
    pool: tenantPool(m),
  };
}
export async function requireOwner() {
  const owner = await ownerIdentity();
  if (!owner) redirect((await ownerSession()) ? "/usaha" : "/login");
  return owner;
}
export async function cashier(
  db: PoolClient,
  token: string,
  limits: { branches?: number; terminals?: number },
) {
  const {
    rows: [actor],
  } = await db.query(
    `SELECT s.id,s.email,b.id AS branch_id,b.name AS branch,b.slot,t.terminal_slot
    FROM sessions t JOIN staff s ON s.id=t.staff_id JOIN branches b ON b.id=s.branch_id
    WHERE t.token_hash=$1 AND t.expires_at>now() FOR SHARE OF t`,
    [hash(token)],
  );
  if (!actor) throw new Problem(401, "Silakan masuk sebagai kasir.");
  if (
    actor.slot > (limits.branches ?? 0) ||
    actor.terminal_slot > (limits.terminals ?? 0)
  )
    throw new Problem(403, "Cabang atau terminal melebihi kuota paket.");
  return actor;
}
