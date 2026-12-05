import { describe, expect, it } from 'vitest'
import { bilanSoin, soinsEnDouble, statutGlobal, statutRemboursement, synthese } from './calculs'
import { exporterCsv } from './export'
import { lireMontant } from './format'
import type { Donnees, Remboursement } from '../types'

const AUJ = new Date('2026-06-30T12:00:00')

const r = (p: Partial<Remboursement>): Remboursement => ({
  id: 'r', foyer_id: 'f', soin_id: 's1', organisme_id: 'cpam', montant_attendu: 10,
  montant_recu: null, date_reception: null, tiers_payant: false, ...p,
})

function donnees(): Donnees {
  return {
    organismes: [
      { id: 'cpam', foyer_id: 'f', nom: 'CPAM', type: 'obligatoire', delai_jours: 15, telephone: null, notes: null },
      { id: 'mut', foyer_id: 'f', nom: 'Mutuelle', type: 'complementaire', delai_jours: 30, telephone: null, notes: null },
    ],
    beneficiaires: [
      { id: 'b1', foyer_id: 'f', prenom: 'Léa', nom: null, date_naissance: null, couleur: '#000', notes: null },
      { id: 'b2', foyer_id: 'f', prenom: 'Hugo', nom: null, date_naissance: null, couleur: '#000', notes: null },
    ],
    couvertures: [],
    soins: [
      { id: 's1', foyer_id: 'f', beneficiaire_id: 'b1', date_soin: '2026-06-01', categorie: 'Dentaire', praticien: 'Dr; "X"', montant_paye: 100, notes: null },
      { id: 's2', foyer_id: 'f', beneficiaire_id: 'b2', date_soin: '2025-12-10', categorie: 'Pharmacie', praticien: null, montant_paye: 40, notes: null },
    ],
    remboursements: [
      r({ id: 'a', soin_id: 's1', organisme_id: 'cpam', montant_attendu: 30 }), // 29 j > 15 : retard
      r({ id: 'b', soin_id: 's1', organisme_id: 'mut', montant_attendu: 50 }), // 29 j <= 30 : attente
      r({ id: 'c', soin_id: 's2', organisme_id: 'cpam', montant_attendu: 26, tiers_payant: true }),
      r({ id: 'd', soin_id: 's2', organisme_id: 'mut', montant_attendu: 10, montant_recu: 8, date_reception: '2026-01-05' }),
    ],
    membres: [],
  }
}

describe('statutRemboursement', () => {
  const soin = { date_soin: '2026-06-01' }
  it('distingue attente et retard selon le délai de l’organisme', () => {
    expect(statutRemboursement(r({}), soin, { delai_jours: 30 }, AUJ)).toBe('attente')
    expect(statutRemboursement(r({}), soin, { delai_jours: 15 }, AUJ)).toBe('retard')
  })
  it('reconnaît reçu, partiel et tiers payant', () => {
    expect(statutRemboursement(r({ montant_recu: 10 }), soin, undefined, AUJ)).toBe('recu')
    expect(statutRemboursement(r({ montant_recu: 12 }), soin, undefined, AUJ)).toBe('recu')
    expect(statutRemboursement(r({ montant_recu: 9.5 }), soin, undefined, AUJ)).toBe('partiel')
    expect(statutRemboursement(r({ tiers_payant: true }), soin, undefined, AUJ)).toBe('tiers_payant')
  })
})

describe('statutGlobal', () => {
  it('retient le statut le plus urgent', () => {
    expect(statutGlobal(['recu', 'retard', 'attente'])).toBe('retard')
    expect(statutGlobal(['recu', 'tiers_payant'])).toBe('recu')
    expect(statutGlobal(['tiers_payant'])).toBe('tiers_payant')
    expect(statutGlobal([])).toBe('aucun')
  })
})

