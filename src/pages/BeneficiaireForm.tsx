import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Champ, Groupe, EnTete, Vide } from '../components/ui'
import { api } from '../data'
import { nouvelId } from '../lib/format'
import { useDonnees, useEtat } from '../store'
import { COULEURS, type Beneficiaire, type Couverture } from '../types'

interface CouvSaisie {
  id: string
  organisme_id: string
  numero: string
}

export default function BeneficiaireForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const d = useDonnees()
  const { recharger, supprimer } = useEtat()
  const existant = id && id !== 'nouveau' ? d.beneficiaires.find((b) => b.id === id) : undefined

  const [prenom, setPrenom] = useState(existant?.prenom ?? '')
  const [nom, setNom] = useState(existant?.nom ?? '')
  const [naissance, setNaissance] = useState(existant?.date_naissance ?? '')
  const [couleur, setCouleur] = useState(existant?.couleur ?? COULEURS[d.beneficiaires.length % COULEURS.length])
  const [notes, setNotes] = useState(existant?.notes ?? '')
  const [couv, setCouv] = useState<CouvSaisie[]>(() =>
    existant
      ? d.couvertures
          .filter((c) => c.beneficiaire_id === existant.id)
          .sort((a, b) => a.ordre - b.ordre)
          .map((c) => ({ id: c.id, organisme_id: c.organisme_id, numero: c.numero_adherent ?? '' }))
      : [],
  )
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  if (id !== 'nouveau' && !existant) return <Vide titre="Personne introuvable" texte="" lien="/famille" libelle="Retour" />

  const disponibles = d.organismes.filter((o) => !couv.some((c) => c.organisme_id === o.id))
  const deplacer = (i: number, sens: -1 | 1) =>
    setCouv((cs) => {
      const j = i + sens
      if (j < 0 || j >= cs.length) return cs
      const copie = [...cs]
      ;[copie[i], copie[j]] = [copie[j], copie[i]]
      return copie
    })

  async function valider(e: FormEvent) {
    e.preventDefault()
    setErreur(null)
    setEnCours(true)
    try {
      const b: Beneficiaire = {
        id: existant?.id ?? nouvelId(),
        foyer_id: d.foyerId,
        prenom: prenom.trim(),
        nom: nom.trim() || null,
        date_naissance: naissance || null,
        couleur,
        notes: notes.trim() || null,
      }
      await api.enregistrer('beneficiaires', b)
      const avant = d.couvertures.filter((c) => c.beneficiaire_id === b.id)
      for (const c of avant) if (!couv.some((x) => x.id === c.id)) await api.supprimer('couvertures', c.id)
      for (const [i, c] of couv.entries()) {
        const ligne: Couverture = {
          id: c.id,
          foyer_id: d.foyerId,
          beneficiaire_id: b.id,
          organisme_id: c.organisme_id,
          ordre: i + 1,
          numero_adherent: c.numero.trim() || null,
        }
        await api.enregistrer('couvertures', ligne)
      }
      await recharger()
      nav('/famille', { replace: true })
    } catch (err) {
      setErreur((err as Error).message)
      setEnCours(false)
    }
  }

  async function effacer() {
    if (!existant) return
    const nb = d.soins.filter((s) => s.beneficiaire_id === existant.id).length
    if (!confirm(`Supprimer ${existant.prenom}${nb ? ` et ses ${nb} soin(s)` : ''} ?`)) return
    await supprimer('beneficiaires', existant.id)
    nav('/famille', { replace: true })
  }

  return (
    <>
      <EnTete titre={existant ? existant.prenom : 'Nouvel ayant droit'} retour />
      <form className="formulaire" onSubmit={valider}>
        {erreur && <div className="alerte alerte-erreur">{erreur}</div>}
        <section className="carte">
          <div className="deux-colonnes">
            <Champ libelle="Prénom">
              <input required value={prenom} onChange={(e) => setPrenom(e.target.value)} />
            </Champ>
            <Champ libelle="Nom">
              <input value={nom} onChange={(e) => setNom(e.target.value)} />
            </Champ>
          </div>
          <Champ libelle="Date de naissance">
            <input type="date" value={naissance} onChange={(e) => setNaissance(e.target.value)} />
          </Champ>
          <Groupe libelle="Couleur">
            <div className="couleurs">
              {COULEURS.map((c) => (
                <button type="button" key={c} className={'couleur' + (c === couleur ? ' actif' : '')} style={{ background: c }} onClick={() => setCouleur(c)} aria-label={`Couleur ${c}`} aria-pressed={c === couleur} />
              ))}
            </div>
          </Groupe>
        </section>

        <section className="carte">
          <h2>Couvertures</h2>
          <p className="discret">Dans l’ordre de remboursement : d’abord l’assurance maladie, puis la mutuelle, puis une éventuelle surcomplémentaire.</p>
          {couv.map((c, i) => {
            const o = d.organismes.find((x) => x.id === c.organisme_id)
            return (
              <div key={c.id} className="bloc-remb">
                <div className="bloc-remb-titre">
                  <span className="rang">{i + 1}</span>
                  <strong>{o?.nom}</strong>
                  <button type="button" className="bouton-icone" aria-label="Monter" disabled={i === 0} onClick={() => deplacer(i, -1)}>↑</button>
                  <button type="button" className="bouton-icone" aria-label="Descendre" disabled={i === couv.length - 1} onClick={() => deplacer(i, 1)}>↓</button>
                  <button type="button" className="bouton-icone" aria-label="Retirer" onClick={() => setCouv((cs) => cs.filter((_, j) => j !== i))}>✕</button>
                </div>
                <Champ libelle={o?.type === 'obligatoire' ? 'N° de sécurité sociale (facultatif)' : 'N° d’adhérent (facultatif)'}>
                  <input value={c.numero} onChange={(e) => setCouv((cs) => cs.map((x, j) => (j === i ? { ...x, numero: e.target.value } : x)))} />
                </Champ>
              </div>
            )
          })}
          {d.organismes.length === 0 ? (
            <p className="discret">Créez d’abord vos caisses et mutuelles dans l’écran Famille.</p>
          ) : (
            disponibles.length > 0 && (
              <select className="ajout-org" value="" onChange={(e) => e.target.value && setCouv((cs) => [...cs, { id: nouvelId(), organisme_id: e.target.value, numero: '' }])}>
                <option value="">+ Rattacher à un organisme…</option>
                {disponibles.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
              </select>
            )
          )}
        </section>

        <section className="carte">
          <Champ libelle="Notes">
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Champ>
        </section>

        <div className="actions-bas">
          <button className="bouton bouton-plein" disabled={enCours || !prenom.trim()}>{enCours ? 'Enregistrement…' : 'Enregistrer'}</button>
          {existant && <button type="button" className="bouton bouton-danger" onClick={effacer}>Supprimer</button>}
        </div>
      </form>
    </>
  )
}
