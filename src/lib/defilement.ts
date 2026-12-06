import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { memoriserPage, pageARestaurer } from './persistance'

/**
 * Retrouver exactement le même affichage (page et position de défilement) au retour sur l'appli,
 * qu'elle ait simplement été mise en pause, rechargée ou fermée par le téléphone.
 *
 * - La position est enregistrée en continu pendant le défilement (et au passage en arrière-plan).
 * - Elle est réappliquée au chargement, dès que le contenu est assez haut pour l'atteindre,
 *   et au retour sur l'appli si l'affichage est revenu en haut entre-temps.
 * - Rien n'est enregistré pendant un écran de chargement : sa faible hauteur ramène la page en haut
 *   et écraserait la bonne position.
 */
export function useDefilementConserve(contenuAffiche: boolean) {
  const { pathname, search } = useLocation()
  const chemin = pathname + search
  const cheminRef = useRef(chemin)
  const afficheRef = useRef(contenuAffiche)
  const restaurationEnCours = useRef(false)
  // Juste après le retour sur l'appli, l'affichage peut sauter en haut le temps de se redessiner :
  // on n'enregistre rien pendant ce court délai.
  const ignorerJusqua = useRef(0)
  afficheRef.current = contenuAffiche

  // Le navigateur ne doit pas tenter sa propre restauration (il le fait trop tôt, sur l'écran de chargement).
  useEffect(() => {
    try {
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    } catch {
      /* ignore */
    }
  }, [])

  /** Réapplique la position mémorisée pour la page affichée, en attendant que le contenu soit assez haut. */
  const restaurer = () => {
    const sauve = pageARestaurer()
    if (!sauve || sauve.chemin !== cheminRef.current || sauve.defilement <= 0) return
    if (Math.abs(window.scrollY - sauve.defilement) < 2) return
    restaurationEnCours.current = true
    const debut = performance.now()
    const essayer = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      if (max >= sauve.defilement - 1 || performance.now() - debut > 2000) {
        window.scrollTo(0, Math.min(sauve.defilement, Math.max(0, max)))
        restaurationEnCours.current = false
      } else requestAnimationFrame(essayer)
    }
    requestAnimationFrame(essayer)
  }

  // Enregistrement continu de la position.
  useEffect(() => {
    let minuterie: number | undefined
    const noter = () => {
      if (!afficheRef.current || restaurationEnCours.current) return
      if (document.visibilityState === 'hidden' || performance.now() < ignorerJusqua.current) return
      memoriserPage(cheminRef.current, window.scrollY)
    }
    const surDefilement = () => {
      window.clearTimeout(minuterie)
      minuterie = window.setTimeout(noter, 150)
    }
    const surVisibilite = () => {
      if (document.visibilityState === 'hidden') {
        window.clearTimeout(minuterie)
        if (afficheRef.current && !restaurationEnCours.current) memoriserPage(cheminRef.current, window.scrollY)
      } else {
        window.clearTimeout(minuterie)
        ignorerJusqua.current = performance.now() + 1000
        restaurer()
        // Deuxième passage, au cas où l'affichage serait revenu en haut après le premier.
        window.setTimeout(restaurer, 400)
      }
    }
    const surRetour = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      ignorerJusqua.current = performance.now() + 1000
      restaurer()
    }
    window.addEventListener('scroll', surDefilement, { passive: true })
    document.addEventListener('visibilitychange', surVisibilite)
    const surDepart = () => afficheRef.current && !restaurationEnCours.current && memoriserPage(cheminRef.current, window.scrollY)
    window.addEventListener('pagehide', surDepart)
    window.addEventListener('pageshow', surRetour)
    return () => {
      window.clearTimeout(minuterie)
      window.removeEventListener('scroll', surDefilement)
      document.removeEventListener('visibilitychange', surVisibilite)
      window.removeEventListener('pagehide', surDepart)
      window.removeEventListener('pageshow', surRetour)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Changement de page dans l'appli : on mémorise la nouvelle page.
  useEffect(() => {
    const precedent = cheminRef.current
    cheminRef.current = chemin
    if (precedent !== chemin && afficheRef.current) memoriserPage(chemin, window.scrollY)
  }, [chemin])

  // Contenu (re)devenu visible après un chargement : revenir à la position mémorisée.
  useEffect(() => {
    if (contenuAffiche) restaurer()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contenuAffiche])
}
