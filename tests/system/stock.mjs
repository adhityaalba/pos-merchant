import assert from "node:assert/strict";

export async function recordStock(page, name, kind, units, note) {
  const panel = page
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
    .locator("details");
  if ((await panel.getAttribute("open")) === null)
    await panel.locator("summary").click();
  await panel.getByLabel("Jenis mutasi").selectOption(kind);
  await panel.getByLabel("Jumlah unit").fill(String(units));
  await panel.getByLabel("Keterangan").fill(note);
  await panel.getByRole("button", { name: "Simpan mutasi" }).click();
  await page
    .locator(".stock-history")
    .getByText(note, { exact: true })
    .waitFor();
}
export function balance(page, name) {
  return page
    .locator("section")
    .first()
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
    .getByRole("cell")
    .first()
    .innerText();
}
export async function verifySaleMovement(m, c, merchant, sent) {
  await m.goto(merchant + "/stok");
  assert.equal(await balance(m, "Kopi susu"), "8");
  const history = m.locator(".stock-history");
  const sale = history.getByRole("row").filter({ hasText: sent.id });
  assert.equal(await sale.count(), 1);
  assert.deepEqual((await sale.getByRole("cell").allInnerTexts()).slice(2, 4), [
    "-2",
    "8",
  ]);
  await sale.getByRole("link").click();
  await m.getByRole("heading", { name: "POS-" + sent.id }).waitFor();
  assert.match(await m.locator("tfoot").innerText(), /30\.000/);
  await m.getByRole("link", { name: "← Stok Melati" }).click();
  await m.getByRole("link", { name: "B · Kenanga" }).click();
  assert.equal(await balance(m, "Kopi susu"), "7");
  assert.equal(
    await m
      .locator(".stock-history tbody tr")
      .filter({ hasText: "Penjualan" })
      .count(),
    0,
  );
  await m.getByRole("link", { name: "A · Melati" }).click();

  const catalog = await (
    await c.request.get(new URL("/api/pos/v1/catalog", c.url()).href)
  ).json();
  const tea = catalog.products.find((p) => p.name === "Teh tawar");
  const coffee = catalog.products.find((p) => p.name === "Kopi susu");
  assert.equal(coffee.stock, 8);
  assert.equal(tea.stock, 0);
  const submit = (items) =>
    c.request.post(new URL("/api/pos/v1/sales", c.url()).href, {
      data: {
        id: crypto.randomUUID(),
        items: items.map(([p, qty]) => ({
          productId: p.id,
          qty,
          price: p.price,
        })),
      },
    });
  assert.equal(
    (
      await submit([
        [coffee, 1],
        [tea, 1],
      ])
    ).status(),
    409,
  );
  // Two distinct payments compete for the same last eight units.
  const results = await Promise.all([
    submit([[coffee, 8]]),
    submit([[coffee, 8]]),
  ]);
  assert.deepEqual(results.map((r) => r.status()).sort(), [200, 409]);
  await m.reload();
  assert.equal(await balance(m, "Kopi susu"), "0");
  assert.equal(
    await m
      .locator(".stock-history tbody tr")
      .filter({ hasText: "Penjualan" })
      .count(),
    2,
  );
  await recordStock(m, "Kopi susu", "receive", 6, "Kirim ulang cabang");
  await recordStock(m, "Kopi susu", "remove", 6, "Barang rusak");
  assert.equal(await balance(m, "Kopi susu"), "0");
  await c.reload();
  await c.getByText(/Kopi susu.*Stok 0/).waitFor();
  assert.equal(
    await c.getByRole("button", { name: "Tambah Kopi susu" }).isDisabled(),
    true,
  );
}
