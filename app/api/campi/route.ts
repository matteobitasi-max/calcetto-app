import { getCurrentPlayer, getUtente } from '@/lib/player'
import { campiVicini, cercaCampi, dettagliCampo } from '@/lib/google-maps'
import { getLingua } from '@/lib/lingua'
import { sanity } from '@/lib/sanity'

// Ricerca del campo per i moduli (partita, partita ricorrente): ?q=testo per i suggerimenti, ?id=posto per
// il posto scelto, ?vicino=1&lat&lon per i campi vicino a me (prima i centri su The Cap, poi quelli di Google),
// ?centri=1[&q][&lat&lon] per i centri convenzionati (su The Cap): per nome, oppure i più vicini.
// Con lat/lon anche i suggerimenti partono da dove sono (altrimenti dalla città della lega).
// Solo per chi ha fatto l'accesso (proxy.ts): giocatori e gestori dei centri sportivi.
const distanzaKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = (x: number) => (x * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
const semplice = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const RAGGIO_CENTRI_KM = 30

export async function GET(request: Request) {
  if (!(await getUtente())) return Response.json({ error: 'Non autorizzato' }, { status: 401 })
  const me = await getCurrentPlayer()
  const url = new URL(request.url)
  const lingua = await getLingua()
  const lat = Number(url.searchParams.get('lat'))
  const lon = Number(url.searchParams.get('lon'))
  const punto = url.searchParams.has('lat') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
  try {
    if (url.searchParams.get('centri')) {
      // i centri convenzionati: con un testo quelli che lo contengono nel nome o nell'indirizzo (ovunque),
      // senza testo i più vicini a me (o alla città della lega) entro 30 km; senza un punto tutti, per nome
      const testo = semplice((url.searchParams.get('q') ?? '').trim().slice(0, 100))
      const da = punto ?? (me?.lega.citta ? { lat: me.lega.citta.lat, lon: me.lega.citta.lon } : null)
      const centri = await sanity.fetch<{ nome: string; prenotazioniApp?: string; posto: { placeId: string; lat: number; lon: number; indirizzo?: string } }[]>(
        `*[_type == "centro" && verifica == "approvato" && defined(posto.lat)]{nome, prenotazioniApp, posto}`,
      )
      const lista = centri
        .map((c) => ({
          placeId: c.posto.placeId,
          nome: c.nome,
          indirizzo: c.posto.indirizzo,
          lat: c.posto.lat,
          lon: c.posto.lon,
          prenotabile: (c.prenotazioniApp ?? 'richiesta') !== 'spente',
          km: da ? Math.round(distanzaKm(da, c.posto) * 10) / 10 : null,
        }))
        .filter((c) => (testo ? semplice(`${c.nome} ${c.indirizzo ?? ''}`).includes(testo) : c.km == null || c.km <= RAGGIO_CENTRI_KM))
        .sort((a, b) => (a.km != null && b.km != null ? a.km - b.km : a.nome.localeCompare(b.nome)))
        .slice(0, 8)
      return Response.json({ centri: lista, vicinoA: punto ? 'me' : da ? 'lega' : null })
    }
    if (url.searchParams.get('vicino')) {
      if (!punto) return Response.json({ error: 'Posizione mancante' }, { status: 400 })
      const [centri, google] = await Promise.all([
        sanity.fetch<{ nome: string; posto: { placeId: string; lat: number; lon: number; indirizzo?: string } }[]>(
          `*[_type == "centro" && verifica == "approvato" && defined(posto.lat)]{nome, posto}`,
        ),
        campiVicini(punto, lingua).catch(() => []),
      ])
      const suTheCap = centri
        .map((c) => ({ placeId: c.posto.placeId, nome: c.nome, indirizzo: c.posto.indirizzo, lat: c.posto.lat, lon: c.posto.lon, thecap: true }))
        .filter((c) => distanzaKm(punto, c) <= 20)
      const ids = new Set(suTheCap.map((c) => c.placeId))
      const tutti = [...suTheCap, ...google.filter((g) => !ids.has(g.placeId)).map((g) => ({ ...g, thecap: false }))]
        .map((c) => ({ ...c, km: Math.round(distanzaKm(punto, c) * 10) / 10 }))
        .sort((a, b) => Number(b.thecap) - Number(a.thecap) || a.km - b.km)
        .slice(0, 12)
      return Response.json({ vicini: tutti })
    }
    const sessione = (url.searchParams.get('s') ?? '').slice(0, 64)
    if (!/^[\w-]{8,64}$/.test(sessione)) return Response.json({ error: 'Sessione mancante' }, { status: 400 })
    const id = url.searchParams.get('id')
    if (id) {
      if (!/^[\w-]{10,300}$/.test(id)) return Response.json({ error: 'Posto non valido' }, { status: 400 })
      const posto = await dettagliCampo(id, sessione, lingua)
      return posto ? Response.json({ posto }) : Response.json({ error: 'Posto non trovato' }, { status: 404 })
    }
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100)
    if (q.length < 3) return Response.json({ suggerimenti: [] })
    return Response.json({ suggerimenti: await cercaCampi(q, sessione, punto ?? me?.lega.citta, lingua) })
  } catch {
    return Response.json({ error: 'Ricerca non disponibile' }, { status: 502 })
  }
}
