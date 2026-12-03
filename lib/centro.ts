import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { sanity } from './sanity'
import { getUtente } from './player'
import { addDays, isoToRomeLocal, romeLocalToISO } from './dates'
import type { Campo as PostoMappa } from './campo'
import { oreAperte, type Chiusura, type OrarioGiorno } from './orari-centro'
export { orarioDel, oreAperte } from './orari-centro'

// Il gestionale del centro sportivo: i campi del centro, le prenotazioni (planning), gli incassi e i numeri.
// Il centro è di chi l'ha creato e di chi lui aggiunge (gestori, per account). Le prenotazioni sono documenti
// a parte, una per campo e orario (anche quelle ripetute ogni settimana, legate da "serie").

export type TipoCampo = 5 | 6 | 7 | 8 | 9 | 11
export const TIPI_CAMPO: TipoCampo[] = [5, 6, 7, 8, 9, 11]
export const METODI = ['contanti', 'pos', 'satispay', 'bonifico'] as const
export type Metodo = (typeof METODI)[number]
// "app": pagato online dall'app (Stripe di The Cap, ognuno la sua quota): non si sceglie a mano
export type MetodoIncasso = Metodo | 'app'
export const NOME_METODO: Record<MetodoIncasso, string> = { contanti: '💶 Contanti', pos: '💳 POS', satispay: '📱 Satispay', bonifico: '🏦 Bonifico', app: '📲 App' }
export const DURATE = [60, 90, 120] as const
export type Incasso = {
  _key: string
  importo: number
  metodo: MetodoIncasso
  il: string
  /** Pagato dall'app: il pagamento (tabella pagamenti_campo) e il giocatore che ha pagato la sua quota. */
  pagamentoApp?: string
  giocatore?: string
}

export type CampoCentro = { _key: string; nome: string; tipo: TipoCampo; coperto?: boolean; prezzoOra: number; attivo?: boolean }
export type Centro = {
  _id: string
  nome: string
  indirizzo?: string
  posto?: PostoMappa
  telefono?: string
  /** Orario di apertura e chiusura (HH:MM) di base; quello di ogni giorno della settimana è in "orari". */
  apre: string
  chiude: string
  orari?: OrarioGiorno[]
  /** Festività e chiusure straordinarie (dal … al, compresi). */
  chiusure: Chiusura[]
  campi: CampoCentro[]
  gestori: string[]
  /** Prenotazioni dall'app dei giocatori: confermate subito, da approvare (predefinito) o spente. */
  prenotazioniApp: ModoApp
  /** Come si paga in struttura (lo vede chi prenota dall'app). Satispay: il link del centro. `abituale`: il
   * metodo usato dal pulsante "✓ Pagato" (un tocco). */
  pagamento?: { contanti?: boolean; pos?: boolean; satispay?: string; abituale?: Metodo }
  /** Collegato a Google Calendar (lib/google-calendar.ts): l'account e se gli impegni bloccano gli orari dall'app. */
  googleCalendar?: { email?: string; il: string; blocca?: boolean; errore?: boolean }
  /** Dall'app si prenota solo a ore intere (20:00, 21:00), non alle mezze (20:30). */
  soloOreIntere?: boolean
  /** Annullamento gratuito dall'app fino a tante ore prima (0 = sempre). Dopo, l'organizzatore deve chiamare il centro. */
  annullamentoOre: number
  /** Verifica del titolare: finché non è approvato, il centro usa il gestionale ma non è collegato all'app. */
  verifica: StatoVerifica
  motivoRifiuto?: string
  ragioneSociale?: string
  piva?: string
  /** Chat Telegram collegate (Impostazioni › Notifiche): ricevono prenotazioni, richieste, annullamenti. */
  telegram?: { _key: string; chatId: string; nome: string }[]
  /** I contatti della scheda Google del posto (per la verifica: si chiama quel numero). */
  google?: { telefono?: string; sito?: string; mappa?: string }
  /** Gli allenatori del centro (account The Cap). `clubPro`: The Club Pro gratis dato dal centro (al massimo ALLENATORI_CLUB_GRATIS). */
  allenatori?: AllenatoreCentro[]
  /** Il codice del link d'iscrizione dei tesserati (/iscrizione/<codice>): i genitori registrano i figli. */
  codiceIscrizione?: string
}

