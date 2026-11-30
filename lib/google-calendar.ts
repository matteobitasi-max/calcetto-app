import 'server-only'
import { createHash } from 'node:crypto'
import { sanity } from './sanity'
import { cifra, decifra, firma, leggiFirmato } from './cifra'
import { romeLocalToISO } from './dates'
import { SITO } from './url'
import type { CampoCentro } from './centro'

// Google Calendar per i centri sportivi (collegamento diretto, API di Google).
// - Il centro tocca "Collega Google Calendar": si apre Google (nel browser, anche dall'app), il centro dà il
//   permesso sul suo calendario e torna su /api/google-calendar con lo "state" firmato (centro + chi collega).
// - Verso Google: ogni prenotazione del centro diventa un evento nel suo calendario principale, con un codice
//   fisso (tc + impronta della prenotazione): crearla, cambiarla o annullarla aggiorna lo stesso evento. Parte
//   subito dopo ogni modifica (lib/sanity.ts → after()) e, per sicurezza, a ogni controllo programmato.
// - Da Google: gli impegni messi a mano nel calendario (es. "Manutenzione campo 2") bloccano quegli orari per le
//   prenotazioni dall'app (documenti bloccoApp con origine "google"): un campo se il titolo ne contiene il nome,
//   altrimenti tutti. Si aggiornano a ogni controllo programmato. Si può spegnere ("blocca": false).
// Il token di Google sta cifrato in un documento a parte (googleCalendar-<centro>), mai letto dalle pagine; sul
// centro solo `googleCalendar: { email, il, blocca, errore? }`.
// Servono GOOGLE_OAUTH_CLIENT_ID e GOOGLE_OAUTH_CLIENT_SECRET (Google Cloud › Credenziali › ID client OAuth).

const SCOPE = 'openid email https://www.googleapis.com/auth/calendar.events'
const CAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const SCOPO_TOKEN = 'google-calendar'
const GIORNI_AVANTI = 60

export const googleCalendarAttivo = () => !!(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET)
const redirectUri = () => `${process.env.GOOGLE_OAUTH_REDIRECT_BASE ?? SITO}/api/google-calendar`

type Collegamento = { _id: string; centro: string; token: string; email?: string; blocca?: boolean; inviateFinoA?: string }
type Stato = { c: string; u: string; app?: boolean }

const idCollegamento = (centroId: string) => `googleCalendar-${centroId}`
// Il codice dell'evento su Google (solo 0-9 e a-v, da 5 a 1024 caratteri): sempre lo stesso per una prenotazione.
export const idEvento = (prenotazioneId: string) => `tc${createHash('sha256').update(prenotazioneId).digest('hex').slice(0, 40)}`

// ---------- Collegamento ----------

export function linkAutorizzazione(centroId: string, utenteId: string, app: boolean) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: firma({ c: centroId, u: utenteId, app } satisfies Stato, 'google-calendar'),
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

export const leggiStato = (s: string | null) => leggiFirmato<Stato>(s, 'google-calendar')

async function token(corpo: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!, client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET!, ...corpo }),
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  })
  const d = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string; error?: string }
  return { ok: r.ok, ...d }
}

// Dopo il sì su Google: salva il collegamento (token cifrato) e avvia la prima sincronizzazione.
export async function completaCollegamento(centroId: string, code: string): Promise<string | null> {
  const t = await token({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() })
  if (!t.ok || !t.refresh_token) return 'Google non ha dato il permesso: riprova.'
  if (!t.scope?.includes('calendar.events')) return 'Serve il permesso di gestire gli eventi del calendario: riprova e lascia la spunta.'
  let email: string | undefined
  try {
    email = JSON.parse(Buffer.from(t.id_token!.split('.')[1], 'base64url').toString()).email
  } catch {}
  const il = new Date().toISOString()
  await sanity.createOrReplace({
    _id: idCollegamento(centroId),
    _type: 'googleCalendar',
    centro: { _type: 'reference', _ref: centroId, _weak: true },
    token: cifra(t.refresh_token, SCOPO_TOKEN),
    ...(email && { email }),
    blocca: true,
    il,
  })
  await sanity.patch(centroId).set({ googleCalendar: { ...(email && { email }), il, blocca: true } }).commit()
  accessi.delete(centroId)
  return null
}

