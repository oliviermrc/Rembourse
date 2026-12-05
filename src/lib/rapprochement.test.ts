import { describe, expect, it } from 'vitest'
import { devinerCategorie, rapprocher, trouverBeneficiaire, trouverOrganisme, type LigneReleve } from './rapprochement'
import type { Donnees, Remboursement } from '../types'

const r = (p: Partial<Remboursement>): Remboursement => ({
  id: 'r', foyer_id: 'f', soin_id: 's', organisme_id: 'cpam', montant_attendu: 10,
  montant_recu: null, date_reception: null, tiers_payant: false, ...p,
})

const ligne = (p: Partial<LigneReleve>): LigneReleve => ({
  date_soin: null, beneficiaire: null, acte: 'Consultation', praticien: null, montant_paye: null,
  base_remboursement: null, montant_rembourse: null, date_paiement: null, paye_a: 'assure', organisme: 'CPAM', ...p,
})

function donnees(): Donnees {
  const ben = (id: string, prenom: string) => ({ id, foyer_id: 'f', prenom, nom: null, date_naissance: null, couleur: '#000', notes: null })
  const soin = (id: string, b: string, date: string, categorie: string, montant: number) =>
    ({ id, foyer_id: 'f', beneficiaire_id: b, date_soin: date, categorie, praticien: null, montant_paye: montant, notes: null })
  return {
    organismes: [
      { id: 'cpam', foyer_id: 'f', nom: 'CPAM', type: 'obligatoire', delai_jours: 15, telephone: null, notes: null },
      { id: 'mut', foyer_id: 'f', nom: 'Mutuelle', type: 'complementaire', delai_jours: 30, telephone: null, notes: null },
    ],
    beneficiaires: [ben('b1', 'Léa'), ben('b2', 'Hugo'), ben('b3', 'Hélène')],
    couvertures: [],
    soins: [
      soin('s1', 'b1', '2026-10-05', 'Consultation généraliste', 30),
      soin('s2', 'b2', '2026-10-07', 'Pharmacie', 42.6),
      soin('s3', 'b2', '2026-10-20', 'Kinésithérapie', 96),
      soin('s4', 'b1', '2026-10-12', 'Dentaire', 120),
    ],
    remboursements: [
      r({ id: 'r1', soin_id: 's1', montant_attendu: 18.5 }),
      r({ id: 'r2', soin_id: 's2', montant_attendu: 27.1, montant_recu: 27.1, date_reception: '2026-10-10' }),
      r({ id: 'r3', soin_id: 's3', montant_attendu: 38.4 }),
      r({ id: 'r4', soin_id: 's4', organisme_id: 'mut', montant_attendu: 50 }),
    ],
    membres: [],
  }
}

describe('trouverBeneficiaire', () => {
  const d = donnees()
  it('reconnaît un prénom en majuscules, sans accents ou avec le nom', () => {
    expect(trouverBeneficiaire('LEA', d.beneficiaires)).toBe('b1')
    expect(trouverBeneficiaire('MARTIN HUGO', d.beneficiaires)).toBe('b2')
    expect(trouverBeneficiaire('Helene', d.beneficiaires)).toBe('b3')
    expect(trouverBeneficiaire('Paul', d.beneficiaires)).toBeNull()
    expect(trouverBeneficiaire(null, d.beneficiaires)).toBeNull()
  })
})

describe('devinerCategorie', () => {
  it('déduit le type de soin du libellé du relevé', () => {
    expect(devinerCategorie('PHARMACIE - Médicaments 65%')).toBe('Pharmacie')
    expect(devinerCategorie('Consultation médecin généraliste')).toBe('Consultation généraliste')
    expect(devinerCategorie('Séance de kinésithérapie')).toBe('Kinésithérapie')
    expect(devinerCategorie('Truc inconnu')).toBe('Autre')
  })
})

describe('trouverOrganisme', () => {
  const d = donnees()
  it('reconnaît le nom renvoyé par l’analyse, même avec une casse différente', () => {
    expect(trouverOrganisme('CPAM', d.organismes)).toBe('cpam')
    expect(trouverOrganisme('mutuelle', d.organismes)).toBe('mut')
    expect(trouverOrganisme('MSA', d.organismes)).toBeNull()
    expect(trouverOrganisme(null, d.organismes)).toBeNull()
  })
})

