import pg from "pg";
import type { PoolClient } from "pg";

export function connection(url: string, max = 4) {
  if (!url) throw new Error("Konfigurasi koneksi PostgreSQL belum tersedia.");
  return new pg.Pool({
    connectionString: url,
    max,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    options: "-c timezone=UTC",
  });
}
export async function transaction<T>(
  pool: pg.Pool,
  fn: (db: PoolClient) => Promise<T>,
): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