export async function scollega(centroId: string) {
  const c = await collegamento(centroId)
  if (c) {
    // gli eventi futuri messi da The Cap spariscono dal calendario, poi Google dimentica il permesso
    const eventi = await elenco(centroId, new Date(), { nostri: true }).catch(() => [])
    for (const e of eventi) await chiamata(centroId, 'DELETE', `${CAL}/${e.id}`).catch(() => undefined)
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decifra(c.token, SCOPO_TOKEN))}`, { method: 'POST', signal: AbortSignal.timeout(8000) }).catch(() => undefined)
  }
  const blocchi = await sanity.fetch<string[]>(`*[_type == "bloccoApp" && centro._ref == $c && origine == "google"]._id`, { c: centroId })
  const tx = sanity.transaction().delete(idCollegamento(centroId))
  for (const id of blocchi) tx.delete(id)
  await tx.commit().catch(() => undefined)
  await sanity.patch(centroId).unset(['googleCalendar']).commit()
  accessi.delete(centroId)
}

export async function impostaBlocca(centroId: string, blocca: boolean) {
  await sanity.patch(idCollegamento(centroId)).set({ blocca }).commit()
  await sanity.patch(centroId).set({ 'googleCalendar.blocca': blocca }).commit()
  await tiraBlocchi(centroId)
}

// ---------- Chiamate a Google ----------

const collegamento = (centroId: string) =>
  sanity.fetch<Collegamento | null>(`*[_id == $id][0]{_id, "centro": centro._ref, token, email, blocca, inviateFinoA}`, { id: idCollegamento(centroId) })

const accessi = new Map<string, { token: string; scade: number }>()

class Scollegato extends Error {}

async function accesso(centroId: string) {
  const a = accessi.get(centroId)
  if (a && a.scade > Date.now() + 60_000) return a.token
  const c = await collegamento(centroId)
  if (!c) throw new Scollegato('non collegato')
  const t = await token({ refresh_token: decifra(c.token, SCOPO_TOKEN), grant_type: 'refresh_token' })
  if (!t.ok || !t.access_token) {
    // permesso tolto da Google (o scaduto): il centro vede "ricollega"
    if (t.error === 'invalid_grant') await sanity.patch(centroId).set({ 'googleCalendar.errore': true }).commit().catch(() => undefined)
    throw new Scollegato(t.error ?? 'token')
  }
  accessi.set(centroId, { token: t.access_token, scade: Date.now() + (t.expires_in ?? 3600) * 1000 })
  return t.access_token
}

async function chiamata<T = unknown>(centroId: string, metodo: string, url: string, corpo?: object): Promise<{ status: number; dati: T | null }> {
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${await accesso(centroId)}`, ...(corpo && { 'Content-Type': 'application/json' }) },
    ...(corpo && { body: JSON.stringify(corpo) }),
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  })
  const dati = r.status === 204 ? null : ((await r.json().catch(() => null)) as T | null)
  return { status: r.status, dati }
}

type EventoGoogle = {
  id: string
  status?: string
  summary?: string
  transparency?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
  extendedProperties?: { private?: Record<string, string> }
}

async function elenco(centroId: string, da: Date, o: { nostri?: boolean } = {}) {
  const tutti: EventoGoogle[] = []
  let pagina: string | undefined
  do {
    const q = new URLSearchParams({
      timeMin: da.toISOString(),
      timeMax: new Date(da.getTime() + GIORNI_AVANTI * 86_400_000).toISOString(),
      singleEvents: 'true',
      maxResults: '2500',
      fields: 'items(id,status,summary,transparency,start,end,extendedProperties),nextPageToken',
      ...(o.nostri && { privateExtendedProperty: 'thecap=1' }),
      ...(pagina && { pageToken: pagina }),
    })
    const r = await chiamata<{ items?: EventoGoogle[]; nextPageToken?: string }>(centroId, 'GET', `${CAL}?${q}`)
    if (r.status !== 200) throw new Error(`Google Calendar ${r.status}`)
    tutti.push(...(r.dati?.items ?? []))
    pagina = r.dati?.nextPageToken
  } while (pagina && tutti.length < 10_000)
  return tutti
}

// ---------- Verso Google: le prenotazioni ----------

