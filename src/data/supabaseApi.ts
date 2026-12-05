import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { Api, Utilisateur } from './api'
import type { Donnees, Foyer, Remboursement, Soin, Table } from '../types'
import type { ResultatAnalyse } from '../lib/rapprochement'

const versUtilisateur = (u: User | null | undefined): Utilisateur | null =>
  u ? { id: u.id, email: u.email ?? null } : null

function verifier<R extends { data?: unknown; error: { message: string } | null }>(res: R): NonNullable<R['data']> {
  if (res.error) throw new Error(traduireErreur(res.error.message))
  return res.data as NonNullable<R['data']>
}

function traduireErreur(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'E-mail ou mot de passe incorrect.'
  if (m.includes('email not confirmed')) return 'Adresse e-mail non confirmée : cliquez sur le lien reçu par e-mail.'
  if (m.includes('user already registered')) return 'Un compte existe déjà avec cette adresse.'
  if (m.includes('password should be at least')) return 'Le mot de passe doit contenir au moins 6 caractères.'
  if (m.includes('code invalide')) return "Code d'invitation invalide."
  if (m.includes('invalid path specified'))
    return 'Adresse Supabase incorrecte : vérifiez la variable VITE_SUPABASE_URL (https://xxxx.supabase.co).'
  if (m.includes('invalid api key') || m.includes('no api key'))
    return 'Clé Supabase incorrecte : vérifiez la variable VITE_SUPABASE_ANON_KEY (clé « anon »).'
  if (m.includes('violates check constraint'))
    return 'Une valeur refusée par la base (montant négatif par exemple) a empêché l’enregistrement.'
  if (m.includes('failed to fetch')) return 'Connexion au serveur impossible. Vérifiez votre réseau.'
  return message
}

export function creerApiSupabase(url: string, cle: string): Api {
  const sb: SupabaseClient = createClient(url, cle, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })
  const redirection = () => window.location.origin + window.location.pathname

  return {
    mode: 'supabase',

    async utilisateurCourant() {
      const { data } = await sb.auth.getSession()
      return versUtilisateur(data.session?.user)
    },

    surChangementSession(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, session) => cb(versUtilisateur(session?.user)))
      return () => data.subscription.unsubscribe()
    },

    async connexion(email, motDePasse) {
      verifier(await sb.auth.signInWithPassword({ email, password: motDePasse }))
    },

    async inscription(email, motDePasse) {
      const data = verifier(
        await sb.auth.signUp({ email, password: motDePasse, options: { emailRedirectTo: redirection() } }),
      )
      return !data.session
    },

    async motDePasseOublie(email) {
      verifier(await sb.auth.resetPasswordForEmail(email, { redirectTo: redirection() }))
    },

    async deconnexion() {
      await sb.auth.signOut()
    },

    async mesFoyers() {
      return verifier(await sb.from('foyers').select('id, nom, code_invitation').order('created_at')) as Foyer[]
    },

    async creerFoyer(nom) {
      return verifier(await sb.rpc('creer_foyer', { p_nom: nom })) as string
    },

    async rejoindreFoyer(code) {
      return verifier(await sb.rpc('rejoindre_foyer', { p_code: code.trim().toUpperCase() })) as string
    },

    async renommerFoyer(foyerId, nom) {
      verifier(await sb.from('foyers').update({ nom }).eq('id', foyerId))
    },

    async charger(foyerId) {
      const parFoyer = (t: string) => sb.from(t).select('*').eq('foyer_id', foyerId)
      const [organismes, beneficiaires, couvertures, soins, remboursements, membres] = await Promise.all([
        parFoyer('organismes').order('nom'),
        parFoyer('beneficiaires').order('date_naissance', { nullsFirst: false }),
        parFoyer('couvertures').order('ordre'),
        parFoyer('soins').order('date_soin', { ascending: false }),
        parFoyer('remboursements'),
        sb.from('foyer_membres').select('foyer_id, user_id, email').eq('foyer_id', foyerId),
      ])
      const nombre = (v: unknown) => (v === null || v === undefined ? null : Number(v))
      return {
        organismes: verifier(organismes),
        beneficiaires: verifier(beneficiaires),
        couvertures: verifier(couvertures),
        // Postgres renvoie les numeric sous forme de texte : on les convertit.
        soins: verifier(soins).map((s: Soin) => ({ ...s, montant_paye: Number(s.montant_paye) })),
        remboursements: verifier(remboursements).map((r: Remboursement) => ({
          ...r,
          montant_attendu: Number(r.montant_attendu),
          montant_recu: nombre(r.montant_recu),
        })),
        membres: verifier(membres),
      } as Donnees
    },

    async enregistrer(table, ligne) {
      verifier(await sb.from(table).upsert(ligne))
    },

    async supprimer(table: Table, id: string) {
      verifier(await sb.from(table).delete().eq('id', id))
    },

    async enregistrerSoin(soin, remboursements) {
      const res = await sb.from('soins').upsert(soin)
      if (res.error && /solde/i.test(res.error.message) && /column/i.test(res.error.message)) {
        // Base pas encore mise à jour (colonne « solde » absente) : sans case cochée, on enregistre sans elle.
        if (soin.solde)
          throw new Error(
            'Pour solder un soin, la base doit être mise à jour : dans Supabase › SQL Editor, exécutez ' +
              '« alter table public.soins add column if not exists solde boolean not null default false; ».',
          )
        const { solde: _ignore, ...sansSolde } = soin
        verifier(await sb.from('soins').upsert(sansSolde))
      } else verifier(res)
      const gardes = remboursements.map((r) => r.id)
      let suppression = sb.from('remboursements').delete().eq('soin_id', soin.id)
      if (gardes.length > 0) suppression = suppression.not('id', 'in', `(${gardes.join(',')})`)
      verifier(await suppression)
      if (remboursements.length > 0) verifier(await sb.from('remboursements').upsert(remboursements))
    },

    async analyserReleve(images, organismes, prenoms) {
      const { data, error } = await sb.functions.invoke('analyser-releve', { body: { images, organismes, prenoms } })
      if (error) {
        // Le message utile est dans le corps de la réponse d'erreur de la fonction.
        let detail: string | null = null
        const contexte = (error as { context?: Response }).context
        if (contexte && typeof contexte.json === 'function') {
          try {
            detail = ((await contexte.json()) as { erreur?: string }).erreur ?? null
          } catch {
            /* corps illisible */
          }
        }
        if (detail?.startsWith('Requête invalide'))
          detail = 'La fonction « analyser-releve » de Supabase n’est pas à jour : recollez-y la dernière version du code.'
        if (!detail && /not found|404/i.test(error.message))
          detail = "La fonction « analyser-releve » n'est pas encore déployée dans Supabase."
        throw new Error(detail ?? traduireErreur(error.message))
      }
      return data as ResultatAnalyse
    },
  }
}
