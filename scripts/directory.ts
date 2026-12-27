import { readFile, readdir } from "node:fs/promises";
import { directory, seal, unseal } from "../lib/server/directory.ts";
import { connection, transaction } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrations.ts";
const central = directory();
try {
  const dir = new URL("../directory/", import.meta.url);
  await transaction(central, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(51687024)");
    await db.query(
      "CREATE TABLE IF NOT EXISTS directory_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const files = (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort();
    for (const name of files) {
      const applied = await db.query(
        "SELECT 1 FROM directory_migrations WHERE name=$1", [name],
      );
      if (applied.rowCount) continue;
      await db.query(await readFile(new URL(name, dir), "utf8"));
      await db.query("INSERT INTO directory_migrations(name) VALUES ($1)", [name]);
      console.log("Migrasi direktori", name);
    }
  });
  const [cmd, code, expectedId] = process.argv.slice(2);
  if (cmd === "import" || cmd === "reserve") {
    const url = process.env.MERCHANT_DATABASE_URL ?? "";
    if (!/^KL-[0-9]+$/.test(code)) throw Error("Masukkan kode klien KL-…");
    const tenant = connection(url);
    try {
      const version = await migrate(tenant);
      const {
        rows: [b],
      } = await tenant.query("SELECT * FROM business");
      const {
        rows: [owner],
      } = await tenant.query("SELECT * FROM staff WHERE branch_id IS NULL");
      if (cmd === "import" && (!b || !owner))
        throw Error("Instalasi belum aktif.");
      if (cmd === "reserve" && (b || owner || !expectedId))
        throw Error("Reservasi memerlukan DB kosong dan client_id.");
      const id = b?.client_id ?? expectedId;
      await transaction(central, async (db) => {
        const dbName = decodeURIComponent(new URL(url).pathname.slice(1));
        const ins = await db.query(
          `INSERT INTO merchants VALUES($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT(client_id) DO UPDATE SET schema_version=excluded.schema_version
          WHERE merchants.db_name=excluded.db_name AND merchants.code=excluded.code AND merchants.state=excluded.state RETURNING client_id`,
          [
            id,
            code,
            b?.name ?? code,
            dbName,
            seal(id, url),
            b ? "ready" : "preparing",
            version,
          ],
        );
        if (!ins.rowCount) throw Error("Pemetaan lama berbeda.");
        if (owner) {
          const {
            rows: [a],
          } = await db.query(
            `INSERT INTO accounts(email,username,password_hash) VALUES($1,$2,$3)
            ON CONFLICT(email) DO UPDATE SET email=excluded.email WHERE accounts.password_hash=excluded.password_hash RETURNING id`,
            [owner.email, owner.username, owner.password_hash],
          );
          if (!a)
            throw Error("Email sudah dipakai akun dengan kredensial lain.");
          await db.query(
            "INSERT INTO memberships VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
            [a.id, id, owner.id],
          );
        }
      });
      console.log(cmd, code);
    } finally {
      await tenant.end();
    }
  } else if (cmd === "migrate-all") {
    for (const m of (
      await central.query(
        "SELECT * FROM merchants WHERE state='ready' ORDER BY code",
      )
    ).rows) {
      const tenant = connection(unseal(m.client_id, m.sealed_connection));
      try {
        const v = await migrate(tenant);
        await central.query(
          "UPDATE merchants SET schema_version=$2 WHERE client_id=$1",
          [m.client_id, v],
        );
        console.log(m.code, v);
      } finally {
        await tenant.end();
      }
    }
  } else if (cmd) throw Error("Perintah tidak dikenal.");
} finally {
  await central.end();
}
