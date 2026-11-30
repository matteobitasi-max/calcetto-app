import 'server-only'

// Ricerca dei campi con Google Maps (Places API "New"), sempre dal server: la chiave non arriva mai al telefono.
// Senza GOOGLE_MAPS_API_KEY la ricerca è spenta e il campo si scrive a mano come prima.
// Il "sessionToken" lega i suggerimenti e la scelta finale in un'unica sessione (Google la conta come una).
const CHIAVE = () => process.env.GOOGLE_MAPS_API_KEY
export const ricercaCampiAttiva = () => !!CHIAVE()

export type Suggerimento = { id: string; nome: string; dettaglio?: string }

type RispostaAutocomplete = {
  suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[]
}

export async function cercaCampi(testo: string, sessione: string, vicino?: { lat: number; lon: number }, lingua = 'it'): Promise<Suggerimento[]> {
  const chiave = CHIAVE()
  if (!chiave) return []
  const r = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave },
    body: JSON.stringify({
      input: testo,
      sessionToken: sessione,
      languageCode: lingua,
      // prima i posti vicini alla città della lega (senza escludere gli altri)
      ...(vicino && { locationBias: { circle: { center: { latitude: vicino.lat, longitude: vicino.lon }, radius: 30000 } } }),
    }),
    signal: AbortSignal.timeout(5000),
  })
  if (!r.ok) throw new Error(`Google Maps ${r.status}`)
  const dati = (await r.json()) as RispostaAutocomplete
  return (dati.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<typeof p> => !!p?.placeId)
    .slice(0, 5)
    .map((p) => ({
      id: p.placeId,
      nome: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
      dettaglio: p.structuredFormat?.secondaryText?.text,
    }))
}

export type Posto = { placeId: string; nome: string; indirizzo?: string; lat: number; lon: number }

export async function dettagliCampo(placeId: string, sessione: string, lingua = 'it'): Promise<Posto | null> {
  const chiave = CHIAVE()
  if (!chiave) return null
  const q = new URLSearchParams({ languageCode: lingua, sessionToken: sessione })
  const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${q}`, {
    headers: { 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': 'id,displayName,formattedAddress,location' },
    signal: AbortSignal.timeout(5000),
  })
  if (!r.ok) return null
  const p = (await r.json()) as { id?: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number } }
  if (!p.id || p.location?.latitude == null || p.location.longitude == null) return null
  return { placeId: p.id, nome: p.displayName?.text ?? '', indirizzo: p.formattedAddress, lat: p.location.latitude, lon: p.location.longitude }
}

// I campi da calcio più vicini a un punto (la posizione del telefono): ricerca per testo di Google ordinata per
// distanza, 10 risultati. Gli stessi dintorni (circa 1 km) per un'ora si riusano senza chiedere di nuovo a Google.
const viciniInMemoria = new Map<string, { il: number; posti: Posto[] }>()
const PAROLE: Record<string, string> = { it: 'campo calcetto calcio a 5', en: 'football pitch 5-a-side', de: 'Fußballplatz Soccerhalle', fr: 'terrain foot five', es: 'campo fútbol sala fútbol 7' }

export async function campiVicini(punto: { lat: number; lon: number }, lingua = 'it'): Promise<Posto[]> {
  const chiave = CHIAVE()
  if (!chiave) return []
  const k = `${lingua}|${punto.lat.toFixed(2)}|${punto.lon.toFixed(2)}`
  const c = viciniInMemoria.get(k)
  if (c && Date.now() - c.il < 3_600_000) return c.posti
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location' },
    body: JSON.stringify({
      textQuery: PAROLE[lingua] ?? PAROLE.it,
      languageCode: lingua,
      rankPreference: 'DISTANCE',
      pageSize: 10,
      locationBias: { circle: { center: { latitude: punto.lat, longitude: punto.lon }, radius: 15000 } },
    }),
    signal: AbortSignal.timeout(6000),
  })
  if (!r.ok) throw new Error(`Google Maps ${r.status}`)
  const dati = (await r.json()) as { places?: { id?: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number } }[] }
  const posti = (dati.places ?? [])
    .filter((p) => p.id && p.location?.latitude != null && p.location.longitude != null)
    .map((p) => ({ placeId: p.id!, nome: p.displayName?.text ?? '', indirizzo: p.formattedAddress, lat: p.location!.latitude!, lon: p.location!.longitude! }))
  if (viciniInMemoria.size > 500) viciniInMemoria.clear()
  viciniInMemoria.set(k, { il: Date.now(), posti })
  return posti
}

// I contatti della scheda Google di un posto (telefono, sito, link alla scheda): per verificare chi registra
// un centro sportivo. Si legge una volta sola, alla registrazione.
export async function contattiPosto(placeId: string): Promise<{ telefono?: string; sito?: string; mappa?: string } | null> {
  const chiave = CHIAVE()
  if (!chiave || !/^[\w-]{10,300}$/.test(placeId)) return null
  const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=it`, {
    headers: { 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': 'nationalPhoneNumber,internationalPhoneNumber,websiteUri,googleMapsUri' },
    signal: AbortSignal.timeout(5000),
  }).catch(() => null)
  if (!r?.ok) return null
  const p = (await r.json()) as { nationalPhoneNumber?: string; internationalPhoneNumber?: string; websiteUri?: string; googleMapsUri?: string }
  return { telefono: p.internationalPhoneNumber ?? p.nationalPhoneNumber, sito: p.websiteUri, mappa: p.googleMapsUri }
}
