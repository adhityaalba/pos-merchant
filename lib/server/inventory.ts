import type { PoolClient } from "pg";
import { Problem, uuid, value } from "./input";

export async function adjustStock(
  db: PoolClient,
  ownerId: string,
  branch: string,
  form: FormData,
) {
  const product = uuid(form.get("product"));
  const request = uuid(form.get("request"));
  const kind = form.get("kind");
  const note = value(form.get("note"), "Keterangan", 200);
  if (kind !== "opening" && kind !== "receive" && kind !== "remove")
    throw new Problem(400, "Jenis mutasi tidak valid.");
  const raw = form.get("quantity");
  if (
    typeof raw !== "string" ||
    !/^\d{1,9}$/.test(raw) ||
    (kind !== "opening" && Number(raw) === 0)
  )
    throw new Problem(
      400,
      "Isi jumlah unit bulat yang sesuai dengan jenis mutasi.",
    );
  const delta = Number(raw) * (kind === "remove" ? -1 : 1);
  const {
    rows: [item],
  } = await db.query(
    "SELECT stock FROM products WHERE id=$1 AND branch_id=$2 FOR UPDATE",
    [product, branch],
  );
  if (!item) throw new Problem(404, "Produk tidak tersedia di cabang ini.");
  const {
    rows: [prior],
  } = await db.query(
    `SELECT product_id=$2 AND staff_id=$3 AND kind=$4 AND delta=$5 AND note=$6 AS identical
    FROM stock_movements WHERE request_id=$1`,
    [request, product, ownerId, kind, delta, note],
  );
  if (prior) {
    if (!prior.identical)
      throw new Problem(
        409,
        "Formulir sudah dipakai. Muat ulang halaman stok.",
      );
    return;
  }
  if (item.stock === null && kind !== "opening")
    throw new Problem(409, "Catat saldo awal produk terlebih dahulu.");
  if (kind === "opening" && item.stock !== null && (item.stock !== 0 ||
    (await db.query("SELECT 1 FROM stock_movements WHERE product_id=$1 LIMIT 1", [product])).rowCount))
    throw new Problem(
      409,
      "Saldo awal sudah tersedia. Pilih stok masuk atau stok keluar.",
    );
  const balance = (item.stock ?? 0) + delta;
  if (balance < 0 || balance > 2147483647)
    throw new Problem(409, "Jumlah menyebabkan saldo stok di luar batas.");
  await db.query("UPDATE products SET stock=$2 WHERE id=$1", [
    product,
    balance,
  ]);
  await db.query(
    `INSERT INTO stock_movements(branch_id,product_id,staff_id,kind,delta,balance,note,request_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [branch, product, ownerId, kind, delta, balance, note, request],
  );
}
