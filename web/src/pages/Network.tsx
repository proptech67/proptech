import { useEffect, useMemo, useState } from 'react'
import { rpc } from '../supabase'
import { useI18n } from '../i18n'
import { ListingCard, FilterBar, applyFilters, emptyFilters } from '../ui'

type N = { network_object_id: string; agency_name: string; district: string; street: string; rooms: number
  area_m2: number; floor: number | null; floors_total: number | null; price_usd: number; is_mine: boolean; photos: string[] | null }

export default function Network() {
  const { t, district } = useI18n()
  const [list, setList] = useState<N[]>([])
  const [sent, setSent] = useState<Set<string>>(new Set())
  const [err, setErr] = useState('')
  const [flt, setFlt] = useState(emptyFilters)
  useEffect(() => { rpc<N[]>('network_feed').then(setList).catch(e => setErr(e.message)) }, [])

  const shown = useMemo(() => applyFilters(list, flt, n => ({ district: n.district, rooms: n.rooms, price: n.price_usd,
    text: `${n.street} ${n.district} ${district(n.district)} ${n.agency_name}` })), [list, flt, district])

  async function req(id: string) {
    try { await rpc('request_cobroke', { p_network_object_id: id }); setSent(new Set(sent).add(id)) }
    catch (e) { setErr((e as Error).message) }
  }

  return (
    <>
      <div className="pagehead">
        <div>
          <h1>{t('network.title', { n: list.length })}</h1>
          <p className="muted">{t('network.hint')}</p>
        </div>
      </div>
      {err && <p className="msg err">{err}</p>}
      <FilterBar f={flt} set={setFlt} count={shown.length} />
      <div className="cards">
        {shown.map(n => (
          <ListingCard key={n.network_object_id}
            d={{ photos: n.photos, price: n.price_usd, rooms: n.rooms, area: n.area_m2, floor: n.floor, floorsTotal: n.floors_total,
              district: n.district, street: n.street,
              badges: [{ text: t('badge.exclusive'), kind: 'excl' }, ...(n.is_mine ? [{ text: t('badge.mine'), kind: 'mine' as const }] : [])] }}
            footer={<>
              <span className="agency">{n.agency_name}</span>
              {!n.is_mine && (sent.has(n.network_object_id)
                ? <span className="pill ok">{t('network.sent')}</span>
                : <button className="primary small" onClick={() => req(n.network_object_id)}>{t('network.request')}</button>)}
            </>} />
        ))}
      </div>
    </>
  )
}
