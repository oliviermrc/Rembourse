import { useState, type FormEvent } from 'react'
import { Champ } from '../components/ui'
import { api } from '../data'
import { useEtat } from '../store'

/** Premier lancement : créer un foyer ou en rejoindre un avec un code d'invitation. */
export default function ChoixFoyer({ surTermine }: { surTermine?: () => void }) {
  const { rechargerFoyers, utilisateur } = useEtat()
  const [nom, setNom] = useState('')
  const [code, setCode] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function executer(action: () => Promise<string>) {
    setErreur(null)
    setEnCours(true)
    try {
      const id = await action()
      await rechargerFoyers(id)
      surTermine?.()
    } catch (e) {
      setErreur((e as Error).message)
    } finally {
      setEnCours(false)
    }
  }

  const creer = (e: FormEvent) => {
    e.preventDefault()
    executer(() => api.creerFoyer(nom.trim()))
  }
  const rejoindre = (e: FormEvent) => {
    e.preventDefault()
    executer(() => api.rejoindreFoyer(code))
  }

  return (
    <div className={surTermine ? '' : 'page-accueil'}>
      {!surTermine && (
        <div className="logo">
          <h1>Bienvenue</h1>
          <p>Connecté en tant que {utilisateur?.email}</p>
        </div>
      )}
      {erreur && <div className="alerte alerte-erreur">{erreur}</div>}

      <form className="carte formulaire" onSubmit={creer}>
        <h2>Créer un foyer</h2>
        <p className="discret">Le foyer regroupe la famille, ses caisses, ses mutuelles et ses soins.</p>
        <Champ libelle="Nom du foyer">
          <input required placeholder="Famille Dupont" value={nom} onChange={(e) => setNom(e.target.value)} />
        </Champ>
        <button className="bouton bouton-plein" disabled={enCours || !nom.trim()}>Créer</button>
      </form>

      <form className="carte formulaire" onSubmit={rejoindre}>
        <h2>Rejoindre un foyer</h2>
        <p className="discret">Demandez le code d’invitation à un membre du foyer (Réglages &gt; Inviter).</p>
        <Champ libelle="Code d’invitation">
          <input
            required
            autoCapitalize="characters"
            placeholder="ABCD2345"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            style={{ letterSpacing: '0.15em', fontWeight: 600 }}
          />
        </Champ>
        <button className="bouton" disabled={enCours || code.trim().length < 4}>Rejoindre</button>
      </form>

      {!surTermine && (
        <p className="centre">
          <button className="lien" onClick={() => api.deconnexion()}>Se déconnecter</button>
        </p>
      )}
    </div>
  )
}
