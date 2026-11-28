import type { Api, Utilisateur } from './api'
import type { Donnees, Foyer, LigneTable, Remboursement, Soin, Table } from '../types'
import { nouvelId } from '../lib/format'
import type { ResultatAnalyse } from '../lib/rapprochement'

/** Mode démo : données stockées dans le navigateur, sans compte ni serveur. */

const CLE = 'rembourse-demo-v1'
const UTILISATEUR: Utilisateur = { id: 'demo', email: 'demo@exemple.fr' }

interface Etat {
  connecte: boolean
  foyers: Foyer[]
  donnees: Record<string, Donnees>
}

function lire(): Etat {
  try {
    const brut = localStorage.getItem(CLE)
    if (brut) return JSON.parse(brut) as Etat
  } catch {
    /* stockage indisponible : on repart d'un état neuf */
  }
  return exemple()
}

let etat: Etat = lire()
const abonnes = new Set<(u: Utilisateur | null) => void>()

function sauver() {
  try {
    localStorage.setItem(CLE, JSON.stringify(etat))
  } catch {
    /* ignore */
  }
}

function donneesVides(): Donnees {
  return { organismes: [], beneficiaires: [], couvertures: [], soins: [], remboursements: [], membres: [] }
}

const pause = () => new Promise((r) => setTimeout(r, 60))
const copie = <T>(v: T): T => JSON.parse(JSON.stringify(v))

function codeAleatoire() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 8 }, () => a[Math.floor(Math.random() * a.length)]).join('')
}

