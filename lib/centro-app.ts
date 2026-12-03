import 'server-only'
import { sanity } from './sanity'
import { addMinuti, isoToRomeLocal, romeLocalToISO } from './dates'
import { OCCUPANO, campiAttivi, chiaveGruppo, gruppi, minuti, hhmm, modiPagamento, orarioDel, prezzoPer, type Centro, type Gruppo } from './centro'
import { inviaAGiocatori, inviaAUtenti } from './push'
import { inviaTelegram } from './telegram'

// Il collegamento tra l'app dei giocatori e il gestionale del centro: il "ponte" è il posto sulla mappa
// (placeId di Google). Chi crea una partita in un centro che è su The Cap può prenotare il campo: sceglie il
// tipo (a 5, 7, 11; dentro o fuori), l'app trova un campo libero e il centro conferma (o conferma da solo).

const centroFields = `_id, nome, indirizzo, posto, telefono, "apre": coalesce(apre, "08:00"), "chiude": coalesce(chiude, "24:00"),
  "campi": coalesce(campi, []), "gestori": coalesce(gestori, []), "prenotazioniApp": coalesce(prenotazioniApp, "richiesta"),
  orari, "chiusure": coalesce(chiusure, []), "verifica": coalesce(verifica, "in_attesa"), telegram, telefono, "annullamentoOre": coalesce(annullamentoOre, 0), soloOreIntere, pagamento`

// Avvisa il centro: notifica ai gestori (app o browser) e messaggio nelle chat Telegram collegate.
export async function avvisaCentro(centro: { gestori?: string[]; telegram?: { chatId: string }[] }, p: { title: string; body: string; url: string; tag?: string }) {
  const { baseUrl } = await import('./url')
  const link = `${await baseUrl()}${p.url}`
  await Promise.all([
    inviaAUtenti(centro.gestori ?? [], p).catch(() => undefined),
    ...(centro.telegram ?? []).map((c) => inviaTelegram(c.chatId, p.title, p.body, link).catch(() => undefined)),
  ])
}

export type CentroPubblico = { id: string; nome: string; modo: Centro['prenotazioniApp']; apre: string; chiude: string; gruppi: Gruppo[]; annullamentoOre: number; pagamento: string[] }

// Il centro approvato su quel posto: solo i centri verificati dal titolare sono collegati all'app.
export async function centroDaPosto(placeId: string): Promise<Centro | null> {
  if (!/^[\w-]{10,300}$/.test(placeId)) return null
  return sanity.fetch<Centro | null>(`*[_type == "centro" && posto.placeId == $p && verifica == "approvato"][0]{${centroFields}}`, { p: placeId })
}

export const pubblico = (c: Centro): CentroPubblico => ({
  id: c._id,
  nome: c.nome,
  modo: c.prenotazioniApp,
  apre: c.apre,
  chiude: c.chiude,
  gruppi: gruppi(c),
  annullamentoOre: c.annullamentoOre ?? 0,
  pagamento: modiPagamento(c.pagamento),
})

// ---------- Regola di annullamento ----------

// Fino a quando una prenotazione si può annullare o cambiare gratis dall'app (null = sempre).
export const termineAnnullamento = (ore: number | undefined, inizio: string) => (ore ? new Date(Date.parse(inizio) - ore * 3_600_000).toISOString() : null)

const quandoBreve = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(iso))

// La prenotazione della partita è ancora annullabile dall'app? Se no, il messaggio con il telefono del centro.
export async function controllaAnnullamento(matchId: string): Promise<string | null> {
  const p = await sanity.fetch<{ inizio: string; stato?: string; centro: { nome: string; telefono?: string; ore?: number } } | null>(
    `*[_type == "prenotazione" && match._ref == $m && coalesce(stato, "confermata") in ${OCCUPANO}][0]{inizio, stato, "centro": centro->{nome, telefono, "ore": annullamentoOre}}`,
    { m: matchId },
  )
  // le richieste non ancora confermate si possono sempre ritirare
  if (!p || p.stato === 'richiesta') return null
  const termine = termineAnnullamento(p.centro?.ore, p.inizio)
  if (!termine || Date.now() < Date.parse(termine)) return null
  return `Il campo si può annullare o cambiare dall’app solo fino a ${p.centro.ore} ore prima (${quandoBreve(termine)}). Ora chiama ${p.centro.nome}${p.centro.telefono ? ` al ${p.centro.telefono}` : ''}.`
}

