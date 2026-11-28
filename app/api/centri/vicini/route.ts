import { sanity } from '@/lib/sanity'
import { getUtente } from '@/lib/player'
import { orariLiberi, pubblico } from '@/lib/centro-app'
import { gruppi, type Centro } from '@/lib/centro'
import { mieiCentri } from '@/lib/preferiti'

// I centri su The Cap vicini a un punto (il campo scelto o la città della lega), con gli orari liberi del
// giorno per ogni tipo di campo. Prima i miei centri (preferiti), poi per distanza. Entro 25 km, al massimo 6.
// Senza un punto (lega senza città, nessun campo scelto): tutti i centri, prima i miei, poi per nome.
const RAGGIO_KM = 25

const distanzaKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = (x: number) => (x * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export async function GET(request: Request) {
  const utente = await getUtente()
  if (!utente) return Response.json({ error: 'Non autorizzato' }, { status: 401 })
  const q = new URL(request.url).searchParams
  const punto = { lat: Number(q.get('lat')), lon: Number(q.get('lon')) }
  const giorno = q.get('giorno') ?? ''
  const durata = Math.min(300, Math.max(30, Math.ceil((Number(q.get('durata')) || 60) / 30) * 30))
  const escludi = q.get('escludi') ?? '-'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(giorno)) return Response.json({ centri: [] })
  const conPunto = q.has('lat') && Number.isFinite(punto.lat) && Number.isFinite(punto.lon)

  const [tutti, preferiti] = await Promise.all([
    sanity.fetch<Centro[]>(
      `*[_type == "centro" && verifica == "approvato" && coalesce(prenotazioniApp, "richiesta") != "spente" && defined(posto.lat) && _id != $escludi]{
        _id, nome, indirizzo, posto, "apre": coalesce(apre, "08:00"), "chiude": coalesce(chiude, "24:00"), "campi": coalesce(campi, []),
        "prenotazioniApp": coalesce(prenotazioniApp, "richiesta"), orari, "chiusure": coalesce(chiusure, []), "verifica": verifica, "annullamentoOre": coalesce(annullamentoOre, 0), soloOreIntere, pagamento
      }`,
      { escludi },
    ),
    mieiCentri(utente.id),
  ])
  const mieiPosti = new Set(preferiti.map((p) => p.campo?.placeId).filter(Boolean))
  const vicini = tutti
    .map((c) => ({ c, km: conPunto ? distanzaKm(punto, c.posto!) : null, mio: mieiPosti.has(c.posto!.placeId) }))
    .filter((x) => x.km == null || x.km <= RAGGIO_KM || x.mio)
    .sort((a, b) => Number(b.mio) - Number(a.mio) || (a.km != null && b.km != null ? a.km - b.km : a.c.nome.localeCompare(b.c.nome)))
    .slice(0, conPunto ? 6 : 10)
  const centri = await Promise.all(
    vicini.map(async ({ c, km, mio }) => ({
      ...pubblico(c),
      ...(km != null && { km: Math.round(km * 10) / 10 }),
      mio,
      luogo: c.nome,
      posto: c.posto,
      perGruppo: Object.fromEntries(await Promise.all(gruppi(c).map(async (g) => [g.chiave, await orariLiberi(c, g.chiave, giorno, durata)] as const))),
    })),
  )
  return Response.json({ centri })
}
