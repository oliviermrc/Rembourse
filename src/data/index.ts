import type { Api } from './api'
import { creerApiLocale } from './localApi'
import { creerApiSupabase } from './supabaseApi'

/**
 * Ramène l'adresse saisie à la racine du projet (https://<ref>.supabase.co) :
 * tolère un chemin en trop (/rest/v1/…), une barre finale, des espaces,
 * ou le lien du tableau de bord (supabase.com/dashboard/project/<ref>).
 */
export function normaliserUrlSupabase(brute: string): string {
  const texte = brute.trim()
  const tableauDeBord = texte.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i)
  if (tableauDeBord) return `https://${tableauDeBord[1]}.supabase.co`
  try {
    return new URL(texte.includes('://') ? texte : `https://${texte}`).origin
  } catch {
    return texte.replace(/\/+$/, '')
  }
}

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const cle = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()

/** Sans configuration Supabase, l'appli tourne en mode démo (données locales). */
export const api: Api = url && cle ? creerApiSupabase(normaliserUrlSupabase(url), cle) : creerApiLocale()
