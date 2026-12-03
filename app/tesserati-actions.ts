'use server'

import { randomInt } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { sanity } from '@/lib/sanity'
import { getUtente, isTitolare, requireAdmin, SKILLS } from '@/lib/player'
import { ALLENATORI_CLUB_GRATIS, requireCentro, type AllenatoreCentro, type Centro } from '@/lib/centro'
import { utenteDaEmail } from '@/lib/centro-app'
import { regalaClub, togliClubRegalato } from '@/lib/abbonamenti'
import { inviaAUtenti } from '@/lib/push'
import { creaTesserato, eliminaTesserato, eta, mettiInGruppo, registraConsenso, tesserato, tesseratiDelCentro, togliDaGruppo } from '@/lib/tesserati'
import { MAX_BYTE, NOME_TIPO, TIPI_FILE, approvaCertificato, certificato, rifiutaCertificato, salvaCertificato, segnaCertificatoAMano, togliCertificatoAMano, type TipoCertificato, type Verifica } from '@/lib/certificati'
import { leggiCertificato, scadenzaDa, stessoNome } from '@/lib/lettura-certificato'
import { allineaAddebiti } from '@/lib/pagamenti-tesserati'
import { accettaInvito, creaInvito, invitoFiglio, leggiInvito, segnaSollecitoInvito } from '@/lib/inviti-tesserati'
import { baseUrl } from '@/lib/url'

export type EsitoTesserati = { error?: string; ok?: boolean } | undefined
type FormState = EsitoTesserati

// Gestionale › Tesserati (centro), "Aggiungi dai tesserati" (allenatore) e iscrizione dei figli (genitore).

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim()
const GIORNO = /^\d{4}-\d{2}-\d{2}$/
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

async function codiceLibero(lunghezza: number) {
  for (;;) {
    const codice = Array.from({ length: lunghezza }, () => ALFABETO[randomInt(ALFABETO.length)]).join('')
    const usato = await sanity.fetch<number>(`count(*[(_type in ["league", "tournament"] && codiceInvito == $c) || (_type == "centro" && codiceIscrizione == $c)])`, { c: codice })
    if (!usato) return codice
  }
}

// Il gruppo (lega) deve essere di questo centro.
async function gruppoDelCentro(centro: Centro, legaId: string) {
  const ok = await sanity.fetch<number>(`count(*[_type == "league" && _id == $id && centro._ref == $centro])`, { id: legaId, centro: centro._id })
  if (!ok) throw new Error('Gruppo non trovato')
}

async function tesseratoDelCentro(centro: Centro, id: string) {
  const t = await tesserato(id)
  if (!t || t.centro !== centro._id) throw new Error('Tesserato non trovato')
  return t
}

const aggiorna = () => revalidatePath('/centro/tesserati')

// ---------- Allenatori del centro ----------

export async function aggiungiAllenatore(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const email = str(fd, 'email').toLowerCase()
  const id = await utenteDaEmail(email)
  if (!id) return { error: 'Nessun account The Cap con questa email: chiedi all’allenatore di registrarsi nell’app e riprova.' }
  if ((centro.allenatori ?? []).some((a) => a.clerkUserId === id)) return { error: 'È già tra gli allenatori.' }
  const { clerkClient } = await import('@clerk/nextjs/server')
  const u = await (await clerkClient()).users.getUser(id).catch(() => null)
  const nome = [u?.firstName, u?.lastName].filter(Boolean).join(' ') || email.split('@')[0]
  const nuovo: AllenatoreCentro = { _key: id.replace(/[^\w-]/g, ''), clerkUserId: id, nome, email }
  await sanity.patch(centro._id).setIfMissing({ allenatori: [] }).append('allenatori', [nuovo]).commit()
  aggiorna()
  return { ok: true }
}

export async function togliAllenatore(key: string) {
  const centro = await requireCentro()
  const a = (centro.allenatori ?? []).find((x) => x._key === key)
  if (!a) return
  if (a.clubPro) await togliClubRegalato(centro._id, a.clerkUserId)
  await sanity.patch(centro._id).unset([`allenatori[_key == ${JSON.stringify(key)}]`]).commit()
  aggiorna()
}

