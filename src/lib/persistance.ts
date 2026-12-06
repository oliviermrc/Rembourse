import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

/**
 * Sur téléphone, le système peut fermer l'appli en arrière-plan pour libérer de la mémoire :
 * au retour, la page repart de zéro. Ces outils gardent l'écran en cours (page, saisie, import)
 * dans le stockage du navigateur pour le restaurer à l'identique.
 */

const PREFIXE = 'rembourse-ecran:'

function lire<T>(cle: string): T | undefined {
  try {
    const brut = localStorage.getItem(PREFIXE + cle)
    return brut === null ? undefined : (JSON.parse(brut) as T)
  } catch {
    return undefined
  }
}

function ecrire(cle: string, valeur: unknown) {
  try {
    localStorage.setItem(PREFIXE + cle, JSON.stringify(valeur))
  } catch {
    // Stockage plein ou indisponible (navigation privée) : tant pis, on garde l'état en mémoire.
  }
}

function effacer(cle: string) {
  try {
    localStorage.removeItem(PREFIXE + cle)
  } catch {
    /* ignore */
  }
}

/** Indique si un brouillon existe pour cette clé (avant de monter l'écran). */
export function brouillonExiste(cle: string): boolean {
  return lire(cle) !== undefined
}

/**
 * Comme useState, mais la valeur survit à une fermeture de l'appli par le système.
 * Elle est effacée quand on quitte l'écran normalement (navigation dans l'appli).
 */
export function useEtatEcran<T>(cle: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [valeur, setValeur] = useState<T>(() => {
    const sauve = lire<T>(cle)
    if (sauve !== undefined) return sauve
    return typeof initial === 'function' ? (initial as () => T)() : initial
  })
  const cleRef = useRef(cle)
  cleRef.current = cle
  useEffect(() => ecrire(cle, valeur), [cle, valeur])
  useEffect(() => () => effacer(cleRef.current), [])
  return [valeur, setValeur]
}

const CLE_PAGE = 'page'
const DUREE_RESTAURATION_MS = 2 * 60 * 60 * 1000

interface PageMemorisee {
  chemin: string
  defilement: number
  quand: number
}

/** Mémorise la page affichée (partie après « # » de l'adresse) et la position de défilement. */
export function memoriserPage(chemin: string, defilement: number) {
  ecrire(CLE_PAGE, { chemin, defilement, quand: Date.now() } satisfies PageMemorisee)
}

/**
 * Page à rouvrir au lancement : l'appli installée redémarre sur l'accueil après avoir été fermée
 * par le système ; si c'était il y a moins de 2 heures, on revient sur la page quittée.
 */
export function pageARestaurer(): PageMemorisee | null {
  const p = lire<PageMemorisee>(CLE_PAGE)
  if (!p || Date.now() - p.quand > DUREE_RESTAURATION_MS) return null
  return p
}
