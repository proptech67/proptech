import { useEffect, useState } from 'react'
import { rpc } from '../supabase'
import { useI18n } from '../i18n'

type N = { network_object_id: string; agency_name: string; district: string; street: string; rooms: number
  area_m2: number; floor: number | null; floors_total: number | null; price_usd: number; is_mine: boolean }

export default function Network() {
  const { t, usd, district, rooms, area } = useI18n()
  const [list, setList] = useState<N[]>([])
  const [sent, setSent] = useState<Set<string>>(new Set())
  const [err, setErr] = useState('')
  useEffect(() => { rpc<N[]>('network_feed').then(setList).catch(e => setErr(e.message)) }, [])

  async function req(id: string) {
    try { await rpc('request_cobroke', { p_network_object_id: id }); setSent(new Set(sent).add(id)) }
    catch (e) { setErr((e as Error).message) }
  }

  return (
    <div className="card">
      <h2>{t('network.title', { n: list.length })}</h2>
      <p className="muted">{t('network.hint')}</p>
      <table>
        <thead><tr><th>{t('network.thAgency')}</th><th>{t('network.thObject')}</th><th>{t('network.thPrice')}</th><th></th></tr></thead>
        <tbody>
          {list.map(n => (
            <tr key={n.network_object_id}>
              <td>{n.agency_name}{n.is_mine && <span className="tag">{t('network.mine')}</span>}</td>
              <td>{n.street} · {rooms(n.rooms)} · {area(n.area_m2)} · {n.floor ?? '?'}/{n.floors_total ?? '?'}<div className="muted small">{district(n.district)}</div></td>
              <td>{usd(n.price_usd)}</td>
              <td>{!n.is_mine && (sent.has(n.network_object_id) ? t('network.sent')
                : <button className="small" onClick={() => req(n.network_object_id)}>{t('network.request')}</button>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {err && <p className="msg err">{err}</p>}
    </div>
  )
}
