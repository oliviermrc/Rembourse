const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const dateCourte = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const mois = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })

export const formatEuros = (n: number) => euros.format(n)

export const formatDate = (iso: string | null) => (iso ? dateCourte.format(new Date(iso + 'T00:00:00')) : '—')

export const formatMois = (iso: string) => {
  const s = mois.format(new Date(iso.slice(0, 7) + '-01T00:00:00'))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function aujourdhuiIso(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Lit un montant saisi au clavier (accepte la virgule). Renvoie null si vide ou invalide. */
export function lireMontant(saisie: string): number | null {
  const t = saisie.replace(/\s/g, '').replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

export const montantVersSaisie = (n: number | null) => (n === null ? '' : String(n).replace('.', ','))

export function nouvelId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}
