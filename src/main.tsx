import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { Fournisseur } from './store'
import { enregistrerServiceWorker } from './components/MiseAJour'
import { pageARestaurer } from './lib/persistance'
import './styles.css'

enregistrerServiceWorker()

// L'appli installée redémarre sur l'accueil quand le téléphone l'a fermée en arrière-plan :
// on rouvre la page qui était affichée (si c'était il y a moins de 2 heures).
const page = pageARestaurer()
if (page && page.chemin !== '/' && (location.hash === '' || location.hash === '#/')) location.hash = '#' + page.chemin

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Fournisseur>
        <App />
      </Fournisseur>
    </HashRouter>
  </StrictMode>,
)
