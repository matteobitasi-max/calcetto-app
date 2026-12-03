import 'server-only'
import { randomUUID } from 'node:crypto'
import type Stripe from 'stripe'
import { sanity } from './sanity'
import { sql } from './db/supabase'
import { residuo, type Incasso, type Prenotazione } from './centro'
import { getMatch, presenti, type Match } from './matches'
import { avvisaCentro } from './centro-app'
import { inviaAGiocatori, inviaAUtenti } from './push'
import { costoServizio, stripe, stripeConfigurato, stripeDelCentro } from './pagamenti-tesserati'

// Il campo pagato dall'app nei centri convenzionati, come su Playtomic: ognuno paga la sua quota della prenotazione
// (chi organizza può pagare il resto). Si paga The Cap (Stripe: carta, Apple Pay, Google Pay) e Stripe gira subito
// l'importo al centro (meno l'eventuale commissione di The Cap), che lo riceve sul suo IBAN. La famiglia o il
// giocatore paga in più il costo del servizio (commissione Stripe), come per le quote dei tesserati.
// Quando il pagamento riesce (webhook) la prenotazione riceve l'incasso "app" e, nella partita, chi ha pagato
// risulta in regola. Se la prenotazione si annulla, i pagamenti dall'app tornano a chi li ha fatti.
// Importi: euro nelle prenotazioni (Sanity), centesimi qui e su Stripe.

type PrenotazioneCampo = Pick<Prenotazione, '_id' | 'prezzo' | 'incassi' | 'pagato' | 'cliente' | 'inizio' | 'stato'> & {
  _rev: string
  centro: string
  matchId?: string
  organizzatoreId?: string
}

const campi = `_id, _rev, prezzo, incassi, pagato, cliente, inizio, "stato": coalesce(stato, "confermata"), "centro": centro._ref,
  "matchId": match._ref, "organizzatoreId": organizzatore._ref`
const leggi = (id: string) => sanity.fetch<PrenotazioneCampo | null>(`*[_type == "prenotazione" && _id == $id][0]{${campi}}`, { id })
const centesimi = (euro: number) => Math.round(euro * 100)

// Il campo della partita si può pagare dall'app? (prenotazione confermata, non ancora giocata, centro collegato a Stripe)
export async function campoPagabile(match: Pick<Match, 'prenotazione'>) {
  const p = match.prenotazione
  if (!p || p.stato !== 'confermata' || !p.centroId || p.prezzo == null || !stripeConfigurato()) return null
  if (p.inizio && Date.parse(p.inizio) < Date.now()) return null
  const conto = await stripeDelCentro(p.centroId).catch(() => null)
  return conto?.pronto ? conto : null
}

// La quota a testa del campo: quella della partita se c'è, altrimenti il prezzo diviso per chi è in lista.
export function quotaCampo(match: Pick<Match, 'quota' | 'postiDisponibili' | 'convocazioni'>, prezzo: number) {
  const n = presenti(match as Match).length || match.postiDisponibili || 1
  return match.quota ?? Math.ceil((prezzo / n) * 100) / 100
}

// Chi ha già pagato dall'app la sua quota (id delle schede giocatore).
export const pagatiInApp = (p: Pick<Prenotazione, 'incassi'>) => new Set((p.incassi ?? []).filter((x) => x.metodo === 'app' && x.giocatore).map((x) => x.giocatore!))

// La pagina di Stripe per pagare la mia quota (o, per chi organizza, tutto quello che manca).
export async function avviaPagamentoCampo(
  matchId: string,
  chi: { giocatoreId: string; organizzatore: boolean; utente: string; email?: string },
  base: string,
  tutto: boolean,
): Promise<{ url: string } | { errore: string }> {
  const match = await getMatch(matchId)
  if (!match?.prenotazione) return { errore: 'Questa partita non ha un campo prenotato su The Cap.' }
  const conto = await campoPagabile(match)
  if (!conto) return { errore: 'Il campo di questa partita non si può pagare dall’app.' }
  const p = await leggi(match.prenotazione._id)
  if (!p || p.stato !== 'confermata') return { errore: 'Il campo non è confermato dal centro.' }
  const manca = residuo(p)
  if (manca <= 0) return { errore: 'Il campo è già pagato.' }
  if (tutto && !chi.organizzatore) return { errore: 'Solo chi organizza può pagare tutto il campo.' }
  if (!tutto) {
    if (!presenti(match).some((c) => c.giocatore._id === chi.giocatoreId)) return { errore: 'Non sei in lista per questa partita.' }
    if (pagatiInApp(p).has(chi.giocatoreId)) return { errore: 'Hai già pagato la tua quota.' }
  }
  const importo = centesimi(tutto ? manca : Math.min(quotaCampo(match, p.prezzo ?? 0), manca))
  const commissione = Math.round((importo * conto.commissioneBps) / 10_000)
  const servizio = costoServizio(importo, conto.commissioneBps)
  const quando = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(p.inizio))
  const metadata = { tipo: 'campo', prenotazione: p._id, partita: matchId, giocatore: tutto ? '' : chi.giocatoreId, centro: p.centro }
  const sessione = await stripe().checkout.sessions.create({
    mode: 'payment',
    locale: 'it',
    ...(chi.email && { customer_email: chi.email }),
    line_items: [
      { quantity: 1, price_data: { currency: 'eur', unit_amount: importo, product_data: { name: `${tutto ? 'Campo' : 'Quota campo'} · ${quando}` } } },
      ...(servizio > 0 ? [{ quantity: 1, price_data: { currency: 'eur', unit_amount: servizio, product_data: { name: 'Costo del servizio di pagamento online' } } }] : []),
    ],
    payment_intent_data: { transfer_data: { destination: conto.account, amount: importo - commissione }, transfer_group: p._id, metadata },
    metadata,
    success_url: `${base}/partite/${matchId}?campo=pagato`,
    cancel_url: `${base}/partite/${matchId}`,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
  })
  await sql()`insert into pagamenti_campo (id, prenotazione, centro, partita, giocatore, utente, importo, supplemento, stripe_sessione, stato)
    values (${randomUUID()}, ${p._id}, ${p.centro}, ${matchId}, ${tutto ? null : chi.giocatoreId}, ${chi.utente}, ${importo}, ${servizio}, ${sessione.id}, 'avviato')`
  return { url: sessione.url! }
}

