import 'server-only'
import { randomUUID } from 'node:crypto'
import Stripe from 'stripe'
import { sql } from './db/supabase'
import { sanity } from './sanity'
import { inviaAUtenti } from './push'

// Pagamenti dei tesserati dei centri sportivi.
// - Quote: di un gruppo (o di tutto il centro), una volta sola o ogni mese. Da ogni quota nascono gli "addebiti"
//   (cosa deve pagare ogni tesserato; per le mensili uno al mese), anche per chi entra nel gruppo dopo.
// - Richieste di pagamento: il centro chiede una cifra a un gruppo o a qualcuno (es. "Torneo di Pasqua").
// - Si paga dall'app con Stripe Connect: il centro collega il suo account Stripe e i soldi vanno a lui
//   (pagamento "destination" con on_behalf_of: il centro è il venditore). Commissione di The Cap facoltativa
//   (STRIPE_COMMISSIONE_BPS, in punti base; di base 0). I metodi (carta, Apple/Google Pay, SEPA, bonifico) si
//   accendono dal pannello Stripe: qui non sono scritti. SEPA e bonifico restano "in attesa" finché arrivano.
// - Il centro può segnare a mano contanti, POS o bonifico. Ogni pagamento riuscito ha la sua ricevuta (numero
//   progressivo per centro e anno: molti centri sono ASD e devono rilasciarla).
// - Solleciti: il centro a tutti quelli che mancano, l'allenatore al suo gruppo; dopo la scadenza anche da soli.
// Importi sempre in centesimi.

export type StatoAddebito = 'da_pagare' | 'in_attesa' | 'pagato' | 'annullato'
export type Addebito = {
  id: string
  centro: string
  tesserato: string
  quota: string | null
  descrizione: string
  periodo: string
  importo: number
  scadenza: string
  stato: StatoAddebito
  scaduto: boolean
  pagatoIl: string | null
  solleciti: number
  sollecitatoIl: string | null
}
export type Quota = {
  id: string
  centro: string
  gruppo: string | null
  nome: string
  importo: number
  ricorrenza: 'unica' | 'mensile'
  scadenza: string | null
  giorno: number | null
  dal: string | null
  al: string | null
  attiva: boolean
}

export const METODI_MANUALI = { contanti: 'Contanti', pos: 'POS', bonifico: 'Bonifico' } as const
export type MetodoManuale = keyof typeof METODI_MANUALI

export const euro = (centesimi: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(centesimi / 100)
const oggi = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)
const giornoDi = (d: Date | string | null) => (d == null ? null : typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10))

// ---------- Stripe ----------

export const stripeConfigurato = () => !!process.env.STRIPE_SECRET_KEY
let client: Stripe | null = null
export function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('Pagamenti online non ancora attivi')
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY)
  return client
}
const commissioneBps = () => Math.max(0, Math.min(3000, Number(process.env.STRIPE_COMMISSIONE_BPS) || 0))

export async function stripeDelCentro(centro: string) {
  const [r] = await sql()<{ account: string; pronto: boolean; commissione_bps: number }[]>`select account, pronto, commissione_bps from stripe_centri where centro = ${centro}`
  return r ? { account: r.account, pronto: r.pronto, commissioneBps: r.commissione_bps } : null
}

// Collega (o riprende) l'account Stripe del centro: restituisce il link della procedura di Stripe.
export async function linkCollegaStripe(centro: { _id: string; nome: string; email?: string }, base: string) {
  let s = await stripeDelCentro(centro._id)
  if (!s) {
    const account = await stripe().accounts.create({
      type: 'express',
      country: 'IT',
      ...(centro.email && { email: centro.email }),
      business_profile: { name: centro.nome, mcc: '7997' },
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
      metadata: { centro: centro._id },
    })
    await sql()`insert into stripe_centri (centro, account, commissione_bps) values (${centro._id}, ${account.id}, ${commissioneBps()})
      on conflict (centro) do nothing`
    s = await stripeDelCentro(centro._id)
  }
  const link = await stripe().accountLinks.create({
    account: s!.account,
    type: 'account_onboarding',
    refresh_url: `${base}/centro/quote?stripe=riprova`,
    return_url: `${base}/centro/quote?stripe=fatto`,
  })
  return link.url
}