export type AllenatoreCentro = { _key: string; clerkUserId: string; nome: string; email?: string; clubPro?: boolean }
// The Club Pro gratis: quanti allenatori può segnare un centro.
export const ALLENATORI_CLUB_GRATIS = 3

export const ORE_ANNULLAMENTO = [0, 2, 6, 12, 24, 48] as const

export type StatoVerifica = 'in_attesa' | 'approvato' | 'rifiutato'

export type ModoApp = 'auto' | 'richiesta' | 'spente'
export const MODI_APP: ModoApp[] = ['richiesta', 'auto', 'spente']

export type Prenotazione = {
  _id: string
  campo: string
  inizio: string
  fine: string
  cliente: string
  telefono?: string
  nota?: string
  prezzo: number
  /** "richiesta": arrivata dall'app, il centro deve confermarla (intanto il campo è tenuto). */
  stato: 'confermata' | 'richiesta' | 'annullata' | 'rifiutata'
  pagato?: { metodo: MetodoIncasso; il: string }
  /** Gli incassi (anche parziali): pagata quando arrivano al prezzo. */
  incassi?: Incasso[]
  serie?: string
  /** Prenotata dall'app: la lega, la partita e l'organizzatore (la sua scheda nella lega). */
  lega?: string
  matchId?: string
  organizzatoreId?: string
  /** Email di chi prenota (scritta dal centro): se è su The Cap, la prenotazione si collega alla sua partita. */
  email?: string
  /** Chi prenota dall'app preferirebbe un campo coperto, se se ne libera uno. */
  preferenza?: 'dentro'
}

// Orari esclusi dalle prenotazioni dall'app (il centro li tiene per sé: manutenzione, scuola calcio, telefonate…).
// Dal gestionale si possono comunque prenotare.
export type BloccoApp = { _id: string; campo: string; inizio: string; fine: string; nota?: string; origine?: 'google' }

export function blocchiTra(centroId: string, da: string, a: string) {
  return sanity.fetch<BloccoApp[]>(
    `*[_type == "bloccoApp" && centro._ref == $centro && inizio < $a && fine > $da] | order(inizio asc){_id, campo, inizio, fine, nota, origine}`,
    { centro: centroId, da, a },
  )
}

// Gli stati che tengono occupato il campo (le richieste lo tengono finché il centro non risponde).
export const OCCUPANO = '["confermata", "richiesta"]'

const centroFields = `_id, nome, indirizzo, posto, telefono, "apre": coalesce(apre, "08:00"), "chiude": coalesce(chiude, "24:00"),
  "campi": coalesce(campi, []), "gestori": coalesce(gestori, []), "prenotazioniApp": coalesce(prenotazioniApp, "richiesta"),
  orari, "chiusure": coalesce(chiusure, []), "verifica": coalesce(verifica, "in_attesa"), "annullamentoOre": coalesce(annullamentoOre, 0), soloOreIntere, pagamento, motivoRifiuto, ragioneSociale, piva, google, telegram, googleCalendar, allenatori, codiceIscrizione`
const prenotazioneFields = `_id, campo, inizio, fine, cliente, telefono, nota, prezzo, "stato": coalesce(stato, "confermata"), pagato, incassi, "serie": serie,
  "lega": lega->nome, "matchId": match._ref, "organizzatoreId": organizzatore._ref, email, preferenza`

// Il centro che gestisco (il primo, se ne gestissi più d'uno).
export const getMioCentro = cache(async (): Promise<Centro | null> => {
  const utente = await getUtente()
  if (!utente) return null
  return sanity.fetch<Centro | null>(`*[_type == "centro" && $id in gestori] | order(_createdAt asc)[0]{${centroFields}}`, { id: utente.id })
})

// Per le pagine del gestionale: senza centro si va a crearlo.
export async function requireCentro() {
  const centro = await getMioCentro()
  if (!centro) redirect('/centro/nuovo')
  return centro
}

// I campi in uso, nell'ordine in cui sono stati aggiunti.
export const campiAttivi = (c: Centro) => c.campi.filter((x) => x.attivo !== false)