async function getCentro(id: string) {
  return sanity.fetch<Centro | null>(`*[_type == "centro" && _id == $id][0]{${centroFields}}`, { id })
}

// Quello che occupa i campi per chi prenota dall'app: le prenotazioni e gli orari esclusi dal centro.
function occupate(centroId: string, da: string, a: string, tranne?: string) {
  return sanity.fetch<{ campo: string; inizio: string; fine: string }[]>(
    `*[((_type == "prenotazione" && coalesce(stato, "confermata") in ${OCCUPANO}) || _type == "bloccoApp")
      && centro._ref == $centro && inizio < $a && fine > $da ${tranne ? '&& _id != $tranne' : ''}]{campo, inizio, fine}`,
    { centro: centroId, da, a, ...(tranne && { tranne }) },
  )
}

// Un campo del gruppo libero in quell'orario (il primo, nell'ordine dei campi), o null.
async function campoLibero(centro: Centro, gruppo: string, inizio: string, fine: string, tranne?: string) {
  const prese = await occupate(centro._id, inizio, fine, tranne)
  const occupati = new Set(prese.map((p) => p.campo))
  return campiAttivi(centro).find((c) => chiaveGruppo(c) === gruppo && !occupati.has(c._key)) ?? null
}

// Gli orari di inizio (ogni mezz'ora) in cui almeno un campo del gruppo è libero per tutta la durata.
export async function orariLiberi(centro: Centro, gruppo: string, giorno: string, durata: number) {
  const campi = campiAttivi(centro).filter((c) => chiaveGruppo(c) === gruppo)
  const orario = orarioDel(centro, giorno)
  if (!campi.length || !orario.aperto) return []
  const prese = await occupate(centro._id, romeLocalToISO(`${giorno}T00:00`), romeLocalToISO(addMinuti(`${giorno}T00:00`, 24 * 60)))
  const adesso = Date.now()
  const liberi: string[] = []
  // solo a ore intere (se il centro lo chiede): dalla prima ora intera dopo l'apertura, di ora in ora
  const passo = centro.soloOreIntere ? 60 : 30
  const primo = centro.soloOreIntere ? Math.ceil(minuti(orario.apre) / 60) * 60 : minuti(orario.apre)
  for (let m = primo; m + durata <= minuti(orario.chiude); m += passo) {
    const inizio = romeLocalToISO(`${giorno}T${hhmm(m)}`)
    const fine = romeLocalToISO(addMinuti(`${giorno}T${hhmm(m)}`, durata))
    if (Date.parse(inizio) < adesso) continue
    const libero = campi.some((c) => !prese.some((p) => p.campo === c._key && p.inizio < fine && p.fine > inizio))
    if (libero) liberi.push(hhmm(m))
  }
  return liberi
}

type Richiesta = { centroId: string; gruppo: string; inizio: string; durata: number }