export function creerApiLocale(): Api {
  const notifier = () => abonnes.forEach((cb) => cb(etat.connecte ? UTILISATEUR : null))
  const foyer = (id: string) => {
    const d = etat.donnees[id]
    if (!d) throw new Error('Foyer introuvable')
    return d
  }

  return {
    mode: 'demo',

    async utilisateurCourant() {
      return etat.connecte ? UTILISATEUR : null
    },
    surChangementSession(cb) {
      abonnes.add(cb)
      return () => abonnes.delete(cb)
    },
    async connexion() {
      etat.connecte = true
      sauver()
      notifier()
    },
    async inscription() {
      etat.connecte = true
      sauver()
      notifier()
      return false
    },
    async motDePasseOublie() {},
    async deconnexion() {
      etat.connecte = false
      sauver()
      notifier()
    },

    async mesFoyers() {
      return copie(etat.foyers)
    },
    async creerFoyer(nom) {
      const id = nouvelId()
      etat.foyers.push({ id, nom, code_invitation: codeAleatoire() })
      etat.donnees[id] = donneesVides()
      etat.donnees[id].membres.push({ foyer_id: id, user_id: UTILISATEUR.id, email: UTILISATEUR.email })
      sauver()
      return id
    },
    async rejoindreFoyer(code) {
      const f = etat.foyers.find((x) => x.code_invitation === code.trim().toUpperCase())
      if (!f) throw new Error("Code d'invitation invalide.")
      return f.id
    },
    async renommerFoyer(foyerId, nom) {
      const f = etat.foyers.find((x) => x.id === foyerId)
      if (f) f.nom = nom
      sauver()
    },

    async charger(foyerId) {
      await pause()
      return copie(foyer(foyerId))
    },
    async enregistrer<T extends Table>(table: T, ligne: LigneTable[T]) {
      const liste = foyer(ligne.foyer_id)[table] as LigneTable[T][]
      const i = liste.findIndex((x) => x.id === ligne.id)
      if (i >= 0) liste[i] = copie(ligne)
      else liste.push(copie(ligne))
      sauver()
    },
    async supprimer(table, id) {
      for (const d of Object.values(etat.donnees)) {
        const liste = d[table] as { id: string }[]
        const i = liste.findIndex((x) => x.id === id)
        if (i < 0) continue
        liste.splice(i, 1)
        // Suppressions en cascade, comme dans la base Supabase.
        if (table === 'soins') d.remboursements = d.remboursements.filter((r) => r.soin_id !== id)
        if (table === 'beneficiaires') {
          const soins = new Set(d.soins.filter((s) => s.beneficiaire_id === id).map((s) => s.id))
          d.soins = d.soins.filter((s) => !soins.has(s.id))
          d.remboursements = d.remboursements.filter((r) => !soins.has(r.soin_id))
          d.couvertures = d.couvertures.filter((c) => c.beneficiaire_id !== id)
        }
        if (table === 'organismes') {
          d.couvertures = d.couvertures.filter((c) => c.organisme_id !== id)
          d.remboursements = d.remboursements.filter((r) => r.organisme_id !== id)
        }
      }
      sauver()
    },
    async enregistrerSoin(soin: Soin, remboursements: Remboursement[]) {
      const d = foyer(soin.foyer_id)
      const i = d.soins.findIndex((s) => s.id === soin.id)
      if (i >= 0) d.soins[i] = copie(soin)
      else d.soins.push(copie(soin))
      d.remboursements = d.remboursements.filter((r) => r.soin_id !== soin.id).concat(copie(remboursements))
      sauver()
    },

    /** Simulation : fabrique un relevé plausible à partir des données de démo (aucun fichier n'est lu). */
    async analyserReleve(_images, organismes, prenoms) {
      await new Promise((r) => setTimeout(r, 1200))
      const d = Object.values(etat.donnees).find((x) => x.organismes.some((o) => organismes.includes(o.nom)))
      if (!d) return { lignes: [], remarques: 'Démo : aucun organisme connu.' }
      // On simule un relevé de la CPAM (ou du premier organisme) : ses remboursements encore attendus.
      const org = d.organismes.find((o) => o.type === 'obligatoire') ?? d.organismes[0]
      const attendus = d.remboursements.filter((r) => r.organisme_id === org.id && r.montant_recu === null && !r.tiers_payant)
      const lignes: ResultatAnalyse['lignes'] = attendus.slice(0, 3).map((r, i) => {
        const soin = d.soins.find((s) => s.id === r.soin_id)!
        const ben = d.beneficiaires.find((b) => b.id === soin.beneficiaire_id)
        return {
          date_soin: soin.date_soin,
          beneficiaire: ben?.prenom.toUpperCase() ?? null,
          acte: soin.categorie,
          praticien: soin.praticien,
          montant_paye: soin.montant_paye,
          base_remboursement: null,
          // La deuxième ligne est remboursée un peu moins que prévu, pour montrer un écart.
          montant_rembourse: i === 1 ? Math.round(r.montant_attendu * 80) / 100 : r.montant_attendu,
          date_paiement: soin.date_soin,
          paye_a: 'assure',
          organisme: org.nom,
        }
      })
      lignes.push({
        date_soin: lignes[0]?.date_soin ?? new Date().toISOString().slice(0, 10),
        beneficiaire: prenoms[0] ?? null,
        acte: 'Pharmacie - médicaments',
        praticien: 'Pharmacie des Lilas',
        montant_paye: 18.4,
        base_remboursement: 18.4,
        montant_rembourse: 11.04,
        date_paiement: null,
        paye_a: 'professionnel',
        organisme: org.nom,
      })
      return { lignes, remarques: 'Démo : relevé simulé, les fichiers ne sont pas lus.' }
    },
  }
}

export function reinitialiserDemo() {
  etat = exemple()
  sauver()
}

