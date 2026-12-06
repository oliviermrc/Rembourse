import { useEffect, useRef } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Chargement } from './components/ui'
import { api } from './data'
import { useEtat } from './store'
import { memoriserPage, pageARestaurer } from './lib/persistance'
import { BandeauMiseAJour } from './components/MiseAJour'
import Connexion from './pages/Connexion'
import ChoixFoyer from './pages/ChoixFoyer'
import Tableau from './pages/Tableau'
import Soins from './pages/Soins'
import SoinForm from './pages/SoinForm'
import Famille from './pages/Famille'
import BeneficiaireForm from './pages/BeneficiaireForm'
import OrganismeForm from './pages/OrganismeForm'
import Reglages from './pages/Reglages'
import Import from './pages/Import'

const icones = {
  accueil: <path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z" />,
  soins: <path d="M8 4h8M9 4v3m6-3v3M5 7h14v13a1 1 0 01-1 1H6a1 1 0 01-1-1zM9 12h6m-6 4h4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  famille: <path d="M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zm-6 9a6 6 0 0112 0M17 11a3 3 0 100-6m4 15a5 5 0 00-4-5" />,
  reglages: <path d="M12 15a3 3 0 100-6 3 3 0 000 6zm7.4-3a7.4 7.4 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 000 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2l.4 2.6h5l.4-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" />,
}

function Icone({ nom }: { nom: keyof typeof icones }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {icones[nom]}
    </svg>
  )
}

function Onglet({ to, nom, libelle }: { to: string; nom: keyof typeof icones; libelle: string }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => 'onglet' + (isActive ? ' actif' : '')}>
      <Icone nom={nom} />
      <span>{libelle}</span>
    </NavLink>
  )
}

// Position de défilement à retrouver si l'appli a été relancée sur la page quittée (lue au démarrage).
const defilementInitial = pageARestaurer()

/** Garde en mémoire la page et le défilement, pour retrouver le même écran après une fermeture par le système. */
function useMemoirePage(pret: boolean) {
  const { pathname, search } = useLocation()
  const chemin = pathname + search
  const restaure = useRef(false)
  useEffect(() => {
    const noter = () => memoriserPage(chemin, window.scrollY)
    noter()
    const surVisibilite = () => document.visibilityState === 'hidden' && noter()
    document.addEventListener('visibilitychange', surVisibilite)
    window.addEventListener('pagehide', noter)
    return () => {
      document.removeEventListener('visibilitychange', surVisibilite)
      window.removeEventListener('pagehide', noter)
    }
  }, [chemin])
  // Une fois les données affichées, revenir à la position de défilement d'avant.
  useEffect(() => {
    if (!pret || restaure.current) return
    restaure.current = true
    if (defilementInitial && defilementInitial.chemin === chemin && defilementInitial.defilement > 0) {
      requestAnimationFrame(() => window.scrollTo(0, defilementInitial.defilement))
    }
  }, [pret, chemin])
}

export default function App() {
  const { utilisateur, pret, foyer, donnees, erreur, recharger } = useEtat()
  useMemoirePage(pret && !!donnees)

  if (!pret) return <Chargement />
  if (!utilisateur) return <Connexion />
  if (!foyer) return <ChoixFoyer />

  return (
    <div className="coque">
      {api.mode === 'demo' && (
        <div className="bandeau-demo">Mode démo : les données restent sur cet appareil.</div>
      )}
      <BandeauMiseAJour />
      <main className="contenu">
        {erreur && (
          <div className="alerte alerte-erreur">
            {erreur} <button className="lien" onClick={() => recharger()}>Réessayer</button>
          </div>
        )}
        {!donnees ? (
          <Chargement />
        ) : (
          <Routes>
            <Route path="/" element={<Tableau />} />
            <Route path="/soins" element={<Soins />} />
            <Route path="/soins/nouveau" element={<SoinForm />} />
            <Route path="/soins/:id" element={<SoinForm />} />
            <Route path="/famille" element={<Famille />} />
            <Route path="/famille/:id" element={<BeneficiaireForm />} />
            <Route path="/organismes/:id" element={<OrganismeForm />} />
            <Route path="/reglages" element={<Reglages />} />
            <Route path="/import" element={<Import />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>
      <nav className="barre-onglets" aria-label="Navigation principale">
        <Onglet to="/" nom="accueil" libelle="Accueil" />
        <Onglet to="/soins" nom="soins" libelle="Soins" />
        <NavLink to="/soins/nouveau" className="onglet onglet-ajout" aria-label="Ajouter un soin">
          <span className="rond"><Icone nom="plus" /></span>
        </NavLink>
        <Onglet to="/famille" nom="famille" libelle="Famille" />
        <Onglet to="/reglages" nom="reglages" libelle="Réglages" />
      </nav>
    </div>
  )
}
