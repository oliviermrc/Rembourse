import { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { Link } from 'react-router-dom'
import { EnTete } from '../components/ui'
import { api } from '../data'
import type { ImageReleve } from '../data/api'
import { preparerFichier } from '../lib/images'
import { useEtatEcran } from '../lib/persistance'
import { avecReprise } from '../lib/reprise'
import { aujourdhuiIso, formatDate, formatEuros, nouvelId } from '../lib/format'
import { devinerCategorie, normaliser, rapprocher, type Proposition, type Rapprochement, type ResultatAnalyse } from '../lib/rapprochement'
import { useDonnees, useEtat } from '../store'
import type { Donnees, Remboursement, Soin } from '../types'

const MAX_IMAGES = 6

interface Capture {
  id: string
  image: ImageReleve
  apercu: string | null
  nom: string
}

const LIBELLES: Record<Proposition['type'], string> = {
  maj: 'Remboursement reçu',
  ajout_ligne: 'Ligne à ajouter',
  deja: 'Déjà à jour',
  nouveau: 'Soin absent de l’appli',
  retenue: 'Franchise / retenue (ignorée)',
  doublon: 'Doublon (ignoré)',
}

export default function Import() {
  const d = useDonnees()
  const { recharger } = useEtat()
  // Tout l'état de l'import est conservé si le téléphone ferme l'appli en arrière-plan.
  const [captures, setCaptures] = useEtatEcran<Capture[]>('import-captures', [])
  const [etape, setEtape] = useEtatEcran<'choix' | 'analyse' | 'resultats' | 'termine'>('import-etape', 'choix')
  const [erreur, setErreur] = useEtatEcran<string | null>('import-erreur', null)
  const [info, setInfo] = useState<string | null>(null)
  const [analyse, setAnalyse] = useEtatEcran<ResultatAnalyse | null>('import-analyse', null)
  const [selectionListe, setSelectionListe] = useEtatEcran<number[]>('import-selection', [])
  const selection = useMemo(() => new Set(selectionListe), [selectionListe])
  const setSelection = (v: SetStateAction<Set<number>>) =>
    setSelectionListe((avant) => [...(typeof v === 'function' ? v(new Set(avant)) : v)])
  const [beneficiairesChoisis, setBeneficiairesChoisis] = useEtatEcran<Record<number, string>>('import-beneficiaires', {})
  const [organismesChoisis, setOrganismesChoisis] = useEtatEcran<Record<number, string>>('import-organismes', {})
  // Données figées au moment de l'analyse : enregistrer les changements ne doit pas relancer le rapprochement.
  const [instantane, setInstantane] = useEtatEcran<Donnees | null>('import-instantane', null)
  // Identifiants des soins et remboursements à créer, fixés dès l'analyse : un enregistrement interrompu
  // puis relancé réécrit les mêmes lignes au lieu de créer des doublons.
  const [ids, setIds] = useEtatEcran<{ soin: string[]; remb: string[] }>('import-ids', { soin: [], remb: [] })
  const [nbAppliquees, setNbAppliquees] = useEtatEcran('import-nb', 0)
  const [enregistrement, setEnregistrement] = useEtatEcran('import-enregistrement', false)
  const entree = useRef<HTMLInputElement>(null)

  const resultat: Rapprochement | null = useMemo(
    () => (analyse && instantane ? rapprocher(analyse, instantane, organismesChoisis) : null),
    [analyse, instantane, organismesChoisis],
  )
  const nomOrganisme = (id: string | null | undefined) => d.organismes.find((o) => o.id === id)?.nom ?? '?'
  /** Une ligne ne peut être appliquée que si l'organisme et, pour un nouveau soin, la personne sont connus. */
  const applicable = (p: Proposition, i: number) =>
    p.type !== 'deja' && p.type !== 'retenue' && p.type !== 'doublon' && !!p.organismeId && (p.type !== 'nouveau' || !!(beneficiairesChoisis[i] ?? p.beneficiaireId))

  async function ajouterFichiers(fichiers: FileList | null) {
    if (!fichiers) return
    setErreur(null)
    const place = MAX_IMAGES - captures.length
    const liste = Array.from(fichiers).slice(0, place)
    if (fichiers.length > place) setErreur(`${MAX_IMAGES} fichiers maximum par analyse.`)
    try {
      const prets = await Promise.all(liste.map(preparerFichier))
      setCaptures((cs) => [...cs, ...prets.map((p) => ({ id: nouvelId(), ...p }))])
    } catch (e) {
      setErreur((e as Error).message)
    }
    if (entree.current) entree.current.value = ''
  }

  async function analyser() {
    if (captures.length === 0) return
    if (d.organismes.length === 0) {
      setErreur('Ajoutez d’abord vos caisses et mutuelles dans l’écran Famille.')
      return
    }
    setErreur(null)
    setEtape('analyse')
    try {
      const res = await avecReprise(
        () =>
          api.analyserReleve(
            captures.map((c) => c.image),
            d.organismes.map((o) => o.nom),
            d.beneficiaires.map((b) => b.prenom),
          ),
        () => setInfo('Connexion coupée pendant que l’appli était en arrière-plan : analyse relancée…'),
      )
      setInfo(null)
      const r = rapprocher(res, d)
      setIds({ soin: res.lignes.map(() => nouvelId()), remb: res.lignes.map(() => nouvelId()) })
      setInstantane(d)
      setAnalyse(res)
      setOrganismesChoisis({})
      setBeneficiairesChoisis({})
      setSelection(
        new Set(r.propositions.flatMap((p, i) => (['maj', 'ajout_ligne', 'nouveau'].includes(p.type) && !p.ambigu && p.organismeId && (p.type !== 'nouveau' || p.beneficiaireId) ? [i] : []))),
      )
      setEtape('resultats')
    } catch (e) {
      setInfo(null)
      setErreur((e as Error).message)
      setEtape('choix')
    }
  }

  // L'appli a été fermée par le téléphone pendant une analyse ou un enregistrement : on reprend.
  const repriseFaite = useRef(false)
  useEffect(() => {
    if (repriseFaite.current) return
    repriseFaite.current = true
    if (etape === 'analyse') {
      if (captures.length > 0) {
        setInfo('Analyse interrompue quand l’appli était en arrière-plan : reprise…')
        analyser()
      } else {
        setEtape('choix')
        setErreur('L’analyse a été interrompue : ajoutez de nouveau vos captures puis relancez-la.')
      }
    } else if (enregistrement && etape === 'resultats') {
      setInfo('Enregistrement interrompu quand l’appli était en arrière-plan : reprise…')
      appliquer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function basculer(i: number) {
    setSelection((s) => {
      const n = new Set(s)
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return n
    })
  }

  async function appliquer() {
    if (!resultat) return
    setErreur(null)
    const parSoin = new Map<string, { soin: Soin; lignes: Remboursement[] }>()
    // Nouveaux soins regroupés : la part Sécu et la part mutuelle d'un même acte donnent un seul soin.
    const nouveaux = new Map<string, { soin: Soin; lignes: Remboursement[] }>()
    const lignesDe = (soin: Soin) => {
      let e = parSoin.get(soin.id)
      if (!e) {
        e = { soin, lignes: d.remboursements.filter((r) => r.soin_id === soin.id).map((r) => ({ ...r })) }
        parSoin.set(soin.id, e)
      }
      return e.lignes
    }

    for (const i of selection) {
      const p = resultat.propositions[i]
      const l = p.ligne
      const organismeId = p.organismeId
      if (!organismeId || !applicable(p, i)) continue
      // Garde-fou : aucun montant négatif n'est enregistré (la base les refuse).
      const montant = Math.max(0, l.montant_rembourse ?? 0)
      const tiersPayant = l.paye_a === 'professionnel'
      const valeurs = tiersPayant
        ? { montant_attendu: montant, montant_recu: null, date_reception: null, tiers_payant: true }
        : { montant_recu: montant, date_reception: l.date_paiement ?? aujourdhuiIso(), tiers_payant: false }

      if ((p.type === 'maj' || p.type === 'ajout_ligne') && p.soin) {
        const lignes = lignesDe(p.soin)
        // 'maj' complète le remboursement attendu identifié ; 'ajout_ligne' ajoute un versement
        // (premier versement de cet organisme, ou versement complémentaire).
        const existante = p.type === 'maj' && p.remboursement ? lignes.find((r) => r.id === p.remboursement!.id) : undefined
        if (existante) Object.assign(existante, valeurs)
        else
          lignes.push({
            id: ids.remb[i] ?? nouvelId(), foyer_id: d.foyerId, soin_id: p.soin.id, organisme_id: organismeId,
            montant_attendu: montant, ...valeurs,
          })
      } else if (p.type === 'nouveau') {
        const beneficiaireId = (beneficiairesChoisis[i] ?? p.beneficiaireId)!
        const date = l.date_soin ?? aujourdhuiIso()
        // Même date et même montant payé = même dépense : un seul soin (parts Sécu et mutuelle réunies).
        const cle = l.montant_paye ? `${date}|${l.montant_paye.toFixed(2)}` : [beneficiaireId, date, normaliser(l.acte)].join('|')
        let groupe = nouveaux.get(cle)
        if (!groupe) {
          groupe = {
            soin: {
              id: ids.soin[i] ?? nouvelId(),
              foyer_id: d.foyerId,
              beneficiaire_id: beneficiaireId,
              date_soin: date,
              categorie: devinerCategorie(l.acte),
              praticien: l.praticien,
              montant_paye: Math.max(0, l.montant_paye ?? montant),
              notes: `Importé d’un relevé (${l.acte})`,
            },
            lignes: [],
          }
          nouveaux.set(cle, groupe)
        }
        // Plusieurs versements d'un même organisme sont gardés s'ils sont de montants différents.
        if (!groupe.lignes.some((r) => r.organisme_id === organismeId && Math.abs((r.montant_recu ?? r.montant_attendu) - montant) <= 0.005))
          groupe.lignes.push({
            id: ids.remb[i] ?? nouvelId(), foyer_id: d.foyerId, soin_id: groupe.soin.id, organisme_id: organismeId,
            montant_attendu: montant, ...valeurs,
          })
      }
    }

    setEnregistrement(true)
    let enregistres = 0
    try {
      for (const { soin, lignes } of [...parSoin.values(), ...nouveaux.values()]) {
        await avecReprise(
          () => api.enregistrerSoin(soin, lignes),
          () => setInfo('Connexion coupée pendant que l’appli était en arrière-plan : enregistrement repris…'),
        )
        enregistres++
      }
      await recharger()
      setNbAppliquees(enregistres)
      setEtape('termine')
    } catch (e) {
      await recharger()
      // Les identifiants étant fixés dès l'analyse, réappliquer réécrit les mêmes lignes sans doublon.
      setErreur(
        enregistres > 0
          ? `${(e as Error).message} — ${enregistres} soin(s) déjà enregistrés. Vous pouvez réappliquer sans risque de doublon.`
          : (e as Error).message,
      )
    } finally {
      setInfo(null)
      setEnregistrement(false)
    }
  }

  const prenom = (id: string | null | undefined) => d.beneficiaires.find((b) => b.id === id)?.prenom ?? '?'
  const nbSelection = resultat ? [...selection].filter((i) => applicable(resultat.propositions[i], i)).length : 0

  if (etape === 'termine') {
    return (
      <>
        <EnTete titre="Relevé importé" retour />
        <div className="vide">
          <strong>✓ {nbAppliquees} soin{nbAppliquees > 1 ? 's' : ''} mis à jour</strong>
          <p>Les remboursements du relevé ont été enregistrés.</p>
          <Link className="bouton bouton-plein" to="/soins">Voir les soins</Link>
          <button className="lien" onClick={() => { setCaptures([]); setAnalyse(null); setEtape('choix') }}>Importer un autre relevé</button>
        </div>
      </>
    )
  }

  return (
    <>
      <EnTete titre="Importer un relevé" retour />
      {erreur && <div className="alerte alerte-erreur">{erreur}</div>}
      {info && <div className="alerte">{info}</div>}

      {etape !== 'resultats' && (
        <>
          <section className="carte formulaire">
            <p className="discret">
              Ajoutez des captures d’écran ou les PDF d’un décompte Ameli ou d’un relevé de mutuelle (6 fichiers maximum, PDF de 5 Mo maximum). L’appli reconnaît l’organisme, lit chaque ligne et la compare à vos soins.
            </p>

            <div className="vignettes">
              {captures.map((c) => (
                <div key={c.id} className="vignette">
                  {c.apercu ? (
                    <img src={c.apercu} alt="Capture du relevé" />
                  ) : (
                    <div className="vignette-pdf"><span>PDF</span><small>{c.nom}</small></div>
                  )}
                  {etape === 'choix' && (
                    <button className="vignette-suppr" aria-label="Retirer le fichier" onClick={() => setCaptures((cs) => cs.filter((x) => x.id !== c.id))}>✕</button>
                  )}
                </div>
              ))}
              {captures.length < MAX_IMAGES && etape === 'choix' && (
                <button className="vignette vignette-ajout" onClick={() => entree.current?.click()}>
                  <span>+</span>
                  {captures.length === 0 ? 'Captures ou PDF' : 'Ajouter'}
                </button>
              )}
            </div>
            <input ref={entree} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={(e) => ajouterFichiers(e.target.files)} />

            <button className="bouton bouton-plein" disabled={captures.length === 0 || etape === 'analyse'} onClick={analyser}>
              {etape === 'analyse' ? <><span className="spinner spinner-clair" /> Analyse en cours…</> : 'Analyser le relevé'}
            </button>
            {etape === 'analyse' && <p className="discret centre">Comptez 20 à 60 secondes.</p>}
          </section>
          <p className="discret petit centre">
            {api.mode === 'demo'
              ? 'Mode démo : le relevé est simulé, les fichiers ne sont pas lus.'
              : 'Les fichiers sont envoyés à Claude (Anthropic) pour être lus, puis oubliés : ils ne sont pas enregistrés.'}
          </p>
        </>
      )}

      {etape === 'resultats' && resultat && analyse && (
        <>
          <section className="carte">
            <div className="carte-titre">
              <h2>Résultat de l’analyse</h2>
              <button className="lien" onClick={() => setEtape('choix')}>Modifier</button>
            </div>
            <p className="discret">
              {resultat.organismesDetectes.length > 0
                ? `Organisme${resultat.organismesDetectes.length > 1 ? 's' : ''} reconnu${resultat.organismesDetectes.length > 1 ? 's' : ''} : ${resultat.organismesDetectes.join(', ')}`
                : 'Organisme non reconnu : précisez-le sur chaque ligne.'}
            </p>
            <div className="compteurs">
              {(['maj', 'ajout_ligne', 'nouveau', 'deja', 'doublon', 'retenue'] as const).map((t) => {
                const n = resultat.propositions.filter((p) => p.type === t).length
                return n > 0 ? <span key={t} className={`compteur compteur-${t}`}>{n} · {LIBELLES[t]}</span> : null
              })}
              {resultat.absents.length > 0 && <span className="compteur compteur-absent">{resultat.absents.length} · Absent du relevé</span>}
            </div>
            {analyse.remarques && <p className="discret petit">ℹ︎ {analyse.remarques}</p>}
            {analyse.lignes.length === 0 && <p className="discret">Aucune ligne de remboursement n’a été trouvée dans ces fichiers.</p>}
          </section>

          {resultat.propositions.map((p, i) => {
            const l = p.ligne
            const coche = selection.has(i)
            const ecart = p.remboursement && l.montant_rembourse !== null && Math.abs(p.remboursement.montant_attendu - l.montant_rembourse) > 0.05
            return (
              <section key={i} className={`carte proposition proposition-${p.type}` + (coche ? ' cochee' : '')}>
                <label className="proposition-tete">
                  <input type="checkbox" checked={coche} disabled={!applicable(p, i)} onChange={() => basculer(i)} />
                  <div className="ligne-texte">
                    <strong>{l.acte}</strong>
                    <small>
                      {l.beneficiaire ?? 'Bénéficiaire ?'} · {formatDate(l.date_soin)}{l.praticien ? ` · ${l.praticien}` : ''}
                    </small>
                  </div>
                  <div className="ligne-montant">
                    <strong>{l.montant_rembourse === null ? '—' : formatEuros(l.montant_rembourse)}</strong>
                    <small>{l.montant_paye !== null ? `sur ${formatEuros(l.montant_paye)}` : ''}</small>
                  </div>
                </label>
                <div className="proposition-action">
                  {p.organismeId && <span className="badge badge-organisme">{nomOrganisme(p.organismeId)}</span>}
                  <span className={`badge badge-prop-${p.type}`}>{LIBELLES[p.type]}</span>
                  {p.ambigu && <span className="badge badge-partiel">À vérifier</span>}
                  {l.paye_a === 'professionnel' && <span className="badge badge-tiers_payant">Tiers payant</span>}
                </div>
                {!p.organismeId && (
                  <div className="proposition-detail">
                    <select
                      value={organismesChoisis[i] ?? ''}
                      onChange={(e) => {
                        const id = e.target.value
                        setOrganismesChoisis((o) => {
                          const n = { ...o }
                          if (id) n[i] = id
                          else delete n[i]
                          return n
                        })
                        if (id) setSelection((s) => new Set(s).add(i))
                      }}
                    >
                      <option value="">Quel organisme a payé ? (obligatoire)</option>
                      {d.organismes.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
                    </select>
                  </div>
                )}
                {p.soin && (
                  <p className="proposition-detail">
                    {p.type === 'doublon'
                      ? 'Même date et même montant qu’une autre ligne, déjà prise en compte : '
                      : p.type === 'deja' ? 'Correspond à ' : p.type === 'ajout_ligne'
                        ? d.remboursements.some((r) => r.soin_id === p.soin!.id && r.organisme_id === p.organismeId)
                          ? 'Nouveau versement de cet organisme pour le soin '
                          : 'Ajouter ce remboursement au soin '
                        : 'Soin : '}
                    <Link to={`/soins/${p.soin.id}`} className="lien">
                      {p.soin.categorie} de {prenom(p.soin.beneficiaire_id)} du {formatDate(p.soin.date_soin)}
                    </Link>
                    {ecart && p.remboursement && (
                      <span className="rouge"> · attendu {formatEuros(p.remboursement.montant_attendu)}, écart {formatEuros((l.montant_rembourse ?? 0) - p.remboursement.montant_attendu)}</span>
                    )}
                  </p>
                )}
                {p.type === 'nouveau' && p.organismeId && (
                  <div className="proposition-detail">
                    <p className="discret">Aucun soin correspondant : il sera créé ({devinerCategorie(l.acte)}).</p>
                    {!p.beneficiaireId && (
                      <select
                        value={beneficiairesChoisis[i] ?? ''}
                        onChange={(e) => {
                          setBeneficiairesChoisis((b) => ({ ...b, [i]: e.target.value }))
                          if (e.target.value) setSelection((s) => new Set(s).add(i))
                        }}
                      >
                        <option value="">Pour qui ? (obligatoire)</option>
                        {d.beneficiaires.map((b) => <option key={b.id} value={b.id}>{b.prenom}</option>)}
                      </select>
                    )}
                  </div>
                )}
              </section>
            )
          })}

          {resultat.absents.length > 0 && (
            <section className="carte">
              <h2>Attendus mais absents de ce relevé</h2>
              <p className="discret">Soins de la période couverte pour lesquels l’organisme n’a encore rien versé.</p>
              <ul className="liste">
                {resultat.absents.map(({ soin, remboursement }) => (
                  <li key={remboursement.id}>
                    <Link to={`/soins/${soin.id}`} className="ligne">
                      <div className="ligne-texte">
                        <strong>{soin.categorie}</strong>
                        <small>{prenom(soin.beneficiaire_id)} · {formatDate(soin.date_soin)} · {nomOrganisme(remboursement.organisme_id)}</small>
                      </div>
                      <div className="ligne-montant">
                        <strong>{formatEuros(remboursement.montant_attendu)}</strong>
                        <small>attendu</small>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="actions-bas actions-collantes">
            <button className="bouton bouton-plein" disabled={nbSelection === 0 || enregistrement} onClick={appliquer}>
              {enregistrement ? 'Enregistrement…' : `Appliquer ${nbSelection} modification${nbSelection > 1 ? 's' : ''}`}
            </button>
          </div>
        </>
      )}
    </>
  )
}
