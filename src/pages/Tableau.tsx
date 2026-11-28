import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, EnTete, Pastille, Vide } from '../components/ui'
import { bilanSoin, synthese } from '../lib/calculs'
import { formatDate, formatEuros } from '../lib/format'
import { useDonnees, useEtat } from '../store'

export default function Tableau() {
  const d = useDonnees()
  const { foyer } = useEtat()
  const anneeCourante = new Date().getFullYear()
  const annees = useMemo(() => {
    const a = new Set(d.soins.map((s) => Number(s.date_soin.slice(0, 4))))
    a.add(anneeCourante)
    return [...a].sort((x, y) => y - x)
  }, [d.soins, anneeCourante])
  const [annee, setAnnee] = useState<number | null>(anneeCourante)

  const s = useMemo(() => synthese(d, annee), [d, annee])
  const enAttente = useMemo(
    () =>
      d.soins
        .map((soin) => bilanSoin(soin, d))
        .filter((b) => b.statut === 'retard' || b.statut === 'attente')
        .sort((a, b) => (a.statut === b.statut ? a.soin.date_soin.localeCompare(b.soin.date_soin) : a.statut === 'retard' ? -1 : 1))
        .slice(0, 6),
    [d],
  )

  if (d.beneficiaires.length === 0 || d.organismes.length === 0) {
    return (
      <>
        <EnTete titre={foyer?.nom ?? 'Accueil'} />
        <Vide
          titre="Commencez par la famille"
          texte="Ajoutez les membres de la famille, puis leurs caisses d’assurance maladie et leurs mutuelles."
          lien="/famille"
          libelle="Configurer la famille"
        />
      </>
    )
  }

  const nomBen = (id: string) => d.beneficiaires.find((b) => b.id === id)

  return (
    <>
      <EnTete titre={foyer?.nom ?? 'Accueil'} />

      <section className="grille-chiffres">
        <Link to="/soins?statut=attente" className="chiffre chiffre-principal">
          <span>Reste à recevoir</span>
          <strong>{formatEuros(s.aRecevoir)}</strong>
        </Link>
        <Link to="/soins?statut=retard" className={'chiffre' + (s.nbEnRetard > 0 ? ' chiffre-alerte' : '')}>
          <span>En retard</span>
          <strong>{s.nbEnRetard}</strong>
          <small>{formatEuros(s.montantEnRetard)}</small>
        </Link>
      </section>

      <Link to="/import" className="carte carte-import">
        <span className="carte-import-icone" aria-hidden>📄</span>
        <div className="ligne-texte">
          <strong>Importer un relevé</strong>
          <small>Captures Ameli ou mutuelle : l’appli coche ce qui a été remboursé.</small>
        </div>
        <span className="chevron">›</span>
      </Link>

      <section className="carte">
        <div className="carte-titre">
          <h2>Bilan</h2>
          <select value={annee ?? ''} onChange={(e) => setAnnee(e.target.value ? Number(e.target.value) : null)} aria-label="Année">
            {annees.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
            <option value="">Toutes les années</option>
          </select>
        </div>
        <dl className="bilan">
          <div><dt>Dépenses de santé</dt><dd>{formatEuros(s.depenses)}</dd></div>
          <div><dt>Remboursé</dt><dd className="vert">{formatEuros(s.rembourse)}</dd></div>
          <div><dt>Reste à charge</dt><dd>{formatEuros(s.resteACharge)}</dd></div>
        </dl>
      </section>

      <section className="carte">
        <h2>Par organisme</h2>
        <ul className="liste">
          {s.parOrganisme.map(({ organisme, aRecevoir, enRetard }) => (
            <li key={organisme.id}>
              <Link to={`/soins?organisme=${organisme.id}`} className="ligne">
                <div className="ligne-texte">
                  <strong>{organisme.nom}</strong>
                  <small>{organisme.type === 'obligatoire' ? 'Assurance maladie' : 'Complémentaire'}</small>
                </div>
                <div className="ligne-montant">
                  <strong>{formatEuros(aRecevoir)}</strong>
                  {enRetard > 0 && <small className="rouge">dont {formatEuros(enRetard)} en retard</small>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="carte">
        <h2>Par personne</h2>
        <ul className="liste">
          {s.parBeneficiaire.map((p) => {
            const b = nomBen(p.beneficiaireId)
            return (
              <li key={p.beneficiaireId}>
                <Link to={`/soins?beneficiaire=${p.beneficiaireId}`} className="ligne">
                  <Pastille beneficiaire={b} />
                  <div className="ligne-texte">
                    <strong>{b?.prenom}</strong>
                    <small>{formatEuros(p.depenses)} de soins · reste à charge {formatEuros(p.resteACharge)}</small>
                  </div>
                  <div className="ligne-montant">
                    <strong>{formatEuros(p.aRecevoir)}</strong>
                    <small>à recevoir</small>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="carte">
        <div className="carte-titre">
          <h2>À surveiller</h2>
          <Link to="/soins?statut=attente" className="lien">Tout voir</Link>
        </div>
        {enAttente.length === 0 ? (
          <p className="discret">Aucun remboursement en attente. 🎉</p>
        ) : (
          <ul className="liste">
            {enAttente.map((b) => (
              <li key={b.soin.id}>
                <Link to={`/soins/${b.soin.id}`} className="ligne">
                  <Pastille beneficiaire={nomBen(b.soin.beneficiaire_id)} />
                  <div className="ligne-texte">
                    <strong>{b.soin.categorie}</strong>
                    <small>{nomBen(b.soin.beneficiaire_id)?.prenom} · {formatDate(b.soin.date_soin)}</small>
                  </div>
                  <div className="ligne-montant">
                    <strong>{formatEuros(b.aRecevoir)}</strong>
                    <Badge statut={b.statut} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
