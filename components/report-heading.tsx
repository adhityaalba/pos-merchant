import { CalendarDays, ChevronRight, FlaskConical, RefreshCw } from 'lucide-react'
import { dateLabel, timeLabel } from '../lib/format'

export function ReportHeading({ asOf, branch }: { asOf: Date; branch?: string }) {
  const dashboard = '/dashboard?asOf=' + encodeURIComponent(asOf.toISOString())
  return <>
    <div className="crumb"><a href={dashboard}>Dashboard</a><ChevronRight size={13}/>{branch ? 'Rincian cabang' : 'Ringkasan'}</div>
    <div className="heading"><div><div className="kicker"><i/>Laporan penerimaan</div>
      <h1>{branch ? 'Cabang ' + branch : 'Ringkasan usaha'}</h1>
      <p className="date"><CalendarDays size={16}/>{dateLabel(asOf)}<span>·</span>Asia/Jakarta</p>
    </div><div className="context">{process.env.MERCHANT_MODE === 'demo' && <span className="simulation"><FlaskConical size={14}/>Data simulasi</span>}
    <span className="updated">Per {timeLabel(asOf)}{!branch && <a href="/dashboard" aria-label="Perbarui laporan" title="Perbarui laporan"><RefreshCw size={15}/></a>}</span>
    </div></div>
  </>
}
