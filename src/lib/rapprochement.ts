import type { Beneficiaire, Donnees, Remboursement, Soin } from '../types'
import { CATEGORIES } from '../types'
import { joursEntre } from './calculs'

/** Une ligne lue sur un relevé (format renvoyé par la fonction « analyser-releve »). */
export interface LigneReleve {
  date_soin: string | null
  beneficiaire: string | null
  acte: string
  praticien: string | null
  montant_paye: number | null
  base_remboursement: number | null
  montant_rembourse: number | null
  date_paiement: string | null
  paye_a: 'assure' | 'professionnel' | null
}

export interface ResultatAnalyse {
  organisme_detecte: string | null
  lignes: LigneReleve[]
  remarques: string
}

export type TypeProposition = 'maj' | 'ajout_ligne' | 'deja' | 'nouveau'

export interface Proposition {
  ligne: LigneReleve
  type: TypeProposition
  soin?: Soin
  remboursement?: Remboursement
  beneficiaireId: string | null
  /** Plusieurs soins correspondaient aussi bien : à vérifier. */
  ambigu: boolean
}

export interface Rapprochement {
  propositions: Proposition[]
  /** Remboursements attendus de cet organisme, sur la période du relevé, absents du relevé. */
  absents: { soin: Soin; remboursement: Remboursement }[]
}

const TOLERANCE_JOURS = 3
const TOLERANCE_EUROS = 0.05

export const normaliser = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim()

const proche = (a: number | null | undefined, b: number | null | undefined) =>
  a !== null && a !== undefined && b !== null && b !== undefined && Math.abs(a - b) <= TOLERANCE_EUROS

export function trouverBeneficiaire(nom: string | null, beneficiaires: Beneficiaire[]): string | null {
  if (!nom) return null
  const n = normaliser(nom)
  const mots = new Set(n.split(/\s+/))
  const exact = beneficiaires.filter((b) => mots.has(normaliser(b.prenom)))
  if (exact.length === 1) return exact[0].id
  const partiel = beneficiaires.filter((b) => {
    const p = normaliser(b.prenom)
    return p.length >= 3 && (n.includes(p) || p.includes(n))
  })
  return partiel.length === 1 ? partiel[0].id : null
}

const MOTS_CLES: [RegExp, (typeof CATEGORIES)[number]][] = [
  [/pharma|medicament|vignette/, 'Pharmacie'],
  [/dentai|dent|prothese dent|detartr|orthodont/, 'Dentaire'],
  [/optique|lunette|verre|monture|lentille/, 'Optique'],
  [/audio|auditi|prothese audit/, 'Audition'],
  [/labo|analyse|biolog|prelevement/, 'Analyses / laboratoire'],
  [/radio|imagerie|echograph|scanner|irm|mammo/, 'Radiologie / imagerie'],
  [/kine|reeducation|massage/, 'Kinésithérapie'],
  [/hospital|clinique|sejour|forfait journalier|chambre/, 'Hospitalisation'],
  [/infirm|orthophon|orthopt|podolog|pedicur/, 'Paramédical'],
  [/osteo|chiropr|acupunct|homeopat|naturopat|sophrolog/, 'Médecine douce'],
  [/specialiste|pediatr|gyneco|dermato|ophtalmo|cardio|psychiatr|orl|rhumato|gastro/, 'Consultation spécialiste'],
  [/consultation|generaliste|medecin traitant|visite|teleconsult/, 'Consultation généraliste'],
]

export function devinerCategorie(acte: string): string {
  const a = normaliser(acte)
  return MOTS_CLES.find(([re]) => re.test(a))?.[1] ?? 'Autre'
}

/**
 * Associe chaque ligne du relevé à un soin existant (même personne, date proche, montants cohérents)
 * et en déduit l'action à proposer. Chaque soin n'est associé qu'à une seule ligne.
 */
export function rapprocher(analyse: ResultatAnalyse, organismeId: string, d: Donnees): Rapprochement {
  const candidatsParLigne = analyse.lignes.map((ligne, index) => {
    const beneficiaireId = trouverBeneficiaire(ligne.beneficiaire, d.beneficiaires)
    const candidats = d.soins
      .filter((s) => !beneficiaireId || s.beneficiaire_id === beneficiaireId)
      .map((soin) => {
        const remb = d.remboursements.find((r) => r.soin_id === soin.id && r.organisme_id === organismeId)
        let score = 0
        if (ligne.date_soin) {
          const ecart = Math.abs(joursEntre(soin.date_soin, new Date(ligne.date_soin + 'T00:00:00')))
          if (ecart > TOLERANCE_JOURS) return null
          score += ecart === 0 ? 3 : 1
        }
        if (proche(ligne.montant_paye, soin.montant_paye)) score += 3
        if (remb && proche(ligne.montant_rembourse, remb.montant_attendu)) score += 3
        if (remb && remb.montant_recu !== null && proche(ligne.montant_rembourse, remb.montant_recu)) score += 2
        if (remb) score += 1
        if (beneficiaireId) score += 1
        if (devinerCategorie(ligne.acte) === soin.categorie) score += 1
        // Il faut au moins une date proche ET un indice de montant, ou deux indices de montant.
        return score >= 5 ? { soin, remb, score } : null
      })
      .filter((c): c is { soin: Soin; remb: Remboursement | undefined; score: number } => c !== null)
      .sort((a, b) => b.score - a.score)
    return { ligne, index, beneficiaireId, candidats }
  })

  // Attribution gloutonne : les correspondances les plus sûres d'abord.
  const ordre = [...candidatsParLigne].sort((a, b) => (b.candidats[0]?.score ?? 0) - (a.candidats[0]?.score ?? 0))
  const soinsPris = new Set<string>()
  const propositions: Proposition[] = new Array(analyse.lignes.length)

  for (const { ligne, index, beneficiaireId, candidats } of ordre) {
    const libres = candidats.filter((c) => !soinsPris.has(c.soin.id))
    const choix = libres[0]
    if (!choix) {
      propositions[index] = { ligne, type: 'nouveau', beneficiaireId, ambigu: false }
      continue
    }
    soinsPris.add(choix.soin.id)
    const ambigu = libres.length > 1 && libres[1].score === choix.score
    const r = choix.remb
    let type: TypeProposition
    if (!r) type = 'ajout_ligne'
    else if (r.montant_recu !== null && proche(r.montant_recu, ligne.montant_rembourse ?? 0)) type = 'deja'
    else if (r.tiers_payant && ligne.paye_a === 'professionnel' && proche(r.montant_attendu, ligne.montant_rembourse)) type = 'deja'
    else type = 'maj'
    propositions[index] = {
      ligne, type, soin: choix.soin, remboursement: r,
      beneficiaireId: beneficiaireId ?? choix.soin.beneficiaire_id, ambigu,
    }
  }

  // Attendus absents du relevé, sur la période couverte par ses lignes.
  const dates = analyse.lignes.map((l) => l.date_soin).filter((x): x is string => !!x).sort()
  const absents: Rapprochement['absents'] = []
  if (dates.length > 0) {
    const debut = dates[0]
    const fin = dates[dates.length - 1]
    for (const r of d.remboursements) {
      if (r.organisme_id !== organismeId || r.tiers_payant || r.montant_recu !== null) continue
      const soin = d.soins.find((s) => s.id === r.soin_id)
      if (!soin || soinsPris.has(soin.id) || soin.date_soin < debut || soin.date_soin > fin) continue
      absents.push({ soin, remboursement: r })
    }
  }

  return { propositions, absents }
}