// ---------- Dal webhook di Stripe ----------

type Riga = { id: string; prenotazione: string; centro: string; partita: string | null; giocatore: string | null; utente: string; importo: number; stripe_pagamento: string | null }

// Una sessione di Checkout del campo: completata, riuscita più tardi (SEPA), fallita o scaduta.
export async function sessioneCampo(evento: Stripe.Event) {
  const sessione = evento.data.object as Stripe.Checkout.Session
  const [r] = await sql()<Riga[]>`select id, prenotazione, centro, partita, giocatore, utente, importo, stripe_pagamento from pagamenti_campo where stripe_sessione = ${sessione.id}`
  if (!r) return
  const pi = typeof sessione.payment_intent === 'string' ? sessione.payment_intent : (sessione.payment_intent?.id ?? null)
  if (pi) await sql()`update pagamenti_campo set stripe_pagamento = ${pi} where id = ${r.id}`
  switch (evento.type) {
    case 'checkout.session.completed':
      if (sessione.payment_status === 'paid') await registra(r.id)
      else await sql()`update pagamenti_campo set stato = 'in_attesa' where id = ${r.id} and stato = 'avviato'`
      break
    case 'checkout.session.async_payment_succeeded':
      await registra(r.id)
      break
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired':
      await sql()`update pagamenti_campo set stato = 'fallito' where id = ${r.id} and stato in ('avviato', 'in_attesa')`
      break
  }
}

// Il pagamento è riuscito: l'incasso "app" sulla prenotazione (una volta sola) e, nella partita, la quota pagata.
async function registra(id: string) {
  const [r] = await sql()<Riga[]>`
    update pagamenti_campo set stato = 'riuscito' where id = ${id} and stato in ('avviato', 'in_attesa')
    returning id, prenotazione, centro, partita, giocatore, utente, importo, stripe_pagamento`
  if (!r) return
  const euro = r.importo / 100
  const ora = new Date().toISOString()
  let p: PrenotazioneCampo | null = null
  for (let tentativo = 0; tentativo < 5; tentativo++) {
    p = await leggi(r.prenotazione)
    if (!p) return
    if ((p.incassi ?? []).some((x) => x.pagamentoApp === r.id)) break
    const incasso: Incasso = { _key: r.id, importo: euro, metodo: 'app', il: ora, pagamentoApp: r.id, ...(r.giocatore && { giocatore: r.giocatore }) }
    const incassi = [...(p.incassi ?? []), incasso]
    const completo = incassi.reduce((t, x) => t + x.importo, 0) >= (p.prezzo ?? 0) - 0.001
    try {
      await sanity
        .patch(p._id)
        .ifRevisionId(p._rev)
        .set({ incassi, ...(completo && !p.pagato && { pagato: { metodo: 'app', il: ora } }) })
        .commit()
      break
    } catch {
      // cambiata nel frattempo (un altro pagamento insieme): si rilegge e si riprova
    }
  }
  // nella partita: chi ha pagato la sua quota risulta pagato (come con Satispay o in contanti)
  if (r.partita && r.giocatore) {
    const g = r.giocatore
    await sanity
      .transaction()
      .patch(r.partita, (q) => q.setIfMissing({ pagamenti: [] }).unset([`pagamenti[_key == ${JSON.stringify(g)}]`]))
      .patch(r.partita, (q) => q.append('pagamenti', [{ _key: g, _type: 'pagamento', giocatore: { _type: 'reference', _ref: g }, stato: 'confermato', metodo: 'app', il: ora }]))
      .commit()
      .catch(() => undefined)
  }
  const centro = await sanity.fetch<{ nome: string; gestori?: string[]; telegram?: { chatId: string }[] } | null>(`*[_type == "centro" && _id == $c][0]{nome, gestori, telegram}`, { c: r.centro })
  if (centro && p)
    await avvisaCentro(centro, {
      title: `📲 Campo pagato dall'app · ${p.cliente}`,
      body: `${euro.toFixed(2).replace('.', ',')} € · ${new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(p.inizio))}`,
      url: `/centro/prenotazione/${p._id}`,
      tag: `prenotazione-${p._id}`,
    }).catch(() => undefined)
  if (p?.organizzatoreId && p.organizzatoreId !== r.giocatore)
    await inviaAGiocatori([p.organizzatoreId], (t) => ({
      title: `✅ ${t('Quota del campo pagata')}`,
      body: t('{euro} € pagati dall’app · mancano {manca} €', { euro: euro.toFixed(2), manca: Math.max(0, residuo({ ...p!, incassi: [...(p!.incassi ?? []), { _key: r.id, importo: euro, metodo: 'app', il: ora }] })).toFixed(2) }),
      url: r.partita ? `/partite/${r.partita}` : '/',
      tag: `campo-${r.partita ?? r.prenotazione}`,
    })).catch(() => undefined)
}

