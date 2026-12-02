import { useState } from 'react'
import { rpc, supabase } from '../supabase'
import { LangSwitch, useI18n } from '../i18n'

export default function Join({ onJoined }: { onJoined: () => void }) {
  const { t } = useI18n()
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
        <div className="langbar"><LangSwitch /></div>
        <h2>{t('join.title')}</h2>
        <p className="muted">{t('join.codes')} <b>PRIMES</b> {t('join.or')} <b>BETA</b>. {t('join.hint')}</p>
        <input placeholder={t('join.name')} value={name} onChange={e => setName(e.target.value)} required />
        <input placeholder={t('join.code')} value={code} onChange={e => setCode(e.target.value)} required />
        <button>{t('join.submit')}</button>
        <button type="button" className="link" onClick={() => supabase.auth.signOut()}>{t('common.signOut')}</button>
        {err && <p className="msg err">{err}</p>}
      </form>
    </div>
  )
}
