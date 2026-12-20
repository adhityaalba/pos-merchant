import type { PoolClient } from "pg";
import { Problem, integer, uuid } from "./input";

type Item = { productId: string; qty: number; price: number };
type Actor = { id: string; branch_id: string; branch: string; email: string };
function cart(raw: unknown): Item[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 100)
    throw new Problem(400, "Isi 1–100 item nota.");
  const items = raw
    .map((item) => ({
      productId: uuid(item?.productId),
      qty: integer(item?.qty, 999),
      price: integer(item?.price, 100000000),
    }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
  if (new Set(items.map((i) => i.productId)).size !== items.length)
    throw new Problem(400, "Item ganda pada nota.");
  return items;
}
export async function receipt(db: PoolClient, actor: Actor, id: string) {
  const {
    rows: [sale],
  } = await db.query(
    "SELECT id,paid_at,total::float8 AS total FROM sales WHERE id=$1 AND staff_id=$2 AND branch_id=$3",
    [id, actor.id, actor.branch_id],
  );
  if (!sale) throw new Problem(404, "Nota tidak ditemukan.");
  const { rows: items } = await db.query(
    "SELECT name,price,qty FROM sale_lines WHERE sale_id=$1 ORDER BY name",
    [id],
  );
  return { ...sale, branch: actor.branch, cashier: actor.email, items };
}
export async function checkout(
  db: PoolClient,
  actor: Actor,
  body: Record<string, unknown>,
) {
  const id = uuid(body.id);
  const items = cart(body.items);
  const payload = JSON.stringify(items);
  const {
    rows: [existing],
  } = await db.query(
    `SELECT staff_id=$2 AND branch_id=$3 AND request=$4::jsonb AS identical
    FROM sales WHERE id=$1`,
    [id, actor.id, actor.branch_id, payload],
  );
  if (existing && !existing.identical)
    throw new Problem(409, "ID pembayaran pernah digunakan.");
  if (!existing) {
    const { rows: products } = await db.query(
      "SELECT * FROM products WHERE branch_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE",
      [actor.branch_id, items.map((i) => i.productId)],
    );
    if (products.length !== items.length)
      throw new Problem(400, "Item tidak tersedia di cabang ini.");
    const byId = new Map(products.map((p) => [p.id, p]));
    let total = 0;
    for (const item of items) {
      const product = byId.get(item.productId);
      if (product.stock !== null && item.qty > product.stock)
        throw new Problem(
          409,
          "Stok " +
            product.name +
            " tersisa " +
            product.stock +
            " unit. Muat ulang katalog.",
        );
      if (product.price !== item.price)
        throw new Problem(409, "Harga berubah. Muat ulang katalog.");
      total += item.qty * item.price;
    }
    await db.query(
      "INSERT INTO sales(id,branch_id,staff_id,total,request) VALUES ($1,$2,$3,$4,$5)",
      [id, actor.branch_id, actor.id, total, payload],
    );
    for (const item of items) {
      await db.query("INSERT INTO sale_lines VALUES ($1,$2,$3,$4,$5,$6)", [
        id,
        actor.branch_id,
        item.productId,
        byId.get(item.productId).name,
        item.price,
        item.qty,
      ]);
      if (byId.get(item.productId).stock !== null) {
        await db.query(
          `WITH updated AS (
          UPDATE products SET stock=stock-$4 WHERE id=$1 AND branch_id=$2 RETURNING stock
        ) INSERT INTO stock_movements(product_id,branch_id,staff_id,delta,kind,sale_id,balance)
          SELECT $1,$2,$3,-($4::integer),'sale',$5,stock FROM updated`,
          [item.productId, actor.branch_id, actor.id, item.qty, id],
        );
      }
    }
  }
  return receipt(db, actor, id);
}
