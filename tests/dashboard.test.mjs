import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { chromium } from 'playwright'

test('dashboard → rincian A, B, C, isolasi merchant, versi lama dan perbarui', async t => {
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '0'], {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', MERCHANT_MODE: 'demo', MERCHANT_DEMO_NOW: '2026-12-18T12:00:00+07:00' },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  t.after(async () => {
    if (server.exitCode === null && !server.signalCode) {
      const stopped = once(server, 'exit')
      server.kill('SIGTERM')
      await stopped
    }
  })
  let output = ''
  server.stdout.on('data', chunk => { output += chunk })
  const timeout = Date.now() + 20000
  while (!output.includes('Ready') && Date.now() < timeout && server.exitCode === null) await delay(100)
  const url = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(url, 'Jalankan npm run build sebelum uji browser. ' + output)
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    channel: process.env.CHROME_PATH ? undefined : 'chrome'
  })
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.goto(url)
  assert.equal(await page.locator('.amount').innerText(), 'Rp65.000')
  assert.equal(await page.locator('tbody tr').count(), 3)
  for (const [name, subtotal, amounts] of [
    ['Melati', 'Rp40.000', ['Rp10.000', 'Rp30.000']], ['Kenanga', 'Rp25.000', ['Rp25.000']], ['Cempaka', 'Rp0', []]
  ]) {
    await page.getByRole('link', {name: 'Lihat rincian ' + name}).click()
    assert.equal(await page.getByRole('heading', {level: 1}).innerText(), 'Cabang ' + name)
    assert.equal(await page.locator('.amount').innerText(), subtotal)
    assert.deepEqual(await page.locator('tbody .money').allTextContents(), amounts)
    if (!amounts.length) assert.match(await page.locator('.empty').innerText(), /Belum ada pembayaran berhasil/)
    await page.getByRole('link', {name: 'Semua cabang'}).click()
  }
  await page.goto(url + '/dashboard?merchantId=usaha-lain')
  assert.equal(await page.locator('.amount').innerText(), 'Rp65.000')
  for (const id of ['mawar', 'unknown']) {
    const response = await page.goto(url + '/dashboard/cabang/' + id + '?merchantId=usaha-lain')
    assert.equal(response.status(), 404)
    assert.doesNotMatch(await page.locator('main').innerText(), /Mawar|80\.000|LD-9001/)
  }
  const older = '2026-12-18T03:00:00.000Z'
  await page.goto(url + '/dashboard?asOf=' + older)
  assert.equal(await page.locator('.amount').innerText(), 'Rp55.000')
  await page.getByRole('link', {name: 'Lihat rincian Melati'}).click()
  assert.equal(new URL(page.url()).searchParams.get('asOf'), older)
  assert.equal(await page.locator('.amount').innerText(), 'Rp30.000')
  await page.getByRole('link', {name: 'Semua cabang'}).click()
  assert.equal(await page.locator('.amount').innerText(), 'Rp55.000')
  await page.getByRole('link', {name: 'Perbarui laporan'}).click()
  assert.equal(await page.locator('.amount').innerText(), 'Rp65.000')
  await page.setViewportSize({width: 360, height: 780})
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('link', {name: 'Lihat rincian Melati'}).click()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})
