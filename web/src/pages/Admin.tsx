import { useEffect, useState } from 'react'
import { rpc } from '../supabase'
import { useI18n, type Key } from '../i18n'

type Row = Record<string, string | number>
type Dash = { agencies: Row[]; totals: Record<string, number>; funnel: Record<string, number>
  statuses: Record<string, number>; daily: { day: string; reveals: number; requests: number; selections: number; objects: number }[]
  events: { at: string; type: string; agency: string | null }[] }

const COLS = ['agents', 'objects', 'exclusives', 'in_network', 'clients', 'selections', 'reveals_7d', 'reveals_30d', 'contact_requests', 'cobroke_requests']
const FUNNEL = ['requested', 'sent', 'opened', 'confirmed', 'sold', 'stop', 'no_answer', 'pending']
const SERIES = ['objects', 'requests', 'reveals', 'selections'] as const
const SCOL: Record<string, string> = { objects: '#0d8f8f', requests: '#e5a50a', reveals: '#3b6fd8', selections: '#8a55c9' }
const STATUSES = ['unverified', 'checking', 'confirmed', 'sold', 'do_not_contact', 'no_answer']

export default function Admin() {
  const { t, num, date, locale } = useI18n()
  const [d, setD] = useState<Dash | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { rpc<Dash>('admin_dashboard').then(setD).catch(e => setErr(e.message)) }, [])
  if (err) return <div className="panel"><p className="msg err">{err}</p><p className="muted">{t('admin.forbidden')}</p></div>
  if (!d) return <p className="loading">{t('common.loading')}</p>

  const fmax = Math.max(1, ...FUNNEL.map(k => d.funnel[k] ?? 0))
  const dmax = Math.max(1, ...d.daily.map(x => SERIES.reduce((s, k) => s + (x[k] ?? 0), 0)))
  const smax = Math.max(1, ...STATUSES.map(s => d.statuses[s] ?? 0))
  const amax = Math.max(1, ...d.agencies.map(a => Number(a.reveals_30d) + Number(a.contact_requests)))
  const evLabel = (type: string) => type.startsWith('owner_answered:') ? `owner_answered · ${type.split(':')[1]}` : type
  return (
    <>
      <div className="pagehead"><div><h1>{t('admin.title')}</h1><p className="muted">{t('admin.hint')}</p></div></div>

      <section className="kpis">
        {Object.entries(d.totals).map(([k, v]) => (
          <div key={k} className="kpi"><div className="kpi-v">{num(v)}</div><div className="kpi-l">{t(('admin.t.' + k) as Key)}</div></div>
        ))}
      </section>

      <section className="panel">
        <h2>{t('admin.agencies')}</h2>
        <div className="tablewrap"><table className="admintable">
          <thead><tr><th>{t('admin.thAgency')}</th>{COLS.map(c => <th key={c}>{t(('admin.c.' + c) as Key)}</th>)}</tr></thead>
          <tbody>{d.agencies.map((a, i) => <tr key={i}><td><b>{a.name}</b></td>{COLS.map(c => <td key={c}>{num(Number(a[c]))}</td>)}</tr>)}</tbody>
        </table></div>
        <div className="hbars">
          {d.agencies.map((a, i) => (
            <div key={i} className="hbar">
              <span className="hbar-l">{a.name}</span>
              <span className="hbar-t">
                <span style={{ width: `${(Number(a.reveals_30d) / amax) * 100}%`, background: SCOL.reveals }} title={t('admin.c.reveals_30d')} />
                <span style={{ width: `${(Number(a.contact_requests) / amax) * 100}%`, background: SCOL.requests }} title={t('admin.c.contact_requests')} />
              </span>
              <span className="hbar-v">{a.reveals_30d} / {a.contact_requests}</span>
            </div>
          ))}
          <div className="legend"><span><i style={{ background: SCOL.reveals }} />{t('admin.c.reveals_30d')}</span>
            <span><i style={{ background: SCOL.requests }} />{t('admin.c.contact_requests')}</span></div>
        </div>
      </section>

      <div className="admin-grid">
        <section className="panel">
          <h2>{t('admin.funnel')}</h2>
          <div className="funnel">
            {FUNNEL.map(k => (
              <div key={k} className="frow">
                <span className="frow-l">{t(('admin.f.' + k) as Key)}</span>
                <span className="frow-t"><span style={{ width: `${((d.funnel[k] ?? 0) / fmax) * 100}%` }} className={'f-' + k} /></span>
                <span className="frow-v">{num(d.funnel[k] ?? 0)}</span>
              </div>
            ))}
          </div>
          <p className="muted small">{t('admin.funnelNote')}</p>
        </section>
        <section className="panel">
          <h2>{t('admin.statuses')}</h2>
          <div className="funnel">
            {STATUSES.map(s => (
              <div key={s} className="frow">
                <span className="frow-l">{t(('status.' + s) as Key)}</span>
                <span className="frow-t"><span style={{ width: `${((d.statuses[s] ?? 0) / smax) * 100}%` }} className={'st-' + s} /></span>
                <span className="frow-v">{num(d.statuses[s] ?? 0)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="panel">
        <h2>{t('admin.daily')}</h2>
        <svg className="daily" viewBox={`0 0 ${d.daily.length * 40} 150`} preserveAspectRatio="none" role="img">
          {d.daily.map((x, i) => {
            let y = 130
            return <g key={i}>
              {SERIES.map(k => {
                const h = ((x[k] ?? 0) / dmax) * 120; y -= h
                return h > 0 ? <rect key={k} x={i * 40 + 8} y={y} width={24} height={h} fill={SCOL[k]}><title>{`${t(('admin.d.' + k) as Key)}: ${x[k]}`}</title></rect> : null
              })}
              <text x={i * 40 + 20} y={146} textAnchor="middle" fontSize="10" fill="#6b7785">
                {new Date(x.day).toLocaleDateString(locale, { day: 'numeric', month: 'numeric' })}</text>
            </g>
          })}
        </svg>
        <div className="legend">{SERIES.map(k => <span key={k}><i style={{ background: SCOL[k] }} />{t(('admin.d.' + k) as Key)}</span>)}</div>
      </section>

      <section className="panel">
        <h2>{t('admin.events')}</h2>
        <ul className="feed">
          {d.events.map((e, i) => (
            <li key={i}><span className="muted small">{date(e.at)} {new Date(e.at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>
              <code>{evLabel(e.type)}</code><span>{e.agency ?? t('admin.platform')}</span></li>
          ))}
        </ul>
      </section>
    </>
  )
}