describe('bilanSoin', () => {
  it('calcule à recevoir et reste à charge', () => {
    const d = donnees()
    const b1 = bilanSoin(d.soins[0], d, AUJ)
    // Rien de reçu : les 100 € payés restent à percevoir (et pas seulement les 80 € attendus).
    expect(b1.aRecevoir).toBe(100)
    expect(b1.rembourse).toBe(0)
    // Rien n'a encore été remboursé : tout le montant payé reste à charge.
    expect(b1.resteACharge).toBe(100)
    expect(b1.statut).toBe('retard')

    const b2 = bilanSoin(d.soins[1], d, AUJ)
    expect(b2.rembourse).toBe(34) // 26 en tiers payant + 8 reçus
    expect(b2.resteACharge).toBe(6) // 40 − (26 + 8)
    // Plus aucune ligne attendue, mais un reste à charge positif : 6 € restent à percevoir.
    expect(b2.aRecevoir).toBe(6)
    expect(b2.statut).toBe('retard') // soin de décembre 2025, au-delà de 30 jours
  })

  it('considère un soin soldé quand le reste à charge est nul', () => {
    const d = donnees()
    d.remboursements[3] = { ...d.remboursements[3], montant_recu: 14 }
    const b = bilanSoin(d.soins[1], d, AUJ)
    expect(b.resteACharge).toBe(0)
    expect(b.aRecevoir).toBe(0)
    expect(b.statut).toBe('recu')
  })

  it('déduit du montant payé les remboursements au fur et à mesure qu’ils arrivent', () => {
    const d = donnees()
    d.remboursements[0] = { ...d.remboursements[0], montant_recu: 30, date_reception: '2026-06-10' }
    expect(bilanSoin(d.soins[0], d, AUJ).resteACharge).toBe(70) // 100 − 30 reçus de la CPAM
    d.remboursements[1] = { ...d.remboursements[1], montant_recu: 45, date_reception: '2026-06-20' }
    expect(bilanSoin(d.soins[0], d, AUJ).resteACharge).toBe(25) // 100 − 30 − 45 reçus de la mutuelle
  })
})

describe('soin soldé à la main', () => {
  it('ne laisse plus rien à percevoir, mais garde le reste à charge', () => {
    const d = donnees()
    d.soins[0] = { ...d.soins[0], solde: true }
    const b = bilanSoin(d.soins[0], d, AUJ)
    expect(b.statut).toBe('solde')
    expect(b.aRecevoir).toBe(0)
    expect(b.resteACharge).toBe(100)
    const s = synthese(d, 2026, AUJ)
    expect(s.aRecevoir).toBe(6) // seul le soin de Hugo reste à percevoir
    expect(s.nbEnRetard).toBe(1)
    expect(s.parOrganisme.find((o) => o.organisme.id === 'mut')?.aRecevoir).toBe(0)
    expect(s.resteACharge).toBe(100)
  })
})

describe('synthese', () => {
  it('agrège par organisme et par personne, filtrée par année', () => {
    const s = synthese(donnees(), 2026, AUJ)
    expect(s.aRecevoir).toBe(106) // 100 (soin de Léa) + 6 (reste à charge du soin de Hugo)
    expect(s.nbEnRetard).toBe(2)
    expect(s.montantEnRetard).toBe(106)
    expect(s.depenses).toBe(100)
    expect(s.resteACharge).toBe(100)
    expect(s.parOrganisme.find((o) => o.organisme.id === 'mut')?.aRecevoir).toBe(50)
    expect(s.parBeneficiaire.find((p) => p.beneficiaireId === 'b2')?.depenses).toBe(0)

    const tout = synthese(donnees(), null, AUJ)
    expect(tout.depenses).toBe(140)
    expect(tout.rembourse).toBe(34)
  })
})

describe('soinsEnDouble', () => {
  it('repère les soins de même date et même montant', () => {
    const d = donnees()
    expect(soinsEnDouble(d.soins).size).toBe(0)
    d.soins.push({ ...d.soins[0], id: 's1-bis', beneficiaire_id: 'b2' })
    expect([...soinsEnDouble(d.soins)].sort()).toEqual(['s1', 's1-bis'])
  })
})

describe('lireMontant', () => {
  it('accepte la virgule et les espaces', () => {
    expect(lireMontant('12,5')).toBe(12.5)
    expect(lireMontant(' 1 234,567 ')).toBe(1234.57)
    expect(lireMontant('')).toBeNull()
    expect(lireMontant('abc')).toBeNull()
  })
})

describe('exporterCsv', () => {
  it('produit une ligne par remboursement et échappe les champs', () => {
    const csv = exporterCsv(donnees(), AUJ)
    const lignes = csv.replace('﻿', '').split('\r\n')
    expect(lignes).toHaveLength(5)
    expect(lignes[0].startsWith('Date du soin;Personne')).toBe(true)
    expect(lignes[1]).toContain('2025-12-10;Hugo;Pharmacie')
    expect(lignes[3]).toContain('"Dr; ""X"""')
    expect(lignes[3]).toContain('En retard')
  })
})