/** Jeu de données d'exemple : une famille de 5, deux caisses, trois complémentaires. */
function exemple(): Etat {
  const f = 'foyer-demo'
  const ilYa = (jours: number) => {
    const d = new Date()
    d.setDate(d.getDate() - jours)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  }
  const org = (id: string, nom: string, type: 'obligatoire' | 'complementaire', delai: number) => ({
    id, foyer_id: f, nom, type, delai_jours: delai, telephone: null, notes: null,
  })
  const ben = (id: string, prenom: string, naissance: string, couleur: string) => ({
    id, foyer_id: f, prenom, nom: 'Martin', date_naissance: naissance, couleur, notes: null,
  })
  const cou = (b: string, o: string, ordre: number) => ({
    id: `c-${b}-${o}`, foyer_id: f, beneficiaire_id: b, organisme_id: o, ordre, numero_adherent: null,
  })
  const soins: Soin[] = []
  const remb: Remboursement[] = []
  const soin = (
    id: string, b: string, jours: number, categorie: string, praticien: string, montant: number,
    lignes: [string, number, number | null, boolean?][],
  ) => {
    soins.push({ id, foyer_id: f, beneficiaire_id: b, date_soin: ilYa(jours), categorie, praticien, montant_paye: montant, notes: null })
    lignes.forEach(([o, attendu, recu, tp], i) =>
      remb.push({
        id: `${id}-${i}`, foyer_id: f, soin_id: id, organisme_id: o, montant_attendu: attendu, montant_recu: recu,
        date_reception: recu === null ? null : ilYa(Math.max(0, jours - 6)), tiers_payant: !!tp,
      }),
    )
  }

  soin('s1', 'b1', 3, 'Consultation généraliste', 'Dr Durand', 30, [['cpam', 18.5, null], ['horizon', 10.5, null]])
  soin('s2', 'b3', 12, 'Pharmacie', 'Pharmacie du Centre', 42.6, [['cpam', 27.1, null, true], ['horizon', 12.4, null, true]])
  soin('s3', 'b2', 48, 'Dentaire', 'Dr Lefèvre', 420, [['msa', 75.25, 75.25], ['azur', 210, null]])
  soin('s4', 'b4', 75, 'Optique', 'Optique Lumière', 389, [['cpam', 0.05, 0.05], ['horizon', 150, 150], ['serenite', 120, 90]])
  soin('s5', 'b5', 20, 'Consultation spécialiste', 'Dr Petit (ORL)', 60, [['cpam', 21, 21], ['azur', 25, null]])
  soin('s6', 'b1', 40, 'Kinésithérapie', 'Cabinet Kiné Santé', 96, [['cpam', 38.4, null], ['horizon', 25.6, null]])
  soin('s7', 'b2', 9, 'Analyses / laboratoire', 'Laboratoire Bio+', 54.3, [['msa', 32.58, 32.58, false], ['azur', 21.72, null]])

  return {
    connecte: true,
    foyers: [{ id: f, nom: 'Famille Martin', code_invitation: 'DEMO2026' }],
    donnees: {
      [f]: {
        organismes: [
          org('cpam', 'CPAM des Yvelines', 'obligatoire', 15),
          org('msa', 'MSA Île-de-France', 'obligatoire', 15),
          org('horizon', 'Mutuelle Horizon', 'complementaire', 30),
          org('azur', 'Mutuelle Azur', 'complementaire', 30),
          org('serenite', 'Sérénité (surcomplémentaire)', 'complementaire', 45),
        ],
        beneficiaires: [
          ben('b1', 'Julien', '1982-04-12', '#2563eb'),
          ben('b2', 'Claire', '1984-09-03', '#db2777'),
          ben('b3', 'Léa', '2010-01-22', '#ea580c'),
          ben('b4', 'Hugo', '2013-06-30', '#16a34a'),
          ben('b5', 'Emma', '2018-11-15', '#7c3aed'),
        ],
        couvertures: [
          cou('b1', 'cpam', 1), cou('b1', 'horizon', 2),
          cou('b2', 'msa', 1), cou('b2', 'azur', 2),
          cou('b3', 'cpam', 1), cou('b3', 'horizon', 2),
          cou('b4', 'cpam', 1), cou('b4', 'horizon', 2), cou('b4', 'serenite', 3),
          cou('b5', 'cpam', 1), cou('b5', 'azur', 2),
        ],
        soins,
        remboursements: remb,
        membres: [{ foyer_id: f, user_id: 'demo', email: 'demo@exemple.fr' }],
      },
    },
  }
}
