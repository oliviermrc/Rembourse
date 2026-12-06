import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Badge, Champ, Groupe, EnTete, Vide } from '../components/ui'
import { arrondi, memeDepense, statutRemboursement } from '../lib/calculs'
import { brouillonExiste, useEtatEcran } from '../lib/persistance'
import { aujourdhuiIso, formatEuros, lireMontant, montantVersSaisie, nouvelId } from '../lib/format'
import { useDonnees, useEtat } from '../store'
import { CATEGORIES, type Remboursement, type Soin } from '../types'

interface LigneSaisie {
  id: string
  organisme_id: string
  attendu: string
  recu: string
  date_reception: string
  tiers_payant: boolean
}

export default function SoinForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const d = useDonnees()
  const { enregistrerSoin, supprimer } = useEtat()
  const existant = id ? d.soins.find((s) => s.id === id) : undefined

  // Saisie conservée si le téléphone ferme l'appli en arrière-plan (brouillon par soin).
  const k = `soin-${id ?? 'nouveau'}-`
  // Brouillon restauré : ne pas écraser les organismes saisis par le pré-remplissage ci-dessous.
  const restaure = useRef(brouillonExiste(k + 'lignes'))
  const [beneficiaireId, setBeneficiaireId] = useEtatEcran(k + 'beneficiaire', existant?.beneficiaire_id ?? '')
  const [date, setDate] = useEtatEcran(k + 'date', existant?.date_soin ?? aujourdhuiIso())
  const [categorie, setCategorie] = useEtatEcran(k + 'categorie', existant?.categorie ?? CATEGORIES[0])
  const [praticien, setPraticien] = useEtatEcran(k + 'praticien', existant?.praticien ?? '')
  const [montant, setMontant] = useEtatEcran(k + 'montant', montantVersSaisie(existant?.montant_paye ?? null))
  const [notes, setNotes] = useEtatEcran(k + 'notes', existant?.notes ?? '')
  const [solde, setSolde] = useEtatEcran(k + 'solde', existant?.solde ?? false)
  const [lignes, setLignes] = useEtatEcran<LigneSaisie[]>(k + 'lignes', () =>
    existant
      ? d.remboursements
          .filter((r) => r.soin_id === existant.id)
          .map((r) => ({
            id: r.id,
            organisme_id: r.organisme_id,
            attendu: montantVersSaisie(r.montant_attendu),
            recu: montantVersSaisie(r.montant_recu),
            date_reception: r.date_reception ?? '',
            tiers_payant: r.tiers_payant,
          }))
      : [],
  )
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  // Nouveau soin : pré-remplir les organismes qui couvrent la personne choisie.
  useEffect(() => {
    const brouillon = restaure.current
    restaure.current = false
    if (existant || !beneficiaireId || brouillon) return
    setLignes(
      d.couvertures
        .filter((c) => c.beneficiaire_id === beneficiaireId)
        .sort((a, b) => a.ordre - b.ordre)
        .map((c) => ({ id: nouvelId(), organisme_id: c.organisme_id, attendu: '', recu: '', date_reception: '', tiers_payant: false })),
    )
  }, [beneficiaireId, existant, d.couvertures])

  useEffect(() => {
    if (!existant && !beneficiaireId && d.beneficiaires.length === 1) setBeneficiaireId(d.beneficiaires[0].id)
  }, [existant, beneficiaireId, d.beneficiaires])

  const montantPaye = lireMontant(montant) ?? 0
  // Remboursé = montants reçus + parts en tiers payant ; les lignes encore attendues n'en font pas partie.
  const totalRembourse = arrondi(
    lignes.reduce((t, l) => t + (l.tiers_payant ? (lireMontant(l.attendu) ?? 0) : (lireMontant(l.recu) ?? 0)), 0),
  )
  const encoreAttendu = arrondi(
    lignes.reduce((t, l) => t + (!l.tiers_payant && !l.recu.trim() ? (lireMontant(l.attendu) ?? 0) : 0), 0),
  )
  const resteACharge = arrondi(montantPaye - totalRembourse)
  // Un reste à charge positif est une somme qui reste à percevoir.
  const aPercevoir = arrondi(Math.max(encoreAttendu, resteACharge, 0))
  // Un même organisme peut verser en plusieurs fois : on peut l'ajouter plusieurs fois.
  // Ceux déjà présents sont proposés comme « nouveau versement ».
  const orgsDisponibles = useMemo(
    () =>
      [...d.organismes].sort(
        (a, b) => Number(lignes.some((l) => l.organisme_id === a.id)) - Number(lignes.some((l) => l.organisme_id === b.id)),
      ),
    [d.organismes, lignes],
  )
  /** Numéro du versement parmi les lignes du même organisme (0 s'il est seul). */
  const numeroVersement = (i: number) => {
    const memes = lignes.filter((l) => l.organisme_id === lignes[i].organisme_id)
    return memes.length > 1 ? lignes.slice(0, i + 1).filter((l) => l.organisme_id === lignes[i].organisme_id).length : 0
  }

  if (id && !existant) return <Vide titre="Soin introuvable" texte="Il a peut-être été supprimé." lien="/soins" libelle="Retour aux soins" />
  if (d.beneficiaires.length === 0)
    return (
      <>
        <EnTete titre="Nouveau soin" retour />
        <Vide titre="Personne dans la famille" texte="Ajoutez d’abord un membre de la famille." lien="/famille" libelle="Configurer la famille" />
      </>
    )

  const majLigne = (i: number, champ: Partial<LigneSaisie>) =>
    setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, ...champ } : l)))

  const toutRecu = (i: number) => {
    const l = lignes[i]
    majLigne(i, { recu: l.attendu || '0', date_reception: l.date_reception || aujourdhuiIso() })
  }

  async function valider(e: FormEvent) {
    e.preventDefault()
    setErreur(null)
    const paye = lireMontant(montant)
    if (paye === null || paye < 0) return setErreur('Indiquez le montant payé.')
    if (!beneficiaireId) return setErreur('Choisissez la personne concernée.')
    for (const l of lignes) {
      if (l.attendu && lireMontant(l.attendu) === null) return setErreur('Un montant attendu est invalide.')
      if (l.recu && lireMontant(l.recu) === null) return setErreur('Un montant reçu est invalide.')
    }

    const soin: Soin = {
      id: existant?.id ?? nouvelId(),
      foyer_id: d.foyerId,
      beneficiaire_id: beneficiaireId,
      date_soin: date,
      categorie,
      praticien: praticien.trim() || null,
      montant_paye: paye,
      notes: notes.trim() || null,
      solde,
    }
    const remboursements: Remboursement[] = lignes.map((l) => {
      const recu = l.tiers_payant ? null : lireMontant(l.recu)
      return {
        id: l.id,
        foyer_id: d.foyerId,
        soin_id: soin.id,
        organisme_id: l.organisme_id,
        montant_attendu: lireMontant(l.attendu) ?? 0,
        montant_recu: recu,
        date_reception: recu === null ? null : l.date_reception || aujourdhuiIso(),
        tiers_payant: l.tiers_payant,
      }
    })

    // Règle anti-doublon : même date et même montant qu'un autre soin = probablement la même dépense.
    const double = d.soins.find(
      (x) => x.id !== soin.id && memeDepense({ date: x.date_soin, montant: x.montant_paye }, { date: soin.date_soin, montant: soin.montant_paye }),
    )
    if (double) {
      const qui = d.beneficiaires.find((b) => b.id === double.beneficiaire_id)?.prenom ?? '?'
      const ok = confirm(
        `Un soin du même jour et du même montant existe déjà (${double.categorie}, ${qui}). ` +
          'C’est probablement un doublon. L’enregistrer quand même ?',
      )
      if (!ok) return
    }

    setEnCours(true)
    try {
      await enregistrerSoin(soin, remboursements)
      if (existant) nav(-1)
      else nav('/soins', { replace: true })
    } catch (err) {
      setErreur((err as Error).message)
      setEnCours(false)
    }
  }

  async function effacer() {
    if (!existant || !confirm('Supprimer ce soin et ses remboursements ?')) return
    setEnCours(true)
    try {
      await supprimer('soins', existant.id)
      nav('/soins', { replace: true })
    } catch (err) {
      setErreur((err as Error).message)
      setEnCours(false)
    }
  }

  return (
    <>
      <EnTete titre={existant ? 'Modifier le soin' : 'Nouveau soin'} retour />
      <form className="formulaire" onSubmit={valider}>
        {erreur && <div className="alerte alerte-erreur">{erreur}</div>}

        <section className="carte">
          <Groupe libelle="Pour qui ?">
            <div className="choix-personnes">
              {d.beneficiaires.map((b) => (
                <button
                  type="button"
                  key={b.id}
                  className={'choix-personne' + (b.id === beneficiaireId ? ' actif' : '')}
                  style={{ '--c': b.couleur } as CSSProperties}
                  onClick={() => setBeneficiaireId(b.id)}
                  aria-pressed={b.id === beneficiaireId}
                >
                  {b.prenom}
                </button>
              ))}
            </div>
          </Groupe>
          <div className="deux-colonnes">
            <Champ libelle="Date du soin">
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </Champ>
            <Champ libelle="Montant payé (€)">
              <input inputMode="decimal" required placeholder="0,00" value={montant} onChange={(e) => setMontant(e.target.value)} />
            </Champ>
          </div>
          <Champ libelle="Type de soin">
            <select value={categorie} onChange={(e) => setCategorie(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Champ>
          <Champ libelle="Praticien / établissement">
            <input value={praticien} placeholder="Dr Dupont, pharmacie…" onChange={(e) => setPraticien(e.target.value)} />
          </Champ>
        </section>

        <section className="carte">
          <h2>Remboursements</h2>
          {!beneficiaireId && <p className="discret">Choisissez d’abord la personne concernée.</p>}
          {beneficiaireId && lignes.length === 0 && (
            <p className="discret">Aucun organisme rattaché à cette personne. Ajoutez-en un ci-dessous ou dans Famille.</p>
          )}
          {lignes.map((l, i) => {
            const o = d.organismes.find((x) => x.id === l.organisme_id)
            const statut = statutRemboursement(
              {
                id: l.id, foyer_id: '', soin_id: '', organisme_id: l.organisme_id,
                montant_attendu: lireMontant(l.attendu) ?? 0,
                montant_recu: l.tiers_payant ? null : lireMontant(l.recu),
                date_reception: null, tiers_payant: l.tiers_payant,
              },
              { date_soin: date },
              o,
            )
            return (
              <div key={l.id} className="bloc-remb">
                <div className="bloc-remb-titre">
                  <strong>
                    {o?.nom ?? 'Organisme supprimé'}
                    {numeroVersement(i) > 0 && <span className="discret"> · versement {numeroVersement(i)}</span>}
                  </strong>
                  <Badge statut={statut} />
                  <button type="button" className="bouton-icone" aria-label="Retirer" onClick={() => setLignes((ls) => ls.filter((_, j) => j !== i))}>✕</button>
                </div>
                <label className="case">
                  <input type="checkbox" checked={l.tiers_payant} onChange={(e) => majLigne(i, { tiers_payant: e.target.checked })} />
                  Tiers payant (payé directement au praticien)
                </label>
                <div className="deux-colonnes">
                  <Champ libelle={l.tiers_payant ? 'Part prise en charge (€)' : 'Attendu (€)'}>
                    <input inputMode="decimal" placeholder="0,00" value={l.attendu} onChange={(e) => majLigne(i, { attendu: e.target.value })} />
                  </Champ>
                  {!l.tiers_payant && (
                    <Champ libelle="Reçu (€)">
                      <input inputMode="decimal" placeholder="Pas encore" value={l.recu} onChange={(e) => majLigne(i, { recu: e.target.value })} />
                    </Champ>
                  )}
                </div>
                {!l.tiers_payant && (
                  <div className="deux-colonnes aligne-bas">
                    {l.recu ? (
                      <Champ libelle="Reçu le">
                        <input type="date" value={l.date_reception} onChange={(e) => majLigne(i, { date_reception: e.target.value })} />
                      </Champ>
                    ) : (
                      <span />
                    )}
                    {!l.recu && (
                      <button type="button" className="bouton bouton-petit" onClick={() => toutRecu(i)}>✓ Reçu en totalité</button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          {orgsDisponibles.length > 0 && (
            <select
              className="ajout-org"
              value=""
              onChange={(e) =>
                e.target.value &&
                setLignes((ls) => [...ls, { id: nouvelId(), organisme_id: e.target.value, attendu: '', recu: '', date_reception: '', tiers_payant: false }])
              }
            >
              <option value="">+ Ajouter un organisme ou un versement…</option>
              {orgsDisponibles.map((o) => (
                <option key={o.id} value={o.id}>
                  {lignes.some((l) => l.organisme_id === o.id) ? `${o.nom} : nouveau versement` : o.nom}
                </option>
              ))}
            </select>
          )}
          {lignes.length > 0 && (
            <dl className="bilan bilan-compact">
              <div><dt>Montant payé</dt><dd>{formatEuros(montantPaye)}</dd></div>
              <div><dt>Remboursé</dt><dd className="vert">− {formatEuros(totalRembourse)}</dd></div>
              <div><dt>Reste à charge</dt><dd className={resteACharge < 0 ? 'rouge' : ''}>{formatEuros(resteACharge)}</dd></div>
              {aPercevoir > 0 && !solde && (
                <div><dt>Reste à percevoir</dt><dd className="discret-dd">{formatEuros(aPercevoir)}</dd></div>
              )}
            </dl>
          )}
          {resteACharge < 0 && <p className="champ-aide rouge">Les remboursements dépassent le montant payé.</p>}
          <label className="case">
            <input type="checkbox" checked={solde} onChange={(e) => setSolde(e.target.checked)} />
            Soldé : plus aucun remboursement à attendre
          </label>
          {solde && resteACharge > 0.005 && (
            <p className="champ-aide">Les {formatEuros(resteACharge)} restants sont définitivement à votre charge (dépassement, non remboursable…).</p>
          )}
        </section>

        <section className="carte">
          <Champ libelle="Notes">
            <textarea rows={2} value={notes} placeholder="N° de feuille de soins, détail…" onChange={(e) => setNotes(e.target.value)} />
          </Champ>
        </section>

        <div className="actions-bas">
          <button className="bouton bouton-plein" disabled={enCours}>{enCours ? 'Enregistrement…' : 'Enregistrer'}</button>
          {existant && <button type="button" className="bouton bouton-danger" disabled={enCours} onClick={effacer}>Supprimer</button>}
        </div>
      </form>
    </>
  )
}
