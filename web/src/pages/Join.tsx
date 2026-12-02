import { useState } from 'react'
import { rpc, supabase } from '../supabase'

export default function Join({ onJoined }: { onJoined: () => void }) {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    try { await rpc('join_agency', { p_code: code, p_full_name: name }); onJoined() }
    catch (e) { setErr((e as Error).message) }
  }
  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h2>Присоединиться к агентству</h2>
        <p className="muted">Демо-коды: <b>PRIMES</b> или <b>BETA</b>. Зайдите под двумя аккаунтами в разные агентства — и проверьте, что они не видят друг друга.</p>
        <input placeholder="Ваше имя" value={name} onChange={e => setName(e.target.value)} required />
        <input placeholder="Код агентства" value={code} onChange={e => setCode(e.target.value)} required />
        <button>Присоединиться</button>
        <button type="button" className="link" onClick={() => supabase.auth.signOut()}>Выйти</button>
        {err && <p className="msg err">{err}</p>}
      </form>
    </div>
  )
}
