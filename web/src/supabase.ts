import { createClient } from '@supabase/supabase-js'
import { errorMessage, hasKey, t } from './i18n'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
)

export type Me = {
  user_id: string; full_name: string; role: string
  agency_id: string; agency_name: string; daily_reveal_limit: number
}

/** Вызов RPC с понятной ошибкой */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(errorMessage(error.message))
  return data as T
}

/** Localized message for a Supabase Auth error (by error code), else the raw message */
export function authErrorMessage(e: { message: string; code?: string }): string {
  const k = 'auth.' + (e.code ?? '')
  return hasKey(k) ? t(k) : e.message
}

export const DISTRICTS = ['Печерський', 'Шевченківський', 'Голосіївський', 'Оболонський',
  'Дарницький', 'Дніпровський', "Солом'янський", 'Подільський']