// The Club Pro gratis a un allenatore (al massimo ALLENATORI_CLUB_GRATIS per centro, solo centri verificati).
export async function impostaClubAllenatore(key: string, si: boolean): Promise<string | null> {
  const centro = await requireCentro()
  const lista = centro.allenatori ?? []
  const a = lista.find((x) => x._key === key)
  if (!a) return 'Allenatore non trovato'
  if (si) {
    if (centro.verifica !== 'approvato' && !(await isTitolare())) return 'The Club Pro per gli allenatori si attiva quando il centro è verificato.'
    if (lista.filter((x) => x.clubPro && x._key !== key).length >= ALLENATORI_CLUB_GRATIS) return `Puoi dare The Club Pro al massimo a ${ALLENATORI_CLUB_GRATIS} allenatori.`
    await regalaClub(centro._id, a.clerkUserId, a.email)
  } else {
    await togliClubRegalato(centro._id, a.clerkUserId)
  }
  await sanity.patch(centro._id).set({ [`allenatori[_key == ${JSON.stringify(key)}].clubPro`]: si }).commit()
  aggiorna()
  return null
}

// ---------- Gruppi ----------

// L'allenatore del gruppo: la sua scheda nella lega (organizzatore, ruolo allenatore). Gli altri allenatori
// del gruppo, se `unico`, escono (una sola operazione per cambiare l'allenatore).
async function impostaAllenatore(legaId: string, a: AllenatoreCentro, unico: boolean) {
  const id = `player-${legaId}-${a.clerkUserId}`
  const [nome, ...resto] = a.nome.split(' ')
  await sanity.createIfNotExists({
    _id: id,
    _type: 'player',
    lega: { _type: 'reference', _ref: legaId },
    nome: nome || 'Allenatore',
    ...(resto.length && { cognome: resto.join(' ') }),
    ...(a.email && { email: a.email }),
    clerkUserId: a.clerkUserId,
    isAdmin: true,
    ruolo: 'allenatore',
    attivo: true,
    caratteristiche: Object.fromEntries(Object.keys(SKILLS).map((k) => [k, 5])),
  })
  await sanity.patch(id).set({ attivo: true, isAdmin: true, ruolo: 'allenatore' }).unset(['rimossoIl']).commit()
  if (!unico) return
  const altri = await sanity.fetch<string[]>(
    `*[_type == "player" && lega._ref == $lega && ruolo == "allenatore" && isAdmin == true && attivo != false && _id != $id]._id`,
    { lega: legaId, id },
  )
  if (!altri.length) return
  const tx = sanity.transaction()
  for (const x of altri) tx.patch(x, (p) => p.set({ attivo: false, isAdmin: false, rimossoIl: new Date().toISOString() }))
  await tx.commit()
}

// Nuovo gruppo: una lega "Squadra" del centro (il Club lo dà il centro: niente abbonamento di nessuno).
export async function creaGruppo(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const utente = await getUtente()
  const nome = str(fd, 'nome')
  if (nome.length < 2 || nome.length > 40) return { error: 'Il nome del gruppo deve avere tra 2 e 40 caratteri.' }
  const allenatore = (centro.allenatori ?? []).find((a) => a._key === str(fd, 'allenatore'))
  const lega = await sanity.create({
    _type: 'league',
    nome,
    codiceInvito: await codiceLibero(6),
    creataDa: utente!.id,
    centro: { _type: 'reference', _ref: centro._id, _weak: true },
    club: true,
    tipo: 'squadra',
    ...(centro.posto && { citta: { nome: centro.indirizzo ?? centro.nome, lat: centro.posto.lat, lon: centro.posto.lon } }),
  })
  if (allenatore) await impostaAllenatore(lega._id, allenatore, true)
  aggiorna()
  return { ok: true }
}

export async function cambiaAllenatoreGruppo(legaId: string, key: string) {
  const centro = await requireCentro()
  await gruppoDelCentro(centro, legaId)
  const a = (centro.allenatori ?? []).find((x) => x._key === key)
  if (!a) throw new Error('Allenatore non trovato')
  await impostaAllenatore(legaId, a, true)
  aggiorna()
}

