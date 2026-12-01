import 'server-only'
import { randomUUID } from 'node:crypto'
import { sql } from './db/supabase'
import { sanity } from './sanity'
import { SKILLS } from './roster'

// Tesserati dei centri sportivi (gestionale › Tesserati). Le persone stanno nella tabella `tesserati`
// (supabase/schema.sql); i gruppi ("Under 12", "Amatori martedì"…) sono leghe "Squadra" del centro
// (campo `centro`), ognuna con il suo allenatore. Stare in un gruppo = avere la scheda giocatore nella lega del
// gruppo con il campo `tesserato`: così l'allenatore ha la rosa, le convocazioni e le presenze di sempre.
// I minori li registra un genitore (`tutore`): le loro schede non hanno un account proprio.

export type Tesserato = {
  id: string
  centro: string
  nome: string
  cognome: string
  dataNascita: string | null
  email: string | null
  telefono: string | null
  tutore: string | null
  account: string | null
  creato: string
}

export type Gruppo = {
  _id: string
  nome: string
  codiceInvito?: string
  allenatori: { _id: string; nome: string; cognome?: string; clerkUserId?: string }[]
}

// Versione dell'informativa per i dati dei minori: se cambia, si chiede di nuovo il consenso.
export const VERSIONE_PRIVACY_TESSERATI = '2026-12-01'
// Sotto questa età l'account del figlio lo attiva solo il genitore (consenso digitale in Italia: 14 anni).
export const ETA_CONSENSO = 14

type Riga = {
  id: string
  centro: string
  nome: string
  cognome: string
  data_nascita: Date | string | null
  email: string | null
  telefono: string | null
  tutore: string | null
  account: string | null
  creato: Date | string
}

const giorno = (d: Date | string | null) => (d == null ? null : typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10))
const daRiga = (r: Riga): Tesserato => ({
  id: r.id,
  centro: r.centro,
  nome: r.nome,
  cognome: r.cognome,
  dataNascita: giorno(r.data_nascita),
  email: r.email,
  telefono: r.telefono,
  tutore: r.tutore,
  account: r.account,
  creato: new Date(r.creato).toISOString(),
})

export function eta(dataNascita: string | null, oggi = new Date()) {
  if (!dataNascita) return null
  const [y, m, g] = dataNascita.split('-').map(Number)
  let anni = oggi.getUTCFullYear() - y
  if (oggi.getUTCMonth() + 1 < m || (oggi.getUTCMonth() + 1 === m && oggi.getUTCDate() < g)) anni--
  return anni
}

// ---------- Lettura ----------

export async function tesseratiDelCentro(centro: string): Promise<Tesserato[]> {
  const righe = await sql()<Riga[]>`
    select id, centro, nome, cognome, data_nascita, email, telefono, tutore, account, creato
    from tesserati where centro = ${centro} and eliminato is null
    order by lower(cognome), lower(nome)`
  return righe.map(daRiga)
}

export async function tesserato(id: string): Promise<Tesserato | null> {
  const [r] = await sql()<Riga[]>`
    select id, centro, nome, cognome, data_nascita, email, telefono, tutore, account, creato
    from tesserati where id = ${id} and eliminato is null`
  return r ? daRiga(r) : null
}

// I tesserati che gestisco (figli registrati da me) o che sono io.
export async function mieiTesserati(utente: string): Promise<Tesserato[]> {
  const righe = await sql()<Riga[]>`
    select id, centro, nome, cognome, data_nascita, email, telefono, tutore, account, creato
    from tesserati where (tutore = ${utente} or account = ${utente}) and eliminato is null
    order by creato`
  return righe.map(daRiga)
}

// I gruppi del centro (le sue leghe), con gli allenatori.
export function gruppiDelCentro(centro: string) {
  return sanity.fetch<Gruppo[]>(
    `*[_type == "league" && centro._ref == $centro] | order(lower(nome) asc){
      _id, nome, codiceInvito,
      "allenatori": *[_type == "player" && lega._ref == ^._id && isAdmin == true && attivo != false && ruolo == "allenatore"]{_id, nome, cognome, clerkUserId}
    }`,
    { centro },
  )
}

