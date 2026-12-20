import { notFound } from "next/navigation";
import { requireOwner } from "../../../lib/server/access";
import { isUuid } from "../../../lib/server/input";
import { dateLabel, rupiah, timeLabel } from "../../../lib/format";

export default async function Invoice({ params }: PageProps<"/nota/[id]">) {
  const {pool}=await requireOwner();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const {
    rows: [sale],
  } = await pool.query(
    `SELECT t.id,t.branch_id,t.paid_at,t.total,b.name,s.email FROM sales t
    JOIN branches b ON b.id=t.branch_id JOIN staff s ON s.id=t.staff_id WHERE t.id=$1`,
    [id],
  );
  if (!sale) notFound();
  const { rows: lines } = await pool.query(
    "SELECT name,price,qty FROM sale_lines WHERE sale_id=$1 ORDER BY name",
    [sale.id],
  );
  return (
    <main className="workspace">
      <a href={"/stok?branch=" + sale.branch_id}>← Stok {sale.name}</a>
      <h1>Nota penjualan</h1>
      <section className="sheet">
        <h2>POS-{sale.id}</h2>
        <p>
          {sale.name} · {dateLabel(sale.paid_at)} · {timeLabel(sale.paid_at)}
        </p>
        <p>Kasir {sale.email}</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Jumlah</th>
                <th>Harga</th>
                <th>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.name}>
                  <th>{l.name}</th>
                  <td>{l.qty}</td>
                  <td>{rupiah(l.price)}</td>
                  <td>{rupiah(l.price * l.qty)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={3}>Total dibayar tunai</th>
                <td>{rupiah(Number(sale.total))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </main>
  );
}