// Un rimborso fatto da Stripe (dal pannello di The Cap): il pagamento del campo non conta più.
export async function rimborsoCampoDaStripe(charge: Stripe.Charge): Promise<boolean> {
  const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
  if (!pi) return false
  const [r] = await sql()<Riga[]>`select id, prenotazione, centro, partita, giocatore, utente, importo, stripe_pagamento from pagamenti_campo where stripe_pagamento = ${pi}`
  if (!r) return false
  if (charge.refunded) await togliIncassi(r.prenotazione, [r])
  return true
}

// Toglie dalla prenotazione gli incassi di questi pagamenti (rimborsati) e li segna come rimborsati.
async function togliIncassi(prenotazioneId: string, righe: Riga[]) {
  const ids = new Set(righe.map((r) => r.id))
  await sql()`update pagamenti_campo set stato = 'rimborsato' where id in ${sql()([...ids])}`
  for (let tentativo = 0; tentativo < 5; tentativo++) {
    const p = await leggi(prenotazioneId)
    if (!p) return
    const incassi = (p.incassi ?? []).filter((x) => !x.pagamentoApp || !ids.has(x.pagamentoApp))
    if (incassi.length === (p.incassi ?? []).length) return
    try {
      await sanity
        .patch(p._id)
        .ifRevisionId(p._rev)
        .set({ incassi })
        .unset(p.pagato?.metodo === 'app' ? ['pagato'] : [])
        .commit()
      break
    } catch {
      // si riprova
    }
  }
  // nella partita: chi aveva pagato dall'app torna da pagare
  for (const r of righe) {
    if (!r.partita || !r.giocatore) continue
    const metodo = await sanity.fetch<string | null>(`*[_id == $m][0].pagamenti[_key == $g][0].metodo`, { m: r.partita, g: r.giocatore }).catch(() => null)
    if (metodo === 'app')
      await sanity
        .patch(r.partita)
        .unset([`pagamenti[_key == ${JSON.stringify(r.giocatore)}]`])
        .commit()
        .catch(() => undefined)
  }
}

// La prenotazione è annullata (dall'organizzatore entro il termine, o dal centro): tutto quello pagato dall'app torna
// a chi l'ha pagato, compreso il costo del servizio, e Stripe riprende dal centro la parte che gli aveva girato.
export async function rimborsaCampo(prenotazioneId: string) {
  const righe = await sql()<Riga[]>`
    select id, prenotazione, centro, partita, giocatore, utente, importo, stripe_pagamento from pagamenti_campo
    where prenotazione = ${prenotazioneId} and stato = 'riuscito' and stripe_pagamento is not null`
  if (!righe.length) return
  const fatti: Riga[] = []
  for (const r of righe) {
    try {
      await stripe().refunds.create({ payment_intent: r.stripe_pagamento!, reverse_transfer: true, metadata: { prenotazione: prenotazioneId } }, { idempotencyKey: `rimborso-campo-${r.id}` })
      fatti.push(r)
    } catch (e) {
      console.error('rimborso campo', r.id, e instanceof Error ? e.message : e)
    }
  }
  if (!fatti.length) return
  await togliIncassi(prenotazioneId, fatti)
  for (const r of fatti)
    await inviaAUtenti([r.utente], {
      title: '↩️ Campo annullato: rimborso in arrivo',
      body: `${(r.importo / 100).toFixed(2).replace('.', ',')} € tornano sulla tua carta in pochi giorni.`,
      url: r.partita ? `/partite/${r.partita}` : '/',
      tag: `campo-${r.partita ?? prenotazioneId}`,
    }).catch(() => undefined)
}
