import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { OperationForm } from "../../components/operation-form";

type Branch = { id: string; name: string; cashier: boolean };
type Product = { id: string; name: string; stock: number | null };

export async function SetupGuide({ pool, branch, products, code }: {
  pool: Pool;
  branch?: Branch;
  products: Product[];
  code: string;
}) {
  const available = products.some(p => p.stock === null || p.stock > 0);
  const steps = [
    { label: "Tambah cabang", done: !!branch, href: "#cabang" },
    { label: "Tambah produk dan harga", done: products.length > 0, href: "#katalog" },
    { label: "Isi stok awal", done: available, href: "#stok-persiapan" },
    { label: "Buat akun kasir", done: !!branch?.cashier, href: "/karyawan?profil=baru&persiapan=1" },
  ];
  const current = steps.findIndex(s => !s.done);
  const cashierUrl = process.env.CASHIER_PUBLIC_URL;
  const product = products[0];
  const hasHistory = current === 2 && (await pool.query(
    "SELECT 1 FROM stock_movements WHERE product_id=$1 LIMIT 1", [product.id],
  )).rowCount !== 0;
  return <section className="sheet setup-guide" aria-labelledby="setup-title">
    <h2 id="setup-title">Persiapan penjualan pertama</h2>
    <p>{branch ? "Cabang " + branch.name : "Mulai dengan lokasi tempat kasir akan berjualan."}</p>
    <ol>{steps.map((step, index) =>
      <li key={step.label} aria-current={index === current ? "step" : undefined}>
        {index === current ? <a href={step.href}>{step.label}</a> : step.label}
        {step.done && <small>{index === 2 && products.every(p => p.stock === null) ? "Jasa tanpa stok" : "Selesai"}</small>}
      </li>
    )}</ol>
    {current === 2 && branch && product && <div id="stok-persiapan">
      {hasHistory ? <a className="profile-link" href={"/stok?branch=" + branch.id}>Catat stok masuk untuk {product.name}</a> :
        <OperationForm op="stock" button="Simpan stok awal">
          <input type="hidden" name="branch" value={branch.id}/>
          <input type="hidden" name="product" value={product.id}/>
          <input type="hidden" name="request" value={randomUUID()}/>
          <input type="hidden" name="kind" value="opening"/>
          <input type="hidden" name="note" value="Stok awal saat persiapan toko"/>
          <input type="hidden" name="persiapan" value="1"/>
          <label>Jumlah awal {product.name} (unit)
            <input type="number" name="quantity" min="1" max="999999999" required/>
          </label>
        </OperationForm>}
    </div>}
    {current === -1 && <>
      <h3>Siap berjualan</h3>
      <p>Masuk ke aplikasi kasir dengan kode usaha <strong>{code}</strong>, email, dan sandi kasir cabang {branch?.name}. Pilih produk lalu tekan <strong>Terima tunai</strong>.</p>
      {cashierUrl && <a className="employee-add" href={cashierUrl}>Buka aplikasi kasir</a>}
    </>}
  </section>;
}