// Prima di creare la partita: il centro accetta prenotazioni dall'app e c'è un campo libero a quell'ora?
export async function verificaPrenotazione(r: Richiesta): Promise<{ centro: Centro } | { errore: string }> {
  const centro = await getCentro(r.centroId)
  if (!centro || centro.verifica !== 'approvato' || centro.prenotazioniApp === 'spente') return { errore: 'Questo centro non accetta prenotazioni dall’app: contattalo direttamente.' }
  const ora = isoToRomeLocal(r.inizio).slice(11)
  const orario = orarioDel(centro, isoToRomeLocal(r.inizio).slice(0, 10))
  if (!orario.aperto) return { errore: `Quel giorno il centro è chiuso (${orario.motivo}).` }
  if (centro.soloOreIntere && !ora.endsWith(':00')) return { errore: `${centro.nome} accetta prenotazioni dall’app solo a ore intere (es. ${ora.slice(0, 2)}:00).` }
  if (minuti(ora) < minuti(orario.apre) || minuti(ora) + r.durata > minuti(orario.chiude)) {
    return { errore: `Quel giorno il centro è aperto dalle ${orario.apre} alle ${orario.chiude}.` }
  }
  const fine = new Date(Date.parse(r.inizio) + r.durata * 60_000).toISOString()
  if (!(await campoLibero(centro, r.gruppo, r.inizio, fine))) {
    const liberi = await orariLiberi(centro, r.gruppo, isoToRomeLocal(r.inizio).slice(0, 10), r.durata)
    return { errore: liberi.length ? `A quell’ora il campo non è libero. Liberi: ${liberi.slice(0, 8).join(', ')}.` : 'Quel giorno non ci sono campi liberi di questo tipo.' }
  }
  return { centro }
}

// Crea la prenotazione per la partita (confermata o da confermare) e avvisa i gestori del centro.
export async function prenotaPerPartita(
  centro: Centro,
  r: Richiesta & { matchId: string; legaId: string; legaNome: string; organizzatoreId: string; organizzatore: string; telefono?: string; preferisciDentro?: boolean },
) {
  const fine = new Date(Date.parse(r.inizio) + r.durata * 60_000).toISOString()
  const campo = await campoLibero(centro, r.gruppo, r.inizio, fine)
  if (!campo) return null
  const stato = centro.prenotazioniApp === 'auto' ? 'confermata' : 'richiesta'
  const doc = await sanity.create({
    _type: 'prenotazione',
    centro: { _type: 'reference', _ref: centro._id },
    campo: campo._key,
    inizio: r.inizio,
    fine,
    cliente: r.legaNome.slice(0, 80),
    ...(r.telefono && { telefono: r.telefono }),
    nota: `📱 Prenotata dall’app da ${r.organizzatore}`,
    prezzo: prezzoPer(campo, r.durata),
    stato,
    ...(r.preferisciDentro && !campo.coperto && { preferenza: 'dentro' }),
    lega: { _type: 'reference', _ref: r.legaId, _weak: true },
    match: { _type: 'reference', _ref: r.matchId, _weak: true },
    organizzatore: { _type: 'reference', _ref: r.organizzatoreId, _weak: true },
  })
  const quando = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(r.inizio))
  await avvisaCentro(centro, {
    title: stato === 'richiesta' ? `📥 Nuova richiesta · ${campo.nome}` : `📅 Nuova prenotazione dall’app · ${campo.nome}`,
    body: `${r.legaNome} · ${quando}${stato === 'richiesta' ? ' · da confermare' : ''}`,
    url: `/centro/prenotazione/${doc._id}`,
    tag: `prenotazione-${doc._id}`,
  }).catch(() => undefined)
  return { id: doc._id, stato }
}

