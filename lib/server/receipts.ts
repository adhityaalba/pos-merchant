export const timeZone = 'Asia/Jakarta'
const dayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })

export function reportDay(at: Date) {
  return dayFormatter.format(at)
}

export type Branch = { id: string; merchantId: string; name: string; code: string }
export type Payment = {
  id: string; invoice: string; merchantId: string; branchId: string
  amount: number; currency: 'IDR'; status: 'successful' | 'failed' | 'pending'
  occurredAt: string; recordedAt: string
}

export function resolveSnapshot(value: string | string[] | undefined, now: Date) {
  if (value === undefined) return now
  if (typeof value !== 'string') return null
  const at = new Date(value)
  if (!Number.isFinite(at.getTime()) || at > now || value !== at.toISOString()) return null
  return at
}

export function readReceipts(merchantId: string, branches: Branch[], payments: Payment[], asOf: Date) {
  const day = reportDay(asOf)
  const rows = branches.filter(b => b.merchantId === merchantId)
    .map(branch => ({ ...branch, total: 0, payments: [] as Payment[] }))
  const byId = new Map(rows.map(branch => [branch.id, branch]))
  const seen = new Set<string>()
  for (const payment of payments) {
    if (payment.merchantId !== merchantId || payment.status !== 'successful') continue
    const branch = byId.get(payment.branchId)
    if (!branch || seen.has(payment.id)) continue
    const paidAt = new Date(payment.occurredAt)
    if (paidAt > asOf || new Date(payment.recordedAt) > asOf || reportDay(paidAt) !== day) continue
    seen.add(payment.id)
    branch.payments.push(payment)
    branch.total += payment.amount
  }
  for (const branch of rows) {
    branch.payments.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
  }
  return {
    branches: rows, asOf,
    total: rows.reduce((sum, b) => sum + b.total, 0),
    count: rows.reduce((sum, b) => sum + b.payments.length, 0)
  }
}
