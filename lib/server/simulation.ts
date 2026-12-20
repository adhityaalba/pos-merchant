import { reportDay, type Branch, type Payment } from './receipts.ts'

export const branches: Branch[] = [
  { id: 'melati', code: 'CB-A', name: 'Melati', merchantId: 'ruang-cuci' },
  { id: 'kenanga', code: 'CB-B', name: 'Kenanga', merchantId: 'ruang-cuci' },
  { id: 'cempaka', code: 'CB-C', name: 'Cempaka', merchantId: 'ruang-cuci' },
  { id: 'mawar', code: 'CB-X', name: 'Mawar', merchantId: 'usaha-lain' }
]

// Immutable replay of simulated POS events for the selected Jakarta calendar day.
export function demoPayments(asOf: Date): Payment[] {
  const day = reportDay(asOf)
  function payment(id: string, branch: Branch, time: string, amount: number, status: Payment['status']): Payment {
    const occurredAt = new Date(day + 'T' + time + ':00+07:00').toISOString()
    return {
      id: 'PAY-' + day + '-' + id, invoice: 'LD-' + id, merchantId: branch.merchantId,
      branchId: branch.id, amount, currency: 'IDR', status, occurredAt, recordedAt: occurredAt
    }
  }
  const first = payment('1001', branches[0], '08:15', 30000, 'successful')
  return [
    first, { ...first },
    payment('1002', branches[0], '10:42', 10000, 'successful'),
    payment('2001', branches[1], '09:30', 25000, 'successful'),
    payment('3001', branches[2], '08:00', 40000, 'pending'),
    payment('3002', branches[2], '08:05', 40000, 'failed'),
    payment('9001', branches[3], '08:00', 80000, 'successful')
  ]
}