// ---------- Tesserati ----------

// Sposta (da un gruppo a un altro), aggiunge (da "Da assegnare": da = null) o toglie (a = null) con un'azione sola.
export async function spostaTesserato(tesseratoId: string, da: string | null, a: string | null) {
  const centro = await requireCentro()
  const t = await tesseratoDelCentro(centro, tesseratoId)
  if (da === a) return
  if (a) {
    await gruppoDelCentro(centro, a)
    await mettiInGruppo(t, a)
  }
  if (da) {
    await gruppoDelCentro(centro, da)
    await togliDaGruppo(t.id, da)
  }
  // le quote del nuovo gruppo: subito da pagare
  if (a) await allineaAddebiti(centro._id).catch(() => undefined)
  aggiorna()
}

export async function nuovoTesserato(_prev: FormState, fd: FormData): Promise<FormState> {
  const centro = await requireCentro()
  const utente = await getUtente()
  const nome = str(fd, 'nome').slice(0, 40)
  const cognome = str(fd, 'cognome').slice(0, 40)
  const nascita = str(fd, 'dataNascita')
  if (!nome || !cognome) return { error: 'Scrivi nome e cognome.' }
  if (nascita && !GIORNO.test(nascita)) return { error: 'Data di nascita non valida.' }
  const id = await creaTesserato({
    centro: centro._id,
    nome,
    cognome,
    dataNascita: nascita || null,
    email: str(fd, 'email').toLowerCase().slice(0, 120) || null,
    telefono: str(fd, 'telefono').slice(0, 30) || null,
    creatoDa: utente!.id,
  })
  const gruppo = str(fd, 'gruppo')
  if (gruppo) {
    await gruppoDelCentro(centro, gruppo)
    const t = await tesserato(id)
    if (t) await mettiInGruppo(t, gruppo)
  }
  await allineaAddebiti(centro._id).catch(() => undefined)
  aggiorna()
  return { ok: true }
}

export async function eliminaTesseratoCentro(tesseratoId: string, gruppi: string[]) {
  const centro = await requireCentro()
  await tesseratoDelCentro(centro, tesseratoId)
  for (const g of gruppi) {
    await gruppoDelCentro(centro, g)
    await togliDaGruppo(tesseratoId, g)
  }
  await eliminaTesserato(tesseratoId)
  aggiorna()
}

// Il link d'iscrizione del centro (creato la prima volta che serve).
export async function creaLinkIscrizione() {
  const centro = await requireCentro()
  if (!centro.codiceIscrizione) await sanity.patch(centro._id).set({ codiceIscrizione: await codiceLibero(8) }).commit()
  aggiorna()
}

// ---------- Allenatore: aggiunge al suo gruppo un tesserato del centro ----------

export async function aggiungiTesseratoAlGruppo(tesseratoId: string) {
  const me = await requireAdmin()
  if (!me.lega.centro) throw new Error('Questa lega non è un gruppo di un centro')
  const t = await tesserato(tesseratoId)
  if (!t || t.centro !== me.lega.centro) throw new Error('Tesserato non trovato')
  await mettiInGruppo(t, me.lega._id)
  await allineaAddebiti(t.centro).catch(() => undefined)
  revalidatePath('/giocatori', 'layout')
}

// ---------- Genitore: iscrive i figli (o sé stesso) con il link del centro ----------

