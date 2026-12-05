import type { Donnees, Organisme, Remboursement, Soin } from '../types'

export type Statut = 'attente' | 'retard' | 'recu' | 'partiel' | 'tiers_payant' | 'solde'

export const LIBELLE_STATUT: Record<Statut, string> = {
  attente: 'En attente',
  retard: 'En retard',
  recu: 'Reçu',
  partiel: 'Reçu partiel',
  tiers_payant: 'Tiers payant',
  solde: 'Soldé',
}

const EPSILON = 0.005

/** Règle anti-doublon : deux dépenses du même jour et du même montant sont la même dépense. */
export function memeDepense(
  a: { date: string | null; montant: number | null },
  b: { date: string | null; montant: number | null },
): boolean {
  return (
    !!a.date && a.date === b.date &&
    a.montant !== null && b.montant !== null && a.montant > 0 &&
    Math.abs(a.montant - b.montant) <= 0.005
  )
}

/** Soins en double (même date, même montant payé) : renvoie leurs identifiants. */
export function soinsEnDouble(soins: Soin[]): Set<string> {
  const groupes = new Map<string, string[]>()
  for (const s of soins) {
    if (s.montant_paye <= 0) continue
    const cle = `${s.date_soin}|${s.montant_paye.toFixed(2)}`
    groupes.set(cle, [...(groupes.get(cle) ?? []), s.id])
  }
  return new Set([...groupes.values()].filter((g) => g.length > 1).flat())
}

export function arrondi(n: number): number {
  return Math.round(n * 100) / 100
}

export function joursEntre(debut: string, fin: Date): number {
  const d = new Date(debut + 'T00:00:00')
  const f = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate())
  return Math.round((f.getTime() - d.getTime()) / 86_400_000)
}

export function statutRemboursement(
  r: Remboursement,
  soin: Pick<Soin, 'date_soin'>,
  organisme: Pick<Organisme, 'delai_jours'> | undefined,
  aujourdhui: Date = new Date(),
): Statut {
  if (r.tiers_payant) return 'tiers_payant'
  if (r.montant_recu === null) {
    const delai = organisme?.delai_jours ?? 30
    return joursEntre(soin.date_soin, aujourdhui) > delai ? 'retard' : 'attente'
  }
  return r.montant_recu + EPSILON < r.montant_attendu ? 'partiel' : 'recu'
}

export function estEnAttente(s: Statut): boolean {
  return s === 'attente' || s === 'retard'
}

/** Montant encore attendu sur une ligne (0 si déjà reçue ou en tiers payant). */
export function resteARecevoir(r: Remboursement): number {
  if (r.tiers_payant || r.montant_recu !== null) return 0
  return Math.max(0, r.montant_attendu)
}

/**
 * Montant effectivement remboursé par une ligne : le montant reçu, ou la part prise en charge
 * en tiers payant (versée directement au praticien). Une ligne encore attendue compte pour 0.
 */
export function montantRembourse(r: Remboursement): number {
  if (r.tiers_payant) return r.montant_attendu
  return r.montant_recu ?? 0
}

export interface BilanSoin {
  soin: Soin
  lignes: { r: Remboursement; statut: Statut }[]
  aRecevoir: number
  rembourse: number
  resteACharge: number
  statut: Statut | 'aucun'
}

export function bilanSoin(soin: Soin, donnees: Donnees, aujourdhui = new Date()): BilanSoin {
  const lignes = donnees.remboursements
    .filter((r) => r.soin_id === soin.id)
    .map((r) => ({
      r,
      statut: statutRemboursement(r, soin, donnees.organismes.find((o) => o.id === r.organisme_id), aujourdhui),
    }))
  const rembourse = arrondi(lignes.reduce((t, l) => t + montantRembourse(l.r), 0))
  // Reste à charge = montant payé − montants remboursés par les organismes.
  const resteACharge = arrondi(soin.montant_paye - rembourse)
  // Un reste à charge positif est une somme qui reste à percevoir : à recevoir = reste à charge
  // (au moins les montants encore attendus des organismes).
  // Soin soldé à la main : plus rien à percevoir, quel que soit le reste à charge.
  if (soin.solde) return { soin, lignes, aRecevoir: 0, rembourse, resteACharge, statut: 'solde' }
  const attenduLignes = arrondi(lignes.reduce((t, l) => t + resteARecevoir(l.r), 0))
  const aRecevoir = arrondi(Math.max(attenduLignes, resteACharge, 0))
  let statut = statutGlobal(lignes.map((l) => l.statut))
  if (aRecevoir > EPSILON && !estEnAttente(statut as Statut)) {
    // Plus rien d'attendu sur les lignes mais il reste de l'argent à percevoir : en attente,
    // ou en retard au-delà du délai le plus long des organismes du soin (30 jours par défaut).
    const delais = lignes.map((l) => donnees.organismes.find((o) => o.id === l.r.organisme_id)?.delai_jours ?? 30)
    const delai = delais.length > 0 ? Math.max(...delais) : 30
    statut = joursEntre(soin.date_soin, aujourdhui) > delai ? 'retard' : 'attente'
  }
  return { soin, lignes, aRecevoir, rembourse, resteACharge, statut }
}

