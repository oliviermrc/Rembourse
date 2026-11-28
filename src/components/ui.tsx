import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LIBELLE_STATUT, type Statut } from '../lib/calculs'
import type { Beneficiaire } from '../types'

export function Badge({ statut }: { statut: Statut | 'aucun' }) {
  if (statut === 'aucun') return <span className="badge badge-aucun">Sans remboursement</span>
  return <span className={`badge badge-${statut}`}>{LIBELLE_STATUT[statut]}</span>
}

export function Pastille({ beneficiaire, taille = 32 }: { beneficiaire?: Beneficiaire; taille?: number }) {
  return (
    <span
      className="pastille"
      aria-hidden
      style={{ background: beneficiaire?.couleur ?? '#94a3b8', width: taille, height: taille, fontSize: taille * 0.42 }}
    >
      {beneficiaire?.prenom.charAt(0).toUpperCase() ?? '?'}
    </span>
  )
}

export function EnTete({ titre, retour, action }: { titre: string; retour?: boolean; action?: ReactNode }) {
  const nav = useNavigate()
  return (
    <header className="entete">
      {retour && (
        <button className="bouton-icone" onClick={() => nav(-1)} aria-label="Retour">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
      )}
      <h1>{titre}</h1>
      {action && <div className="entete-action">{action}</div>}
    </header>
  )
}

export function Vide({ titre, texte, lien, libelle }: { titre: string; texte: string; lien?: string; libelle?: string }) {
  return (
    <div className="vide">
      <strong>{titre}</strong>
      <p>{texte}</p>
      {lien && (
        <Link className="bouton" to={lien}>
          {libelle}
        </Link>
      )}
    </div>
  )
}

export function Champ({ libelle, children, aide }: { libelle: string; children: ReactNode; aide?: string }) {
  return (
    <label className="champ">
      <span className="champ-libelle">{libelle}</span>
      {children}
      {aide && <span className="champ-aide">{aide}</span>}
    </label>
  )
}

/** Comme Champ, pour un groupe de boutons (un <label> les déclencherait au toucher). */
export function Groupe({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <div className="champ" role="group" aria-label={libelle}>
      <span className="champ-libelle">{libelle}</span>
      {children}
    </div>
  )
}

export function Chargement() {
  return (
    <div className="chargement" role="status">
      <span className="spinner" /> Chargement…
    </div>
  )
}
