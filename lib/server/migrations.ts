import type pg from "pg";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { transaction } from "./db.ts";
export async function migrate(pool: pg.Pool) {
  return transaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(51687023)");
    await db.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const dir = join(process.cwd(), "migrations");
    const files = (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort();
    for (const name of files) {
      if (
        (
          await db.query("SELECT 1 FROM schema_migrations WHERE name=$1", [
            name,
          ])
        ).rowCount
      )
        continue;
      await db.query(await readFile(join(dir, name), "utf8"));
      await db.query("INSERT INTO schema_migrations(name) VALUES ($1)", [name]);
    }
    return files.at(-1);
  });
}
