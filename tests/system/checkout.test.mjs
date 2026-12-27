import { firstSale } from "./first-sale.mjs";
import { recordStock, verifySaleMovement } from "./stock.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import net from "node:net";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";
import pg from "pg";
import { chromium } from "playwright";
import {
  platformLogin,
  publishPlan,
  issueCode,
  activate,
  configure,
  product,
} from "./provision.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const account = (email) => ({
  email,
  password: randomBytes(24).toString("hex"),
});
async function port() {
  const probe = net.createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

test(
  "Platform → dua instalasi merchant → kasir → nota dan laporan",
  { timeout: 150000 },
  async (t) => {
    // Only databases created by this invocation are registered for cleanup.
    const base = process.env.TEST_PG_URL || "postgresql://127.0.0.1/postgres";
    const maintenance = new pg.Client({ connectionString: base });
    await maintenance.connect();
    const dbNames = [],
      servers = [],
      tenantNames = [];
    const provisionRole = "e2e_provision_" + randomBytes(8).toString("hex");
    const provisionPass = randomBytes(32).toString("hex");
    let browser, db;
    t.after(async () => {
      await browser?.close();
      for (const proc of servers)
        if (proc.exitCode === null && !proc.signalCode) {
          const done = once(proc, "exit");
          proc.kill();
          await done;
        }
      await db?.end();
      try {
        for (const { name, role } of tenantNames) {
          const owned = await maintenance.query(
            "SELECT 1 FROM pg_database WHERE datname=$1 AND pg_get_userbyid(datdba)=$2",
            [name, role],
          );
          if (owned.rowCount) await maintenance.query("DROP DATABASE " + name);
          await maintenance.query("DROP ROLE IF EXISTS " + role);
        }
        await maintenance.query("DROP ROLE IF EXISTS " + provisionRole);
        for (const name of dbNames)
          await maintenance.query("DROP DATABASE " + name);
      } finally {
        await maintenance.end();
      }
    });
    async function database(tag) {
      const name = "pos_e2e_" + tag + "_" + randomBytes(8).toString("hex");
      await maintenance.query("CREATE DATABASE " + name);
      dbNames.push(name);
      const url = new URL(base);
      url.pathname = "/" + name;
      return url.href;
    }
    const adminDb = await database("platform");
    const registryDb = await database("directory");
    await maintenance.query(
      `CREATE ROLE "${provisionRole}" LOGIN CREATEDB CREATEROLE PASSWORD '${provisionPass}'`,
    );
    const provisionUrl = new URL(base);
    provisionUrl.username = provisionRole;
    provisionUrl.password = provisionPass;
    const sharedSettings = {
      MERCHANT_DIRECTORY_URL: registryDb,
      MERCHANT_DIRECTORY_KEY: randomBytes(32).toString("hex"),
      MERCHANT_PROVISION_URL: provisionUrl.href,
    };
    const firstNumber = randomBytes(6).readUIntBE(0, 6) + 1;
    function trackClient(page, label, number) {
      const id = page.url().split("/").pop().replaceAll("-", "");
      assert.match(id, /^[a-f0-9]{32}$/);
      const name = "pos_merchant_" + label + "_kl" + number;
      tenantNames.push({ name, role: "merchant_" + id + "_app" });
      const url = new URL(base);
      url.pathname = "/" + name;
      return url.href;
    }
    const admin = account("admin@example.test"),
      owner = account("owner@example.test"),
      staff = account("cashier@example.test");
    const env = {
      ...process.env,
      MERCHANT_MODE: "live",
      COOKIE_SECURE: "false",
      NEXT_TELEMETRY_DISABLED: "1",
    };
    function run(repo, script, connection, input, args = []) {
      execFileSync(process.execPath, [script, ...args], {
        cwd: root + repo,
        env: { ...env, ...connection },
        input,
        stdio: ["pipe", "pipe", "pipe"],
      });
    }
    async function serve(repo, settings, path, requestedPort) {
      const p = requestedPort ?? await port();
      const url = "http://127.0.0.1:" + p;
      const args =
        repo === "pos-cashier-system"
          ? ["server.mjs"]
          : [
              "node_modules/next/dist/bin/next",
              "start",
              "-p",
              String(p),
              "-H",
              "127.0.0.1",
            ];
      const proc = spawn(process.execPath, args, {
        cwd: root + repo,
        env: { ...env, ...settings, PORT: String(p), HOST: "127.0.0.1" },
        stdio: "ignore",
      });
      servers.push(proc);
      for (let n = 0; n < 100; n++) {
        if ((await fetch(url + path).catch(() => null))?.ok) return url;
        if (proc.exitCode !== null) break;
        await pause(100);
      }
      throw new Error("Server tidak siap: " + repo);
    }
    run("pos-platform-admin", "scripts/migrate.ts", { DATABASE_URL: adminDb });
    run(
      "pos-platform-admin",
      "scripts/create-admin.ts",
      { DATABASE_URL: adminDb },
      admin.password,
      [admin.email],
    );
    const testPlatform = new pg.Client({ connectionString: adminDb });
    await testPlatform.connect();
    try {
      await testPlatform.query("SELECT setval('client_numbers', $1, false)", [firstNumber]);
    } finally {
      await testPlatform.end();
    }
    const platform = await serve(
      "pos-platform-admin",
      { DATABASE_URL: adminDb },
      "/login",
    );
    run("pos-merchant", "scripts/directory.ts", sharedSettings);
    const cashierPort = await port();
    const merchant = await serve(
      "pos-merchant",
      { ...sharedSettings, PLATFORM_URL: platform, CASHIER_PUBLIC_URL: "http://127.0.0.1:" + cashierPort },
      "/login",
    );
    const other = merchant;
    const pos = await serve(
      "pos-cashier-system",
      { MERCHANT_URL: merchant },
      "/", cashierPort,
    );
    browser = await chromium.launch(
      process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN }
        : { channel: "chrome" },
    );
    const adminPage = await browser.newPage(),
      m = await browser.newPage(),
      c = await browser.newPage(),
      m2 = await browser.newPage();
    for (const p of [adminPage, m, c, m2]) p.setDefaultTimeout(8000);
    await platformLogin(adminPage, platform, admin);
    await publishPlan(adminPage, platform);
    const code = await issueCode(
      adminPage,
      platform,
      "Kedai Adi Lokal",
      owner.email,
    );
    const merchantDb = trackClient(adminPage, "kedai_adi_lokal", firstNumber);
    await activate(m, merchant, code, owner);
    const firstClient = adminPage.url();
    await configure(m, staff);
    await m.getByLabel("Nama cabang").fill("Ketiga");
    await m.getByLabel("Kode cabang").fill("C");
    await m.getByRole("button", { name: "Tambah cabang" }).click();
    await m
      .getByRole("alert")
      .filter({ hasText: "Kuota cabang penuh" })
      .waitFor();
    const owner2 = account("owner2@example.test");
    const albaCode = await issueCode(adminPage, platform, "alba", owner2.email);
    trackClient(adminPage, "alba", firstNumber + 1);
    await m2.goto(other + "/activation");
    await m2.getByLabel("Email pemilik").fill("other@example.test");
    await m2.getByLabel("Kode aktivasi platform").fill(albaCode);
    await m2.getByLabel("Kata sandi").fill(owner2.password);
    await m2.getByRole("button", { name: "Aktifkan merchant" }).click();
    await m2.getByRole("alert").waitFor();
    await activate(m2, other, albaCode, owner2);
    const albaCashier = await browser.newPage();
    await firstSale(m2, albaCashier, "KL-" + (firstNumber + 1), account("cashier-alba@example.test"));
    await albaCashier.close();
    for (const [page, user, name] of [
      [m, owner, "Kedai Adi Lokal"],
      [m2, owner2, "alba"],
    ]) {
      await page.goto(merchant + "/kelola");
      await page.getByRole("button", { name: "Keluar" }).click();
      await page.goto(merchant + "/login");
      await page.getByLabel("Email pemilik atau username").fill(user.email);
      await page.getByLabel("Kata sandi").fill(user.password);
      await page.getByRole("button", { name: "Masuk", exact: true }).click();
      await page.locator(".menu-business").filter({ hasText: name }).waitFor();
    }
    await m.goto(merchant + "/kelola");
    await product(m, "B · Kenanga", "Kopi susu", 16000);
    await product(m, "A · Melati", "Teh tawar", 5000);
    await product(m, "A · Melati", "Jasa titip", 1000, "service");
    await m.getByRole("link", { name: "Stok cabang" }).click();
    await recordStock(m, "Kopi susu", "receive", 10, "Pengiriman Melati");
    await recordStock(m, "Jasa titip", "opening", 0, "Mulai hitung unit");
    await m.getByRole("link", { name: "B · Kenanga" }).click();
    await recordStock(m, "Kopi susu", "receive", 7, "Pengiriman Kenanga");
    await m.goto(merchant + "/kelola");
    await c.goto(pos);
    staff.businessCode = "KL-" + firstNumber;
    await c.getByLabel("Kode usaha").fill(staff.businessCode);
    await c.getByLabel("Email kasir").fill(staff.email);
    await c.getByLabel("Kata sandi").fill(staff.password);
    await c.getByRole("button", { name: "Masuk", exact: true }).click();
    await c.getByRole("button", { name: "Tambah Kopi susu" }).click();
    await c.getByRole("button", { name: "Tambah Kopi susu" }).click();
    assert.equal(
      await c.getByRole("button", { name: "Tambah Teh", exact: true }).count(),
      0,
    );
    const login2 = await fetch(pos + "/api/pos/v1/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(staff),
    });
    assert.equal(login2.status, 403);
    const paid = c.waitForRequest(
      (r) => r.url().endsWith("/sales") && r.method() === "POST",
    );
    // Let the sale commit, then lose its response before the browser sees the receipt.
    await c.route(
      "**/api/pos/v1/sales",
      async (route) => {
        assert.equal((await route.fetch()).status(), 200);
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await c.getByRole("button", { name: "Terima tunai" }).click();
    await c
      .locator("#notice")
      .filter({ hasText: /fetch|network|koneksi/i })
      .waitFor();
    await c.reload();
    await c.getByRole("button", { name: "Periksa pembayaran" }).click();
    const sent = (await paid).postDataJSON();
    await c.getByRole("heading", { name: "Bukti pembayaran tunai" }).waitFor();
    assert.match(await c.locator("#slip").innerText(), /30\.000/);
    const retry = () =>
      c.request.post(pos + "/api/pos/v1/sales", { data: sent });
    const retries = await Promise.all([retry(), retry()]);
    for (const r of retries) {
      assert.equal(r.status(), 200);
      assert.equal((await r.json()).total, 30000);
    }
    const altered = {
      ...sent,
      items: sent.items.map((i) => ({ ...i, qty: 1 })),
    };
    assert.equal(
      (
        await c.request.post(pos + "/api/pos/v1/sales", { data: altered })
      ).status(),
      409,
    );
    await product(m, "A · Melati", "Kopi susu", 18000);
    assert.equal(
      (
        await c.request.post(pos + "/api/pos/v1/sales", {
          data: { ...sent, id: crypto.randomUUID() },
        })
      ).status(),
      409,
    );
    await c.getByRole("button", { name: "Penjualan baru" }).click();
    await c.getByText("Nota terakhir saya", { exact: true }).click();
    await c.getByRole("button", { name: "Buka nota" }).click();
    assert.match(await c.locator("#slip").innerText(), /30\.000/);
    const receipt = await c.request.get(
      pos + "/api/pos/v1/sales?id=" + sent.id,
    );
    assert.equal((await receipt.json()).items[0].price, 15000);
    db = new pg.Client({ connectionString: merchantDb });
    await db.connect();
    const foreignItem = (
      await db.query("SELECT id FROM products WHERE name='Teh'")
    ).rows[0];
    assert.equal(
      (
        await c.request.post(pos + "/api/pos/v1/sales", {
          data: {
            id: crypto.randomUUID(),
            items: [{ productId: foreignItem.id, price: 8000, qty: 1 }],
          },
        })
      ).status(),
      400,
    );
    await m.goto(merchant + "/dashboard");
    assert.equal(await m.locator(".amount").innerText(), "Rp30.000");
    assert.match(
      await m.getByRole("row").filter({ hasText: "Kenanga" }).innerText(),
      /Rp0/,
    );
    await m.getByRole("link", { name: "Lihat rincian Melati" }).click();
    assert.match(await m.locator("tbody").innerText(), new RegExp(sent.id));
    const branchPath = new URL(m.url()).pathname;
    assert.equal((await m2.goto(other + branchPath)).status(), 404);
    await m2.goto(other + "/dashboard");
    assert.equal(await m2.locator(".amount").innerText(), "Rp5.000");
    await verifySaleMovement(m, c, merchant, sent);
    assert.equal((await m2.goto(other + "/nota/" + sent.id)).status(), 404);
    await m.getByRole("link", { name: "Karyawan", exact: true }).click();
    await m
      .getByRole("row", { name: /Intan Sari Putri/ })
      .getByRole("link", { name: "Kelola profil" })
      .click();
    assert.equal(
      await m.getByLabel("Tanggal lahir").inputValue(),
      "1998-02-20",
    );
    assert.equal(
      (await m2.goto(other + "/karyawan" + new URL(m.url()).search)).status(),
      404,
    );
    const newPassword = account(staff.email).password;
    await m.getByLabel("Kata sandi baru").fill(newPassword);
    await m.getByRole("button", { name: "Simpan kata sandi" }).click();
    await m.waitForURL("**/karyawan?saved=1");
    await m.getByRole("link", { name: "Kelola usaha" }).click();
    assert.equal(
      (await c.request.get(pos + "/api/pos/v1/catalog")).status(),
      401,
    );
    assert.equal(
      (
        await c.request.post(pos + "/api/pos/v1/login", { data: staff })
      ).status(),
      401,
    );
    assert.equal(
      (
        await c.request.post(pos + "/api/pos/v1/login", {
          data: { ...staff, password: newPassword },
        })
      ).status(),
      200,
    );
    await adminPage.goto(firstClient);
    await adminPage
      .locator("summary")
      .filter({ hasText: "Kelola status klien" })
      .click();
    await adminPage.getByLabel("Alasan penangguhan").fill("Uji lisensi");
    await adminPage.getByRole("button", { name: "Tangguhkan klien" }).click();
    await adminPage.getByText("Ditangguhkan", { exact: true }).waitFor();
    await m.getByRole("button", { name: "Sinkronkan lisensi" }).click();
    await m.getByText(/· suspended ·/).waitFor();
    assert.equal((await retry()).status(), 403);
    // An owner with two businesses must select one after signing in.
    const thirdCode = await issueCode(
      adminPage,
      platform,
      "Cabang Usaha Kedua",
      owner.email,
    );
    trackClient(adminPage, "cabang_usaha_kedua", firstNumber + 2);
    await activate(m, merchant, thirdCode, owner);
    await m.getByRole("button", { name: "Keluar" }).click();
    await m.goto(merchant + "/login");
    await m.getByLabel("Email pemilik atau username").fill(owner.email);
    await m.getByLabel("Kata sandi").fill(owner.password);
    await m.getByRole("button", { name: "Masuk", exact: true }).click();
    await m.getByRole("heading", { name: "Pilih usaha" }).waitFor();
    assert.equal(await m.getByRole("button", { name: /alba/ }).count(), 0);
    await m.getByRole("button", { name: /Cabang Usaha Kedua/ }).click();
    await m
      .locator(".menu-business")
      .filter({hasText:"Cabang Usaha Kedua"})
      .waitFor();
  },
);
