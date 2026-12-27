import assert from "node:assert/strict";

// The owner page starts on /kelola immediately after activation or after resuming setup.
export async function firstSale(owner, cashier, code, account) {
  const guide = owner.getByRole("region", { name: "Persiapan penjualan pertama" });
  await guide.getByRole("link", { name: "Tambah cabang" }).click();
  await owner.getByLabel("Nama cabang").fill("Alba Pusat");
  await owner.getByLabel("Kode cabang").fill("PUSAT");
  await owner.getByRole("button", { name: "Tambah cabang" }).click();
  await guide.getByRole("link", { name: "Tambah produk dan harga" }).click();
  await owner.getByLabel("Nama produk atau jasa").fill("Air mineral");
  await owner.getByLabel("Harga per unit (Rp)").fill("5000");
  await owner.getByRole("button", { name: "Simpan produk" }).click();
  await guide.getByRole("link", { name: "Isi stok awal" }).click();
  await guide.getByLabel("Jumlah awal Air mineral (unit)").fill("10");
  await guide.getByRole("button", { name: "Simpan stok awal" }).click();
  await guide.getByRole("link", { name: "Buat akun kasir" }).waitFor();
  await owner.reload();
  await guide.getByRole("link", { name: "Buat akun kasir" }).click();
  await owner.getByLabel("Nama lengkap").fill("Kasir Alba");
  await owner.getByLabel("Email untuk login").fill(account.email);
  await owner.getByLabel("Kata sandi awal").fill(account.password);
  await owner.getByRole("button", { name: "Buat akun karyawan" }).click();
  await guide.getByRole("heading", { name: "Siap berjualan" }).waitFor();
  await guide.getByText(code, { exact: true }).waitFor();

  const url = await guide.getByRole("link", { name: "Buka aplikasi kasir" }).getAttribute("href");
  await cashier.goto(url);
  await cashier.getByLabel("Kode usaha").fill(code);
  await cashier.getByLabel("Email kasir").fill(account.email);
  await cashier.getByLabel("Kata sandi").fill(account.password);
  await cashier.getByRole("button", { name: "Masuk", exact: true }).click();
  await cashier.getByRole("button", { name: "Tambah Air mineral" }).click();
  const payment = cashier.waitForResponse(r => r.url().endsWith("/sales") && r.request().method() === "POST");
  await cashier.getByRole("button", { name: "Terima tunai" }).click();
  await cashier.getByRole("heading", { name: "Bukti pembayaran tunai" }).waitFor();
  const receipt = await (await payment).json();
  assert.equal(receipt.total, 5000);
  assert.match(await cashier.locator("#slip").innerText(), /5\.000/);
  await owner.reload();
  assert.equal(await guide.count(), 0);
  await owner.getByRole("link", { name: "Stok cabang" }).click();
  await owner.getByRole("row", { name: /Air mineral.*Saldo awal/ }).waitFor();
  const movement = owner.getByRole("row").filter({ hasText: receipt.id });
  assert.deepEqual((await movement.getByRole("cell").allInnerTexts()).slice(2, 4), ["-1", "9"]);
  await movement.getByRole("link").click();
  await owner.getByRole("heading", { name: "POS-" + receipt.id }).waitFor();
  await cashier.getByRole("button", { name: "Keluar" }).click();
  await cashier.getByRole("heading", { name: "Masuk kasir" }).waitFor();
  return receipt.id;
}
