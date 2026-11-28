import type { Api } from './api'
import { creerApiLocale } from './localApi'
import { creerApiSupabase } from './supabaseApi'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const cle = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Sans configuration Supabase, l'appli tourne en mode démo (données locales). */
export const api: Api = url && cle ? creerApiSupabase(url, cle) : creerApiLocale()
