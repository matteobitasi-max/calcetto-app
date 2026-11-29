import { linkFoto } from './db/foto'
import type { SanityImage } from './roster'

// URL di una foto quadrata ritagliata (link firmato all'archivio privato delle foto).
export function avatarUrl(image: SanityImage | undefined, size: number) {
  if (!image?.asset) return null
  return linkFoto(image.asset._ref, size, true)
}

// URL dell'immagine intera (senza ritaglio), es. un QR code.
export function immagineUrl(image: SanityImage | undefined, width: number) {
  if (!image?.asset) return null
  return linkFoto(image.asset._ref, width, false)
}
