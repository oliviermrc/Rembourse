/**
 * Quand on passe sur une autre appli, le téléphone met la page en pause et coupe souvent ses
 * connexions réseau : une requête en cours échoue alors. Au retour sur l'appli, on la relance
 * automatiquement au lieu d'afficher une erreur.
 */

const estErreurReseau = (e: unknown) =>
  /failed to fetch|load failed|network|réseau|connexion au serveur|fetch|aborted|timeout|edge function/i.test(
    (e as Error)?.message ?? String(e),
  )

/** Résout dès que l'appli est de nouveau affichée à l'écran. */
export function attendreRetour(): Promise<void> {
  if (typeof document === 'undefined' || document.visibilityState === 'visible') return Promise.resolve()
  return new Promise((resolve) => {
    const surChangement = () => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', surChangement)
      resolve()
    }
    document.addEventListener('visibilitychange', surChangement)
  })
}

/**
 * Exécute `operation` ; si elle échoue pour une raison réseau alors que l'appli était (ou est)
 * en arrière-plan, attend le retour sur l'appli puis la relance (jusqu'à `essais` fois).
 * L'opération doit pouvoir être rejouée sans effet de bord (enregistrements avec identifiants fixes).
 */
export async function avecReprise<T>(operation: () => Promise<T>, surReprise?: () => void, essais = 2): Promise<T> {
  for (let tentative = 0; ; tentative++) {
    let masquee = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    const noter = () => {
      if (document.visibilityState === 'hidden') masquee = true
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', noter)
    try {
      return await operation()
    } catch (e) {
      const enArrierePlan = masquee || (typeof document !== 'undefined' && document.visibilityState === 'hidden')
      if (tentative >= essais || !enArrierePlan || !estErreurReseau(e)) throw e
      await attendreRetour()
      surReprise?.()
    } finally {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', noter)
    }
  }
}