type PrenotazioneG = {
  _id: string
  _updatedAt: string
  campo: string
  inizio: string
  fine: string
  cliente: string
  telefono?: string
  nota?: string
  prezzo?: number
  stato: string
  pagato?: unknown
  lega?: string
  app: boolean
}

export function eventoDa(p: PrenotazioneG, campi: Pick<CampoCentro, '_key' | 'nome' | 'tipo'>[]) {
  const campo = campi.find((c) => c._key === p.campo)
  const segno = p.stato === 'richiesta' ? '⏳' : p.app ? '📱' : '⚽'
  const righe = [
    p.stato === 'richiesta' ? 'Richiesta dall’app: da confermare nel gestionale' : null,
    p.telefono ? `Telefono: ${p.telefono}` : null,
    p.lega ? `Lega su The Cap: ${p.lega}` : null,
    p.prezzo != null ? `Prezzo: ${p.prezzo} € · ${p.pagato ? 'pagato ✓' : 'da incassare'}` : null,
    p.nota ? `Nota: ${p.nota}` : null,
    `Apri nel gestionale: ${SITO}/centro/prenotazione/${p._id}`,
  ].filter(Boolean)
  return {
    id: idEvento(p._id),
    summary: `${segno} ${campo?.nome ?? 'Campo'} · ${p.cliente}`,
    description: righe.join('\n'),
    start: { dateTime: p.inizio, timeZone: 'Europe/Rome' },
    end: { dateTime: p.fine, timeZone: 'Europe/Rome' },
    // giallo: da confermare · verde: pagata · blu: confermata
    colorId: p.stato === 'richiesta' ? '5' : p.pagato ? '10' : '9',
    transparency: 'opaque',
    status: 'confirmed',
    extendedProperties: { private: { thecap: '1', prenotazione: p._id } },
    source: { title: 'The Cap', url: `${SITO}/centro/prenotazione/${p._id}` },
  }
}

async function scriviEvento(centroId: string, evento: ReturnType<typeof eventoDa>) {
  const su = await chiamata(centroId, 'PUT', `${CAL}/${evento.id}`, evento)
  if (su.status === 200) return
  if (su.status === 404) {
    const nuovo = await chiamata(centroId, 'POST', CAL, evento)
    if (nuovo.status === 200) return
    if (nuovo.status === 409) return void (await chiamata(centroId, 'PUT', `${CAL}/${evento.id}`, evento))
    throw new Error(`Google Calendar ${nuovo.status}`)
  }
  throw new Error(`Google Calendar ${su.status}`)
}

async function togliEvento(centroId: string, prenotazioneId: string) {
  const r = await chiamata(centroId, 'DELETE', `${CAL}/${idEvento(prenotazioneId)}`)
  if (![200, 204, 404, 410].includes(r.status)) throw new Error(`Google Calendar ${r.status}`)
}

// Le prenotazioni cambiate dall'ultima volta (dal giorno prima in poi) vanno su Google.
export async function inviaPrenotazioni(centroId: string) {
  const c = await collegamento(centroId)
  if (!c) return 0
  const centro = await sanity.fetch<{ campi?: CampoCentro[] } | null>(`*[_type == "centro" && _id == $id][0]{campi}`, { id: centroId })
  const ieri = new Date(Date.now() - 86_400_000).toISOString()
  const lista = await sanity.fetch<PrenotazioneG[]>(
    `*[_type == "prenotazione" && centro._ref == $c && fine > $ieri && (!defined($da) || _updatedAt > $da)] | order(_updatedAt asc){
      _id, _updatedAt, campo, inizio, fine, cliente, telefono, nota, prezzo, "stato": coalesce(stato, "confermata"), pagato, "lega": lega->nome, "app": defined(match)
    }`,
    { c: centroId, ieri, da: c.inviateFinoA ?? null },
  )
  let fatte = 0
  let fino = c.inviateFinoA
  for (const p of lista) {
    if (['confermata', 'richiesta'].includes(p.stato)) await scriviEvento(centroId, eventoDa(p, centro?.campi ?? []))
    else await togliEvento(centroId, p._id)
    fatte++
    fino = p._updatedAt
  }
  if (fino !== c.inviateFinoA) await sanity.patch(c._id).set({ inviateFinoA: fino }).commit()
  return fatte
}

// ---------- Da Google: gli impegni che bloccano gli orari ----------