// Orari in minuti dalla mezzanotte ("24:00" = 1440).
export const minuti = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}
export const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

// Inizio e fine di un giorno (AAAA-MM-GG, ora italiana) in ISO.
export const giornoISO = (giorno: string) => ({ da: romeLocalToISO(`${giorno}T00:00`), a: romeLocalToISO(`${addDays(giorno, 1)}T00:00`) })
export const oggiRoma = () => isoToRomeLocal(new Date()).slice(0, 10)

export function prenotazioniTra(centroId: string, da: string, a: string, conAnnullate = false) {
  return sanity.fetch<Prenotazione[]>(
    `*[_type == "prenotazione" && centro._ref == $centro && inizio < $a && fine > $da ${conAnnullate ? '' : `&& coalesce(stato, "confermata") in ${OCCUPANO}`}] | order(inizio asc){${prenotazioneFields}}`,
    { centro: centroId, da, a },
  )
}

export function getPrenotazione(centroId: string, id: string) {
  return sanity.fetch<Prenotazione | null>(`*[_type == "prenotazione" && _id == $id && centro._ref == $centro][0]{${prenotazioneFields}}`, { id, centro: centroId })
}

// Le prenotazioni già giocate e non ancora pagate (le più vecchie prima).
export function daIncassare(centroId: string) {
  return sanity.fetch<Prenotazione[]>(
    `*[_type == "prenotazione" && centro._ref == $centro && coalesce(stato, "confermata") == "confermata" && !defined(pagato) && inizio < $ora] | order(inizio asc){${prenotazioneFields}}`,
    { centro: centroId, ora: new Date().toISOString() },
  )
}

// Gli incassi di un periodo (per data del pagamento).
export function incassati(centroId: string, da: string, a: string) {
  return sanity.fetch<Prenotazione[]>(
    `*[_type == "prenotazione" && centro._ref == $centro && defined(pagato) && pagato.il >= $da && pagato.il < $a] | order(pagato.il desc){${prenotazioneFields}}`,
    { centro: centroId, da, a },
  )
}

// Le richieste arrivate dall'app e non ancora confermate (le prossime per prime).
export function richiesteInAttesa(centroId: string) {
  return sanity.fetch<Prenotazione[]>(
    `*[_type == "prenotazione" && centro._ref == $centro && stato == "richiesta" && fine > $ora] | order(inizio asc){${prenotazioneFields}}`,
    { centro: centroId, ora: new Date().toISOString() },
  )
}

// I gruppi di campi uguali (tipo e dentro/fuori): è quello che sceglie chi prenota dall'app.
export type Gruppo = { chiave: string; tipo: TipoCampo; coperto: boolean; prezzoOra: number; campi: number }
export const chiaveGruppo = (c: Pick<CampoCentro, 'tipo' | 'coperto'>) => `${c.tipo}-${c.coperto ? 1 : 0}`
export function gruppi(centro: Centro): Gruppo[] {
  const m = new Map<string, Gruppo>()
  for (const c of campiAttivi(centro)) {
    const k = chiaveGruppo(c)
    const g = m.get(k)
    if (g) m.set(k, { ...g, campi: g.campi + 1, prezzoOra: Math.min(g.prezzoOra, c.prezzoOra) })
    else m.set(k, { chiave: k, tipo: c.tipo, coperto: !!c.coperto, prezzoOra: c.prezzoOra, campi: 1 })
  }
  return [...m.values()].sort((a, b) => a.tipo - b.tipo || Number(a.coperto) - Number(b.coperto))
}

// Prezzo proposto: il prezzo orario del campo per la durata.
export const prezzoPer = (campo: CampoCentro | undefined, durataMin: number) => (campo ? Math.round(((campo.prezzoOra * durataMin) / 60) * 100) / 100 : 0)