export async function iscriviTesserati(codice: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const utente = await getUtente()
  if (!utente) redirect(`/sign-in?redirect_url=${encodeURIComponent(`/iscrizione/${codice}`)}`)
  const centro = await sanity.fetch<{ _id: string; nome: string; gestori?: string[] } | null>(`*[_type == "centro" && codiceIscrizione == $c][0]{_id, nome, gestori}`, { c: codice.toUpperCase() })
  if (!centro) return { error: 'Link di iscrizione non valido: chiedine uno nuovo al centro.' }

  const righe: { nome: string; cognome: string; nascita: string; io: boolean }[] = []
  for (let i = 0; i < 8; i++) {
    const nome = str(fd, `nome_${i}`).slice(0, 40)
    const cognome = str(fd, `cognome_${i}`).slice(0, 40)
    const nascita = str(fd, `nascita_${i}`)
    if (!nome && !cognome && !nascita) continue
    if (!nome || !cognome || !GIORNO.test(nascita)) return { error: 'Per ogni persona servono nome, cognome e data di nascita.' }
    const anni = eta(nascita)
    if (anni == null || anni < 3 || anni > 99) return { error: 'Controlla le date di nascita.' }
    righe.push({ nome, cognome, nascita, io: fd.get(`io_${i}`) === 'on' })
  }
  if (!righe.length) return { error: 'Aggiungi almeno una persona da iscrivere.' }
  if (righe.filter((r) => r.io).length > 1) return { error: 'Solo una persona può essere “sono io”.' }
  const minori = righe.some((r) => !r.io && (eta(r.nascita) ?? 0) < 18)
  if (minori && fd.get('consenso') !== 'on') return { error: 'Per iscrivere un minore serve il consenso al trattamento dei suoi dati.' }

  for (const r of righe) {
    const id = await creaTesserato({
      centro: centro._id,
      nome: r.nome,
      cognome: r.cognome,
      dataNascita: r.nascita,
      email: r.io ? (utente.emails[0] ?? null) : null,
      telefono: utente.telefono || utente.telefoni[0] || null,
      tutore: r.io ? null : utente.id,
      account: r.io ? utente.id : null,
      creatoDa: utente.id,
    })
    // il consenso del genitore per i dati del figlio, con la data
    if (!r.io) await registraConsenso(id, 'privacy', utente.id)
  }
  if (centro.gestori?.length) {
    await inviaAUtenti(centro.gestori, {
      title: '🎽 Nuove iscrizioni',
      body: `${righe.length === 1 ? '1 nuovo tesserato' : `${righe.length} nuovi tesserati`} da assegnare a un gruppo`,
      url: '/centro/tesserati',
      tag: 'tesserati',
    }).catch(() => undefined)
  }
  redirect('/tesserati?iscritti=1')
}

// ---------- Certificato medico ----------

// Lo carica il genitore (o il tesserato stesso), oppure il centro: foto o PDF. Il file si legge in automatico
// (tipo, rilascio, scadenza, intestatario): tipo e scadenza scritti a mano servono solo se la lettura non riesce.
// Se tutto torna vale subito ('ok'); se qualcosa non torna vale lo stesso ma il centro lo vede "da controllare".
// Un file che non è un certificato, o un certificato già scaduto, non si carica.
export type EsitoCertificato = { error?: string; ok?: boolean; aMano?: boolean; letto?: { tipo: string; scadenza: string; verifica: Verifica | null; note: string | null } } | undefined
const oggiIt = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)
const it = (g: string) => g.split('-').reverse().join('/')

