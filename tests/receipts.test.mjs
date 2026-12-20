import test from 'node:test'
import assert from 'node:assert/strict'
import { readReceipts, resolveSnapshot } from '../lib/server/receipts.ts'
import { branches, demoPayments } from '../lib/server/simulation.ts'

const today = new Date('2026-12-18T22:00:00+07:00')
const base = demoPayments(today)
const report = (events, at = today, owner = 'ruang-cuci') => readReceipts(owner, branches, events, at)

test('setiap subtotal sama dengan rincian unik POS dan total sama dengan jumlah subtotal', () => {
  const result = report(base)
  assert.deepEqual(result.branches.map(b => [b.id, b.payments.length, b.total]), [
    ['melati', 2, 40000], ['kenanga', 1, 25000], ['cempaka', 0, 0]
  ])
  for (const branch of result.branches) {
    assert.equal(branch.total, branch.payments.reduce((sum, p) => sum + p.amount, 0))
  }
  assert.equal(result.total, 65000)
  assert.equal(result.count, 3)
  assert.equal(report(base, today, 'usaha-lain').total, 80000)
  assert.equal(report(base, today, 'unknown').branches.length, 0)
})

test('nota laundry belum dibayar, siap diambil, gagal, lalu lunas besok dan dikirim ulang', () => {
  const invoice = { id: 'LD-7788', branchId: 'cempaka', amountDue: 40000, workStatus: 'diterima' }
  const events = [...base]
  assert.equal(report(events).total, 65000)
  invoice.workStatus = 'siap diambil'
  const failed = { ...base[0], branchId: invoice.branchId, invoice: invoice.id, amount: invoice.amountDue, status: 'failed', id: 'attempt-1' }
  events.push(failed)
  assert.equal(report(events).total, 65000)
  const midnight = new Date('2026-12-19T00:00:00+07:00')
  const paid = { ...failed, status: 'successful', id: 'payment-7788', occurredAt: midnight.toISOString(), recordedAt: midnight.toISOString() }
  events.push(paid, { ...paid })
  assert.equal(report(events, new Date(+midnight - 1000)).total, 65000)
  const next = report(events, midnight)
  assert.equal(next.total, 40000)
  const detail = next.branches.find(b => b.id === 'cempaka')
  assert.deepEqual(detail.payments.map(p => [p.id, p.invoice]), [['payment-7788', 'LD-7788']])
  assert.equal(detail.total, 40000)
})

test('dua sisi tengah malam dan pembayaran terlambat masuk tidak mengubah versi sebelumnya', () => {
  const before = new Date('2026-12-18T23:59:59+07:00')
  const midnight = new Date(+before + 1000)
  const event = (id, amount, paid, recorded) => ({
    ...base[0], id, amount, occurredAt: paid.toISOString(), recordedAt: recorded.toISOString()
  })
  const signals = [event('a', 5000, before, before), event('b', 7000, midnight, midnight)]
  assert.equal(report(signals, before).total, 5000)
  assert.equal(report(signals, midnight).total, 7000)
  const late = event('delayed', 2500, new Date(+today - 30000), new Date(+today + 1000))
  assert.equal(report([...base, late], today).total, 65000)
  assert.equal(report([...base, late], new Date(+today + 1000)).total, 67500)
})

test('versi laporan harus berupa satu waktu ISO yang tidak melebihi waktu saat ini', () => {
  assert.equal(resolveSnapshot(undefined, today), today)
  assert.deepEqual(resolveSnapshot(today.toISOString(), today), today)
  for (const bad of ['invalid', [today.toISOString()], new Date(+today + 1).toISOString()]) {
    assert.equal(resolveSnapshot(bad, today), null)
  }
})