describe('rapprocher', () => {
  it('traite un relevé de mutuelle qui montre aussi la part Sécu', () => {
    const { propositions, organismesDetectes } = rapprocher(
      {
        remarques: '',
        lignes: [
          ligne({ date_soin: '2026-10-12', beneficiaire: 'Léa', acte: 'Dentaire', montant_paye: 120, montant_rembourse: 30, organisme: 'CPAM' }),
          ligne({ date_soin: '2026-10-12', beneficiaire: 'Léa', acte: 'Dentaire', montant_paye: 120, montant_rembourse: 50, organisme: 'Mutuelle' }),
        ],
      },
      donnees(),
    )
    // Le même soin est associé une fois pour chaque organisme.
    expect(propositions.map((p) => [p.type, p.soin?.id, p.organismeId])).toEqual([
      ['ajout_ligne', 's4', 'cpam'],
      ['maj', 's4', 'mut'],
    ])
    expect(organismesDetectes.sort()).toEqual(['CPAM', 'Mutuelle'])
  })

  it('demande l’organisme quand il n’a pas été reconnu, puis rapproche une fois choisi', () => {
    const analyse = { remarques: '', lignes: [ligne({ date_soin: '2026-10-05', beneficiaire: 'Léa', montant_paye: 30, montant_rembourse: 18.5, organisme: null })] }
    const avant = rapprocher(analyse, donnees())
    expect(avant.propositions[0]).toMatchObject({ type: 'nouveau', organismeId: null })
    const apres = rapprocher(analyse, donnees(), { 0: 'cpam' })
    expect(apres.propositions[0]).toMatchObject({ type: 'maj', organismeId: 'cpam' })
    expect(apres.propositions[0].soin?.id).toBe('s1')
  })

  it('associe les lignes aux soins et propose la bonne action', () => {
    const { propositions, absents } = rapprocher(
      {
        remarques: '',
        lignes: [
          // Même date, même personne, montant attendu : à marquer reçu.
          ligne({ date_soin: '2026-10-05', beneficiaire: 'LEA', montant_paye: 30, montant_rembourse: 18.5, date_paiement: '2026-10-09' }),
          // Déjà reçu avec le même montant.
          ligne({ date_soin: '2026-10-07', beneficiaire: 'HUGO', acte: 'Pharmacie', montant_paye: 42.6, montant_rembourse: 27.1 }),
          // Date décalée d'un jour, soin sans ligne CPAM : ligne à ajouter.
          ligne({ date_soin: '2026-10-13', beneficiaire: 'Léa', acte: 'Soins dentaires', montant_paye: 120, montant_rembourse: 30.1 }),
          // Aucun soin correspondant : à créer.
          ligne({ date_soin: '2026-10-15', beneficiaire: 'Hélène', acte: 'Radiographie', montant_paye: 25, montant_rembourse: 17.5 }),
        ],
      },
      donnees(),
    )
    expect(propositions.map((p) => p.type)).toEqual(['maj', 'deja', 'ajout_ligne', 'nouveau'])
    expect(propositions[0].soin?.id).toBe('s1')
    expect(propositions[2].soin?.id).toBe('s4')
    expect(propositions[3].beneficiaireId).toBe('b3')
    // Le soin de kiné du 20/10 est hors de la période du relevé (05/10 → 15/10).
    expect(absents).toHaveLength(0)
  })

  it('signale les attendus absents du relevé sur sa période', () => {
    const { propositions, absents } = rapprocher(
      { remarques: '', lignes: [ligne({ date_soin: '2026-10-01', beneficiaire: 'Hugo', montant_rembourse: 5 }), ligne({ date_soin: '2026-10-25', beneficiaire: 'Léa', montant_rembourse: 7 })] },
      donnees(),
    )
    expect(propositions.every((p) => p.type === 'nouveau')).toBe(true)
    expect(absents.map((a) => a.soin.id).sort()).toEqual(['s1', 's3'])
  })

  it('ignore les franchises et participations forfaitaires (montants négatifs)', () => {
    const { propositions } = rapprocher(
      {
        remarques: '',
        lignes: [
          ligne({ date_soin: '2026-10-07', beneficiaire: 'Hugo', acte: 'Franchise médicale', montant_paye: null, montant_rembourse: -2 }),
          ligne({ date_soin: '2026-10-05', beneficiaire: 'Léa', acte: 'Participation forfaitaire', montant_paye: -2, montant_rembourse: null }),
        ],
      },
      donnees(),
    )
    expect(propositions.map((p) => p.type)).toEqual(['retenue', 'retenue'])
    expect(propositions.every((p) => !p.soin)).toBe(true)
  })

  it('ne recrée jamais une dépense déjà enregistrée (même date, même montant)', () => {
    // Relevé lu avec la mauvaise personne : le soin du 07/10 à 42,60 € existe déjà (Hugo).
    const { propositions } = rapprocher(
      { remarques: '', lignes: [ligne({ date_soin: '2026-10-07', beneficiaire: 'Léa', acte: 'Pharmacie', montant_paye: 42.6, montant_rembourse: 27.1 })] },
      donnees(),
    )
    expect(propositions[0]).toMatchObject({ type: 'deja', ambigu: true })
    expect(propositions[0].soin?.id).toBe('s2')
  })

  it('ignore une même dépense lue deux fois dans le relevé (captures qui se recouvrent)', () => {
    const l = ligne({ date_soin: '2026-11-02', beneficiaire: 'Hugo', acte: 'Radiographie', montant_paye: 25, montant_rembourse: 17.5 })
    const { propositions } = rapprocher({ remarques: '', lignes: [l, { ...l }] }, donnees())
    expect(propositions.map((p) => p.type).sort()).toEqual(['doublon', 'nouveau'])
  })

  it('gère plusieurs versements d’un même organisme pour un même soin', () => {
    const d = donnees()
    // La CPAM a déjà versé 18,50 € pour la consultation du 05/10 ; elle verse ensuite un complément de 4 €.
    d.remboursements[0] = { ...d.remboursements[0], montant_recu: 18.5, date_reception: '2026-10-09' }
    const { propositions } = rapprocher(
      {
        remarques: '',
        lignes: [
          ligne({ date_soin: '2026-10-05', beneficiaire: 'Léa', montant_paye: 30, montant_rembourse: 18.5 }),
          ligne({ date_soin: '2026-10-05', beneficiaire: 'Léa', montant_paye: 30, montant_rembourse: 4 }),
          ligne({ date_soin: '2026-10-05', beneficiaire: 'Léa', montant_paye: 30, montant_rembourse: 4 }),
        ],
      },
      d,
    )
    expect(propositions.map((p) => [p.type, p.soin?.id])).toEqual([
      ['deja', 's1'],
      ['ajout_ligne', 's1'], // nouveau versement, sans écraser le premier
      ['doublon', 's1'], // même versement lu deux fois
    ])
  })

  it('reconnaît chaque versement déjà enregistré', () => {
    const d = donnees()
    d.remboursements[0] = { ...d.remboursements[0], montant_attendu: 18.5, montant_recu: 10, date_reception: '2026-10-09' }
    d.remboursements.push(r({ id: 'r1b', soin_id: 's1', montant_attendu: 8.5 }))
    const { propositions } = rapprocher(
      {
        remarques: '',
        lignes: [
          ligne({ date_soin: '2026-10-05', beneficiaire: 'Léa', montant_paye: 30, montant_rembourse: 10 }),
          ligne({ date_soin: '2026-10-05', beneficiaire: 'Léa', montant_paye: 30, montant_rembourse: 8.5 }),
        ],
      },
      d,
    )
    expect(propositions.map((p) => [p.type, p.remboursement?.id])).toEqual([
      ['deja', 'r1'],
      ['maj', 'r1b'],
    ])
  })

  it('refuse une correspondance trop éloignée en date', () => {
    const { propositions } = rapprocher(
      { remarques: '', lignes: [ligne({ date_soin: '2026-10-15', beneficiaire: 'Léa', montant_paye: 30, montant_rembourse: 18.5 })] },
      donnees(),
    )
    expect(propositions[0].type).toBe('nouveau')
  })
})
