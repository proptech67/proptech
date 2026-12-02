import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { rpc, usd } from '../supabase'

type Sel = { agency: string; agent: string; expires_at: string; items: { district: string; street: string
  house: string | null; rooms: number; area_m2: number; floor: number | null; floors_total: number | null; price_usd: number }[] }

export default function Selection() {
  const { token } = useParams()
  const [s, setS] = useState<Sel | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { rpc<Sel>('get_selection', { p_token: token }).then(setS).catch(e => setErr(e.message)) }, [token])

  if (err) return <div className="center"><p className="msg err">{err}</p></div>
  if (!s) return <div className="center">Загрузка…</div>
  return (
    <div className="page narrowpage">
      <h1>Подборка для вас</h1>
      <p className="muted">Агент: <b>{s.agent}</b>, {s.agency} · действует до {new Date(s.expires_at).toLocaleDateString('uk-UA')}</p>
      {s.items.map((i, k) => (
        <div className="card" key={k}>
          <h3>{i.rooms}-кімнатна, {i.area_m2} м² — {usd(i.price_usd)}</h3>
          <p>{i.street}{i.house ? `, ${i.house}` : ''} · {i.district} · поверх {i.floor ?? '?'}/{i.floors_total ?? '?'}</p>
        </div>
      ))}
      <p className="muted small watermark">Подборка подготовлена {s.agent} ({s.agency}). Для просмотра свяжитесь со своим агентом.</p>
    </div>
  )
}