// I numeri di un mese: ore prenotate e occupazione, incassi, per campo, per giorno e fascia oraria, clienti.
export function numeriMese(centro: Centro, mese: string, prenotazioni: Prenotazione[], annullate: number) {
  const [y, m] = mese.split('-').map(Number)
  const giorni = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const campi = campiAttivi(centro)
  // le ore di apertura del mese, giorno per giorno (giorni di chiusura e festività esclusi)
  const oreMese = Array.from({ length: giorni }, (_, i) => oreAperte(centro, `${mese}-${String(i + 1).padStart(2, '0')}`)).reduce((s, x) => s + x, 0)
  const disponibili = oreMese * campi.length
  const durata = (p: Prenotazione) => (Date.parse(p.fine) - Date.parse(p.inizio)) / 3_600_000
  const ore = prenotazioni.reduce((s, p) => s + durata(p), 0)
  const valore = prenotazioni.reduce((s, p) => s + (p.prezzo ?? 0), 0)
  const pagato = prenotazioni.reduce((s, p) => s + incassato(p), 0)
  const perCampo = campi.map((c) => {
    const sue = prenotazioni.filter((p) => p.campo === c._key)
    const oreCampo = sue.reduce((s, p) => s + durata(p), 0)
    return { nome: c.nome, ore: oreCampo, occupazione: oreMese ? oreCampo / oreMese : 0, incasso: sue.reduce((s, p) => s + (p.prezzo ?? 0), 0) }
  })
  // giorno della settimana (lunedì = 0) e fascia oraria di inizio, in ora italiana
  const perGiorno = Array.from({ length: 7 }, () => 0)
  const perFascia = new Map<number, number>()
  const clienti = new Map<string, { n: number; spesa: number }>()
  for (const p of prenotazioni) {
    const locale = isoToRomeLocal(p.inizio)
    const g = (new Date(`${locale.slice(0, 10)}T12:00:00Z`).getUTCDay() + 6) % 7
    perGiorno[g] += durata(p)
    const ora = Number(locale.slice(11, 13))
    perFascia.set(ora, (perFascia.get(ora) ?? 0) + durata(p))
    const nome = p.cliente.trim()
    const c = clienti.get(nome.toLowerCase()) ?? { n: 0, spesa: 0 }
    clienti.set(nome.toLowerCase(), { n: c.n + 1, spesa: c.spesa + (p.prezzo ?? 0) })
  }
  const nomiClienti = new Map(prenotazioni.map((p) => [p.cliente.trim().toLowerCase(), p.cliente.trim()]))
  return {
    prenotazioni: prenotazioni.length,
    annullate,
    ore,
    occupazione: disponibili ? ore / disponibili : 0,
    valore,
    pagato,
    daPagare: valore - pagato,
    perCampo,
    perGiorno,
    perFascia: [...perFascia].sort((a, b) => a[0] - b[0]),
    clienti: [...clienti]
      .map(([k, v]) => ({ nome: nomiClienti.get(k) ?? k, ...v }))
      .sort((a, b) => b.n - a.n || b.spesa - a.spesa)
      .slice(0, 8),
  }
}

// Come si paga, a parole: "contanti, POS, Satispay" (di base contanti e POS).
export function modiPagamento(p?: Centro['pagamento']) {
  const l = [...(p?.contanti !== false ? ['contanti'] : []), ...(p?.pos !== false ? ['POS'] : []), ...(p?.satispay ? ['Satispay'] : [])]
  return l.length ? l : ['in struttura']
}

// ---------- Clienti ----------

// I clienti del centro, ricavati dalle prenotazioni. Lo stesso cliente si riconosce dall'email, poi dal telefono,
// poi dalla lega (prenotazioni dall'app), infine dal nome.
export type Cliente = {
  chiave: string
  nome: string
  telefono?: string
  email?: string
  lega?: string
  prenotazioni: number
  future: number
  annullate: number
  dallApp: number
  spesa: number
  daIncassare: number
  prima: string
  ultima?: string
  prossima?: string
  coperto: boolean
}

type RigaCliente = Prenotazione & { legaId?: string }

const chiaveCliente = (p: RigaCliente) => {
  if (p.email) return `e:${p.email.toLowerCase()}`
  const tel = p.telefono?.replace(/\D/g, '').replace(/^(00)?39(?=3)/, '')
  if (tel && tel.length >= 6) return `t:${tel}`
  if (p.legaId) return `l:${p.legaId}`
  return `n:${p.cliente.trim().toLowerCase()}`
}
export const codiceCliente = (chiave: string) => Buffer.from(chiave).toString('base64url')
export const chiaveDaCodice = (codice: string) => Buffer.from(codice, 'base64url').toString()

