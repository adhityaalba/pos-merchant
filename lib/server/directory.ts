import pg from "pg";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { connection } from "./db.ts";

type Registry = { directory?: pg.Pool; tenants: Map<string, pg.Pool> };
const shared = globalThis as typeof globalThis & {
  merchantRegistry?: Registry;
};
const registry = (shared.merchantRegistry ??= {
  tenants: new Map(),
} as Registry);
export function directory() {
  return (registry.directory ??= connection(
    process.env.MERCHANT_DIRECTORY_URL ?? "",
    12,
  ));
}
function key() {
  const key = Buffer.from(process.env.MERCHANT_DIRECTORY_KEY ?? "", "hex");
  if (key.length !== 32)
    throw new Error("MERCHANT_DIRECTORY_KEY harus 32 byte.");
  return key;
}
export function seal(clientId: string, url: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(clientId));
  const data = Buffer.concat([cipher.update(url, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function unseal(clientId: string, sealed: string) {
  const data = Buffer.from(sealed, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(clientId));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
export function tenantPool(row: {
  client_id: string;
  sealed_connection: string;
}) {
  const cached = registry.tenants.get(row.client_id);
  if (cached) return cached;
  const pool = connection(unseal(row.client_id, row.sealed_connection));
  registry.tenants.set(row.client_id, pool);
  return pool;
}
export async function throttle(scope: string) {
  const {
    rows: [window],
  } = await directory().query(
    `INSERT INTO attempt_windows VALUES ($1,date_trunc('minute',now()),1)
    ON CONFLICT(scope) DO UPDATE SET bucket=excluded.bucket,attempts=CASE WHEN attempt_windows.bucket=excluded.bucket
    THEN attempt_windows.attempts+1 ELSE 1 END RETURNING attempts`,
    [scope],
  );
  return window.attempts <= 60;
}
