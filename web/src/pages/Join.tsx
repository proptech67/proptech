import { useState } from 'react'
import { rpc, supabase } from '../supabase'
import { useI18n } from '../i18n'
import { AuthShell } from './Login'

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
    <AuthShell>
      <form className="auth-form" onSubmit={submit}>
        <h1>{t('join.title')}</h1>
        <p className="muted">{t('join.codes')} <b>PRIMES</b>, <b>BETA</b> {t('join.or')} <b>GAMMA</b>. {t('join.hint')}</p>
        <input placeholder={t('join.name')} value={name} onChange={e => setName(e.target.value)} required />
        <input placeholder={t('join.code')} value={code} onChange={e => setCode(e.target.value)} required />
        <button className="primary big">{t('join.submit')}</button>
        <button type="button" className="link" onClick={() => supabase.auth.signOut()}>{t('common.signOut')}</button>
        {err && <p className="msg err">{err}</p>}
      </form>
    </AuthShell>
  )
}
