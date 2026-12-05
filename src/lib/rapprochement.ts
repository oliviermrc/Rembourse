import type { Beneficiaire, Donnees, Organisme, Remboursement, Soin } from '../types'
import { CATEGORIES } from '../types'
import { joursEntre, memeDepense } from './calculs'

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
  /** Organisme payeur de cette ligne, tel que reconnu sur le relevé (nom de la liste fournie). */
  organisme: string | null
}

export interface ResultatAnalyse {
  lignes: LigneReleve[]
  remarques: string
}

/**
 * 'retenue' : franchise ou participation forfaitaire (montant négatif), affichée mais jamais enregistrée.
 * 'doublon' : même dépense (même date, même montant) déjà présente plus haut dans le relevé, ignorée.
 */
export type TypeProposition = 'maj' | 'ajout_ligne' | 'deja' | 'nouveau' | 'retenue' | 'doublon'

/** Une ligne de montant négatif est une retenue (franchise, participation forfaitaire), pas un soin. */
export const estRetenue = (l: LigneReleve) => (l.montant_rembourse ?? 0) < 0 || (l.montant_paye ?? 0) < 0

export interface Proposition {
  ligne: LigneReleve
  type: TypeProposition
  soin?: Soin
  remboursement?: Remboursement
  beneficiaireId: string | null
  /** Organisme payeur reconnu ; null s'il faut le préciser à la main. */
  organismeId: string | null
  /** Plusieurs soins correspondaient aussi bien : à vérifier. */
  ambigu: boolean
}

