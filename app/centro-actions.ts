'use server'

import { randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { sanity } from '@/lib/sanity'
import { getUtente, isTitolare } from '@/lib/player'
import { leggiCampo } from '@/lib/campo'
import { addMinuti, romeLocalToISO, isoToRomeLocal, addDays } from '@/lib/dates'
import { avvisaOrganizzatore, avvisaSeLiberoCoperto, avvisaTitolare, collegaPerEmail } from '@/lib/centro-app'
import { contattiPosto } from '@/lib/google-maps'
import { VERSIONE_TERMINI } from '@/lib/consensi'
import { inviaAUtenti } from '@/lib/push'
import { inviaTelegram } from '@/lib/telegram'
import { GIORNI_SETTIMANA, festivitaItaliane, orarioDel, type OrarioGiorno } from '@/lib/orari-centro'
import { rimborsaCampo } from '@/lib/campo-online'
import { METODI, MODI_APP, OCCUPANO, ORE_ANNULLAMENTO, TIPI_CAMPO, getMioCentro, minuti, prezzoPer, requireCentro, type CampoCentro, type Metodo, type ModoApp, type Prenotazione, type TipoCampo, metodoAbituale, residuo } from '@/lib/centro'
import type { FormState } from './actions'
import { COOKIE_MODO, type Modo } from '@/lib/modo'

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim()
const ORA = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/
const GIORNO = /^\d{4}-\d{2}-\d{2}$/

// "Centro sportivo" o "Giocatore / Allenatore": dove si apre l'app (scelto prima dell'accesso, cambiabile).
export async function scegliModo(modo: Modo) {
  ;(await cookies()).set(COOKIE_MODO, modo, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  redirect(modo === 'centro' ? '/centro' : '/')
}

// ---------- Il centro ----------

export async function creaCentro(_prev: FormState, fd: FormData): Promise<FormState> {
  const utente = await getUtente()
  if (!utente) redirect('/sign-in')
  if (await getMioCentro()) redirect('/centro')
  const nome = str(fd, 'nome').slice(0, 60)
  if (!nome) return { error: 'Scrivi il nome del centro.' }
  const ragioneSociale = str(fd, 'ragioneSociale').slice(0, 100)
  const piva = str(fd, 'piva').replace(/\s/g, '').toUpperCase().slice(0, 20)
  const telefono = str(fd, 'telefono').slice(0, 30)
  if (fd.get('accetto') !== 'on') return { error: 'Per continuare accetta i Termini d’uso e le condizioni per i centri sportivi.' }
  if (!ragioneSociale) return { error: 'Scrivi la ragione sociale (o il nome dell’associazione).' }
  if (!/^(IT)?\d{11}$|^[A-Z]{2}[A-Z0-9]{2,13}$/.test(piva)) return { error: 'Partita IVA non valida (11 cifre).' }
  if (!/^\+?[\d\s./-]{6,}$/.test(telefono)) return { error: 'Scrivi il telefono del centro.' }
  const posto = leggiCampo(fd.get('campo'))
  if (!posto) return { error: 'Scegli il centro dalla mappa: è il modo in cui i giocatori lo trovano.' }
  const giaPreso = await postoOccupato(posto.placeId)
  if (giaPreso) return { error: 'Questo centro è già su The Cap. Se è tuo, scrivici dalla pagina Supporto.' }
  // i campi a gruppi: quanti, tipo, dentro/fuori e prezzo orario (oppure "li inserisco dopo")
  const campi: CampoCentro[] = []
  if (fd.get('saltaCampi') !== '1') {
    const quanti = fd.getAll('quanti').map(Number)
    const tipi = fd.getAll('tipo').map(Number)
    const coperti = fd.getAll('coperto').map(String)
    const prezzi = fd.getAll('prezzo').map((x) => Number(String(x).replace(',', '.')))
    for (let i = 0; i < quanti.length; i++) {
      const tipo = tipi[i] as TipoCampo
      if (!Number.isInteger(quanti[i]) || quanti[i] < 1 || quanti[i] > 20) return { error: 'Da 1 a 20 campi per gruppo.' }
      if (!TIPI_CAMPO.includes(tipo)) return { error: 'Scegli il tipo di campo.' }
      if (!Number.isFinite(prezzi[i]) || prezzi[i] < 0 || prezzi[i] > 2000) return { error: 'Prezzo orario non valido.' }
      for (let n = 0; n < quanti[i]; n++) {
        campi.push({ _key: randomUUID(), nome: `Campo ${campi.length + 1}`, tipo, prezzoOra: prezzi[i], coperto: coperti[i] === '1' })
      }
    }
    if (campi.length > 30) return { error: 'Massimo 30 campi.' }
  }
  const titolare = await isTitolare()
  const google = await contattiPosto(posto.placeId).catch(() => null)
  const nuovo = await sanity.create({
    _type: 'centro',
    nome,
    ragioneSociale,
    piva,
    telefono,
    // il titolare non deve verificare sé stesso; tutti gli altri aspettano la sua approvazione
    verifica: titolare ? 'approvato' : 'in_attesa',
    // accettazione delle condizioni per i centri (Termini § 9, nomina a responsabile art. 28 GDPR)
    condizioniCentro: { versione: VERSIONE_TERMINI, il: new Date().toISOString(), da: utente.id },
    ...(google && { google }),
    ...(str(fd, 'luogo') && { indirizzo: str(fd, 'luogo').slice(0, 120) }),
    posto,
    apre: '09:00',
    chiude: '24:00',
    gestori: [utente.id],
    campi,
  })
  if (!titolare) {
    await avvisaTitolare({
      title: `🏟️ Nuovo centro da verificare: ${nome}`,
      body: `${str(fd, 'luogo') || ''} · ${ragioneSociale}`,
      url: '/centri',
      tag: `centro-${nuovo._id}`,
    })
  }
  ;(await cookies()).set(COOKIE_MODO, 'centro', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  redirect('/centro')
}

// Un posto (scheda Google) può essere di un solo centro (tranne quelli rifiutati).
async function postoOccupato(placeId: string, tranne?: string) {
  return sanity.fetch<number>(
    `count(*[_type == "centro" && posto.placeId == $p && coalesce(verifica, "in_attesa") != "rifiutato" ${tranne ? '&& _id != $tranne' : ''}])`,
    { p: placeId, ...(tranne && { tranne }) },
  )
}

export async function salvaCentro(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const nome = str(fd, 'nome').slice(0, 60)
  if (!nome) return { error: 'Scrivi il nome del centro.' }
  const posto = leggiCampo(fd.get('campo'))
  const indirizzo = str(fd, 'luogo').slice(0, 120)
  const telefono = str(fd, 'telefono').slice(0, 30)
  const ragioneSociale = str(fd, 'ragioneSociale').slice(0, 100)
  const piva = str(fd, 'piva').replace(/\s/g, '').toUpperCase().slice(0, 20)
  if (!posto) return { error: 'Scegli il centro dalla mappa.' }
  // cambiare posto sulla mappa: deve essere libero, e un centro già approvato torna in verifica
  const cambiato = posto.placeId !== centro.posto?.placeId
  if (cambiato && (await postoOccupato(posto.placeId, centro._id))) return { error: 'Questo centro è già su The Cap. Se è tuo, scrivici dalla pagina Supporto.' }
  const torna = cambiato && centro.verifica === 'approvato' && !(await isTitolare())
  const google = cambiato ? await contattiPosto(posto.placeId).catch(() => null) : null
  await sanity
    .patch(centro._id)
    .set({
      nome,
      posto,
      ...(indirizzo && { indirizzo }),
      ...(telefono && { telefono }),
      ...(ragioneSociale && { ragioneSociale }),
      ...(piva && { piva }),
      ...(google && { google }),
      ...(torna && { verifica: 'in_attesa' }),
    })
    .unset([...(indirizzo ? [] : ['indirizzo']), ...(telefono ? [] : ['telefono'])])
    .commit()
  if (torna) {
    await avvisaTitolare({ title: `🏟️ ${nome} ha cambiato posto: da verificare`, body: indirizzo, url: '/centri', tag: `centro-${centro._id}` })
  }
  revalidatePath('/centro', 'layout')
}

// L'orario di ogni giorno della settimana (o chiuso).
export async function salvaOrari(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  let righe: OrarioGiorno[]
  try {
    righe = JSON.parse(str(fd, 'orari')) as OrarioGiorno[]
  } catch {
    return { error: 'Orari non validi.' }
  }
  if (!Array.isArray(righe) || righe.length !== 7) return { error: 'Orari non validi.' }
  const orari: OrarioGiorno[] = []
  for (const [i, r] of righe.entries()) {
    if (!ORA.test(r.apre) || !ORA.test(r.chiude)) return { error: 'Orari non validi.' }
    if (!r.chiuso && minuti(r.chiude) <= minuti(r.apre)) return { error: `${GIORNI_SETTIMANA[i]}: la chiusura deve essere dopo l’apertura.` }
    orari.push({ apre: r.apre, chiude: r.chiude, ...(r.chiuso && { chiuso: true }) })
  }
  if (orari.every((o) => o.chiuso)) return { error: 'Il centro deve essere aperto almeno un giorno.' }
  // l'orario di base (per i calcoli che non guardano il giorno) è quello più largo dei giorni aperti
  const aperti = orari.filter((o) => !o.chiuso)
  const apre = aperti.map((o) => o.apre).sort()[0]
  const chiude = aperti.map((o) => o.chiude).sort().at(-1)!
  await sanity.patch(centro._id).set({ orari, apre, chiude }).commit()
  revalidatePath('/centro', 'layout')
}

// Festività o chiusura straordinaria (un giorno o un periodo).
export async function aggiungiChiusura(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const dal = str(fd, 'dal')
  const al = str(fd, 'al') || dal
  const nome = str(fd, 'nome').slice(0, 60) || 'Chiuso'
  if (!GIORNO.test(dal) || !GIORNO.test(al) || al < dal) return { error: 'Controlla le date.' }
  if (centro.chiusure.length >= 200) return { error: 'Troppe chiusure: togli quelle passate.' }
  await sanity
    .patch(centro._id)
    .set({ chiusure: [...centro.chiusure, { _key: randomUUID(), dal, al, nome }].sort((a, b) => a.dal.localeCompare(b.dal)) })
    .commit()
  revalidatePath('/centro', 'layout')
}

export async function togliChiusura(chiave: string) {
  const centro = await requireCentro()
  await sanity.patch(centro._id).set({ chiusure: centro.chiusure.filter((c) => c._key !== chiave) }).commit()
  revalidatePath('/centro', 'layout')
}

// Aggiunge le festività nazionali dell'anno che mancano.
export async function aggiungiFestivita(anno: number) {
  const centro = await requireCentro()
  if (!Number.isInteger(anno) || anno < 2020 || anno > 2100) return
  const nuove = festivitaItaliane(anno)
    .filter((f) => !centro.chiusure.some((c) => c.dal === f.data))
    .map((f) => ({ _key: randomUUID(), dal: f.data, al: f.data, nome: f.nome }))
  if (!nuove.length) return
  await sanity
    .patch(centro._id)
    .set({ chiusure: [...centro.chiusure, ...nuove].sort((a, b) => a.dal.localeCompare(b.dal)) })
    .commit()
  revalidatePath('/centro', 'layout')
}

// Tutti i campi in una volta: quelli esistenti si aggiornano, i nuovi si aggiungono, quelli tolti escono dal
// planning (le loro prenotazioni passate restano nei conti).
export async function salvaCampi(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  let righe: { key?: string; nome: string; tipo: number; coperto: boolean; prezzoOra: string | number }[]
  try {
    righe = JSON.parse(str(fd, 'campi'))
  } catch {
    return { error: 'Campi non validi.' }
  }
  if (!Array.isArray(righe) || righe.length > 30) return { error: 'Massimo 30 campi.' }
  const tenuti = new Set<string>()
  const aggiornati: CampoCentro[] = []
  for (const r of righe) {
    const nome = String(r.nome ?? '').trim().slice(0, 40)
    const tipo = Number(r.tipo) as TipoCampo
    const prezzoOra = Number(String(r.prezzoOra).replace(',', '.'))
    if (!nome) return { error: 'Ogni campo deve avere un nome.' }
    if (!TIPI_CAMPO.includes(tipo)) return { error: `${nome}: tipo non valido.` }
    if (!Number.isFinite(prezzoOra) || prezzoOra < 0 || prezzoOra > 2000) return { error: `${nome}: prezzo non valido.` }
    const esistente = r.key ? centro.campi.find((c) => c._key === r.key) : undefined
    if (esistente) tenuti.add(esistente._key)
    aggiornati.push({ ...(esistente ?? {}), _key: esistente?._key ?? randomUUID(), nome, tipo, prezzoOra, coperto: !!r.coperto, attivo: true })
  }
  const tolti = centro.campi.filter((c) => !tenuti.has(c._key)).map((c) => ({ ...c, attivo: false }))
  await sanity.patch(centro._id).set({ campi: [...aggiornati, ...tolti] }).commit()
  revalidatePath('/centro', 'layout')
}

// ---------- Prenotazioni ----------

// Si accavalla con un'altra prenotazione dello stesso campo?
async function occupato(centroId: string, campo: string, inizio: string, fine: string, tranne?: string) {
  return sanity.fetch<{ cliente: string; inizio: string } | null>(
    `*[_type == "prenotazione" && centro._ref == $centro && campo == $campo && coalesce(stato, "confermata") in ${OCCUPANO}
      && inizio < $fine && fine > $inizio ${tranne ? '&& _id != $tranne' : ''}][0]{cliente, inizio}`,
    { centro: centroId, campo, inizio, fine, ...(tranne && { tranne }) },
  )
}

// Nuova prenotazione (anche ripetuta ogni settimana) o modifica di una esistente.
export async function salvaPrenotazione(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const campo = centro.campi.find((c) => c._key === str(fd, 'campo') && c.attivo !== false)
  const giorno = str(fd, 'giorno')
  const ora = str(fd, 'ora')
  const durata = Number(str(fd, 'durata'))
  const email = str(fd, 'email').toLowerCase().slice(0, 120)
  const cliente = str(fd, 'cliente').slice(0, 80)
  const telefono = str(fd, 'telefono').slice(0, 30)
  const nota = str(fd, 'nota').slice(0, 300)
  const prezzoScritto = str(fd, 'prezzo').replace(',', '.')
  const settimane = id ? 1 : Math.min(40, Math.max(1, Number(str(fd, 'settimane')) || 1))
  if (!campo) return { error: 'Scegli il campo.' }
  if (!GIORNO.test(giorno) || !ORA.test(ora)) return { error: 'Scegli giorno e ora.' }
  if (!Number.isInteger(durata) || durata < 30 || durata > 360 || durata % 30) return { error: 'Durata non valida (da mezz’ora a 6 ore).' }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email non valida.' }
  if (!cliente) return { error: 'Scrivi chi prenota.' }
  const prezzo = prezzoScritto ? Number(prezzoScritto) : prezzoPer(campo, durata)
  if (!Number.isFinite(prezzo) || prezzo < 0 || prezzo > 5000) return { error: 'Prezzo non valido.' }
  // il giorno scelto deve essere aperto, e l'orario dentro quello di quel giorno
  const orario = orarioDel(centro, giorno)
  if (!orario.aperto) return { error: `Quel giorno il centro è chiuso (${orario.motivo}). Per prenotare, togli la chiusura nelle impostazioni.` }
  if (minuti(ora) < minuti(orario.apre) || minuti(ora) + durata > minuti(orario.chiude)) {
    return { error: `Quel giorno il centro è aperto dalle ${orario.apre} alle ${orario.chiude}.` }
  }

  const dati = { campo: campo._key, cliente, prezzo, ...(telefono && { telefono }), ...(nota && { nota }), ...(email && { email }) }
  if (id) {
    const inizio = romeLocalToISO(`${giorno}T${ora}`)
    const fine = romeLocalToISO(addMinuti(`${giorno}T${ora}`, durata))
    const conflitto = await occupato(centro._id, campo._key, inizio, fine, id)
    if (conflitto) return { error: `Il campo è già prenotato da ${conflitto.cliente} alle ${isoToRomeLocal(conflitto.inizio).slice(11)}.` }
    const esiste = await sanity.fetch<{ app: boolean } | null>(`*[_type == "prenotazione" && _id == $id && centro._ref == $centro][0]{"app": defined(match)}`, { id, centro: centro._id })
    if (!esiste) return { error: 'Prenotazione non trovata.' }
    if (esiste.app) return { error: 'È una prenotazione dall’app: per cambiarla, l’organizzatore sposta la partita (oppure annullala).' }
    await sanity
      .patch(id)
      .set({ ...dati, inizio, fine })
      .unset([...(telefono ? [] : ['telefono']), ...(nota ? [] : ['nota']), ...(email ? [] : ['email', 'utente'])])
      .commit()
    const esito = email ? await collegaPerEmail(id, email, centro, inizio).catch(() => null) : null
    revalidatePath('/centro', 'layout')
    redirect(`/centro?giorno=${giorno}${esito ? `&collegata=${esito}` : ''}`)
  }

  // ripetuta: una prenotazione per settimana; quelle con il campo già occupato si saltano (e si dice quali)
  const serie = settimane > 1 ? randomUUID() : undefined
  const saltate: string[] = []
  const tx = sanity.transaction()
  const create: { id: string; inizio: string }[] = []
  for (let s = 0; s < settimane; s++) {
    const g = addDays(giorno, s * 7)
    const inizio = romeLocalToISO(`${g}T${ora}`)
    const fine = romeLocalToISO(addMinuti(`${g}T${ora}`, durata))
    // settimane in cui il centro è chiuso (festività) o il campo è occupato: si saltano
    if (!orarioDel(centro, g).aperto || (await occupato(centro._id, campo._key, inizio, fine))) {
      saltate.push(g)
      continue
    }
    const nuovo = `prenotazione-${randomUUID()}`
    tx.create({ _id: nuovo, _type: 'prenotazione', centro: { _type: 'reference', _ref: centro._id }, ...dati, inizio, fine, stato: 'confermata', ...(serie && { serie }) })
    create.push({ id: nuovo, inizio })
  }
  if (!create.length) return { error: 'Il campo è già occupato in quell’orario.' }
  await tx.commit()
  // con l'email: si collega alla partita di quella persona su The Cap (se c'è), settimana per settimana
  let esito: string | null = null
  if (email) {
    for (const c of create) {
      const e = await collegaPerEmail(c.id, email, centro, c.inizio).catch(() => null)
      if (e === 'collegata' || !esito) esito = e
    }
  }
  revalidatePath('/centro', 'layout')
  redirect(`/centro?giorno=${giorno}${saltate.length ? `&saltate=${saltate.length}` : ''}${esito ? `&collegata=${esito}` : ''}`)
}

async function miaPrenotazione(id: string) {
  const centro = await requireCentro()
  const p = await sanity.fetch<{ _id: string; inizio: string; serie?: string; stato?: string; matchId?: string; organizzatoreId?: string } | null>(
    `*[_type == "prenotazione" && _id == $id && centro._ref == $centro][0]{_id, inizio, serie, stato, "matchId": match._ref, "organizzatoreId": organizzatore._ref}`,
    { id, centro: centro._id },
  )
  if (!p) throw new Error('Prenotazione non trovata')
  return { centro, p }
}

// Annulla una prenotazione o, per quelle ripetute, anche tutte le successive della serie.
export async function annullaPrenotazione(id: string, tutteLeSuccessive = false) {
  const { centro, p } = await miaPrenotazione(id)
  const ids =
    tutteLeSuccessive && p.serie
      ? await sanity.fetch<string[]>(`*[_type == "prenotazione" && centro._ref == $centro && serie == $serie && inizio >= $da && !defined(pagato)]._id`, {
          centro: centro._id,
          serie: p.serie,
          da: p.inizio,
        })
      : [id]
  const tx = sanity.transaction()
  for (const x of ids) tx.patch(x, (q) => q.set({ stato: 'annullata' }))
  await tx.commit()
  // il campo pagato dall'app torna a chi l'ha pagato
  for (const x of ids) await rimborsaCampo(x).catch((e) => console.error('rimborso campo', e))
  // prenotata dall'app: l'organizzatore della partita lo sa
  if (p.organizzatoreId) await avvisaOrganizzatore(p, centro.nome, 'annullata', quandoBreve(p.inizio))
  // si è liberato un campo: chi lo preferiva coperto potrebbe esserci spostato
  const fineP = await sanity.fetch<string>(`*[_id == $id][0].fine`, { id })
  await avvisaSeLiberoCoperto(centro._id, p.inizio, fineP).catch(() => undefined)
  revalidatePath('/centro', 'layout')
  redirect(`/centro?giorno=${isoToRomeLocal(p.inizio).slice(0, 10)}`)
}

const quandoBreve = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(iso))

// Una richiesta arrivata dall'app: il centro la conferma o la rifiuta (il campo torna libero).
export async function rispondiRichiesta(id: string, conferma: boolean) {
  const { centro, p } = await miaPrenotazione(id)
  if (p.stato !== 'richiesta') return
  // prenotazione fissa dall'app: si risponde per tutte le settimane della serie in una volta
  const ids = p.serie?.startsWith('fissa-')
    ? await sanity.fetch<string[]>(`*[_type == "prenotazione" && centro._ref == $c && serie == $s && stato == "richiesta"]._id`, { c: centro._id, s: p.serie })
    : [id]
  const tx = sanity.transaction()
  for (const x of ids) tx.patch(x, (q) => q.set({ stato: conferma ? 'confermata' : 'rifiutata' }))
  await tx.commit()
  await avvisaOrganizzatore(p, centro.nome, conferma ? 'confermata' : 'rifiutata', quandoBreve(p.inizio))
  if (!conferma) {
    const fineP = await sanity.fetch<string>(`*[_id == $id][0].fine`, { id })
    await avvisaSeLiberoCoperto(centro._id, p.inizio, fineP).catch(() => undefined)
  }
  revalidatePath('/centro', 'layout')
}

// Prenotazioni dall'app dei giocatori: confermate subito, da approvare o spente.
export async function salvaModoApp(modo: ModoApp) {
  const centro = await requireCentro()
  if (!MODI_APP.includes(modo)) throw new Error('Scelta non valida')
  await sanity.patch(centro._id).set({ prenotazioniApp: modo }).commit()
  revalidatePath('/centro', 'layout')
}

// Fino a quante ore prima chi prenota dall'app può annullare o cambiare gratis (0 = sempre).
export async function salvaAnnullamento(ore: number) {
  const centro = await requireCentro()
  if (!(ORE_ANNULLAMENTO as readonly number[]).includes(ore)) throw new Error('Scelta non valida')
  await sanity.patch(centro._id).set({ annullamentoOre: ore }).commit()
  revalidatePath('/centro', 'layout')
}

// Dall'app si prenota solo a ore intere (20:00, 21:00) o anche alle mezze (20:30).
export async function salvaOreIntere(solo: boolean) {
  const centro = await requireCentro()
  await sanity.patch(centro._id).set({ soloOreIntere: solo }).commit()
  revalidatePath('/centro', 'layout')
}

// Sposta una prenotazione su un altro campo libero alla stessa ora (es. al coperto che si è liberato):
// chi l'ha prenotata dall'app riceve la notifica.
export async function spostaSuCampo(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const p = await sanity.fetch<{ _id: string; inizio: string; fine: string; campo: string; pagato?: object; matchId?: string; organizzatoreId?: string } | null>(
    `*[_type == "prenotazione" && _id == $id && centro._ref == $c && coalesce(stato, "confermata") in ${OCCUPANO}][0]{_id, inizio, fine, campo, pagato, "matchId": match._ref, "organizzatoreId": organizzatore._ref}`,
    { id, c: centro._id },
  )
  if (!p) return { error: 'Prenotazione non trovata.' }
  const nuovo = centro.campi.find((c) => c._key === str(fd, 'campo') && c.attivo !== false)
  if (!nuovo || nuovo._key === p.campo) return { error: 'Scegli un altro campo.' }
  const conflitto = await occupato(centro._id, nuovo._key, p.inizio, p.fine, id)
  if (conflitto) return { error: `${nuovo.nome} è occupato a quell’ora (${conflitto.cliente}).` }
  const durata = Math.round((Date.parse(p.fine) - Date.parse(p.inizio)) / 60_000)
  await sanity
    .patch(id)
    .set({ campo: nuovo._key, ...(!p.pagato && { prezzo: prezzoPer(nuovo, durata) }) })
    .unset(nuovo.coperto ? ['preferenza'] : [])
    .commit()
  if (p.organizzatoreId) {
    await avvisaOrganizzatore(p, centro.nome, 'spostata', `${quandoBreve(p.inizio)} · ${nuovo.coperto ? '🏠 coperto' : '🌤️ all’aperto'}`, nuovo.nome)
  }
  revalidatePath('/centro', 'layout')
}

// Come si paga in struttura: contanti, POS, Satispay (con il link del centro).
export async function salvaPagamentoCentro(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const satispay = str(fd, 'satispay').slice(0, 200)
  if (satispay && !/^https:\/\/(www\.)?(web\.satispay\.com|satispay\.com|tag\.satispay\.com)\//.test(satispay)) return { error: 'Il link Satispay deve iniziare con https://…satispay.com/' }
  const contanti = fd.get('contanti') === 'on'
  const pos = fd.get('pos') === 'on'
  if (!contanti && !pos && !satispay) return { error: 'Scegli almeno un modo di pagamento.' }
  const abituale = str(fd, 'abituale') as Metodo
  await sanity
    .patch(centro._id)
    .set({ pagamento: { contanti, pos, ...(satispay && { satispay }), ...(METODI.includes(abituale) && { abituale }) } })
    .commit()
  revalidatePath('/centro', 'layout')
}

// Incassa quello che manca (tutto, o il resto dopo un incasso parziale) con un metodo: la prenotazione è pagata.
export async function segnaPagato(id: string, metodo: Metodo) {
  if (!METODI.includes(metodo)) throw new Error('Metodo non valido')
  await miaPrenotazione(id)
  const p = await sanity.fetch<Pick<Prenotazione, 'prezzo' | 'incassi' | 'pagato'> | null>(`*[_id == $id][0]{prezzo, incassi, pagato}`, { id })
  if (!p || p.pagato) return
  const ora = new Date().toISOString()
  const manca = residuo(p)
  await sanity
    .patch(id)
    .set({
      pagato: { metodo, il: ora },
      ...(manca > 0 && { incassi: [...(p.incassi ?? []), { _key: randomUUID(), importo: manca, metodo, il: ora }] }),
    })
    .commit()
  revalidatePath('/centro', 'layout')
}

// "✓ Pagato" con un tocco: il metodo abituale del centro.
export async function pagatoVeloce(id: string) {
  const centro = await requireCentro()
  await segnaPagato(id, metodoAbituale(centro))
}

// Un incasso parziale (es. 40 € in contanti su 70): la prenotazione resta da incassare per il resto; quando gli
// incassi arrivano al prezzo è pagata.
export async function incassaParziale(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await miaPrenotazione(id)
  const metodo = str(fd, 'metodo') as Metodo
  const importo = Number(str(fd, 'importo').replace(',', '.'))
  if (!METODI.includes(metodo)) return { error: 'Scegli come ha pagato.' }
  const p = await sanity.fetch<Pick<Prenotazione, 'prezzo' | 'incassi' | 'pagato'> | null>(`*[_id == $id][0]{prezzo, incassi, pagato}`, { id })
  if (!p || p.pagato) return { error: 'È già pagata.' }
  const manca = residuo(p)
  if (!Number.isFinite(importo) || importo <= 0) return { error: 'Scrivi quanto ha pagato.' }
  if (importo > manca + 0.001) return { error: `Mancano solo ${manca} €.` }
  const ora = new Date().toISOString()
  const incassi = [...(p.incassi ?? []), { _key: randomUUID(), importo: Math.round(importo * 100) / 100, metodo, il: ora }]
  const completo = importo >= manca - 0.001
  await sanity
    .patch(id)
    .set({ incassi, ...(completo && { pagato: { metodo, il: ora } }) })
    .commit()
  revalidatePath('/centro', 'layout')
}

export async function togliPagamento(id: string) {
  await miaPrenotazione(id)
  await sanity.patch(id).unset(['pagato', 'incassi']).commit()
  revalidatePath('/centro', 'layout')
}

// ---------- Orari esclusi dall'app ----------

// Esclude degli orari dalle prenotazioni dall'app (anche per più settimane): dal gestionale restano prenotabili.
export async function escludiDallApp(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const campo = centro.campi.find((c) => c._key === str(fd, 'campo') && c.attivo !== false)
  const giorno = str(fd, 'giorno')
  const ora = str(fd, 'ora')
  const durata = Number(str(fd, 'durata'))
  const nota = str(fd, 'nota').slice(0, 120)
  const settimane = Math.min(40, Math.max(1, Number(str(fd, 'settimane')) || 1))
  if (!campo || !GIORNO.test(giorno) || !ORA.test(ora)) return { error: 'Scegli campo, giorno e ora.' }
  if (!Number.isInteger(durata) || durata < 30 || durata > 24 * 60 || durata % 30) return { error: 'Durata non valida.' }
  const tx = sanity.transaction()
  for (let s = 0; s < settimane; s++) {
    const g = addDays(giorno, s * 7)
    tx.create({
      _type: 'bloccoApp',
      centro: { _type: 'reference', _ref: centro._id },
      campo: campo._key,
      inizio: romeLocalToISO(`${g}T${ora}`),
      fine: romeLocalToISO(addMinuti(`${g}T${ora}`, durata)),
      ...(nota && { nota }),
    })
  }
  await tx.commit()
  revalidatePath('/centro', 'layout')
  redirect(`/centro?giorno=${giorno}`)
}

export async function togliBlocco(id: string) {
  const centro = await requireCentro()
  // quelli che vengono da Google Calendar si tolgono da lì (qui tornerebbero al prossimo aggiornamento)
  const esiste = await sanity.fetch<number>(`count(*[_type == "bloccoApp" && _id == $id && centro._ref == $c && origine != "google"])`, { id, c: centro._id })
  if (esiste) await sanity.delete(id)
  revalidatePath('/centro', 'layout')
}

// ---------- Verifica dei centri (solo il titolare dell'app) ----------

async function centroDaVerificare(id: string) {
  if (!(await isTitolare())) throw new Error('Solo il titolare può verificare i centri')
  const c = await sanity.fetch<{ _id: string; nome: string; gestori?: string[] } | null>(`*[_type == "centro" && _id == $id][0]{_id, nome, gestori}`, { id })
  if (!c) throw new Error('Centro non trovato')
  return c
}

export async function approvaCentro(id: string) {
  const c = await centroDaVerificare(id)
  await sanity.patch(id).set({ verifica: 'approvato', verificatoIl: new Date().toISOString() }).unset(['motivoRifiuto']).commit()
  await inviaAUtenti(c.gestori ?? [], {
    title: `✅ ${c.nome} è attivo su The Cap`,
    body: 'I giocatori che scelgono il vostro centro sulla mappa ora possono prenotare il campo dall’app.',
    url: '/centro',
    tag: `verifica-${id}`,
  }).catch(() => undefined)
  revalidatePath('/centri')
}

export async function rifiutaCentro(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const c = await centroDaVerificare(id)
  const motivo = str(fd, 'motivo').slice(0, 200) || 'Non siamo riusciti a verificare che il centro sia vostro.'
  await sanity.patch(id).set({ verifica: 'rifiutato', motivoRifiuto: motivo }).commit()
  await inviaAUtenti(c.gestori ?? [], { title: `❌ ${c.nome}: verifica non riuscita`, body: motivo, url: '/centro', tag: `verifica-${id}` }).catch(() => undefined)
  revalidatePath('/centri')
  return undefined
}

// Toglie l'approvazione (il centro resta, ma non è più collegato all'app).
export async function revocaCentro(id: string) {
  await centroDaVerificare(id)
  await sanity.patch(id).set({ verifica: 'in_attesa' }).commit()
  revalidatePath('/centri')
}

// ---------- Telegram ----------

export async function scollegaTelegram(chatId: string) {
  const centro = await requireCentro()
  await sanity
    .patch(centro._id)
    .set({ telegram: (centro.telegram ?? []).filter((c) => c.chatId !== chatId) })
    .commit()
  await inviaTelegram(chatId, 'The Cap', `Scollegato da ${centro.nome}: qui non arriveranno più notifiche.`).catch(() => undefined)
  revalidatePath('/centro', 'layout')
}

// ---------- Gestori ----------

// Aggiunge un gestore con la sua email (deve aver già fatto l'accesso a The Cap almeno una volta).
export async function aggiungiGestore(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const email = str(fd, 'email').toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email non valida.' }
  const { clerkClient } = await import('@clerk/nextjs/server')
  const trovati = await (await clerkClient()).users.getUserList({ emailAddress: [email], limit: 1 })
  const id = trovati.data[0]?.id
  if (!id) return { error: 'Nessun account con questa email: chiedigli di accedere a The Cap almeno una volta.' }
  if (!centro.gestori.includes(id)) await sanity.patch(centro._id).set({ gestori: [...centro.gestori, id] }).commit()
  revalidatePath('/centro', 'layout')
}

// ---------- Google Calendar ----------

// Il link per dare il permesso su Google (si apre nel browser, anche dall'app).
export async function collegaGoogleCalendar(app: boolean): Promise<{ url?: string; error?: string }> {
  const centro = await requireCentro()
  const { googleCalendarAttivo, linkAutorizzazione } = await import('@/lib/google-calendar')
  if (!googleCalendarAttivo()) return { error: 'Google Calendar non è ancora disponibile.' }
  const utente = await getUtente()
  return { url: linkAutorizzazione(centro._id, utente!.id, app) }
}

export async function scollegaGoogleCalendar() {
  const centro = await requireCentro()
  const { scollega } = await import('@/lib/google-calendar')
  await scollega(centro._id)
  revalidatePath('/centro', 'layout')
}

export async function bloccaDaGoogleCalendar(blocca: boolean) {
  const centro = await requireCentro()
  if (!centro.googleCalendar) return
  const { impostaBlocca } = await import('@/lib/google-calendar')
  await impostaBlocca(centro._id, blocca).catch(() => undefined)
  revalidatePath('/centro', 'layout')
}

export async function sincronizzaGoogleCalendar(): Promise<FormState> {
  const centro = await requireCentro()
  const { sincronizzaCentro } = await import('@/lib/google-calendar')
  const r = await sincronizzaCentro(centro._id)
  revalidatePath('/centro', 'layout')
  if ('errore' in r) return { error: 'Google Calendar non risponde: se il problema resta, scollega e ricollega.' }
}
