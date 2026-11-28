import type { Donnees } from '../types'
import { LIBELLE_STATUT, statutRemboursement } from './calculs'

const cellule = (v: string | number | null | undefined) => {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'number' ? String(v).replace('.', ',') : v
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Export CSV (séparateur « ; », compatible Excel en français) : une ligne par remboursement. */
export function exporterCsv(d: Donnees, aujourdhui = new Date()): string {
  const entetes = [
    'Date du soin', 'Personne', 'Type de soin', 'Praticien', 'Montant payé',
    'Organisme', 'Montant attendu', 'Montant reçu', 'Date de réception', 'Tiers payant', 'Statut', 'Notes',
  ]
  const lignes: (string | number | null)[][] = []
  const soins = [...d.soins].sort((a, b) => a.date_soin.localeCompare(b.date_soin))
  for (const s of soins) {
    const personne = d.beneficiaires.find((b) => b.id === s.beneficiaire_id)
    const base = [s.date_soin, personne?.prenom ?? '', s.categorie, s.praticien, s.montant_paye]
    const rembs = d.remboursements.filter((r) => r.soin_id === s.id)
    if (rembs.length === 0) lignes.push([...base, '', null, null, null, '', '', s.notes])
    for (const r of rembs) {
      const o = d.organismes.find((x) => x.id === r.organisme_id)
      lignes.push([
        ...base, o?.nom ?? '', r.montant_attendu, r.montant_recu, r.date_reception,
        r.tiers_payant ? 'oui' : 'non', LIBELLE_STATUT[statutRemboursement(r, s, o, aujourdhui)], s.notes,
      ])
    }
  }
  return '﻿' + [entetes, ...lignes].map((l) => l.map(cellule).join(';')).join('\r\n')
}

export function telecharger(nom: string, contenu: string, type: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = nom
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
