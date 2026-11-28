import { useState, type FormEvent } from 'react'
import { Champ } from '../components/ui'
import { api } from '../data'

type Vue = 'connexion' | 'inscription' | 'oubli'

export default function Connexion() {
  const [vue, setVue] = useState<Vue>('connexion')
  const [email, setEmail] = useState('')
  const [mdp, setMdp] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  async function valider(e: FormEvent) {
    e.preventDefault()
    setErreur(null)
    setInfo(null)
    setEnCours(true)
    try {
      if (vue === 'connexion') await api.connexion(email.trim(), mdp)
      else if (vue === 'inscription') {
        const confirmer = await api.inscription(email.trim(), mdp)
        if (confirmer) {
          setInfo('Compte créé. Cliquez sur le lien envoyé par e-mail pour l’activer, puis connectez-vous.')
          setVue('connexion')
        }
      } else {
        await api.motDePasseOublie(email.trim())
        setInfo('Si un compte existe, un e-mail de réinitialisation vient d’être envoyé.')
      }
    } catch (err) {
      setErreur((err as Error).message)
    } finally {
      setEnCours(false)
    }
  }

  const titres: Record<Vue, string> = {
    connexion: 'Connexion',
    inscription: 'Créer un compte',
    oubli: 'Mot de passe oublié',
  }

  return (
    <div className="page-accueil">
      <div className="logo">
        <img src="icon.svg" alt="" width={64} height={64} />
        <h1>Rembourse</h1>
        <p>Suivez les remboursements Sécu et mutuelles de toute la famille.</p>
      </div>

      <form className="carte formulaire" onSubmit={valider}>
        <h2>{titres[vue]}</h2>
        {api.mode === 'demo' && (
          <div className="alerte">Mode démo : saisissez n’importe quelle adresse pour essayer l’appli.</div>
        )}
        {erreur && <div className="alerte alerte-erreur">{erreur}</div>}
        {info && <div className="alerte alerte-ok">{info}</div>}
        <Champ libelle="Adresse e-mail">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Champ>
        {vue !== 'oubli' && (
          <Champ libelle="Mot de passe" aide={vue === 'inscription' ? '6 caractères minimum' : undefined}>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={vue === 'inscription' ? 'new-password' : 'current-password'}
              value={mdp}
              onChange={(e) => setMdp(e.target.value)}
            />
          </Champ>
        )}
        <button className="bouton bouton-plein" disabled={enCours}>
          {enCours ? 'Patientez…' : vue === 'connexion' ? 'Se connecter' : vue === 'inscription' ? 'Créer mon compte' : 'Envoyer le lien'}
        </button>
        <div className="liens-bas">
          {vue !== 'connexion' && <button type="button" className="lien" onClick={() => setVue('connexion')}>J’ai déjà un compte</button>}
          {vue !== 'inscription' && <button type="button" className="lien" onClick={() => setVue('inscription')}>Créer un compte</button>}
          {vue === 'connexion' && <button type="button" className="lien" onClick={() => setVue('oubli')}>Mot de passe oublié ?</button>}
        </div>
      </form>
    </div>
  )
}