export async function caricaCertificato(tesseratoId: string, _prev: EsitoCertificato, fd: FormData): Promise<EsitoCertificato> {
  const utente = await getUtente()
  if (!utente) return { error: 'Accesso richiesto.' }
  const t = await tesserato(tesseratoId)
  if (!t) return { error: 'Tesserato non trovato.' }
  const famiglia = t.tutore === utente.id || t.account === utente.id
  const gestore = !famiglia && (await sanity.fetch<number>(`count(*[_type == "centro" && _id == $c && $u in gestori])`, { c: t.centro, u: utente.id })) > 0
  if (!famiglia && !gestore) return { error: 'Non puoi caricare il certificato di questo tesserato.' }
  const file = fd.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'Scegli la foto o il PDF del certificato.' }
  if (file.size > MAX_BYTE) return { error: 'Il file è troppo grande (massimo 4,5 MB): fai una foto o un PDF più leggero.' }
  if (!TIPI_FILE.includes(file.type)) return { error: 'Carica una foto (JPG, PNG, HEIC) o un PDF.' }
  // scritti a mano (facoltativi, o richiesti se la lettura non riesce)
  const tipoMano = str(fd, 'tipo') as TipoCertificato | ''
  const scadenzaMano = str(fd, 'scadenza')
  if (tipoMano && tipoMano !== 'agonistico' && tipoMano !== 'non_agonistico') return { error: 'Scegli il tipo di certificato.' }
  if (scadenzaMano && !GIORNO.test(scadenzaMano)) return { error: 'Scrivi la data di scadenza del certificato.' }

  const dati = Buffer.from(await file.arrayBuffer())
  const l = await leggiCertificato(dati, file.type)
  const dubbi: string[] = []
  let tipo = tipoMano || null
  let scadenza = scadenzaMano || null
  if (l) {
    if (!l.certificato) return { error: `Questo file non sembra un certificato medico sportivo${l.note ? `: ${l.note}` : '.'} Carica la foto o il PDF del certificato.` }
    const scadenzaLetta = scadenzaDa(l)
    if (!l.leggibile) dubbi.push('il file si legge male')
    if (l.intestatario && !stessoNome(l.intestatario, t.nome, t.cognome)) dubbi.push(`intestato a ${l.intestatario}`)
    if (!l.intestatario) dubbi.push('il nome non si legge')
    if (l.dataNascita && t.dataNascita && l.dataNascita !== t.dataNascita) dubbi.push(`nato il ${it(l.dataNascita)} (in archivio ${it(t.dataNascita)})`)
    if (tipoMano && l.tipo && tipoMano !== l.tipo) dubbi.push(`tipo scelto ${NOME_TIPO[tipoMano].toLowerCase()}, sul certificato ${NOME_TIPO[l.tipo].toLowerCase()}`)
    if (scadenzaMano && scadenzaLetta && scadenzaMano !== scadenzaLetta) dubbi.push(`scadenza scritta ${it(scadenzaMano)}, sul certificato ${it(scadenzaLetta)}`)
    if (!scadenzaLetta && !scadenzaMano) dubbi.push('la scadenza non si legge')
    // valgono i dati del certificato; quelli a mano solo dove la lettura non arriva
    tipo = l.tipo ?? tipo
    scadenza = scadenzaLetta ?? scadenza
    if (l.note && dubbi.length) dubbi.push(l.note)
  }
  if (!tipo || !scadenza)
    return { aMano: true, error: l ? 'Non riesco a leggere tipo e scadenza dal file: scrivili qui sotto e ricarica.' : 'Scrivi tipo e scadenza del certificato.' }
  if (scadenza < oggiIt()) return { aMano: true, error: `Il certificato è scaduto il ${it(scadenza)}: serve quello nuovo.` }

  const verifica: Verifica | null = l ? (dubbi.length ? 'dubbio' : 'ok') : null
  const note = dubbi.length ? dubbi.join(' · ').slice(0, 500) : null
  // senza lettura (chiave non impostata o errore) si fa come prima: valgono tipo e scadenza scritti
  await salvaCertificato({ tesserato: t.id, tipo, scadenza, dati, tipoFile: file.type, caricatoDa: utente.id, verifica, note })
  // il centro lo sa subito (se l'ha caricato la famiglia)
  if (famiglia) {
    const gestori = await sanity.fetch<string[]>(`*[_type == "centro" && _id == $c][0].gestori`, { c: t.centro })
    const body =
      verifica === 'dubbio' ? `${t.nome} ${t.cognome}: da controllare (${note})` : `${t.nome} ${t.cognome}: ${verifica === 'ok' ? 'letto e verificato, ' : ''}valido fino al ${it(scadenza)}`
    if (gestori?.length) await inviaAUtenti(gestori, { title: '🩺 Certificato medico caricato', body, url: '/centro/tesserati', tag: `certificato-${t.id}` }).catch(() => undefined)
  }
  revalidatePath('/tesserati')
  revalidatePath('/centro/tesserati')
  return { ok: true, letto: { tipo: NOME_TIPO[tipo], scadenza: it(scadenza), verifica, note } }
}

