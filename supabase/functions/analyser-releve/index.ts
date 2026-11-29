// Fonction Supabase « analyser-releve » : lit des captures ou PDF de relevés Sécu / mutuelle avec Claude
// et renvoie les lignes de remboursement sous forme structurée.
// Les fichiers ne sont pas conservés : ils transitent uniquement vers l'API Anthropic.
//
// Secret requis (Supabase > Edge Functions > Secrets) : ANTHROPIC_API_KEY

import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0'
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk@1.14.0/helpers/zod'
import { z } from 'npm:zod@4.6.7'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Réglages choisis pour consommer le moins de tokens possible :
// Claude Haiku 5.5 (le modèle le moins cher, adapté à l'extraction), effort minimal, sans réflexion préalable.
// Si la lecture des relevés manque de fiabilité, passer à 'claude-sonnet-5-5' ou réactiver la réflexion.
const MODELE = 'claude-haiku-5-5'
const MAX_TOKENS_SORTIE = 8000 // plafond de sécurité : seuls les tokens réellement produits sont facturés

const MAX_IMAGES = 6
const MAX_BASE64 = 7_500_000 // ≈ 5 Mo de fichier une fois encodé

/** Schéma de sortie : l'organisme de chaque ligne est choisi dans la liste des organismes du foyer. */
function schemaResultat(organismes: string[]) {
  const organisme =
    organismes.length > 0
      ? z.enum(organismes as [string, ...string[]]).nullable()
      : z.string().nullable()
  const Ligne = z.object({
    date_soin: z.string().nullable().describe('Date du soin, AAAA-MM-JJ'),
    beneficiaire: z.string().nullable().describe('Prénom du bénéficiaire'),
    acte: z.string().describe('Nature de la prestation'),
    praticien: z.string().nullable(),
    montant_paye: z.number().nullable().describe('Dépense réelle, en euros'),
    base_remboursement: z.number().nullable(),
    montant_rembourse: z.number().nullable().describe("Montant versé par l'organisme de cette ligne (0 si refusé)"),
    date_paiement: z.string().nullable().describe('Date du versement, AAAA-MM-JJ'),
    paye_a: z.enum(['assure', 'professionnel']).nullable(),
    organisme: organisme.describe("Organisme qui a versé ce montant"),
  })
  return z.object({
    lignes: z.array(Ligne),
    remarques: z.string().describe('Problèmes de lecture éventuels, en une phrase ; vide sinon'),
  })
}

const Requete = z.object({
  images: z
    .array(
      z.object({
        media_type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
        data: z.string().max(MAX_BASE64),
      }),
    )
    .min(1)
    .max(MAX_IMAGES),
  organismes: z.array(z.string().min(1).max(200)).max(30),
  prenoms: z.array(z.string().max(60)).max(20),
})

const reponse = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reponse({ erreur: 'Méthode non autorisée' }, 405)

  const cle = Deno.env.get('ANTHROPIC_API_KEY')
  if (!cle) return reponse({ erreur: 'Clé ANTHROPIC_API_KEY absente des secrets de la fonction.' }, 500)

  let entree: z.infer<typeof Requete>
  try {
    entree = Requete.parse(await req.json())
  } catch {
    return reponse({ erreur: 'Requête invalide (6 fichiers maximum, 5 Mo chacun).' }, 400)
  }

  const client = new Anthropic({ apiKey: cle })
  const annee = new Date().getFullYear()
  const organismes = [...new Set(entree.organismes)]
  const consigne = `Voici ${entree.images.length} document(s) (captures d'écran ou PDF) d'un relevé de remboursements de santé français (Assurance maladie ou complémentaire santé).
Membres de la famille : ${entree.prenoms.join(', ') || 'non précisés'}.
Organismes de la famille : ${organismes.join(' ; ') || 'non précisés'}.

Extrais chaque prestation (une ligne par acte remboursé ou refusé). Règles :
- "organisme" : l'organisme qui a versé le montant, choisi dans la liste ci-dessus d'après le logo, l'en-tête ou les libellés (CPAM / Assurance Maladie / ameli, MSA, nom de la mutuelle…) ; null si aucun ne correspond.
- Si une même prestation montre plusieurs payeurs (ex. part Sécurité sociale et part mutuelle), crée une ligne par payeur, avec le même acte, la même date et le même montant payé.
- "montant_rembourse" : uniquement ce qu'a versé l'organisme de la ligne ; 0 si l'acte est refusé.
- Franchises médicales et participations forfaitaires : ne crée pas de ligne pour elles ; mets le montant net versé dans la ligne de l'acte concerné et signale la retenue dans "remarques". Aucun montant ne doit être négatif.
- Dates au format AAAA-MM-JJ. Si l'année manque, déduis-la du relevé (année courante : ${annee}).
- "beneficiaire" : écris le prénom de la famille qui correspond, sinon le nom lu sur le relevé.
- "paye_a" : "professionnel" si le relevé indique un versement au professionnel de santé (tiers payant), "assure" si versé à l'assuré.
- Si plusieurs documents se recouvrent, ne compte pas deux fois la même ligne.
- N'invente rien : mets null quand une valeur est illisible ou absente.`

  try {
    const message = await client.messages.parse({
      model: MODELE,
      max_tokens: MAX_TOKENS_SORTIE,
      thinking: { type: 'disabled' },
      output_config: { format: zodOutputFormat(schemaResultat(organismes)), effort: 'low' },
      messages: [
        {
          role: 'user',
          content: [
            ...entree.images.map((f) =>
              f.media_type === 'application/pdf'
                ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: f.data } }
                : { type: 'image' as const, source: { type: 'base64' as const, media_type: f.media_type, data: f.data } },
            ),
            { type: 'text' as const, text: consigne },
          ],
        },
      ],
    })

    if (message.stop_reason === 'refusal') return reponse({ erreur: "L'analyse de ces documents a été refusée." }, 422)
    if (message.stop_reason === 'max_tokens') return reponse({ erreur: 'Relevé trop long : envoyez moins de fichiers à la fois.' }, 422)
    if (!message.parsed_output) return reponse({ erreur: 'Lecture du relevé impossible.' }, 502)
    return reponse(message.parsed_output)
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return reponse({ erreur: 'Clé API Anthropic invalide.' }, 500)
    if (e instanceof Anthropic.RateLimitError) return reponse({ erreur: 'Trop de demandes, réessayez dans une minute.' }, 429)
    if (e instanceof Anthropic.BadRequestError) return reponse({ erreur: `Requête refusée par l'API : ${e.message}` }, 400)
    if (e instanceof Anthropic.APIError) return reponse({ erreur: `Erreur de l'API Anthropic (${e.status}).` }, 502)
    return reponse({ erreur: 'Erreur inattendue pendant l’analyse.' }, 500)
  }
})