// La partita cambia orario: la prenotazione si sposta (sullo stesso tipo di campo), se c'è posto.
export async function spostaPrenotazione(prenotazioneId: string, inizio: string, durata: number): Promise<string | null> {
  const p = await sanity.fetch<{ centro: string; campo: string; inizio: string; fine: string; stato?: string } | null>(
    `*[_type == "prenotazione" && _id == $id][0]{"centro": centro._ref, campo, inizio, fine, stato}`,
    { id: prenotazioneId },
  )
  if (!p || !['confermata', 'richiesta', undefined].includes(p.stato)) return null
  const fine = new Date(Date.parse(inizio) + durata * 60_000).toISOString()
  if (p.inizio === inizio && p.fine === fine) return null
  const centro = await getCentro(p.centro)
  const termine = p.stato !== 'richiesta' ? termineAnnullamento(centro?.annullamentoOre, p.inizio) : null
  if (centro && termine && Date.now() >= Date.parse(termine)) {
    return `Il campo si può spostare dall’app solo fino a ${centro.annullamentoOre} ore prima. Ora chiama ${centro.nome}${centro.telefono ? ` al ${centro.telefono}` : ''}.`
  }
  if (!centro) return null
  const attuale = centro.campi.find((c) => c._key === p.campo)
  const campo = attuale ? await campoLibero(centro, chiaveGruppo(attuale), inizio, fine, prenotazioneId) : null
  if (!campo) return 'Il centro non ha un campo libero al nuovo orario: scegli un altro orario o annulla la prenotazione.'
  await sanity.patch(prenotazioneId).set({ campo: campo._key, inizio, fine, prezzo: prezzoPer(campo, durata) }).commit()
  await avvisaCentro(centro, {
    title: `🔁 Prenotazione spostata · ${campo.nome}`,
    body: new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(inizio)),
    url: `/centro/prenotazione/${prenotazioneId}`,
    tag: `prenotazione-${prenotazioneId}`,
  }).catch(() => undefined)
  return null
}

// La partita è annullata: il campo torna libero e il centro lo sa.
// Oltre il termine di annullamento del centro la prenotazione resta: il centro viene avvisato che la partita è
// annullata e decide lui (può annullarla dal gestionale).
export async function liberaPerPartita(matchId: string) {
  const p = await sanity.fetch<{ _id: string; centro: string; cliente: string; inizio: string; stato?: string } | null>(
    `*[_type == "prenotazione" && match._ref == $m && coalesce(stato, "confermata") in ${OCCUPANO}][0]{_id, "centro": centro._ref, cliente, inizio, stato}`,
    { m: matchId },
  )
  if (!p) return
  const centro = await sanity.fetch<{ gestori?: string[]; telegram?: { chatId: string }[]; ore?: number } | null>(
    `*[_type == "centro" && _id == $id][0]{gestori, telegram, "ore": annullamentoOre}`,
    { id: p.centro },
  )
  const termine = termineAnnullamento(centro?.ore, p.inizio)
  if (p.stato !== 'richiesta' && termine && Date.now() >= Date.parse(termine)) {
    await avvisaCentro(centro ?? {}, {
      title: `⚠️ Partita annullata oltre il termine · ${p.cliente}`,
      body: `${quandoBreve(p.inizio)} · la prenotazione resta: contattate l’organizzatore o annullatela dal gestionale`,
      url: `/centro/prenotazione/${p._id}`,
      tag: `prenotazione-${p._id}`,
    }).catch(() => undefined)
    return
  }
  await sanity.patch(p._id).set({ stato: 'annullata' }).commit()
  // il campo pagato dall'app torna a chi l'ha pagato
  await import('./campo-online').then((c) => c.rimborsaCampo(p._id)).catch((e) => console.error('rimborso campo', e))
  const fineP = await sanity.fetch<string>(`*[_id == $id][0].fine`, { id: p._id })
  await avvisaSeLiberoCoperto(p.centro, p.inizio, fineP).catch(() => undefined)
  await avvisaCentro(centro ?? {}, {
    title: `❌ Prenotazione annullata · ${p.cliente}`,
    body: `${new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(p.inizio))} · la partita è stata annullata, il campo è di nuovo libero`,
    url: `/centro/prenotazione/${p._id}`,
    tag: `prenotazione-${p._id}`,
  }).catch(() => undefined)
}