// Rilegge da Stripe se l'account del centro può già ricevere pagamenti.
export async function aggiornaStatoStripe(centro: string) {
  const s = await stripeDelCentro(centro)
  if (!s || !stripeConfigurato()) return s
  const a = await stripe().accounts.retrieve(s.account)
  const pronto = !!a.charges_enabled
  if (pronto !== s.pronto) await sql()`update stripe_centri set pronto = ${pronto} where centro = ${centro}`
  return { ...s, pronto }
}

export async function linkPannelloStripe(centro: string) {
  const s = await stripeDelCentro(centro)
  if (!s) return null
  return (await stripe().accounts.createLoginLink(s.account)).url
}

// ---------- Quote e addebiti ----------

type RigaQuota = { id: string; centro: string; gruppo: string | null; nome: string; importo: number; ricorrenza: 'unica' | 'mensile'; scadenza: Date | null; giorno: number | null; dal: Date | null; al: Date | null; attiva: boolean }
const daQuota = (r: RigaQuota): Quota => ({ ...r, scadenza: giornoDi(r.scadenza), dal: giornoDi(r.dal), al: giornoDi(r.al) })

export async function quoteDelCentro(centro: string) {
  return (await sql()<RigaQuota[]>`select id, centro, gruppo, nome, importo, ricorrenza, scadenza, giorno, dal, al, attiva from quote where centro = ${centro} order by il desc`).map(daQuota)
}

export async function creaQuota(q: Omit<Quota, 'id' | 'attiva'> & { creatoDa: string }) {
  const id = randomUUID()
  await sql()`insert into quote (id, centro, gruppo, nome, importo, ricorrenza, scadenza, giorno, dal, al, creato_da)
    values (${id}, ${q.centro}, ${q.gruppo}, ${q.nome}, ${q.importo}, ${q.ricorrenza}, ${q.scadenza}, ${q.giorno}, ${q.dal}, ${q.al}, ${q.creatoDa})`
  await allineaAddebiti(q.centro)
  return id
}

export async function disattivaQuota(centro: string, id: string) {
  await sql()`update quote set attiva = false where id = ${id} and centro = ${centro}`
  // gli addebiti non ancora pagati di questa quota non valgono più
  await sql()`update addebiti set stato = 'annullato' where quota = ${id} and centro = ${centro} and stato = 'da_pagare'`
}

// Modifica una quota: nome, importo, scadenza (una volta) o giorno e periodo (ogni mese). Cambiano solo le rate
// non ancora pagate (importo, descrizione, scadenza); quelle pagate o in arrivo restano come sono. Le rate mensili
// fuori dal nuovo periodo (dal/al) e non pagate si annullano. Gruppo e ricorrenza non si cambiano: si fa una nuova quota.
export async function modificaQuota(
  centro: string,
  id: string,
  m: { nome: string; importo: number; scadenza: string | null; giorno: number | null; dal: string | null; al: string | null },
) {
  const s = sql()
  await s.begin(async (tx) => {
    const [q] = await tx<{ ricorrenza: 'unica' | 'mensile' }[]>`select ricorrenza from quote where id = ${id} and centro = ${centro} and attiva for update`
    if (!q) throw new Error('Quota non trovata')
    if (q.ricorrenza === 'unica') {
      await tx`update quote set nome = ${m.nome}, importo = ${m.importo}, scadenza = ${m.scadenza} where id = ${id}`
      await tx`update addebiti set importo = ${m.importo}, descrizione = ${m.nome}, scadenza = ${m.scadenza}
        where quota = ${id} and centro = ${centro} and stato = 'da_pagare'`
      return
    }
    await tx`update quote set nome = ${m.nome}, importo = ${m.importo}, giorno = ${m.giorno}, dal = ${m.dal}, al = ${m.al} where id = ${id}`
    // "Retta mensile · novembre 2026" → "<nuovo nome> · novembre 2026"; scadenza = il nuovo giorno del suo mese
    await tx`update addebiti set importo = ${m.importo},
        descrizione = ${m.nome} || coalesce(substring(descrizione from ' · .*$'), ''),
        scadenza = to_date(periodo || '-' || lpad(${String(m.giorno ?? 10)}, 2, '0'), 'YYYY-MM-DD')
      where quota = ${id} and centro = ${centro} and stato = 'da_pagare' and periodo ~ '^[0-9]{4}-[0-9]{2}$'`
    if (m.dal) await tx`update addebiti set stato = 'annullato' where quota = ${id} and centro = ${centro} and stato = 'da_pagare' and periodo < ${m.dal.slice(0, 7)}`
    if (m.al) await tx`update addebiti set stato = 'annullato' where quota = ${id} and centro = ${centro} and stato = 'da_pagare' and periodo > ${m.al.slice(0, 7)}`
  })
  await allineaAddebiti(centro)
}