export interface Rapprochement {
  propositions: Proposition[]
  /** Remboursements attendus de cet organisme, sur la période du relevé, absents du relevé. */
  absents: { soin: Soin; remboursement: Remboursement }[]
  /** Organismes reconnus sur le relevé. */
  organismesDetectes: string[]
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

export function trouverOrganisme(nom: string | null, organismes: Organisme[]): string | null {
  if (!nom) return null
  const n = normaliser(nom)
  const exact = organismes.filter((o) => normaliser(o.nom) === n)
  if (exact.length === 1) return exact[0].id
  const partiel = organismes.filter((o) => {
    const on = normaliser(o.nom)
    return on.includes(n) || n.includes(on)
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
 * et en déduit l'action à proposer. Chaque soin n'est associé qu'à une ligne par organisme.
 */
/**
 * Parmi les remboursements d'un organisme pour un soin (il peut y en avoir plusieurs : versements
 * en plusieurs fois), celui qui correspond à la ligne du relevé :
 * d'abord un versement déjà reçu du même montant, puis un tiers payant du même montant,
 * puis un remboursement encore attendu. Aucun : la ligne est un nouveau versement.
 */
export function choisirRemboursement(rembs: Remboursement[], ligne: LigneReleve): Remboursement | undefined {
  const m = ligne.montant_rembourse
  return (
    rembs.find((r) => r.montant_recu !== null && proche(r.montant_recu, m)) ??
    rembs.find((r) => r.tiers_payant && proche(r.montant_attendu, m)) ??
    rembs.find((r) => r.montant_recu === null && !r.tiers_payant && proche(r.montant_attendu, m)) ??
    rembs.find((r) => r.montant_recu === null && !r.tiers_payant)
  )
}

export function rapprocher(
  analyse: ResultatAnalyse,
  d: Donnees,
  /** Organisme choisi à la main pour les lignes où il n'a pas été reconnu (clé : index de la ligne). */
  organismesChoisis: Record<number, string> = {},
): Rapprochement {
  const rembsDe = (soinId: string, organismeId: string | null) =>
    d.remboursements.filter((r) => r.soin_id === soinId && r.organisme_id === organismeId)
  const candidatsParLigne = analyse.lignes.map((ligne, index) => {
    const beneficiaireId = trouverBeneficiaire(ligne.beneficiaire, d.beneficiaires)
    const organismeId = organismesChoisis[index] ?? trouverOrganisme(ligne.organisme, d.organismes)
    const candidats = (organismeId ? d.soins : [])
      .filter((s) => !beneficiaireId || s.beneficiaire_id === beneficiaireId)
      .map((soin) => {
        const rembs = rembsDe(soin.id, organismeId)
        const remb = choisirRemboursement(rembs, ligne)
        let score = 0
        if (ligne.date_soin) {
          const ecart = Math.abs(joursEntre(soin.date_soin, new Date(ligne.date_soin + 'T00:00:00')))
          if (ecart > TOLERANCE_JOURS) return null
          score += ecart === 0 ? 3 : 1
        }
        if (proche(ligne.montant_paye, soin.montant_paye)) score += 3
        if (remb && proche(ligne.montant_rembourse, remb.montant_attendu)) score += 3
        if (remb && remb.montant_recu !== null && proche(ligne.montant_rembourse, remb.montant_recu)) score += 2
        if (rembs.length > 0) score += 1
        if (beneficiaireId) score += 1
        if (devinerCategorie(ligne.acte) === soin.categorie) score += 1
        // Il faut au moins une date proche ET un indice de montant, ou deux indices de montant.
        return score >= 5 ? { soin, score } : null
      })
      .filter((c): c is { soin: Soin; score: number } => c !== null)
      .sort((a, b) => b.score - a.score)
    return { ligne, index, beneficiaireId, organismeId, candidats }
  })

  // Attribution gloutonne : les correspondances les plus sûres d'abord.
  const ordre = [...candidatsParLigne].sort((a, b) => (b.candidats[0]?.score ?? 0) - (a.candidats[0]?.score ?? 0))
  // Un soin peut apparaître une fois par organisme et par montant versé : part Sécu et part mutuelle,
  // ou plusieurs versements d'un même organisme (montants différents) sur le même relevé.
  const soinsPris = new Set<string>()
  const cleVersement = (soinId: string, organismeId: string | null, l: LigneReleve) =>
    `${soinId}|${organismeId}|${(l.montant_rembourse ?? 0).toFixed(2)}`
  // Un remboursement attendu n'est soldé que par une seule ligne ; les suivantes deviennent de nouveaux versements.
  const rembsPris = new Set<string>()
  const propositions: Proposition[] = new Array(analyse.lignes.length)

  for (const { ligne, index, beneficiaireId, organismeId, candidats } of ordre) {
    if (estRetenue(ligne)) {
      propositions[index] = { ligne, type: 'retenue', beneficiaireId, organismeId, ambigu: false }
      continue
    }
    const depense = { date: ligne.date_soin, montant: ligne.montant_paye }
    const libres = candidats.filter((c) => !soinsPris.has(cleVersement(c.soin.id, organismeId, ligne)))
    let choix: { soin: Soin; score: number } | undefined = libres[0]
    let ambigu = !!choix && libres.length > 1 && libres[1].score === choix.score

    // Règle anti-doublon : un soin existant du même jour et du même montant est la même dépense,
    // même si la personne lue sur le relevé diffère (alors « À vérifier »).
    if (!choix && organismeId) {
      const existant = d.soins.find((s) => memeDepense(depense, { date: s.date_soin, montant: s.montant_paye }))
      if (existant) {
        if (soinsPris.has(cleVersement(existant.id, organismeId, ligne))) {
          propositions[index] = { ligne, type: 'doublon', soin: existant, beneficiaireId, organismeId, ambigu: false }
          continue
        }
        choix = { soin: existant, score: 0 }
        ambigu = !!beneficiaireId && beneficiaireId !== existant.beneficiaire_id
      }
    }

    if (!choix) {
      // Même dépense, même organisme, déjà proposée en création plus haut (captures qui se recouvrent).
      const dejaVue = propositions.some(
        (p) => p && p.type === 'nouveau' && p.organismeId === organismeId &&
          memeDepense(depense, { date: p.ligne.date_soin, montant: p.ligne.montant_paye }) &&
          // Montant versé différent : second versement du même organisme, pas un doublon.
          Math.abs((p.ligne.montant_rembourse ?? 0) - (ligne.montant_rembourse ?? 0)) <= TOLERANCE_EUROS,
      )
      propositions[index] = { ligne, type: dejaVue ? 'doublon' : 'nouveau', beneficiaireId, organismeId, ambigu: false }
      continue
    }
    soinsPris.add(cleVersement(choix.soin.id, organismeId, ligne))
    const r = choisirRemboursement(rembsDe(choix.soin.id, organismeId).filter((x) => !rembsPris.has(x.id)), ligne)
    if (r) rembsPris.add(r.id)
    let type: TypeProposition
    if (!r) type = 'ajout_ligne'
    else if (r.montant_recu !== null && proche(r.montant_recu, ligne.montant_rembourse ?? 0)) type = 'deja'
    else if (r.tiers_payant && ligne.paye_a === 'professionnel' && proche(r.montant_attendu, ligne.montant_rembourse)) type = 'deja'
    else type = 'maj'
    propositions[index] = {
      ligne, type, soin: choix.soin, remboursement: r,
      beneficiaireId: beneficiaireId ?? choix.soin.beneficiaire_id, organismeId, ambigu,
    }
  }

  // Pour chaque organisme du relevé : remboursements attendus sur sa période, absents du relevé.
  const absents: Rapprochement['absents'] = []
  const parOrganisme = new Map<string, string[]>()
  for (const p of propositions) {
    if (!p.organismeId) continue
    const dates = parOrganisme.get(p.organismeId) ?? []
    if (p.ligne.date_soin) dates.push(p.ligne.date_soin)
    parOrganisme.set(p.organismeId, dates)
  }
  const soinsVus = new Set(propositions.filter((p) => p.soin).map((p) => `${p.soin!.id}|${p.organismeId}`))
  for (const [orgId, dates] of parOrganisme) {
    if (dates.length === 0) continue
    dates.sort()
    const debut = dates[0]
    const fin = dates[dates.length - 1]
    for (const r of d.remboursements) {
      if (r.organisme_id !== orgId || r.tiers_payant || r.montant_recu !== null) continue
      const soin = d.soins.find((s) => s.id === r.soin_id)
      if (!soin || soinsVus.has(`${soin.id}|${orgId}`) || soin.date_soin < debut || soin.date_soin > fin) continue
      absents.push({ soin, remboursement: r })
    }
  }

  const organismesDetectes = [...parOrganisme.keys()]
    .map((id) => d.organismes.find((o) => o.id === id)?.nom)
    .filter((n): n is string => !!n)

  return { propositions, absents, organismesDetectes }
}