// Il centro risponde (conferma, rifiuta o annulla): l'organizzatore della partita viene avvisato.
export async function avvisaOrganizzatore(
  p: { organizzatoreId?: string; matchId?: string },
  centro: string,
  esito: 'confermata' | 'rifiutata' | 'annullata' | 'spostata',
  quando: string,
  campo?: string,
) {
  if (!p.organizzatoreId) return
  await inviaAGiocatori([p.organizzatoreId], (t) => ({
    title:
      esito === 'spostata'
        ? `🔁 ${t('{centro} ti ha spostato su {campo}', { centro, campo: campo ?? '' })}`
        : esito === 'confermata'
        ? `✅ ${t('Campo confermato da {centro}', { centro })}`
        : esito === 'rifiutata'
          ? `❌ ${t('{centro} non può darti il campo', { centro })}`
          : `❌ ${t('{centro} ha annullato la prenotazione', { centro })}`,
    body: esito === 'confermata' ? `${quando} · ${t('si paga in struttura')}` : esito === 'spostata' ? quando : t('{quando}: scegli un altro orario o un altro campo.', { quando }),
    url: p.matchId ? `/partite/${p.matchId}` : '/',
    tag: `campo-${p.matchId ?? centro}`,
  })).catch(() => undefined)
}

// ---------- Collegamento per email ----------

// L'account The Cap con questa email (verificata), se c'è.
export async function utenteDaEmail(email: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  const { clerkClient } = await import('@clerk/nextjs/server')
  const trovati = await (await clerkClient()).users.getUserList({ emailAddress: [email.toLowerCase()], limit: 1 }).catch(() => null)
  return trovati?.data[0]?.id ?? null
}

const MARGINE = 45 * 60_000

// La partita di questo utente (in una delle sue leghe) in quel centro e a quell'ora, non ancora collegata:
// stesso posto sulla mappa (o stesso nome scritto), inizio entro 45 minuti dalla prenotazione.
async function partitaDi(utente: string, centro: { _id: string; nome: string; posto?: { placeId: string } }, inizio: string) {
  const schede = await sanity.fetch<{ _id: string; lega: string }[]>(
    `*[_type == "player" && clerkUserId == $u && attivo != false && defined(lega._ref)]{_id, "lega": lega._ref}`,
    { u: utente },
  )
  if (!schede.length) return null
  const t = Date.parse(inizio)
  const m = await sanity.fetch<{ _id: string; lega: string; legaNome: string } | null>(
    `*[_type == "match" && lega._ref in $leghe && coalesce(stato, "aperta") != "annullata" && !defined(prenotazione)
      && data >= $da && data <= $a && (campo.placeId == $posto || lower(luogo) == $nome)] | order(data asc)[0]{_id, "lega": lega._ref, "legaNome": lega->nome}`,
    {
      leghe: schede.map((s) => s.lega),
      da: new Date(t - MARGINE).toISOString(),
      a: new Date(t + MARGINE).toISOString(),
      posto: centro.posto?.placeId ?? '-',
      nome: centro.nome.trim().toLowerCase(),
    },
  )
  if (!m) return null
  return { ...m, organizzatoreId: schede.find((s) => s.lega === m.lega)!._id }
}

// Una prenotazione scritta dal centro con l'email di chi prenota: se quella persona ha la partita su The Cap
// in quel centro a quell'ora, si collegano (la partita mostra il campo confermato, e da lì in poi si muovono
// insieme). Se ha l'account ma non ancora la partita, la prenotazione aspetta: si collega quando la crea.
export async function collegaPerEmail(prenotazioneId: string, email: string, centro: { _id: string; nome: string; posto?: { placeId: string } }, inizio: string) {
  const utente = await utenteDaEmail(email)
  if (!utente) return 'nessuno' as const
  const m = await partitaDi(utente, centro, inizio)
  if (!m) {
    await sanity.patch(prenotazioneId).set({ utente }).commit()
    return 'utente' as const
  }
  await sanity
    .transaction()
    .patch(prenotazioneId, (p) =>
      p.set({
        utente,
        lega: { _type: 'reference', _ref: m.lega, _weak: true },
        match: { _type: 'reference', _ref: m._id, _weak: true },
        organizzatore: { _type: 'reference', _ref: m.organizzatoreId, _weak: true },
      }),
    )
    .patch(m._id, (p) => p.set({ prenotazione: { _type: 'reference', _ref: prenotazioneId, _weak: true } }))
    .commit()
  await avvisaOrganizzatore({ organizzatoreId: m.organizzatoreId, matchId: m._id }, centro.nome, 'confermata', new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(inizio)))
  return 'collegata' as const
}

