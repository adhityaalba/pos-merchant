import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { requireOwner } from "../../lib/server/access";
import { transaction } from "../../lib/server/db";
import { OperationForm } from "../../components/operation-form";
import { dateLabel, timeLabel } from "../../lib/format";

export const dynamic = "force-dynamic";
const kinds: Record<string, string> = {
  opening: "Saldo awal",
  receive: "Stok masuk",
  remove: "Stok keluar",
  sale: "Penjualan",
};
export default async function Stock({ searchParams }: PageProps<"/stok">) {
  const {pool}=await requireOwner();
  const query = await searchParams;
  const { rows: branches } = await pool.query(
    "SELECT id,code,name FROM branches ORDER BY slot",
  );
  if (!branches.length)
    return (
      <main className="workspace">
        <h1>Stok cabang</h1>
        <p>
          <a href="/kelola">Tambah cabang</a> untuk mulai mencatat persediaan.
        </p>
      </main>
    );
  const branch =
    query.branch === undefined
      ? branches[0]
      : branches.find((b) => b.id === query.branch);
  if (!branch) notFound();
  const before = query.before;
  if (
    before !== undefined &&
    (typeof before !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(before) ||
      BigInt(before) > BigInt("9223372036854775807"))
  )
    notFound();
  const [products, movements] = await transaction(pool,async (db) => {
    await db.query(
      "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
    );
    const products = await db.query(
      "SELECT id,name,stock FROM products WHERE branch_id=$1 ORDER BY name",
      [branch.id],
    );
    const movements = await db.query(
      `SELECT m.*,p.name,s.email FROM stock_movements m JOIN products p ON p.id=m.product_id
      JOIN staff s ON s.id=m.staff_id WHERE m.branch_id=$1 AND ($2::bigint IS NULL OR m.seq<$2)
      ORDER BY m.seq DESC LIMIT 41`,
      [branch.id, before ?? null],
    );
    return [products, movements];
  });
  const page = movements.rows.slice(0, 40);
  const href = "/stok?branch=" + branch.id;
  return (
    <main className="workspace">
      <h1>Stok cabang</h1>
      <div className="stock-branches" aria-label="Pilihan cabang">
        {branches.map((b) => (
          <a
            href={"/stok?branch=" + b.id}
            key={b.id}
            aria-current={b.id === branch.id ? "page" : undefined}
          >
            {b.code} · {b.name}
          </a>
        ))}
      </div>
      {query.saved === "1" && <p role="status">Mutasi tersimpan.</p>}
      <section className="sheet">
        <h2>Persediaan {branch.name}</h2>
        {!products.rowCount ? (
          <p>
            Tambahkan produk melalui <a href="/kelola">Kelola usaha</a>.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Produk atau jasa</th>
                  <th>Saldo (unit)</th>
                  <th>Mutasi</th>
                </tr>
              </thead>
              <tbody>
                {products.rows.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">{p.name}</th>
                    <td>{p.stock ?? "Tanpa pencatatan"}</td>
                    <td>
                      <details>
                        <summary>
                          {p.stock === null
                            ? "Catat saldo awal"
                            : "Catat mutasi"}
                        </summary>
                        <OperationForm op="stock" button="Simpan mutasi">
                          <input
                            type="hidden"
                            name="branch"
                            value={branch.id}
                          />
                          <input type="hidden" name="product" value={p.id} />
                          <input
                            type="hidden"
                            name="request"
                            value={randomUUID()}
                          />
                          <label>
                            Jenis mutasi
                            <select name="kind">
                              {p.stock === null ? (
                                <option value="opening">Saldo awal</option>
                              ) : (
                                <>
                                  <option value="receive">Stok masuk</option>
                                  <option value="remove">Stok keluar</option>
                                </>
                              )}
                            </select>
                          </label>
                          <label>
                            Jumlah unit
                            <input
                              name="quantity"
                              type="number"
                              min={p.stock === null ? 0 : 1}
                              max="999999999"
                              required
                            />
                          </label>
                          <label>
                            Keterangan
                            <input name="note" maxLength={200} required />
                          </label>
                        </OperationForm>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="sheet stock-history">
        <h2>Pergerakan stok {branch.name}</h2>
        {page.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Produk</th>
                  <th>Jenis / sumber</th>
                  <th>Perubahan</th>
                  <th>Saldo akhir</th>
                  <th>Petugas</th>
                </tr>
              </thead>
              <tbody>
                {page.map((m) => (
                  <tr key={m.seq}>
                    <td>
                      {dateLabel(m.occurred_at)}
                      <small>{timeLabel(m.occurred_at)}</small>
                    </td>
                    <th scope="row">{m.name}</th>
                    <td>
                      {kinds[m.kind]}
                      {m.sale_id ? (
                        <small>
                          <a href={"/nota/" + m.sale_id}>POS-{m.sale_id}</a>
                        </small>
                      ) : (
                        <small>{m.note}</small>
                      )}
                    </td>
                    <td>{m.delta > 0 ? "+" + m.delta : m.delta}</td>
                    <td>{m.balance}</td>
                    <td>{m.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Belum ada mutasi di halaman ini.</p>
        )}
        <div className="stock-branches">
          {before && <a href={href}>Mutasi terbaru</a>}
          {movements.rows.length > 40 && (
            <a href={href + "&before=" + page[39].seq}>Mutasi sebelumnya</a>
          )}
        </div>
      </section>
    </main>
  );
}