/** Le statut le plus « urgent » des lignes d'un soin. */
export function statutGlobal(statuts: Statut[]): Statut | 'aucun' {
  if (statuts.length === 0) return 'aucun'
  for (const s of ['retard', 'attente', 'partiel', 'recu'] as Statut[]) {
    if (statuts.includes(s)) return s
  }
  return 'tiers_payant'
}

export interface Synthese {
  aRecevoir: number
  nbEnRetard: number
  montantEnRetard: number
  depenses: number
  rembourse: number
  resteACharge: number
  parOrganisme: { organisme: Organisme; aRecevoir: number; enRetard: number; recu: number }[]
  parBeneficiaire: { beneficiaireId: string; depenses: number; aRecevoir: number; resteACharge: number }[]
}

/** Synthèse pour le tableau de bord. `annee` limite dépenses/reste à charge à une année ; l'attendu porte sur tout. */
export function synthese(donnees: Donnees, annee: number | null, aujourdhui = new Date()): Synthese {
  const bilans = donnees.soins.map((s) => bilanSoin(s, donnees, aujourdhui))
  const dansAnnee = (s: Soin) => annee === null || s.date_soin.startsWith(String(annee))

  const parOrg = new Map<string, { aRecevoir: number; enRetard: number; recu: number }>()
  const parBen = new Map<string, { depenses: number; aRecevoir: number; resteACharge: number }>()
  let aRecevoir = 0
  let nbEnRetard = 0
  let montantEnRetard = 0
  let depenses = 0
  let rembourse = 0
  let resteACharge = 0

  for (const b of bilans) {
    const ben = parBen.get(b.soin.beneficiaire_id) ?? { depenses: 0, aRecevoir: 0, resteACharge: 0 }
    ben.aRecevoir += b.aRecevoir
    // Reste à recevoir et retards comptés par soin : tout reste à charge positif est à percevoir.
    aRecevoir += b.aRecevoir
    if (b.statut === 'retard') {
      nbEnRetard += 1
      montantEnRetard += b.aRecevoir
    }
    if (dansAnnee(b.soin)) {
      depenses += b.soin.montant_paye
      rembourse += b.rembourse
      resteACharge += b.resteACharge
      ben.depenses += b.soin.montant_paye
      ben.resteACharge += b.resteACharge
    }
    parBen.set(b.soin.beneficiaire_id, ben)

    for (const l of b.lignes) {
      const o = parOrg.get(l.r.organisme_id) ?? { aRecevoir: 0, enRetard: 0, recu: 0 }
      const reste = b.soin.solde ? 0 : resteARecevoir(l.r)
      o.aRecevoir += reste
      if (l.statut === 'retard' && !b.soin.solde) o.enRetard += reste
      if (dansAnnee(b.soin)) o.recu += l.r.montant_recu ?? 0
      parOrg.set(l.r.organisme_id, o)
    }
  }

  return {
    aRecevoir: arrondi(aRecevoir),
    nbEnRetard,
    montantEnRetard: arrondi(montantEnRetard),
    depenses: arrondi(depenses),
    rembourse: arrondi(rembourse),
    resteACharge: arrondi(resteACharge),
    parOrganisme: donnees.organismes.map((organisme) => {
      const o = parOrg.get(organisme.id) ?? { aRecevoir: 0, enRetard: 0, recu: 0 }
      return { organisme, aRecevoir: arrondi(o.aRecevoir), enRetard: arrondi(o.enRetard), recu: arrondi(o.recu) }
    }),
    parBeneficiaire: donnees.beneficiaires.map((b) => {
      const v = parBen.get(b.id) ?? { depenses: 0, aRecevoir: 0, resteACharge: 0 }
      return {
        beneficiaireId: b.id,
        depenses: arrondi(v.depenses),
        aRecevoir: arrondi(v.aRecevoir),
        resteACharge: arrondi(v.resteACharge),
      }
    }),
  }
}
