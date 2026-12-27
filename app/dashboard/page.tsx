import { ArrowUpRight, Banknote, Store } from 'lucide-react'
import { ReportHeading } from '../../components/report-heading'
import { ownerReport } from '../../lib/server/report'
import { rupiah } from '../../lib/format'

export const dynamic = 'force-dynamic'

export default async function Dashboard({ searchParams }: PageProps<'/dashboard'>) {
  const report = await ownerReport((await searchParams).asOf)
  const version = encodeURIComponent(report.asOf.toISOString())
  return <main><ReportHeading asOf={report.asOf}/>
    {report.showSetup && <section className="sheet setup-guide">
      <h2>Penjualan pertama</h2>
      <a className="profile-link" href="/kelola">Lanjutkan persiapan toko</a>
    </section>}
    <section className="overview" aria-label="Ringkasan penerimaan">
      <div className="hero"><div className="hero-label"><Banknote size={19}/>Penerimaan hari ini</div>
        <p className="amount">{rupiah(report.total)}</p>
        <div className="hero-foot"><strong>{report.count}</strong> pembayaran berhasil <span>·</span> {report.branches.length} cabang</div>
        <div className="receipt-art" aria-hidden="true"><i/><b/><b/><b/><em/></div>
      </div>
      <div className="distribution"><h2>Kontribusi cabang</h2>
        <div className="share-bar" aria-hidden="true">{report.branches.map((b, i) => <i key={b.id} className={'tone tone-' + i} style={{ width: (report.total ? 100*b.total/report.total : 0) + '%' }}/>)}</div>
        <ul>{report.branches.map((b,i) => <li key={b.id}><i className={'dot tone-' + i}/>{b.name}<strong>{new Intl.NumberFormat('id-ID', {style: 'percent', maximumFractionDigits: 1}).format(report.total ? b.total/report.total : 0)}</strong></li>)}</ul>
      </div>
    </section>
    <section className="panel"><div className="panel-head"><Store size={21}/><h2>Penerimaan per cabang</h2></div>
      <div className="table-wrap"><table><thead><tr><th>Cabang</th><th className="count">Pembayaran berhasil</th><th className="numeric">Penerimaan</th><th><span className="sr">Rincian</span></th></tr></thead>
      <tbody>{report.branches.map((b,i) => {
        const href = '/dashboard/cabang/' + b.id + '?asOf=' + version
        return <tr key={b.id}><th scope="row"><a className="branch" href={href}><span className={'tile tile-' + i}><Store size={18}/></span>
          <span>{b.name}<small>{b.code}</small></span></a></th>
          <td className="count">{b.payments.length}</td><td className="numeric money">{rupiah(b.total)}</td>
          <td className="action"><a href={href} aria-label={'Lihat rincian ' + b.name}><ArrowUpRight size={17}/></a></td></tr>
      })}</tbody></table></div>
    </section>
  </main>
}
