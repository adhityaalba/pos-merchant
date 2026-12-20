import { ArrowLeft, Banknote, ReceiptText } from 'lucide-react'
import { notFound } from 'next/navigation'
import { ReportHeading } from '../../../../components/report-heading'
import { ownerReport } from '../../../../lib/server/report'
import { rupiah, timeLabel } from '../../../../lib/format'

export const dynamic = 'force-dynamic'

export default async function Detail({ params, searchParams }: PageProps<'/dashboard/cabang/[branchId]'>) {
  const { branchId } = await params
  const report = await ownerReport((await searchParams).asOf)
  const branch = report.branches.find(b => b.id === branchId)
  if (!branch) notFound()
  return <main><ReportHeading asOf={report.asOf} branch={branch.name}/>
    <section className="hero detail-hero"><div className="hero-label"><Banknote size={19}/>Penerimaan cabang</div>
      <p className="amount">{rupiah(branch.total)}</p><div className="hero-foot"><strong>{branch.payments.length}</strong> pembayaran berhasil</div>
      <div className="receipt-art" aria-hidden="true"><i/><b/><b/><b/><em/></div>
    </section>
    <section className="panel"><div className="panel-head"><ReceiptText size={21}/><h2>Rincian pembayaran</h2></div>
      {branch.payments.length ? <div className="table-wrap"><table><thead><tr><th>Nota / ID pembayaran</th><th>Waktu berhasil</th><th className="numeric">Nominal</th></tr></thead>
      <tbody>{branch.payments.map(p => <tr key={p.id}><th scope="row">{p.invoice}<small>{p.id}</small></th><td>{timeLabel(p.occurredAt)}</td><td className="numeric money">{rupiah(p.amount)}</td></tr>)}</tbody>
      <tfoot><tr><th colSpan={2}>Total cabang</th><td className="numeric money">{rupiah(branch.total)}</td></tr></tfoot></table></div>
      : <p className="empty">Belum ada pembayaran berhasil di cabang ini pada periode laporan.</p>}
    </section>
    <a className="back" href={'/dashboard?asOf=' + encodeURIComponent(report.asOf.toISOString())}><ArrowLeft size={16}/>Semua cabang</a>
  </main>
}
