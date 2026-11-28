import { useState } from 'react'
import { Champ, EnTete } from '../components/ui'
import { api } from '../data'
import { reinitialiserDemo } from '../data/localApi'
import { exporterCsv, telecharger } from '../lib/export'
import { aujourdhuiIso } from '../lib/format'
import { useDonnees, useEtat } from '../store'
import ChoixFoyer from './ChoixFoyer'

export default function Reglages() {
  const d = useDonnees()
  const { foyer, foyers, choisirFoyer, rechargerFoyers, utilisateur } = useEtat()
  const [nom, setNom] = useState(foyer?.nom ?? '')
  const [message, setMessage] = useState<string | null>(null)
  const [ajout, setAjout] = useState(false)

  if (!foyer) return null

  async function renommer() {
    if (!foyer || !nom.trim() || nom.trim() === foyer.nom) return
    await api.renommerFoyer(foyer.id, nom.trim())
    await rechargerFoyers(foyer.id)
    setMessage('Nom du foyer enregistré.')
  }

  async function partager() {
    if (!foyer) return
    const texte = `Rejoins le foyer « ${foyer.nom} » sur Rembourse avec le code ${foyer.code_invitation} : ${window.location.origin}${window.location.pathname}`
    try {
      if (navigator.share) await navigator.share({ title: 'Rembourse', text: texte })
      else {
        await navigator.clipboard.writeText(texte)
        setMessage('Invitation copiée dans le presse-papiers.')
      }
    } catch {
      /* partage annulé */
    }
  }

  const exporter = () => telecharger(`rembourse-${aujourdhuiIso()}.csv`, exporterCsv(d), 'text/csv;charset=utf-8')

  return (
    <>
      <EnTete titre="Réglages" />
      {message && <div className="alerte alerte-ok">{message}</div>}

      <section className="carte formulaire">
        <h2>Foyer</h2>
        <Champ libelle="Nom du foyer">
          <div className="saisie-bouton">
            <input value={nom} onChange={(e) => setNom(e.target.value)} />
            <button className="bouton bouton-petit" onClick={renommer} disabled={!nom.trim() || nom.trim() === foyer.nom}>OK</button>
          </div>
        </Champ>
        {foyers.length > 1 && (
          <Champ libelle="Foyer affiché">
            <select value={foyer.id} onChange={(e) => choisirFoyer(e.target.value)}>
              {foyers.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>
          </Champ>
        )}
        <button className="lien" onClick={() => setAjout((v) => !v)}>{ajout ? 'Annuler' : 'Créer ou rejoindre un autre foyer'}</button>
        {ajout && <ChoixFoyer surTermine={() => setAjout(false)} />}
      </section>

      <section className="carte">
        <h2>Inviter un proche</h2>
        <p className="discret">Pour partager les données sur un autre téléphone : la personne crée son compte, puis saisit ce code.</p>
        <div className="code-invitation">{foyer.code_invitation}</div>
        <button className="bouton bouton-plein" onClick={partager}>Envoyer l’invitation</button>
        <h3 className="sous-titre">Membres ({d.membres.length})</h3>
        <ul className="liste-simple">
          {d.membres.map((m) => (
            <li key={m.user_id}>{m.email ?? 'Membre'}{m.user_id === utilisateur?.id ? ' (vous)' : ''}</li>
          ))}
        </ul>
      </section>

      <section className="carte">
        <h2>Données</h2>
        <p className="discret">Toutes les lignes de remboursement, à ouvrir dans un tableur.</p>
        <button className="bouton" onClick={exporter} disabled={d.soins.length === 0}>Exporter en CSV</button>
      </section>

      <section className="carte">
        <h2>Compte</h2>
        <p className="discret">{api.mode === 'demo' ? 'Mode démo (aucun serveur configuré).' : `Connecté : ${utilisateur?.email}`}</p>
        <div className="actions-bas">
          <button className="bouton" onClick={() => api.deconnexion()}>Se déconnecter</button>
          {api.mode === 'demo' && (
            <button
              className="bouton bouton-danger"
              onClick={() => {
                if (confirm('Remettre les données de démonstration ?')) {
                  reinitialiserDemo()
                  window.location.reload()
                }
              }}
            >
              Réinitialiser la démo
            </button>
          )}
        </div>
      </section>
      <p className="centre discret petit">Rembourse v{__VERSION__}</p>
    </>
  )
}