// I campi toccati da un impegno: quelli il cui nome compare nel titolo (es. "Manutenzione Campo 2"), o tutti.
export function campiDellImpegno(titolo: string, campi: Pick<CampoCentro, '_key' | 'nome' | 'attivo'>[]) {
  const attivi = campi.filter((c) => c.attivo !== false)
  const t = ` ${titolo.toLowerCase()} `
  const nominati = attivi.filter((c) => {
    const nome = c.nome.trim().toLowerCase()
    return nome && new RegExp(`(^|[^\\p{L}\\p{N}])${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}\\p{N}]|$)`, 'u').test(t)
  })
  return nominati.length ? nominati : attivi
}

// Inizio e fine di un impegno (quelli di un giorno intero: da mezzanotte a mezzanotte, ora di Roma).
export function orarioImpegno(e: Pick<EventoGoogle, 'start' | 'end'>) {
  if (e.start?.dateTime && e.end?.dateTime) return { inizio: new Date(e.start.dateTime).toISOString(), fine: new Date(e.end.dateTime).toISOString() }
  if (e.start?.date && e.end?.date) return { inizio: romeLocalToISO(`${e.start.date}T00:00`), fine: romeLocalToISO(`${e.end.date}T00:00`) }
  return null
}

export async function tiraBlocchi(centroId: string) {
  const c = await collegamento(centroId)
  if (!c) return 0
  const centro = await sanity.fetch<{ campi?: CampoCentro[] } | null>(`*[_type == "centro" && _id == $id][0]{campi}`, { id: centroId })
  const esistenti = await sanity.fetch<{ _id: string; campo: string; inizio: string; fine: string; nota?: string }[]>(
    `*[_type == "bloccoApp" && centro._ref == $c && origine == "google"]{_id, campo, inizio, fine, nota}`,
    { c: centroId },
  )
  const voluti = new Map<string, { campo: string; inizio: string; fine: string; nota: string; gevento: string }>()
  if (c.blocca !== false) {
    for (const e of await elenco(centroId, new Date())) {
      if (e.status === 'cancelled' || e.transparency === 'transparent' || e.extendedProperties?.private?.thecap === '1') continue
      const o = orarioImpegno(e)
      if (!o || o.fine <= o.inizio) continue
      const titolo = (e.summary ?? '').trim() || 'Impegno'
      for (const campo of campiDellImpegno(titolo, centro?.campi ?? [])) {
        const id = `bloccog-${createHash('sha256').update(`${centroId}|${e.id}|${campo._key}`).digest('hex').slice(0, 24)}`
        voluti.set(id, { campo: campo._key, ...o, nota: `📅 ${titolo.slice(0, 100)} (Google Calendar)`, gevento: e.id })
      }
    }
  }
  const tx = sanity.transaction()
  let cambi = 0
  for (const b of esistenti) {
    if (!voluti.has(b._id)) {
      tx.delete(b._id)
      cambi++
    }
  }
  const prima = new Map(esistenti.map((b) => [b._id, b]))
  for (const [id, v] of voluti) {
    const p = prima.get(id)
    if (p && p.campo === v.campo && p.inizio === v.inizio && p.fine === v.fine && p.nota === v.nota) continue
    tx.createOrReplace({ _id: id, _type: 'bloccoApp', centro: { _type: 'reference', _ref: centroId }, origine: 'google', ...v })
    cambi++
  }
  if (cambi) await tx.commit()
  return cambi
}

// ---------- Tutto insieme ----------

export async function sincronizzaCentro(centroId: string) {
  try {
    const inviate = await inviaPrenotazioni(centroId)
    const blocchi = await tiraBlocchi(centroId)
    return { inviate, blocchi }
  } catch (e) {
    if (!(e instanceof Scollegato)) console.error('google calendar', centroId, e)
    return { errore: e instanceof Error ? e.message : String(e) }
  }
}

// Dal controllo programmato: tutti i centri collegati.
export async function sincronizzaTutti() {
  if (!googleCalendarAttivo()) return []
  const ids = await sanity.fetch<string[]>(`*[_type == "googleCalendar"].centro._ref`)
  const esiti = []
  for (const id of ids) esiti.push({ centro: id, ...(await sincronizzaCentro(id)) })
  return esiti
}