// Al contrario: chi crea una partita in un centro dove il centro gli ha già registrato una prenotazione
// (con la sua email) a quell'ora, se la ritrova collegata invece di prenotarne un'altra.
export async function prenotazioneRegistrata(r: { placeId: string; utente: string; inizio: string }) {
  const centro = await centroDaPosto(r.placeId)
  if (!centro) return null
  const t = Date.parse(r.inizio)
  const p = await sanity.fetch<string | null>(
    `*[_type == "prenotazione" && centro._ref == $c && utente == $u && !defined(match) && coalesce(stato, "confermata") in ${OCCUPANO}
      && inizio >= $da && inizio <= $a] | order(inizio asc)[0]._id`,
    { c: centro._id, u: r.utente, da: new Date(t - MARGINE).toISOString(), a: new Date(t + MARGINE).toISOString() },
  )
  return p
}

export async function collegaPrenotazione(p: string, r: { matchId: string; legaId: string; organizzatoreId: string }) {
  await sanity
    .transaction()
    .patch(p, (q) =>
      q.set({
        lega: { _type: 'reference', _ref: r.legaId, _weak: true },
        match: { _type: 'reference', _ref: r.matchId, _weak: true },
        organizzatore: { _type: 'reference', _ref: r.organizzatoreId, _weak: true },
      }),
    )
    .patch(r.matchId, (q) => q.set({ prenotazione: { _type: 'reference', _ref: p, _weak: true } }))
    .commit()
}

// ---------- Verifica dei centri ----------

// Avvisa il titolare dell'app (es. un nuovo centro da verificare).
export async function avvisaTitolare(payload: { title: string; body: string; url: string; tag?: string }) {
  const { EMAIL_TITOLARE } = await import('./contatti')
  const id = await utenteDaEmail(EMAIL_TITOLARE)
  if (id) await inviaAUtenti([id], payload).catch(() => undefined)
}

// ---------- Prenotazione fissa (partite ricorrenti) ----------

// Quante settimane si prenotano in una volta (poi si rinnova).
export const SETTIMANE_FISSA = 13

// I giorni della serie da prenotare: dal primo, ogni N settimane, al massimo SETTIMANE_FISSA, non oltre la fine.
export function giorniSerie(primo: string, ogni: number, fine?: string, quanti = SETTIMANE_FISSA) {
  const giorni: string[] = []
  for (let d = primo; giorni.length < quanti && (!fine || d <= fine); ) {
    giorni.push(d)
    const [y, m, g] = d.split('-').map(Number)
    d = new Date(Date.UTC(y, m - 1, g + 7 * (ogni || 1))).toISOString().slice(0, 10)
  }
  return giorni
}

// Settimana per settimana: il campo del gruppo è libero (e il centro aperto) a quell'ora?
export async function settimaneLibere(centro: Centro, gruppo: string, giorni: string[], ora: string, durata: number) {
  return Promise.all(
    giorni.map(async (giorno) => {
      const o = orarioDel(centro, giorno)
      if (!o.aperto) return { giorno, libero: false, motivo: o.motivo ?? 'chiuso' }
      if (centro.soloOreIntere && !ora.endsWith(':00')) return { giorno, libero: false, motivo: 'solo a ore intere' }
      if (minuti(ora) < minuti(o.apre) || minuti(ora) + durata > minuti(o.chiude)) return { giorno, libero: false, motivo: `aperto ${o.apre}–${o.chiude}` }
      const inizio = romeLocalToISO(`${giorno}T${ora}`)
      const fine = new Date(Date.parse(inizio) + durata * 60_000).toISOString()
      const campo = await campoLibero(centro, gruppo, inizio, fine)
      return { giorno, libero: !!campo, motivo: campo ? undefined : 'occupato' }
    }),
  )
}

