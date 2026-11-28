import type { Donnees, Foyer, LigneTable, Remboursement, Soin, Table } from '../types'
import type { ResultatAnalyse } from '../lib/rapprochement'

/** Une capture d'écran ou un PDF de relevé, prêt à être envoyé pour analyse. */
export interface ImageReleve {
  media_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'
  /** Contenu encodé en base64, sans préfixe data: */
  data: string
}

export interface Utilisateur {
  id: string
  email: string | null
}

/** Accès aux données : implémenté par Supabase (en ligne) ou par le navigateur (mode démo). */
export interface Api {
  mode: 'supabase' | 'demo'

  utilisateurCourant(): Promise<Utilisateur | null>
  surChangementSession(cb: (u: Utilisateur | null) => void): () => void
  connexion(email: string, motDePasse: string): Promise<void>
  /** Renvoie true si une confirmation par e-mail est nécessaire avant la connexion. */
  inscription(email: string, motDePasse: string): Promise<boolean>
  motDePasseOublie(email: string): Promise<void>
  deconnexion(): Promise<void>

  mesFoyers(): Promise<Foyer[]>
  creerFoyer(nom: string): Promise<string>
  rejoindreFoyer(code: string): Promise<string>
  renommerFoyer(foyerId: string, nom: string): Promise<void>

  charger(foyerId: string): Promise<Donnees>
  enregistrer<T extends Table>(table: T, ligne: LigneTable[T]): Promise<void>
  supprimer(table: Table, id: string): Promise<void>
  /** Enregistre un soin et remplace l'ensemble de ses lignes de remboursement. */
  enregistrerSoin(soin: Soin, remboursements: Remboursement[]): Promise<void>

  /** Lit des captures ou PDF de relevé et renvoie les lignes extraites, avec l'organisme payeur de chacune. */
  analyserReleve(images: ImageReleve[], organismes: string[], prenoms: string[]): Promise<ResultatAnalyse>
}
