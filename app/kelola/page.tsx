import { requireOwner } from "../../lib/server/access";
import { OperationForm } from "../../components/operation-form";
import { signOut } from "../operations";
import { SetupGuide } from "./setup-guide";
import { rupiah } from "../../lib/format";

export const dynamic = "force-dynamic";
export default async function Manage({ searchParams }: PageProps<"/kelola">) {
  const owner = await requireOwner();
  const {pool}=owner;
  const [branches, products, business] = await Promise.all([
    pool.query("SELECT b.*, EXISTS(SELECT 1 FROM staff s WHERE s.branch_id=b.id) AS cashier FROM branches b ORDER BY slot"),
    pool.query(
      "SELECT p.*,b.name AS branch FROM products p JOIN branches b ON b.id=p.branch_id ORDER BY b.slot,p.name",
    ),
    pool.query("SELECT rights, EXISTS(SELECT 1 FROM sales) AS has_sales FROM business"),
  ]);
  const rights = business.rows[0].rights;
  const choose = (
    <label>
      Cabang
      <select name="branch" required>
        {branches.rows.map((b) => (
          <option key={b.id} value={b.id}>
            {b.code} · {b.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <main className="workspace">
      <div className="heading">
        <h1>Kelola usaha</h1>
        <form action={signOut}>
          <button>Keluar</button>
        </form>
      </div>
      {(await searchParams).saved === "1" && (
        <p role="status">Perubahan tersimpan.</p>
      )}
      {!business.rows[0].has_sales && <SetupGuide
        pool={pool}
        branch={branches.rows[0]}
        products={products.rows.filter(p => p.branch_id === branches.rows[0]?.id)}
        code={owner.code}
      />}
      <div className="cards">
        <section className="sheet" id="cabang">
          <h2>Cabang</h2>
          <ul>
            {branches.rows.map((b) => (
              <li key={b.id}>
                {b.code} · {b.name}
              </li>
            ))}
          </ul>
          <OperationForm op="branch" button="Tambah cabang">
            <label>
              Nama cabang
              <input name="name" required />
            </label>
            <label>
              Kode cabang
              <input name="code" required maxLength={20} />
            </label>
          </OperationForm>
        </section>
        {branches.rowCount! > 0 && (
          <section className="sheet" id="katalog">
            <h2>Katalog &amp; harga</h2>
            <ul>
              {products.rows.map((p) => (
                <li key={p.id}>
                  {p.branch} · {p.name} · {rupiah(p.price)}
                </li>
              ))}
            </ul>
            <OperationForm op="product" button="Simpan produk">
              {choose}
              <label>
                Jenis untuk item baru
                <select name="itemType" defaultValue="goods">
                  <option value="goods">Barang dengan stok awal 0</option>
                  <option value="service">Jasa tanpa stok</option>
                </select>
              </label>
              <label>
                Nama produk atau jasa
                <input name="name" required />
              </label>
              <label>
                Harga per unit (Rp)
                <input
                  type="number"
                  name="price"
                  min="1"
                  max="100000000"
                  required
                />
              </label>
            </OperationForm>
          </section>
        )}
        <section className="sheet">
          <h2>Lisensi {owner.merchantName}</h2><p>Kode usaha untuk kasir: <strong>{owner.code}</strong></p>
          <p>
            {rights.plan?.code} · {rights.access_status} ·{" "}
            {rights.limits.branches ?? 0} cabang ·{" "}
            {rights.limits.terminals ?? 0} terminal
          </p>
          <OperationForm op="sync" button="Sinkronkan lisensi" />
          <details>
            <summary>Ganti kode instalasi</summary>
            <OperationForm op="replace" button="Aktifkan ulang">
              <label>
                Kode pengganti
                <input name="code" required />
              </label>
            </OperationForm>
          </details>
        </section>
      </div>
    </main>
  );
}
