import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

/**
 * Mise à jour de l'appli : une nouvelle version n'est jamais installée en rechargeant la page
 * d'elle-même (ce qui interromprait une saisie ou un import). Un bandeau propose de l'installer.
 */

let disponible = false
let mettreAJour: ((recharger?: boolean) => Promise<void>) | null = null
const abonnes = new Set<() => void>()

export function enregistrerServiceWorker() {
  mettreAJour = registerSW({
    immediate: true,
    onNeedRefresh() {
      disponible = true
      abonnes.forEach((f) => f())
    },
  })
}

const sAbonner = (f: () => void) => {
  abonnes.add(f)
  return () => abonnes.delete(f)
}

export function BandeauMiseAJour() {
  const visible = useSyncExternalStore(sAbonner, () => disponible)
  if (!visible) return null
  return (
    <div className="bandeau-maj">
      Nouvelle version disponible.
      <button className="lien" onClick={() => mettreAJour?.(true)}>Mettre à jour</button>
    </div>
  )
}
