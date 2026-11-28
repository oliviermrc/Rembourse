import type { ImageReleve } from '../data/api'

// 1568 px : au-delà, l'API réduit l'image de toute façon ; en dessous, le texte reste lisible.
// Le coût d'une image est proportionnel à sa surface (≈ largeur × hauteur / 750 tokens).
const COTE_MAX = 1568
export const TAILLE_MAX_PDF = 5 * 1024 * 1024

function lireBase64(fichier: File): Promise<string> {
  return new Promise((ok, ko) => {
    const lecteur = new FileReader()
    lecteur.onload = () => ok(String(lecteur.result).split(',')[1] ?? '')
    lecteur.onerror = () => ko(new Error(`Fichier illisible : ${fichier.name}`))
    lecteur.readAsDataURL(fichier)
  })
}

export const estPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

/** Prépare une capture (réduite, en JPEG) ou un PDF (tel quel, 5 Mo max). `apercu` est null pour un PDF. */
export async function preparerFichier(fichier: File): Promise<{ image: ImageReleve; apercu: string | null; nom: string }> {
  if (estPdf(fichier)) {
    if (fichier.size > TAILLE_MAX_PDF) throw new Error(`« ${fichier.name} » dépasse 5 Mo.`)
    return { image: { media_type: 'application/pdf', data: await lireBase64(fichier) }, apercu: null, nom: fichier.name }
  }
  return { ...(await preparerImage(fichier)), nom: fichier.name }
}

/**
 * Réduit une capture d'écran (côté max 1568 px) et l'encode en JPEG base64.
 * Les captures de téléphone sont très hautes : on conserve le ratio, sans recadrer.
 */
export async function preparerImage(fichier: File): Promise<{ image: ImageReleve; apercu: string }> {
  const url = URL.createObjectURL(fichier)
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => ko(new Error(`Image illisible : ${fichier.name}`))
      i.src = url
    })
    const echelle = Math.min(1, COTE_MAX / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * echelle)
    canvas.height = Math.round(img.naturalHeight * echelle)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas indisponible')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
    return { image: { media_type: 'image/jpeg', data: dataUrl.split(',')[1] }, apercu: dataUrl }
  } finally {
    URL.revokeObjectURL(url)
  }
}