// Il centro controlla un certificato "da controllare": lo approva (correggendo tipo e scadenza) o lo rifiuta
// (il file si cancella e la famiglia riceve una notifica con il motivo).
async function certificatoDelCentro(id: string) {
  const centro = await requireCentro()
  const c = await certificato(id)
  if (!c) throw new Error('Certificato non trovato.')
  await tesseratoDelCentro(centro, c.tesserato)
  return c
}
export async function approvaCertificatoCentro(id: string, tipo: TipoCertificato, scadenza: string): Promise<FormState> {
  if (tipo !== 'agonistico' && tipo !== 'non_agonistico') return { error: 'Scegli il tipo di certificato.' }
  if (!GIORNO.test(scadenza)) return { error: 'Scrivi la data di scadenza del certificato.' }
  const c = await certificatoDelCentro(id)
  await approvaCertificato(c.id, tipo, scadenza)
  revalidatePath('/tesserati')
  revalidatePath('/centro/tesserati')
  return { ok: true }
}
export async function rifiutaCertificatoCentro(id: string, motivo: string): Promise<FormState> {
  const c = await certificatoDelCentro(id)
  const t = await tesserato(c.tesserato)
  await rifiutaCertificato(c.id)
  const famiglia = [t?.tutore, t?.account].filter((x): x is string => !!x)
  if (t && famiglia.length)
    await inviaAUtenti(famiglia, {
      title: '🩺 Certificato medico da ricaricare',
      body: `Il certificato di ${t.nome} non è stato accettato${motivo.trim() ? `: ${motivo.trim().slice(0, 200)}` : ''}. Caricane uno valido.`,
      url: '/tesserati',
      tag: `certificato-${t.id}`,
    }).catch(() => undefined)
  revalidatePath('/tesserati')
  revalidatePath('/centro/tesserati')
  return { ok: true }
}

// Il centro spunta a mano chi ha consegnato il certificato in segreteria (tipo e scadenza, senza file), o toglie la spunta.
export async function spuntaCertificato(tesseratoId: string, tipo: TipoCertificato, scadenza: string): Promise<FormState> {
  const centro = await requireCentro()
  const utente = await getUtente()
  const t = await tesseratoDelCentro(centro, tesseratoId)
  if (tipo !== 'agonistico' && tipo !== 'non_agonistico') return { error: 'Scegli il tipo di certificato.' }
  if (!GIORNO.test(scadenza)) return { error: 'Scrivi la data di scadenza del certificato.' }
  await segnaCertificatoAMano({ tesserato: t.id, tipo, scadenza, segnatoDa: utente!.id })
  revalidatePath('/tesserati')
  revalidatePath('/centro/tesserati')
  return { ok: true }
}

export async function togliSpuntaCertificato(tesseratoId: string) {
  const centro = await requireCentro()
  const t = await tesseratoDelCentro(centro, tesseratoId)
  await togliCertificatoAMano(t.id)
  revalidatePath('/tesserati')
  revalidatePath('/centro/tesserati')
}

// ---------- Import da Excel / CSV ----------

export type RigaTesserato = { nome?: string; cognome?: string; nascita?: string; email?: string; telefono?: string; gruppo?: string }
export type EsitoImportTesserati = { creati: number; doppioni: number; scartate: string[]; gruppiSconosciuti: string[] }

