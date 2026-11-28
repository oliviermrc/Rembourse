import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Champ, Groupe, EnTete, Vide } from '../components/ui'
import { nouvelId } from '../lib/format'
import { useDonnees, useEtat } from '../store'
import type { TypeOrganisme } from '../types'

export default function OrganismeForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const d = useDonnees()
  const { enregistrer, supprimer } = useEtat()
  const existant = id !== 'nouveau' ? d.organismes.find((o) => o.id === id) : undefined

  const [nom, setNom] = useState(existant?.nom ?? '')
  const [type, setType] = useState<TypeOrganisme>(existant?.type ?? 'obligatoire')
  const [delai, setDelai] = useState(String(existant?.delai_jours ?? 15))
  const [telephone, setTelephone] = useState(existant?.telephone ?? '')
  const [notes, setNotes] = useState(existant?.notes ?? '')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  if (id !== 'nouveau' && !existant) return <Vide titre="Organisme introuvable" texte="" lien="/famille" libelle="Retour" />

  async function valider(e: FormEvent) {
    e.preventDefault()
    setEnCours(true)
    setErreur(null)
    try {
      await enregistrer('organismes', {
        id: existant?.id ?? nouvelId(),
        foyer_id: d.foyerId,
        nom: nom.trim(),
        type,
        delai_jours: Math.max(0, Math.round(Number(delai) || 0)),
        telephone: telephone.trim() || null,
        notes: notes.trim() || null,
      })
      nav(-1)
    } catch (err) {
      setErreur((err as Error).message)
      setEnCours(false)
    }
  }

  async function effacer() {
    if (!existant) return
    const nb = d.remboursements.filter((r) => r.organisme_id === existant.id).length
    if (!confirm(`Supprimer ${existant.nom} ?${nb ? ` Ses ${nb} ligne(s) de remboursement seront aussi supprimées.` : ''}`)) return
    await supprimer('organismes', existant.id)
    nav('/famille', { replace: true })
  }

  return (
    <>
      <EnTete titre={existant ? existant.nom : 'Nouvel organisme'} retour />
      <form className="formulaire" onSubmit={valider}>
        {erreur && <div className="alerte alerte-erreur">{erreur}</div>}
        <section className="carte">
          <Groupe libelle="Type">
            <div className="segments">
              {(['obligatoire', 'complementaire'] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  className={type === t ? 'actif' : ''}
                  aria-pressed={type === t}
                  onClick={() => {
                    setType(t)
                    if (!existant) setDelai(t === 'obligatoire' ? '15' : '30')
                  }}
                >
                  {t === 'obligatoire' ? 'Assurance maladie' : 'Mutuelle / complémentaire'}
                </button>
              ))}
            </div>
          </Groupe>
          <Champ libelle="Nom">
            <input required placeholder={type === 'obligatoire' ? 'CPAM de Paris, MSA…' : 'Nom de la mutuelle'} value={nom} onChange={(e) => setNom(e.target.value)} />
          </Champ>
          <Champ libelle="Délai avant retard (jours)" aide="Au-delà de ce délai après la date du soin, un remboursement non reçu est signalé en retard.">
            <input type="number" min={0} inputMode="numeric" value={delai} onChange={(e) => setDelai(e.target.value)} />
          </Champ>
          <Champ libelle="Téléphone">
            <input type="tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} />
          </Champ>
          {telephone.trim() && <a className="lien" href={`tel:${telephone.replace(/\s/g, '')}`}>Appeler {telephone}</a>}
          <Champ libelle="Notes">
            <textarea rows={2} placeholder="Adresse d’envoi, site de l’espace adhérent…" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Champ>
        </section>
        <div className="actions-bas">
          <button className="bouton bouton-plein" disabled={enCours || !nom.trim()}>{enCours ? 'Enregistrement…' : 'Enregistrer'}</button>
          {existant && <button type="button" className="bouton bouton-danger" onClick={effacer}>Supprimer</button>}
        </div>
      </form>
    </>
  )
}