export async function prenotazioniCentroTutte(centroId: string) {
  return sanity.fetch<RigaCliente[]>(
    `*[_type == "prenotazione" && centro._ref == $c] | order(inizio desc)[0...5000]{${prenotazioneFields}, "legaId": lega._ref}`,
    { c: centroId },
  )
}

export function clientiDa(righe: RigaCliente[], adesso = Date.now()) {
  const per = new Map<string, Cliente & { righe: RigaCliente[] }>()
  for (const p of righe) {
    const k = chiaveCliente(p)
    const c =
      per.get(k) ??
      per
        .set(k, { chiave: k, nome: p.cliente, prenotazioni: 0, future: 0, annullate: 0, dallApp: 0, spesa: 0, daIncassare: 0, prima: p.inizio, coperto: false, righe: [] })
        .get(k)!
    c.righe.push(p)
    // il nome, il telefono e l'email più recenti (le righe arrivano dalla più recente)
    c.telefono ??= p.telefono
    c.email ??= p.email
    c.lega ??= p.lega
    if (p.inizio < c.prima) c.prima = p.inizio
    if (p.stato === 'annullata' || p.stato === 'rifiutata') {
      c.annullate++
      continue
    }
    if (p.stato !== 'confermata') continue
    if (p.matchId) c.dallApp++
    if (p.preferenza === 'dentro') c.coperto = true
    if (Date.parse(p.inizio) >= adesso) {
      c.future++
      if (!c.prossima || p.inizio < c.prossima) c.prossima = p.inizio
      continue
    }
    c.prenotazioni++
    c.spesa += incassato(p)
    c.daIncassare += residuo(p)
    if (!c.ultima || p.inizio > c.ultima) c.ultima = p.inizio
  }
  return [...per.values()]
}

// ---------- Incassi ----------

// Quanto è già stato incassato (gli incassi, o tutto il prezzo per le prenotazioni pagate prima degli incassi parziali).
export const incassato = (p: Pick<Prenotazione, 'incassi' | 'pagato' | 'prezzo'>) =>
  p.incassi?.length ? p.incassi.reduce((s, x) => s + x.importo, 0) : p.pagato ? (p.prezzo ?? 0) : 0
export const residuo = (p: Pick<Prenotazione, 'incassi' | 'pagato' | 'prezzo'>) => (p.pagato ? 0 : Math.max(0, Math.round(((p.prezzo ?? 0) - incassato(p)) * 100) / 100))

// Il metodo del pulsante "✓ Pagato": quello scelto dal centro, altrimenti POS se lo accetta, altrimenti contanti.
export const metodoAbituale = (c: Pick<Centro, 'pagamento'>): Metodo => c.pagamento?.abituale ?? (c.pagamento?.pos !== false ? 'pos' : 'contanti')

// Le prenotazioni con incassi (o pagate) in un periodo, per la cassa del giorno.
export function conIncassiTra(centroId: string, da: string, a: string) {
  return sanity.fetch<Prenotazione[]>(
    `*[_type == "prenotazione" && centro._ref == $c && ((defined(pagato) && pagato.il >= $da && pagato.il < $a) || count(incassi[il >= $da && il < $a]) > 0)]{${prenotazioneFields}}`,
    { c: centroId, da, a },
  )
}

// La cassa di un periodo per metodo: gli incassi fatti in quel periodo.
export function cassa(righe: Prenotazione[], da: string, a: string) {
  const per = new Map<MetodoIncasso, number>()
  for (const p of righe) {
    const lista = p.incassi?.length ? p.incassi : p.pagato ? [{ importo: p.prezzo ?? 0, metodo: p.pagato.metodo, il: p.pagato.il }] : []
    for (const x of lista) if (x.il >= da && x.il < a) per.set(x.metodo, (per.get(x.metodo) ?? 0) + x.importo)
  }
  return ([...METODI, 'app'] as MetodoIncasso[]).map((m) => ({ metodo: m, totale: Math.round((per.get(m) ?? 0) * 100) / 100 })).filter((x) => x.totale > 0)
}