export const idPrenotazioneSerie = (seriesId: string, giorno: string) => `prenotazione-${seriesId}-${giorno}`

// Prenota il campo per i giorni della serie (le settimane occupate o chiuse si saltano) con un solo avviso al centro.
export async function prenotaFissa(
  centroId: string,
  r: { seriesId: string; gruppo: string; giorni: string[]; ora: string; durata: number; legaId: string; legaNome: string; organizzatoreId: string; organizzatore: string; telefono?: string; preferisciDentro?: boolean },
) {
  const centro = await getCentro(centroId)
  if (!centro || centro.verifica !== 'approvato' || centro.prenotazioniApp === 'spente') return { errore: 'Questo centro non accetta prenotazioni dall’app.' as string, prenotati: [] as string[], saltati: [] as { giorno: string; motivo: string }[] }
  const stato = centro.prenotazioniApp === 'auto' ? 'confermata' : 'richiesta'
  const prenotati: string[] = []
  const saltati: { giorno: string; motivo: string }[] = []
  let nomeCampo = ''
  for (const giorno of r.giorni) {
    const o = orarioDel(centro, giorno)
    const inizio = romeLocalToISO(`${giorno}T${r.ora}`)
    const fine = new Date(Date.parse(inizio) + r.durata * 60_000).toISOString()
    const campo = o.aperto && !(centro.soloOreIntere && !r.ora.endsWith(':00')) ? await campoLibero(centro, r.gruppo, inizio, fine) : null
    if (!campo || Date.parse(inizio) < Date.now()) {
      saltati.push({ giorno, motivo: !o.aperto ? (o.motivo ?? 'chiuso') : 'occupato' })
      continue
    }
    nomeCampo = campo.nome
    await sanity.createOrReplace({
      _id: idPrenotazioneSerie(r.seriesId, giorno),
      _type: 'prenotazione',
      centro: { _type: 'reference', _ref: centro._id },
      campo: campo._key,
      inizio,
      fine,
      cliente: r.legaNome.slice(0, 80),
      ...(r.telefono && { telefono: r.telefono }),
      nota: `🔁 Prenotazione fissa dall’app (${r.organizzatore})`,
      prezzo: prezzoPer(campo, r.durata),
      stato,
      ...(r.preferisciDentro && !campo.coperto && { preferenza: 'dentro' }),
      serie: `fissa-${r.seriesId}`,
      lega: { _type: 'reference', _ref: r.legaId, _weak: true },
      match: { _type: 'reference', _ref: `match-${r.seriesId}-${giorno}`, _weak: true },
      organizzatore: { _type: 'reference', _ref: r.organizzatoreId, _weak: true },
    } as never)
    prenotati.push(giorno)
  }
  if (prenotati.length) {
    const giornoSett = new Intl.DateTimeFormat('it-IT', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${prenotati[0]}T12:00:00Z`))
    await avvisaCentro(centro, {
      title: `${stato === 'richiesta' ? '📥' : '📅'} Prenotazione fissa · ${r.legaNome}`,
      body: `Ogni ${giornoSett} alle ${r.ora} · ${nomeCampo} · ${prenotati.length} settimane${stato === 'richiesta' ? ' · da confermare' : ''}`,
      url: `/centro/prenotazione/${idPrenotazioneSerie(r.seriesId, prenotati[0])}`,
      tag: `fissa-${r.seriesId}`,
    })
  }
  return { errore: null, prenotati, saltati, centro }
}

// Annulla le prenotazioni fisse future della serie (quelle ancora dentro la regola di annullamento): il centro
// riceve un solo avviso. Ritorna i giorni liberati e quelli rimasti (oltre il termine).
export async function annullaFissa(seriesId: string) {
  const lista = await sanity.fetch<{ _id: string; inizio: string; stato?: string; centro: string; cliente: string }[]>(
    `*[_type == "prenotazione" && serie == $s && coalesce(stato, "confermata") in ${OCCUPANO} && inizio > $ora]{_id, inizio, stato, "centro": centro._ref, cliente}`,
    { s: `fissa-${seriesId}`, ora: new Date().toISOString() },
  )
  if (!lista.length) return { liberati: [] as string[], rimasti: [] as string[] }
  const centro = await getCentro(lista[0].centro)
  const liberati: string[] = []
  const rimasti: string[] = []
  const annullate: string[] = []
  const tx = sanity.transaction()
  for (const p of lista) {
    const termine = p.stato !== 'richiesta' ? termineAnnullamento(centro?.annullamentoOre, p.inizio) : null
    if (termine && Date.now() >= Date.parse(termine)) {
      rimasti.push(isoToRomeLocal(p.inizio).slice(0, 10))
      continue
    }
    tx.patch(p._id, (q) => q.set({ stato: 'annullata' }))
    annullate.push(p._id)
    liberati.push(isoToRomeLocal(p.inizio).slice(0, 10))
  }
  await tx.commit()
  // il campo pagato dall'app (settimana per settimana) torna a chi l'ha pagato
  if (annullate.length) {
    const { rimborsaCampo } = await import('./campo-online')
    for (const id of annullate) await rimborsaCampo(id).catch((e) => console.error('rimborso campo', e))
  }
  if (liberati.length && centro) {
    await avvisaCentro(centro, {
      title: `❌ Prenotazione fissa annullata · ${lista[0].cliente}`,
      body: `${liberati.length} settimane di nuovo libere${rimasti.length ? ` · ${rimasti.length} restano (oltre il termine di annullamento)` : ''}`,
      url: '/centro',
      tag: `fissa-${seriesId}`,
    }).catch(() => undefined)
  }
  return { liberati, rimasti }
}

// ---------- Preferenza "campo coperto" ----------

// Si è liberato un campo a quell'ora: se è coperto e qualcuno (prenotato all'aperto, stesso tipo) lo preferiva,
// il centro viene avvisato e può spostarlo con un tocco dalla prenotazione.
export async function avvisaSeLiberoCoperto(centroId: string, inizio: string, fine: string) {
  const centro = await getCentro(centroId)
  if (!centro) return
  const chi = await sanity.fetch<{ _id: string; campo: string; cliente: string; inizio: string }[]>(
    `*[_type == "prenotazione" && centro._ref == $c && preferenza == "dentro" && coalesce(stato, "confermata") in ${OCCUPANO} && inizio < $fine && fine > $inizio]{_id, campo, cliente, inizio}`,
    { c: centroId, inizio, fine },
  )
  for (const p of chi) {
    const attuale = centro.campi.find((x) => x._key === p.campo)
    if (!attuale || attuale.coperto) continue
    const pFine = await sanity.fetch<string>(`*[_id == $id][0].fine`, { id: p._id })
    const prese = await occupate(centro._id, p.inizio, pFine, p._id)
    const coperto = campiAttivi(centro).find((x) => x.coperto && x.tipo === attuale.tipo && !prese.some((o) => o.campo === x._key))
    if (!coperto) continue
    await avvisaCentro(centro, {
      title: `🏠 Si è liberato ${coperto.nome}`,
      body: `${p.cliente} preferiva un campo coperto (${quandoBreve(p.inizio)}): tocca per spostarlo`,
      url: `/centro/prenotazione/${p._id}`,
      tag: `coperto-${p._id}`,
    }).catch(() => undefined)
  }
}