// I tesserati di un gruppo (o di tutto il centro, se gruppo è null).
async function membri(centro: string, gruppo: string | null) {
  if (gruppo) return [...new Set(await sanity.fetch<string[]>(`*[_type == "player" && lega._ref == $g && attivo != false && defined(tesserato)].tesserato`, { g: gruppo }))]
  return (await sql()<{ id: string }[]>`select id from tesserati where centro = ${centro} and eliminato is null`).map((r) => r.id)
}

// Il periodo e la scadenza di oggi per una quota (null se la quota non vale oggi).
function periodoDi(q: Quota, giorno = oggi()): { periodo: string; scadenza: string; descrizione: string } | null {
  if (!q.attiva) return null
  if (q.ricorrenza === 'unica') return { periodo: '', scadenza: q.scadenza ?? giorno, descrizione: q.nome }
  const mese = giorno.slice(0, 7)
  if (q.dal && mese < q.dal.slice(0, 7)) return null
  if (q.al && mese > q.al.slice(0, 7)) return null
  const nomeMese = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mese}-15T12:00:00Z`))
  return { periodo: mese, scadenza: `${mese}-${String(q.giorno ?? 10).padStart(2, '0')}`, descrizione: `${q.nome} · ${nomeMese}` }
}

// Crea gli addebiti che mancano: per ogni quota attiva, ogni membro del gruppo ha il suo (uno per mese per le
// mensili). Si può chiamare quante volte si vuole: quelli che esistono già non si toccano.
export async function allineaAddebiti(centro?: string) {
  const quote = (
    centro
      ? await sql()<RigaQuota[]>`select id, centro, gruppo, nome, importo, ricorrenza, scadenza, giorno, dal, al, attiva from quote where attiva and centro = ${centro}`
      : await sql()<RigaQuota[]>`select id, centro, gruppo, nome, importo, ricorrenza, scadenza, giorno, dal, al, attiva from quote where attiva`
  ).map(daQuota)
  let creati = 0
  for (const q of quote) {
    const p = periodoDi(q)
    if (!p) continue
    const chi = await membri(q.centro, q.gruppo)
    if (!chi.length) continue
    const righe = chi.map((t) => ({ id: randomUUID(), centro: q.centro, tesserato: t, quota: q.id, descrizione: p.descrizione, periodo: p.periodo, importo: q.importo, scadenza: p.scadenza, creato_da: 'quota' }))
    const r = await sql()`insert into addebiti ${sql()(righe, 'id', 'centro', 'tesserato', 'quota', 'descrizione', 'periodo', 'importo', 'scadenza', 'creato_da')}
      on conflict (quota, tesserato, periodo) do nothing`
    creati += r.count
  }
  return creati
}

// Una richiesta di pagamento del centro (fuori dalle quote) a questi tesserati.
export async function creaRichiesta(centro: string, tesserati: string[], descrizione: string, importo: number, scadenza: string, creatoDa: string) {
  if (!tesserati.length) return 0
  const periodo = `richiesta-${randomUUID().slice(0, 8)}`
  const righe = tesserati.map((t) => ({ id: randomUUID(), centro, tesserato: t, descrizione, periodo, importo, scadenza, creato_da: creatoDa }))
  await sql()`insert into addebiti ${sql()(righe, 'id', 'centro', 'tesserato', 'descrizione', 'periodo', 'importo', 'scadenza', 'creato_da')}`
  return righe.length
}

type RigaAddebito = {
  id: string
  centro: string
  tesserato: string
  quota: string | null
  descrizione: string
  periodo: string
  importo: number
  scadenza: Date
  stato: StatoAddebito
  pagato_il: Date | null
  solleciti: number
  sollecitato_il: Date | null
}
const daAddebito = (r: RigaAddebito): Addebito => {
  const scadenza = giornoDi(r.scadenza)!
  return {
    id: r.id,
    centro: r.centro,
    tesserato: r.tesserato,
    quota: r.quota,
    descrizione: r.descrizione,
    periodo: r.periodo,
    importo: r.importo,
    scadenza,
    stato: r.stato,
    scaduto: r.stato === 'da_pagare' && scadenza < oggi(),
    pagatoIl: r.pagato_il ? new Date(r.pagato_il).toISOString() : null,
    solleciti: r.solleciti,
    sollecitatoIl: r.sollecitato_il ? new Date(r.sollecitato_il).toISOString() : null,
  }
}

export async function addebitiDelCentro(centro: string) {
  const s = sql()
  return (await s<RigaAddebito[]>`select id, centro, tesserato, quota, descrizione, periodo, importo, scadenza, stato, pagato_il, solleciti, sollecitato_il from addebiti where centro = ${centro} and stato <> 'annullato' order by scadenza desc, il desc limit 3000`).map(daAddebito)
}

export async function addebitiDi(tesserati: string[]) {
  if (!tesserati.length) return []
  const s = sql()
  return (await s<RigaAddebito[]>`select id, centro, tesserato, quota, descrizione, periodo, importo, scadenza, stato, pagato_il, solleciti, sollecitato_il from addebiti where tesserato in ${s(tesserati)} and stato <> 'annullato' order by (stato = 'pagato'), scadenza`).map(daAddebito)
}

export async function addebito(id: string) {
  const s = sql()
  const [r] = await s<RigaAddebito[]>`select id, centro, tesserato, quota, descrizione, periodo, importo, scadenza, stato, pagato_il, solleciti, sollecitato_il from addebiti where id = ${id}`
  return r ? daAddebito(r) : null
}

// ---------- Pagare ----------

// Il pagamento online di un addebito: la pagina di Stripe (Checkout) a nome del centro.
export async function avviaPagamento(a: Addebito, chi: { id: string; email?: string }, nomeTesserato: string, base: string) {
  const s = await stripeDelCentro(a.centro)
  if (!s?.pronto) throw new Error('Il centro non ha ancora attivato i pagamenti online')
  if (a.stato !== 'da_pagare') throw new Error(a.stato === 'pagato' ? 'Già pagato' : 'Pagamento già in corso')
  const commissione = Math.round((a.importo * s.commissioneBps) / 10_000)
  const sessione = await stripe().checkout.sessions.create({
    mode: 'payment',
    locale: 'it',
    ...(chi.email && { customer_email: chi.email }),
    line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: a.importo, product_data: { name: `${a.descrizione} · ${nomeTesserato}` } } }],
    payment_intent_data: {
      on_behalf_of: s.account,
      transfer_data: { destination: s.account },
      ...(commissione > 0 && { application_fee_amount: commissione }),
      metadata: { addebito: a.id, tesserato: a.tesserato, centro: a.centro },
    },
    metadata: { addebito: a.id, tesserato: a.tesserato, centro: a.centro },
    success_url: `${base}/tesserati?pagamento=fatto`,
    cancel_url: `${base}/tesserati?pagamento=annullato`,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
  })
  await sql()`insert into pagamenti (id, addebito, centro, metodo, importo, commissione, stripe_sessione, stato, pagato_da)
    values (${randomUUID()}, ${a.id}, ${a.centro}, 'stripe', ${a.importo}, ${commissione}, ${sessione.id}, 'avviato', ${chi.id})`
  return sessione.url!
}

// Pagato: il pagamento riuscito, l'addebito pagato, la ricevuta e gli avvisi (famiglia e centro).
async function confermaPagamento(pagamentoId: string) {
  const [p] = await sql()<{ id: string; addebito: string; centro: string; importo: number; metodo: string; pagato_da: string | null }[]>`
    update pagamenti set stato = 'riuscito' where id = ${pagamentoId} and stato <> 'riuscito'
    returning id, addebito, centro, importo, metodo, pagato_da`
  if (!p) return
  const [a] = await sql()<{ descrizione: string; tesserato: string }[]>`
    update addebiti set stato = 'pagato', pagato_il = now() where id = ${p.addebito} returning descrizione, tesserato`
  const [t] = await sql()<{ nome: string; cognome: string; tutore: string | null; account: string | null }[]>`select nome, cognome, tutore, account from tesserati where id = ${a.tesserato}`
  await creaRicevuta(p, a, t)
  const famiglia = t?.tutore ?? t?.account
  if (famiglia) await inviaAUtenti([famiglia], { title: '✅ Pagamento ricevuto', body: `${a.descrizione} · ${t.nome}: ${euro(p.importo)}`, url: '/tesserati', tag: `addebito-${p.addebito}` }).catch(() => undefined)
  const gestori = await sanity.fetch<string[] | null>(`*[_type == "centro" && _id == $c][0].gestori`, { c: p.centro })
  if (gestori?.length && p.metodo === 'stripe') {
    await inviaAUtenti(gestori, { title: '💶 Quota pagata', body: `${t.nome} ${t.cognome} · ${a.descrizione}: ${euro(p.importo)}`, url: '/centro/quote', tag: `addebito-${p.addebito}` }).catch(() => undefined)
  }
}

// La ricevuta: numero progressivo per centro e anno (se due arrivano insieme, il secondo riprova).
async function creaRicevuta(p: { id: string; centro: string; importo: number; pagato_da: string | null }, a: { descrizione: string; tesserato: string }, t?: { nome: string; cognome: string }) {
  const anno = Number(oggi().slice(0, 4))
  for (let tentativo = 0; tentativo < 5; tentativo++) {
    try {
      await sql()`insert into ricevute (id, centro, anno, numero, pagamento, intestatario, tesserato, causale, importo)
        select ${randomUUID()}, ${p.centro}, ${anno}, coalesce(max(numero), 0) + 1, ${p.id}, ${p.pagato_da ?? ''}, ${a.tesserato},
          ${`${a.descrizione}${t ? ` · ${t.nome} ${t.cognome}` : ''}`}, ${p.importo}
        from ricevute where centro = ${p.centro} and anno = ${anno}
        on conflict (pagamento) do nothing`
      return
    } catch (e) {
      if (tentativo === 4) throw e
    }
  }
}

// Segnato a mano dal centro (contanti, POS, bonifico ricevuto).
export async function segnaPagatoAMano(a: Addebito, metodo: MetodoManuale, chi: string) {
  if (a.stato === 'pagato') return
  const id = randomUUID()
  await sql()`insert into pagamenti (id, addebito, centro, metodo, importo, stato, registrato_da) values (${id}, ${a.id}, ${a.centro}, ${metodo}, ${a.importo}, 'avviato', ${chi})`
  await confermaPagamento(id)
}

// Un evento di Stripe (dal webhook, già verificato). Ogni evento si elabora una volta sola.
export async function eventoStripe(evento: Stripe.Event) {
  const [gia] = await sql()`select 1 from stripe_eventi where id = ${evento.id}`
  if (gia) return
  await elabora(evento)
  // segnato solo a lavoro fatto: se qualcosa va storto Stripe lo rimanda (e le operazioni si possono ripetere)
  await sql()`insert into stripe_eventi (id) values (${evento.id}) on conflict do nothing`
}

async function elabora(evento: Stripe.Event) {
  if (!evento.type.startsWith('checkout.session.')) return
  const sessione = evento.data.object as Stripe.Checkout.Session
  const [p] = await sql()<{ id: string; addebito: string }[]>`select id, addebito from pagamenti where stripe_sessione = ${sessione.id}`
  if (!p) return
  const pi = typeof sessione.payment_intent === 'string' ? sessione.payment_intent : (sessione.payment_intent?.id ?? null)
  if (pi) await sql()`update pagamenti set stripe_pagamento = ${pi} where id = ${p.id}`
  switch (evento.type) {
    case 'checkout.session.completed':
      if (sessione.payment_status === 'paid') await confermaPagamento(p.id)
      else {
        // SEPA o bonifico: arriva tra qualche giorno
        await sql()`update pagamenti set stato = 'in_attesa' where id = ${p.id} and stato = 'avviato'`
        await sql()`update addebiti set stato = 'in_attesa' where id = ${p.addebito} and stato = 'da_pagare'`
      }
      break
    case 'checkout.session.async_payment_succeeded':
      await confermaPagamento(p.id)
      break
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired':
      await sql()`update pagamenti set stato = 'fallito' where id = ${p.id} and stato <> 'riuscito'`
      await sql()`update addebiti set stato = 'da_pagare' where id = ${p.addebito} and stato = 'in_attesa'`
      break
  }
}

export async function ricevuteDel(centro: string, anno: number) {
  return sql()<{ numero: number; causale: string; importo: number; il: Date; metodo: string }[]>`
    select r.numero, r.causale, r.importo, r.il, p.metodo from ricevute r join pagamenti p on p.id = r.pagamento
    where r.centro = ${centro} and r.anno = ${anno} order by r.numero desc limit 500`
}

// ---------- Bacheca e solleciti ----------

// Sollecita chi deve ancora pagare (questi addebiti): un messaggio in bacheca per ogni tesserato e la notifica
// alla famiglia. Restituisce quante famiglie sono state avvisate.
export async function sollecita(addebiti: Addebito[], autore: string, gruppo: string | null, testoLibero?: string) {
  const daPagare = addebiti.filter((a) => a.stato === 'da_pagare')
  if (!daPagare.length) return 0
  const s = sql()
  const tesserati = await s<{ id: string; nome: string; tutore: string | null; account: string | null }[]>`
    select id, nome, tutore, account from tesserati where id in ${s([...new Set(daPagare.map((a) => a.tesserato))])}`
  const perTesserato = new Map(tesserati.map((t) => [t.id, t]))
  const famiglie = new Set<string>()
  for (const a of daPagare) {
    const t = perTesserato.get(a.tesserato)
    if (!t) continue
    const testo = testoLibero?.trim() || `Promemoria: ${a.descrizione} (${euro(a.importo)}) ${a.scaduto ? `è scaduto il ${a.scadenza.split('-').reverse().join('/')}` : `scade il ${a.scadenza.split('-').reverse().join('/')}`}.`
    await s`insert into bacheca (centro, tesserato, gruppo, addebito, testo, autore) values (${a.centro}, ${a.tesserato}, ${gruppo}, ${a.id}, ${testo}, ${autore})`
    await s`update addebiti set solleciti = solleciti + 1, sollecitato_il = now() where id = ${a.id}`
    const famiglia = t.tutore ?? t.account
    if (famiglia) {
      famiglie.add(famiglia)
      await inviaAUtenti([famiglia], { title: `💶 Da pagare: ${t.nome}`, body: testo, url: '/tesserati', tag: `addebito-${a.id}` }).catch(() => undefined)
    }
  }
  return famiglie.size
}

export async function bachecaDi(tesserati: string[]) {
  if (!tesserati.length) return []
  const s = sql()
  return (await s<{ id: string; tesserato: string; testo: string; il: Date }[]>`
    select id::text, tesserato, testo, il from bacheca where tesserato in ${s(tesserati)} order by il desc limit 30`).map((r) => ({ ...r, il: new Date(r.il).toISOString() }))
}

// Solleciti automatici: addebiti scaduti da più di 3 giorni, non sollecitati nell'ultima settimana, al massimo 3 volte.
export async function sollecitiAutomatici() {
  const s = sql()
  const righe = await s<RigaAddebito[]>`select id, centro, tesserato, quota, descrizione, periodo, importo, scadenza, stato, pagato_il, solleciti, sollecitato_il from addebiti
    where stato = 'da_pagare' and scadenza < current_date - 3 and solleciti < 3
      and (sollecitato_il is null or sollecitato_il < now() - interval '7 days') limit 500`
  if (!righe.length) return 0
  return sollecita(righe.map(daAddebito), 'automatico', null)
}
