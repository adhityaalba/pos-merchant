// Exercise the same onboarding screens used by a platform administrator and a shop owner.
export async function platformLogin(page, url, user) {
  await page.goto(url + "/login");
  await page.getByLabel("Email admin").fill(user.email);
  await page.getByLabel("Kata sandi").fill(user.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await page.getByText("Ringkasan platform", { exact: true }).first().waitFor();
}
export async function publishPlan(page, url) {
  await page.goto(url + "/catalog");
  await page.getByLabel("Nama paket").fill("Operasional Lokal");
  await page.getByLabel("Kode paket").fill("operasional-lokal");
  await page.getByRole("button", { name: "Buat paket" }).click();
  await page.getByLabel("Cabang", { exact: true }).fill("2");
  await page.getByLabel("Terminal", { exact: true }).fill("1");
  await page.getByLabel("Penyimpanan").selectOption("publish");
  await page.getByRole("button", { name: "Simpan versi" }).click();
  await page.getByText("Susun versi 2", { exact: true }).waitFor();
}
export async function issueCode(page, url, name, email) {
  await page.goto(url + "/clients");
  await page.getByLabel("Nama bisnis").fill(name);
  await page.getByLabel("Kontak owner").fill(email);
  await page.getByRole("button", { name: "Buat klien" }).click();
  await page.getByRole("heading", { name, exact: true }).waitFor();
  if (!(await page.getByLabel("Versi paket").isVisible()))
    await page
      .locator("summary")
      .filter({ hasText: "Tetapkan atau ganti paket" })
      .click();
  await page
    .getByLabel("Versi paket")
    .selectOption({ label: "Operasional Lokal · v1" });
  await page.getByRole("button", { name: "Tetapkan paket" }).click();
  await page
    .locator(".records strong")
    .filter({ hasText: "Operasional Lokal · v1" })
    .first()
    .waitFor();
  await page.getByRole("button", { name: "Terbitkan kode" }).click();
  return page.getByTestId("issued-code").innerText();
}
export async function activate(page, url, code, owner) {
  await page.goto(url + "/activation");
  await page.getByLabel("Kode aktivasi platform").fill(code);
  await page.getByLabel("Email pemilik").fill(owner.email);
  await page.getByLabel("Kata sandi").fill(owner.password);
  await page.getByRole("button", { name: "Aktifkan merchant" }).click();
  await page.getByRole("heading", { name: "Kelola usaha" }).waitFor();
}
export async function configure(page, staff) {
  for (const [code, name] of [
    ["A", "Melati"],
    ["B", "Kenanga"],
  ]) {
    await page.getByLabel("Nama cabang").fill(name);
    await page.getByLabel("Kode cabang").fill(code);
    await page.getByRole("button", { name: "Tambah cabang" }).click();
    await page
      .getByRole("listitem")
      .filter({ hasText: code + " · " + name })
      .waitFor();
  }
  await product(page, "A · Melati", "Kopi susu", 15000);
  await product(page, "B · Kenanga", "Teh", 8000);
  await page.getByRole("link", { name: "Karyawan", exact: true }).click();
  await page.getByRole("link", { name: "Tambah karyawan" }).click();
  await page.getByLabel("Nama lengkap").fill("Intan Sari");
  await page.getByLabel("Email untuk login").fill(staff.email);
  await page.getByLabel("Tanggal lahir").fill("1998-02-20");
  await page.getByLabel("Nomor telepon").fill("081234567890");
  await page
    .locator('select[name="branch"]')
    .selectOption({ label: "A · Melati" });
  await page.getByLabel("Kata sandi awal").fill(staff.password);
  await page.getByRole("button", { name: "Buat akun karyawan" }).click();
  await page
    .getByRole("row", { name: /Intan Sari/ })
    .getByRole("link", { name: "Kelola profil" })
    .click();
  await page.getByLabel("Nama lengkap").fill("Intan Sari Putri");
  await page.getByLabel("Nomor telepon").fill("+62 812 3456 7890");
  await page.getByRole("button", { name: "Simpan profil" }).click();
  await page
    .getByRole("row", { name: /Intan Sari Putri/ })
    .getByText("+62 812 3456 7890", { exact: true })
    .waitFor();
  await page.getByRole("link", { name: "Kelola usaha" }).click();
}
export async function product(page, branch, name, price, itemType = "goods") {
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Simpan produk" }) });
  await form.locator('select[name="branch"]').selectOption({ label: branch });
  await form.locator('select[name="itemType"]').selectOption(itemType);
  await form.getByLabel("Nama produk atau jasa").fill(name);
  await form.getByLabel("Harga per unit").fill(String(price));
  await form.getByRole("button").click();
  await page
    .getByRole("listitem")
    .filter({ hasText: name })
    .filter({ hasText: new Intl.NumberFormat("id-ID").format(price) })
    .waitFor();
}
