# Rembourse

Application web, utilisable sur téléphone, pour suivre les **remboursements santé** d'une famille : Sécurité sociale (plusieurs caisses possibles), mutuelles et surcomplémentaires, pour chaque ayant droit.

## Fonctionnalités

- **Famille** : les ayants droit, chacun rattaché à ses organismes dans l'ordre de remboursement (assurance maladie → mutuelle → surcomplémentaire).
- **Organismes** : caisses (CPAM, MSA…) et complémentaires, chacune avec un délai au-delà duquel un remboursement est signalé en retard.
- **Soins** : date, personne, type, praticien et montant payé. Les organismes de la personne sont pré-remplis. Pour chacun : montant attendu, montant reçu, date de réception et tiers payant.
- **Tableau de bord** : reste à recevoir, retards, bilan annuel (dépenses, remboursé, reste à charge), répartition par organisme et par personne.
- **Filtres** par personne, organisme et statut, avec recherche.
- **Partage** : plusieurs comptes (un par téléphone) rejoignent le même foyer avec un code d'invitation.
- **Import de relevés** : captures d'écran ou PDF de décomptes Ameli et de relevés de mutuelle. Claude lit chaque ligne, l'appli la rapproche de vos soins et propose de marquer les remboursements reçus, de créer les soins manquants et de signaler les remboursements attendus absents du relevé.
- **Export CSV** compatible Excel.
- **Installable** sur l'écran d'accueil (PWA), avec mode sombre.

Sans configuration Supabase, l'appli démarre en **mode démo** : une famille fictive, avec des données stockées dans le navigateur.

## Technique

- React 18, TypeScript et Vite. PWA avec `vite-plugin-pwa`.
- [Supabase](https://supabase.com) pour les comptes et la base PostgreSQL. Des règles RLS limitent l'accès aux données aux membres du foyer.
- Hébergement statique sur GitHub Pages, déployé par GitHub Actions.

```bash
npm install
npm run dev        # http://localhost:5173 (mode démo sans .env.local)
npm test           # tests des calculs
npm run build
```

## Mise en ligne (une seule fois)

### 1. Créer la base Supabase

1. Créez un compte sur [supabase.com](https://supabase.com), puis **New project**. Choisissez une région européenne (Paris ou Frankfurt).
2. Dans **SQL Editor → New query**, collez le contenu de [`supabase/schema.sql`](supabase/schema.sql), puis **Run**.
3. Dans **Project Settings → API**, notez l'**URL du projet** et la clé **anon / publishable**. Cette clé est publique par conception : la sécurité repose sur les règles RLS.
4. Dans **Authentication → URL Configuration**, mettez l'adresse de l'appli (voir l'étape 2), par exemple `https://oliviermrc.github.io/Rembourse/`, dans **Site URL** et dans **Redirect URLs**.

### 2. Publier l'appli sur GitHub Pages

1. Dans le dépôt GitHub, allez dans **Settings → Secrets and variables → Actions → onglet Variables**, puis créez :
   - `VITE_SUPABASE_URL` : l'URL du projet Supabase ;
   - `VITE_SUPABASE_ANON_KEY` : la clé anon / publishable.
2. Dans **Settings → Pages → Source**, choisissez **GitHub Actions**.
3. Chaque push sur `main` déploie l'appli. Vous pouvez aussi lancer le déploiement à la main : **Actions → Déploiement GitHub Pages → Run workflow**.

> GitHub Pages sur un dépôt **privé** nécessite un abonnement GitHub payant. Si le dépôt est privé et gratuit, deux solutions : le rendre public (seul le code est visible, les données restent dans Supabase), ou héberger `dist/` sur Netlify ou Vercel.

### 3. Activer l'import de relevés (facultatif)

L'import utilise Claude (API Anthropic), appelé par une fonction Supabase qui garde la clé API à l'abri. Les fichiers ne sont pas enregistrés. Le modèle utilisé (Claude Haiku 5.5) revient à moins d'un centime par relevé.

1. Sur [console.anthropic.com](https://console.anthropic.com), créez un compte, ajoutez quelques euros de crédit (**Billing**), puis créez une clé dans **API Keys**.
2. Dans Supabase, allez dans **Edge Functions → Secrets** et ajoutez `ANTHROPIC_API_KEY` avec cette clé.
3. Toujours dans **Edge Functions**, faites **Deploy a new function → Via Editor**. Nommez la fonction **`analyser-releve`**, remplacez le code proposé par le contenu de [`supabase/functions/analyser-releve/index.ts`](supabase/functions/analyser-releve/index.ts), puis **Deploy**. Laissez la vérification JWT activée : seuls les utilisateurs connectés peuvent appeler la fonction.

### 4. Utiliser l'appli à plusieurs

1. Ouvrez l'appli sur votre téléphone, créez un compte, puis créez le foyer.
2. Dans **Famille**, ajoutez les caisses et mutuelles, puis les ayants droit avec leurs couvertures.
3. Dans **Réglages → Inviter un proche**, envoyez le code. L'autre personne crée son compte et saisit le code : vous partagez alors les mêmes données.
4. Pour l'installer sur l'écran d'accueil : Safari → **Partager → Sur l'écran d'accueil**, ou Chrome → **⋮ → Installer l'application**.
