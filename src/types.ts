export type TypeOrganisme = 'obligatoire' | 'complementaire'

export interface Foyer {
  id: string
  nom: string
  code_invitation: string
}

export interface MembreFoyer {
  foyer_id: string
  user_id: string
  email: string | null
}

export interface Organisme {
  id: string
  foyer_id: string
  nom: string
  type: TypeOrganisme
  /** Délai (en jours) au-delà duquel un remboursement attendu est considéré en retard. */
  delai_jours: number
  telephone: string | null
  notes: string | null
}

export interface Beneficiaire {
  id: string
  foyer_id: string
  prenom: string
  nom: string | null
  date_naissance: string | null
  couleur: string
  notes: string | null
}

/** Rattachement d'un bénéficiaire à un organisme (caisse ou mutuelle). */
export interface Couverture {
  id: string
  foyer_id: string
  beneficiaire_id: string
  organisme_id: string
  /** 1 = régime obligatoire / premier payeur, 2 = mutuelle, 3 = surcomplémentaire… */
  ordre: number
  numero_adherent: string | null
}

export interface Soin {
  id: string
  foyer_id: string
  beneficiaire_id: string
  date_soin: string
  categorie: string
  praticien: string | null
  montant_paye: number
  notes: string | null
  /** Soldé à la main : plus aucun remboursement à attendre, même s'il reste un reste à charge. */
  solde?: boolean
}

export interface Remboursement {
  id: string
  foyer_id: string
  soin_id: string
  organisme_id: string
  montant_attendu: number
  /** null tant que rien n'a été reçu. */
  montant_recu: number | null
  date_reception: string | null
  /** Payé directement au professionnel de santé : rien à attendre. */
  tiers_payant: boolean
}

export interface Donnees {
  organismes: Organisme[]
  beneficiaires: Beneficiaire[]
  couvertures: Couverture[]
  soins: Soin[]
  remboursements: Remboursement[]
  membres: MembreFoyer[]
}

export type Table = 'organismes' | 'beneficiaires' | 'couvertures' | 'soins' | 'remboursements'

export type LigneTable = {
  organismes: Organisme
  beneficiaires: Beneficiaire
  couvertures: Couverture
  soins: Soin
  remboursements: Remboursement
}

export const CATEGORIES = [
  'Consultation généraliste',
  'Consultation spécialiste',
  'Pharmacie',
  'Dentaire',
  'Optique',
  'Audition',
  'Analyses / laboratoire',
  'Radiologie / imagerie',
  'Kinésithérapie',
  'Hospitalisation',
  'Paramédical',
  'Médecine douce',
  'Autre',
] as const

export const COULEURS = ['#0f766e', '#2563eb', '#db2777', '#ea580c', '#7c3aed', '#16a34a', '#ca8a04', '#0891b2']
