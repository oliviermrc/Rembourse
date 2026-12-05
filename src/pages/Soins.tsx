import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, EnTete, Pastille, Vide } from '../components/ui'
import { bilanSoin, estEnAttente, soinsEnDouble, type BilanSoin } from '../lib/calculs'
import { formatDate, formatEuros, formatMois } from '../lib/format'
import { useDonnees } from '../store'

type FiltreStatut = '' | 'attente' | 'retard' | 'regle'

export default function Soins() {
  const d = useDonnees()
  const [params, setParams] = useSearchParams()
  const beneficiaire = params.get('beneficiaire') ?? ''
  const organisme = params.get('organisme') ?? ''
  const statut = (params.get('statut') ?? '') as FiltreStatut
  const recherche = params.get('q') ?? ''
  const seulementDoublons = params.get('doublons') === '1'
  const doublons = useMemo(() => soinsEnDouble(d.soins), [d.soins])

  const changer = (cle: string, valeur: string) => {
    const p = new URLSearchParams(params)
    if (valeur) p.set(cle, valeur)
    else p.delete(cle)
    setParams(p, { replace: true })
  }

  const bilans = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return d.soins
      .map((s) => bilanSoin(s, d))
      .filter((b) => {
        if (seulementDoublons && !doublons.has(b.soin.id)) return false
        if (beneficiaire && b.soin.beneficiaire_id !== beneficiaire) return false
        const lignes = organisme ? b.lignes.filter((l) => l.r.organisme_id === organisme) : b.lignes
        if (organisme && lignes.length === 0) return false
        // Sans filtre d'organisme, le statut du soin compte : un reste à charge positif est encore à percevoir.
        const statuts = organisme && !b.soin.solde ? lignes.map((l) => l.statut) : [b.statut]
        if (statut === 'attente' && !statuts.some((s) => s !== 'aucun' && estEnAttente(s))) return false
        if (statut === 'retard' && !statuts.includes('retard')) return false
        if (statut === 'regle' && statuts.some((s) => s !== 'aucun' && estEnAttente(s))) return false
        if (q) {
          const texte = [b.soin.categorie, b.soin.praticien, b.soin.notes].join(' ').toLowerCase()
          if (!texte.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => b.soin.date_soin.localeCompare(a.soin.date_soin))
  }, [d, beneficiaire, organisme, statut, recherche, seulementDoublons, doublons])

  const parMois = useMemo(() => {
    const groupes: { mois: string; bilans: BilanSoin[] }[] = []
    for (const b of bilans) {
      const m = b.soin.date_soin.slice(0, 7)
      const g = groupes[groupes.length - 1]
      if (g && g.mois === m) g.bilans.push(b)
      else groupes.push({ mois: m, bilans: [b] })
    }
    return groupes
  }, [bilans])

  const somme = (liste: BilanSoin[]) => ({
    paye: liste.reduce((t, b) => t + b.soin.montant_paye, 0),
    reste: liste.reduce((t, b) => t + b.resteACharge, 0),
  })
  const total = somme(bilans)
  const ben = (id: string) => d.beneficiaires.find((b) => b.id === id)
  const org = (id: string) => d.organismes.find((o) => o.id === id)
  const filtreActif = beneficiaire || organisme || statut || recherche || seulementDoublons

  return (
    <>
      <EnTete
        titre="Soins"
        action={
          <>
            <Link className="bouton bouton-petit" to="/import">Importer</Link>
            <Link className="bouton bouton-petit bouton-plein" to="/soins/nouveau">+ Ajouter</Link>
          </>
        }
      />

      {doublons.size > 0 && !seulementDoublons && (
        <button className="alerte alerte-doublons" onClick={() => changer('doublons', '1')}>
          ⚠️ {doublons.size} soins ont la même date et le même montant qu’un autre : doublons possibles. <u>Les voir</u>
        </button>
      )}
      {seulementDoublons && (
        <div className="alerte">
          Doublons possibles (même date, même montant). Ouvrez le soin en trop et supprimez-le.
        </div>
      )}
      <div className="filtres">
        <input type="search" placeholder="Rechercher (praticien, type…)" value={recherche} onChange={(e) => changer('q', e.target.value)} />
        <div className="filtres-ligne">
          <select value={beneficiaire} onChange={(e) => changer('beneficiaire', e.target.value)} aria-label="Personne">
            <option value="">Toute la famille</option>
            {d.beneficiaires.map((b) => <option key={b.id} value={b.id}>{b.prenom}</option>)}
          </select>
          <select value={organisme} onChange={(e) => changer('organisme', e.target.value)} aria-label="Organisme">
            <option value="">Tous organismes</option>
            {d.organismes.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
          </select>
          <select value={statut} onChange={(e) => changer('statut', e.target.value)} aria-label="Statut">
            <option value="">Tous statuts</option>
            <option value="attente">En attente</option>
            <option value="retard">En retard</option>
            <option value="regle">Réglés</option>
          </select>
        </div>
        {filtreActif && (
          <div className="filtres-resume">
            {bilans.length} soin{bilans.length > 1 ? 's' : ''} · payé {formatEuros(total.paye)} · reste à charge {formatEuros(total.reste)}
            <button className="lien" onClick={() => setParams({}, { replace: true })}>Effacer les filtres</button>
          </div>
        )}
      </div>

      {d.soins.length === 0 ? (
        <Vide titre="Aucun soin" texte="Ajoutez votre premier soin pour suivre ses remboursements." lien="/soins/nouveau" libelle="Ajouter un soin" />
      ) : bilans.length === 0 ? (
        <Vide titre="Aucun résultat" texte="Aucun soin ne correspond à ces filtres." />
      ) : (
        parMois.map((g) => (
          <section key={g.mois} className="groupe">
            <h3 className="groupe-titre">
              <span>{formatMois(g.mois)}</span>
              <span className="groupe-totaux">
                payé {formatEuros(somme(g.bilans).paye)} · reste {formatEuros(somme(g.bilans).reste)}
              </span>
            </h3>
            <ul className="liste carte">
              {g.bilans.map((b) => (
                <li key={b.soin.id}>
                  <Link to={`/soins/${b.soin.id}`} className="ligne">
                    <Pastille beneficiaire={ben(b.soin.beneficiaire_id)} />
                    <div className="ligne-texte">
                      <strong>{b.soin.categorie}</strong>
                      <small>
                        {ben(b.soin.beneficiaire_id)?.prenom} · {formatDate(b.soin.date_soin)}
                        {b.soin.praticien ? ` · ${b.soin.praticien}` : ''}
                      </small>
                      <span className="puces">
                        <Badge statut={b.statut} />
                        {b.lignes.map((l) => (
                          <span key={l.r.id} className={`puce puce-${l.statut}`} title={org(l.r.organisme_id)?.nom}>
                            {org(l.r.organisme_id)?.nom}
                          </span>
                        ))}
                      </span>
                    </div>
                    <div className="montants-soin">
                      <div>
                        <small>Payé</small>
                        <strong>{formatEuros(b.soin.montant_paye)}</strong>
                      </div>
                      <div className={b.resteACharge > 0.005 && !b.soin.solde ? 'reste-du' : 'reste-solde'}>
                        <small>Reste à charge</small>
                        <strong>{formatEuros(b.resteACharge)}</strong>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  )
}
