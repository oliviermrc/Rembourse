import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from './data'
import type { Utilisateur } from './data/api'
import type { Donnees, Foyer, LigneTable, Remboursement, Soin, Table } from './types'

const CLE_FOYER = 'rembourse-foyer-actif'

interface Etat {
  utilisateur: Utilisateur | null
  pret: boolean
  foyers: Foyer[]
  foyer: Foyer | null
  donnees: Donnees | null
  erreur: string | null
  choisirFoyer(id: string): void
  rechargerFoyers(idActif?: string): Promise<void>
  recharger(): Promise<void>
  enregistrer<T extends Table>(table: T, ligne: LigneTable[T]): Promise<void>
  supprimer(table: Table, id: string): Promise<void>
  enregistrerSoin(soin: Soin, remboursements: Remboursement[]): Promise<void>
}

const Contexte = createContext<Etat | null>(null)

function lireFoyerActif() {
  try {
    return localStorage.getItem(CLE_FOYER)
  } catch {
    return null
  }
}

export function Fournisseur({ children }: { children: ReactNode }) {
  const [utilisateur, setUtilisateur] = useState<Utilisateur | null>(null)
  const [pret, setPret] = useState(false)
  const [foyers, setFoyers] = useState<Foyer[]>([])
  const [foyerId, setFoyerId] = useState<string | null>(lireFoyerActif)
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let actif = true
    // Supabase renvoie un nouvel objet utilisateur à chaque retour sur l'appli (rafraîchissement du jeton) :
    // on ne change d'utilisateur que si c'en est vraiment un autre, sinon tout l'écran serait rechargé
    // et les opérations en cours (saisie, import) perdues.
    const changer = (u: Utilisateur | null) => setUtilisateur((avant) => (avant?.id === u?.id ? avant : u))
    api.utilisateurCourant().then((u) => {
      if (actif) changer(u)
      if (!u && actif) setPret(true)
    })
    const desabonner = api.surChangementSession(changer)
    return () => {
      actif = false
      desabonner()
    }
  }, [])

  const rechargerFoyers = useCallback(async (idActif?: string) => {
    const liste = await api.mesFoyers()
    setFoyers(liste)
    setFoyerId((courant) => {
      const voulu = idActif ?? courant
      return liste.find((f) => f.id === voulu)?.id ?? liste[0]?.id ?? null
    })
  }, [])

  // Après connexion : charger la liste des foyers.
  useEffect(() => {
    if (!utilisateur) {
      setFoyers([])
      setDonnees(null)
      return
    }
    setPret(false)
    rechargerFoyers()
      .catch((e: Error) => setErreur(e.message))
      .finally(() => setPret(true))
  }, [utilisateur, rechargerFoyers])

  const recharger = useCallback(async () => {
    if (!foyerId) return
    try {
      setDonnees(await api.charger(foyerId))
      setErreur(null)
    } catch (e) {
      setErreur((e as Error).message)
    }
  }, [foyerId])

  useEffect(() => {
    try {
      if (foyerId) localStorage.setItem(CLE_FOYER, foyerId)
    } catch {
      /* ignore */
    }
    setDonnees(null)
    if (utilisateur && foyerId) recharger()
  }, [foyerId, utilisateur, recharger])

  const valeur = useMemo<Etat>(
    () => ({
      utilisateur,
      pret,
      foyers,
      foyer: foyers.find((f) => f.id === foyerId) ?? null,
      donnees,
      erreur,
      choisirFoyer: setFoyerId,
      rechargerFoyers,
      recharger,
      async enregistrer(table, ligne) {
        await api.enregistrer(table, ligne)
        await recharger()
      },
      async supprimer(table, id) {
        await api.supprimer(table, id)
        await recharger()
      },
      async enregistrerSoin(soin, remboursements) {
        await api.enregistrerSoin(soin, remboursements)
        await recharger()
      },
    }),
    [utilisateur, pret, foyers, foyerId, donnees, erreur, rechargerFoyers, recharger],
  )

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>
}

export function useEtat(): Etat {
  const c = useContext(Contexte)
  if (!c) throw new Error('useEtat doit être utilisé dans <Fournisseur>')
  return c
}

/** Données du foyer actif — à n'utiliser que sous <Coque>, qui attend leur chargement. */
export function useDonnees(): Donnees & { foyerId: string } {
  const { donnees, foyer } = useEtat()
  if (!donnees || !foyer) throw new Error('Données non chargées')
  return { ...donnees, foyerId: foyer.id }
}