// "12/03/2014", "12-3-2014", "2014-03-12" → AAAA-MM-GG
function dataItaliana(x?: string) {
  const v = (x ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10)
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (!m) return null
  const anno = m[3].length === 2 ? `20${m[3]}` : m[3]
  return `${anno}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

// Crea le schede, le mette nei gruppi (per nome) e prepara per ognuna l'invito personale per la famiglia.
export async function importaTesserati(righe: RigaTesserato[]): Promise<EsitoImportTesserati> {
  const centro = await requireCentro()
  const utente = await getUtente()
  const { gruppiDelCentro } = await import('@/lib/tesserati')
  const gruppi = new Map((await gruppiDelCentro(centro._id)).map((g) => [g.nome.trim().toLowerCase(), g._id]))
  const esistenti = new Set((await tesseratiDelCentro(centro._id)).map((t) => `${t.nome}|${t.cognome}|${t.dataNascita ?? ''}`.toLowerCase()))
  const esito: EsitoImportTesserati = { creati: 0, doppioni: 0, scartate: [], gruppiSconosciuti: [] }
  for (const [i, r] of righe.slice(0, 1500).entries()) {
    const nome = (r.nome ?? '').trim().slice(0, 40)
    const cognome = (r.cognome ?? '').trim().slice(0, 40)
    const nascita = dataItaliana(r.nascita)
    if (!nome || !cognome) {
      esito.scartate.push(`Riga ${i + 2}: mancano nome o cognome`)
      continue
    }
    const chiave = `${nome}|${cognome}|${nascita ?? ''}`.toLowerCase()
    if (esistenti.has(chiave)) {
      esito.doppioni++
      continue
    }
    esistenti.add(chiave)
    const id = await creaTesserato({
      centro: centro._id,
      nome,
      cognome,
      dataNascita: nascita,
      email: (r.email ?? '').trim().toLowerCase().slice(0, 120) || null,
      telefono: (r.telefono ?? '').trim().slice(0, 30) || null,
      creatoDa: utente!.id,
    })
    const nomeGruppo = (r.gruppo ?? '').trim()
    const gruppo = nomeGruppo ? gruppi.get(nomeGruppo.toLowerCase()) : undefined
    if (nomeGruppo && !gruppo && !esito.gruppiSconosciuti.includes(nomeGruppo)) esito.gruppiSconosciuti.push(nomeGruppo)
    if (gruppo) {
      const t = await tesserato(id)
      if (t) await mettiInGruppo(t, gruppo)
    }
    await creaInvito(id, 'genitore', utente!.id)
    esito.creati++
  }
  await allineaAddebiti(centro._id).catch(() => undefined)
  aggiorna()
  return esito
}

export async function segnaSollecitato(tesseratoId: string) {
  const centro = await requireCentro()
  await segnaSollecitoInvito(centro._id, tesseratoId)
  aggiorna()
}

// ---------- Account del figlio ----------

// Il genitore crea il link per il figlio (sotto i 14 anni vale come suo consenso, salvato con la data).
export async function linkAccountFiglio(tesseratoId: string): Promise<string> {
  const utente = await getUtente()
  if (!utente) throw new Error('Accesso richiesto')
  const t = await tesserato(tesseratoId)
  if (!t || t.tutore !== utente.id) throw new Error('Solo il genitore può farlo')
  if (t.account) throw new Error('Ha già il suo account collegato')
  return `${await baseUrl()}/invito-tesserato/${await invitoFiglio(t, utente.id)}`
}

// ---------- Accettare un invito personale ----------

export async function accettaInvitoTesserato(token: string, come: 'genitore' | 'io' | 'figlio', _prev: FormState, fd: FormData): Promise<FormState> {
  const utente = await getUtente()
  if (!utente) redirect(`/sign-in?redirect_url=${encodeURIComponent(`/invito-tesserato/${token}`)}`)
  const invito = await leggiInvito(token)
  if (!invito || invito.accettato) return { error: 'Questo invito non vale più: chiedine uno nuovo.' }
  const t = await tesserato(invito.tesserato)
  if (!t) return { error: 'Tesserato non trovato.' }
  const anni = eta(t.dataNascita)
  if (invito.tipo === 'figlio') {
    if (come !== 'figlio') return { error: 'Questo link è per il figlio.' }
    if (utente.id === t.tutore) return { error: 'Apri il link dal telefono di tuo figlio, accedendo con il suo account.' }
  } else {
    if (come === 'figlio') return { error: 'Invito non valido.' }
    if (come === 'io' && anni != null && anni < 18) return { error: 'Per un minore accetta il genitore.' }
    if (come === 'genitore' && fd.get('consenso') !== 'on') return { error: 'Serve il consenso al trattamento dei dati del minore.' }
  }
  await accettaInvito(token, t, utente.id, come)
  const gestori = await sanity.fetch<string[] | null>(`*[_type == "centro" && _id == $c][0].gestori`, { c: t.centro })
  if (gestori?.length && invito.tipo === 'genitore') {
    await inviaAUtenti(gestori, { title: '✅ Invito accettato', body: `${t.nome} ${t.cognome}: la famiglia è su The Cap`, url: '/centro/tesserati', tag: `invito-${t.id}` }).catch(() => undefined)
  }
  revalidatePath('/', 'layout')
  redirect(invito.tipo === 'figlio' ? '/' : '/tesserati')
}