// In quali gruppi è ogni tesserato: tesserato → leghe.
export async function appartenenze(centro: string) {
  const schede = await sanity.fetch<{ tesserato: string; lega: string }[]>(
    `*[_type == "player" && defined(tesserato) && attivo != false && lega->centro._ref == $centro]{tesserato, "lega": lega._ref}`,
    { centro },
  )
  const mappa = new Map<string, string[]>()
  for (const s of schede) mappa.set(s.tesserato, [...(mappa.get(s.tesserato) ?? []), s.lega])
  return mappa
}

// ---------- Scrittura ----------

export async function creaTesserato(t: {
  centro: string
  nome: string
  cognome: string
  dataNascita?: string | null
  email?: string | null
  telefono?: string | null
  tutore?: string | null
  account?: string | null
  creatoDa: string
}) {
  const id = randomUUID()
  await sql()`
    insert into tesserati (id, centro, nome, cognome, data_nascita, email, telefono, tutore, account, creato_da)
    values (${id}, ${t.centro}, ${t.nome}, ${t.cognome}, ${t.dataNascita || null}, ${t.email || null}, ${t.telefono || null},
      ${t.tutore || null}, ${t.account || null}, ${t.creatoDa})`
  return id
}

export async function registraConsenso(tesseratoId: string, tipo: 'privacy' | 'account_figlio', datoDa: string, versione = VERSIONE_PRIVACY_TESSERATI) {
  await sql()`insert into consensi_tesserati (tesserato, tipo, dato_da, versione) values (${tesseratoId}, ${tipo}, ${datoDa}, ${versione})`
}

export async function eliminaTesserato(id: string) {
  await sql()`update tesserati set eliminato = now(), aggiornato = now() where id = ${id}`
}

const idScheda = (legaId: string, tesseratoId: string) => `tesserato-${legaId}-${tesseratoId}`

// Mette il tesserato nel gruppo: la sua scheda giocatore nella lega del gruppo (o quella che aveva, riattivata).
// Un adulto con l'account già nella lega (entrato con il link) diventa quella scheda, senza doppioni.
export async function mettiInGruppo(t: Tesserato, legaId: string) {
  const esistente = await sanity.fetch<string | null>(
    `*[_type == "player" && lega._ref == $lega && (tesserato == $t || _id == $id || (defined($account) && clerkUserId == $account))][0]._id`,
    { lega: legaId, t: t.id, id: idScheda(legaId, t.id), account: t.account },
  )
  if (esistente) {
    await sanity
      .patch(esistente)
      .set({ attivo: true, tesserato: t.id, ...(t.tutore && !t.account && { tutore: t.tutore }) })
      .unset(['rimossoIl'])
      .commit()
    return esistente
  }
  const doc = await sanity.createIfNotExists({
    _id: idScheda(legaId, t.id),
    _type: 'player',
    lega: { _type: 'reference', _ref: legaId },
    nome: t.nome,
    cognome: t.cognome,
    ...(t.dataNascita && { dataNascita: t.dataNascita }),
    // i contatti solo per chi ha l'account suo o è un adulto senza genitore: quelli di un minore sono del genitore
    // (e collegherebbero la scheda a lui come giocatore al suo primo accesso)
    ...(t.account || (!t.tutore && (eta(t.dataNascita) ?? 99) >= 18) ? { ...(t.email && { email: t.email }), ...(t.telefono && { telefono: t.telefono }) } : {}),
    ...(t.account && { clerkUserId: t.account }),
    ...(t.tutore && !t.account && { tutore: t.tutore }),
    tesserato: t.id,
    isAdmin: false,
    attivo: true,
    caratteristiche: Object.fromEntries(Object.keys(SKILLS).map((k) => [k, 5])),
  })
  return doc._id
}

// Toglie il tesserato dal gruppo (la scheda resta, non attiva: lo storico delle presenze non si perde).
export async function togliDaGruppo(tesseratoId: string, legaId: string) {
  const schede = await sanity.fetch<string[]>(`*[_type == "player" && lega._ref == $lega && tesserato == $t && attivo != false]._id`, { lega: legaId, t: tesseratoId })
  if (!schede.length) return
  const tx = sanity.transaction()
  for (const id of schede) tx.patch(id, (p) => p.set({ attivo: false, rimossoIl: new Date().toISOString() }))
  await tx.commit()
}
