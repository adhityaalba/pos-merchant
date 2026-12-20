// Operator-only CLI. The web application never streams database backups.
import { open, link, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import pg from "pg";
import { directory, unseal } from "../lib/server/directory.ts";
const [mode, code, file] = process.argv.slice(2);
if (!["backup", "export"].includes(mode) || !code || !file)
  throw Error("Gunakan: npm run db:dump -- backup|export KL-1 nama-file");
const central = directory();
try {
  const {
    rows: [m],
  } = await central.query(
    "SELECT * FROM merchants WHERE code=$1 AND state='ready'",
    [code],
  );
  if (!m) throw Error("Usaha belum aktif.");
  const url = new URL(unseal(m.client_id, m.sealed_connection));
  const env = { ...process.env, PGPASSWORD: decodeURIComponent(url.password) };
  url.password = "";
  const tmp = file + "." + randomUUID() + ".tmp";
  const out = await open(tmp, "wx", 0o600);
  async function dump(args: string[]) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        "pg_dump",
        [
          "--no-password",
          "--no-owner",
          "--no-acl",
          ...args,
          "--dbname",
          url.href,
        ],
        { env, stdio: ["ignore", out.fd, "inherit"] },
      );
      child.on("error", reject);
      child.on("exit", (code) =>
        code === 0 ? resolve() : reject(Error("pg_dump gagal.")),
      );
    });
  }
  try {
    if (mode === "backup") await dump(["--format=custom"]);
    else {
      const db = new pg.Client({
        connectionString: unseal(m.client_id, m.sealed_connection),
      });
      await db.connect();
      try {
        await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const {
          rows: [{ snapshot }],
        } = await db.query("SELECT pg_export_snapshot() AS snapshot");
        const common = ["--snapshot", snapshot];
        await dump([...common, "--section=pre-data"]);
        await dump([
          ...common,
          "--section=data",
          ...["business", "sessions", "login_window", "staff"].map(
            (t) => "--exclude-table-data=public." + t,
          ),
        ]);
        // Retain staff IDs for invoice and inventory foreign keys. Omit authentication secrets.
        const { rows } =
          await db.query(`SELECT format('INSERT INTO public.staff(id,branch_id,email,username,full_name,birth_date,phone,password_hash) VALUES(%L,%L,%L,%L,%L,%L,%L,%L);',
          id,branch_id,email,username,full_name,birth_date,phone,'disabled') AS sql FROM staff ORDER BY id`);
        for (const row of rows) await out.write(row.sql + "\n");
        await dump([...common, "--section=post-data"]);
        await db.query("COMMIT");
      } finally {
        await db.end();
      }
    }
    await out.sync();
    await link(tmp, file);
    console.log(m.code, m.db_name, mode, file);
  } finally {
    await out.close();
    await unlink(tmp);
  }
} finally {
  await central.end();
}
