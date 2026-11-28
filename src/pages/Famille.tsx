import { Link } from 'react-router-dom'
import { EnTete, Pastille } from '../components/ui'
import { useDonnees } from '../store'

function age(naissance: string | null) {
  if (!naissance) return null
  const n = new Date(naissance + 'T00:00:00')
  const a = new Date()
  let ans = a.getFullYear() - n.getFullYear()
  if (a.getMonth() < n.getMonth() || (a.getMonth() === n.getMonth() && a.getDate() < n.getDate())) ans--
  return ans
}

export default function Famille() {
  const d = useDonnees()
  const orgNom = (id: string) => d.organismes.find((o) => o.id === id)?.nom ?? '?'
  const obligatoires = d.organismes.filter((o) => o.type === 'obligatoire')
  const complementaires = d.organismes.filter((o) => o.type === 'complementaire')

  return (
    <>
      <EnTete titre="Famille" />

      <section className="carte">
        <div className="carte-titre">
          <h2>Caisses et mutuelles</h2>
          <Link className="bouton bouton-petit" to="/organismes/nouveau">+ Ajouter</Link>
        </div>
        {d.organismes.length === 0 && (
          <p className="discret">Ajoutez vos caisses d’assurance maladie (CPAM, MSA…) et vos mutuelles.</p>
        )}
        {[{ titre: 'Assurance maladie', liste: obligatoires }, { titre: 'Complémentaires', liste: complementaires }].map(
          (g) =>
            g.liste.length > 0 && (
              <div key={g.titre}>
                <h3 className="sous-titre">{g.titre}</h3>
                <ul className="liste">
                  {g.liste.map((o) => {
                    const nb = d.couvertures.filter((c) => c.organisme_id === o.id).length
                    return (
                      <li key={o.id}>
                        <Link to={`/organismes/${o.id}`} className="ligne">
                          <div className="ligne-texte">
                            <strong>{o.nom}</strong>
                            <small>{nb} personne{nb > 1 ? 's' : ''} couverte{nb > 1 ? 's' : ''} · retard après {o.delai_jours} j</small>
                          </div>
                          <span className="chevron">›</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ),
        )}
      </section>

      <section className="carte">
        <div className="carte-titre">
          <h2>Ayants droit</h2>
          <Link className="bouton bouton-petit" to="/famille/nouveau">+ Ajouter</Link>
        </div>
        {d.beneficiaires.length === 0 && <p className="discret">Ajoutez chaque membre de la famille.</p>}
        <ul className="liste">
          {d.beneficiaires.map((b) => {
            const couv = d.couvertures.filter((c) => c.beneficiaire_id === b.id).sort((x, y) => x.ordre - y.ordre)
            const a = age(b.date_naissance)
            return (
              <li key={b.id}>
                <Link to={`/famille/${b.id}`} className="ligne">
                  <Pastille beneficiaire={b} taille={40} />
                  <div className="ligne-texte">
                    <strong>{b.prenom} {b.nom ?? ''}{a !== null ? <span className="discret"> · {a} ans</span> : null}</strong>
                    <small>{couv.length > 0 ? couv.map((c) => orgNom(c.organisme_id)).join(' + ') : 'Aucune couverture'}</small>
                  </div>
                  <span className="chevron">›</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}
