'use server'

import { revalidatePath } from 'next/cache'
import { clerkClient } from '@clerk/nextjs/server'
import { sql } from '@/lib/db/supabase'
import { redirect } from 'next/navigation'
import { sanity } from '@/lib/sanity'
import { getUtente, requireAdmin } from '@/lib/player'
import { requireCentro } from '@/lib/centro'
import { baseUrl } from '@/lib/url'
import { tesserato } from '@/lib/tesserati'
import {
  METODI_MANUALI,
  addebitiDelCentro,
  addebitiDi,
  addebito as leggiAddebito,
  euro,
  avviaPagamento,
  creaQuota,
  creaRichiesta,
  disattivaQuota,
  linkCollegaStripe,
  linkPannelloStripe,
  modificaQuota,
  segnaPagatoAMano,
  sollecita,
  rimborsa,
  annullaAddebito,
  type MetodoManuale,
} from '@/lib/pagamenti-tesserati'

// Quote e pagamenti dei tesserati: il centro (gestionale › Quote), l'allenatore (solleciti al suo gruppo) e il
// genitore (paga dall'app).

export type EsitoPagamenti = { error?: string; ok?: string } | undefined
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim()
const GIORNO = /^\d{4}-\d{2}-\d{2}$/
// "25", "25,50", "25.5" → centesimi
const centesimi = (testo: string) => {
  const n = Number(testo.replace(/\s|€/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 && n <= 5000 ? Math.round(n * 100) : null
}
const oggiPiu = (giorni: number) => new Date(Date.now() + 3_600_000 + giorni * 86_400_000).toISOString().slice(0, 10)
const aggiorna = () => {
  revalidatePath('/centro/quote')
  revalidatePath('/tesserati')
}

async function gruppoDelCentro(centroId: string, gruppo: string) {
  const ok = await sanity.fetch<number>(`count(*[_type == "league" && _id == $g && centro._ref == $c])`, { g: gruppo, c: centroId })
  if (!ok) throw new Error('Gruppo non trovato')
}

// ---------- Centro ----------

export async function collegaStripe() {
  const centro = await requireCentro()
  const utente = await getUtente()
  let url: string
  try {
    url = await linkCollegaStripe({ _id: centro._id, nome: centro.ragioneSociale || centro.nome, email: utente?.emails[0] }, await baseUrl())
  } catch (e) {
    console.error('collega stripe', e instanceof Error ? e.message : e)
    redirect('/centro/pagamenti?stripe=errore')
  }
  redirect(url)
}

export async function apriPannelloStripe() {
  const centro = await requireCentro()
  const url = await linkPannelloStripe(centro._id)
  if (url) redirect(url)
}

export async function nuovaQuota(_prev: EsitoPagamenti, fd: FormData): Promise<EsitoPagamenti> {
  const centro = await requireCentro()
  const utente = await getUtente()
  const nome = str(fd, 'nome').slice(0, 60)
  const importo = centesimi(str(fd, 'importo'))
  const ricorrenza = str(fd, 'ricorrenza') === 'mensile' ? 'mensile' : 'unica'
  const gruppo = str(fd, 'gruppo') || null
  if (nome.length < 2) return { error: 'Scrivi il nome della quota (es. Iscrizione 2026/27).' }
  if (!importo) return { error: 'Scrivi l’importo in euro.' }
  if (gruppo) await gruppoDelCentro(centro._id, gruppo)
  const scadenza = str(fd, 'scadenza')
  const giorno = Number(str(fd, 'giorno')) || 10
  const dal = str(fd, 'dal')
  const al = str(fd, 'al')
  if (ricorrenza === 'unica' && !GIORNO.test(scadenza)) return { error: 'Scegli la scadenza.' }
  if (ricorrenza === 'mensile' && (giorno < 1 || giorno > 28)) return { error: 'Il giorno di scadenza va da 1 a 28.' }
  await creaQuota({
    centro: centro._id,
    gruppo,
    nome,
    importo,
    ricorrenza,
    scadenza: ricorrenza === 'unica' ? scadenza : null,
    giorno: ricorrenza === 'mensile' ? giorno : null,
    dal: ricorrenza === 'mensile' && GIORNO.test(dal) ? dal : null,
    al: ricorrenza === 'mensile' && GIORNO.test(al) ? al : null,
    creatoDa: utente!.id,
  })
  aggiorna()
  return { ok: 'Quota creata: chi è nel gruppo la trova da pagare nell’app.' }
}

// Modifica di una quota (nome, importo, scadenza o giorno e periodo): cambiano solo le rate non ancora pagate.
export async function cambiaQuota(id: string, _prev: EsitoPagamenti, fd: FormData): Promise<EsitoPagamenti> {
  const centro = await requireCentro()
  const nome = str(fd, 'nome').slice(0, 60)
  const importo = centesimi(str(fd, 'importo'))
  const mensile = str(fd, 'ricorrenza') === 'mensile'
  if (nome.length < 2) return { error: 'Scrivi il nome della quota.' }
  if (!importo) return { error: 'Scrivi l’importo in euro.' }
  const scadenza = str(fd, 'scadenza')
  const giorno = Number(str(fd, 'giorno')) || 10
  const dal = str(fd, 'dal')
  const al = str(fd, 'al')
  if (!mensile && !GIORNO.test(scadenza)) return { error: 'Scegli la scadenza.' }
  if (mensile && (giorno < 1 || giorno > 28)) return { error: 'Il giorno di scadenza va da 1 a 28.' }
  if (mensile && GIORNO.test(dal) && GIORNO.test(al) && al < dal) return { error: 'La data “al” viene prima di “dal”.' }
  try {
    await modificaQuota(centro._id, id, {
      nome,
      importo,
      scadenza: mensile ? null : scadenza,
      giorno: mensile ? giorno : null,
      dal: mensile && GIORNO.test(dal) ? dal : null,
      al: mensile && GIORNO.test(al) ? al : null,
    })
  } catch {
    return { error: 'Quota non trovata.' }
  }
  aggiorna()
  return { ok: 'Quota aggiornata: cambiano solo le rate non ancora pagate.' }
}

export async function togliQuota(id: string) {
  const centro = await requireCentro()
  await disattivaQuota(centro._id, id)
  aggiorna()
}

// Una cifra da pagare fuori dalle quote, a un gruppo, a tutto il centro o a un tesserato.
export async function nuovaRichiesta(_prev: EsitoPagamenti, fd: FormData): Promise<EsitoPagamenti> {
  const centro = await requireCentro()
  const utente = await getUtente()
  const descrizione = str(fd, 'descrizione').slice(0, 80)
  const importo = centesimi(str(fd, 'importo'))
  const scadenza = str(fd, 'scadenza') || oggiPiu(14)
  const a = str(fd, 'a')
  if (descrizione.length < 2) return { error: 'Scrivi per cosa è (es. Torneo di Pasqua).' }
  if (!importo) return { error: 'Scrivi l’importo in euro.' }
  if (!GIORNO.test(scadenza)) return { error: 'Data di scadenza non valida.' }
  let chi: string[] = []
  if (a.startsWith('gruppo:')) {
    const g = a.slice(7)
    await gruppoDelCentro(centro._id, g)
    chi = [...new Set(await sanity.fetch<string[]>(`*[_type == "player" && lega._ref == $g && attivo != false && defined(tesserato)].tesserato`, { g }))]
  } else if (a.startsWith('tesserato:')) {
    const t = await tesserato(a.slice(10))
    if (!t || t.centro !== centro._id) return { error: 'Tesserato non trovato.' }
    chi = [t.id]
  } else {
    const { tesseratiDelCentro } = await import('@/lib/tesserati')
    chi = (await tesseratiDelCentro(centro._id)).map((t) => t.id)
  }
  if (!chi.length) return { error: 'Nessun tesserato a cui chiederla.' }
  const n = await creaRichiesta(centro._id, chi, descrizione, importo, scadenza, utente!.id)
  aggiorna()
  return { ok: `Richiesta mandata a ${n} ${n === 1 ? 'tesserato' : 'tesserati'}.` }
}

export async function segnaPagato(addebitoId: string, metodo: MetodoManuale) {
  const centro = await requireCentro()
  const utente = await getUtente()
  if (!(metodo in METODI_MANUALI)) throw new Error('Metodo non valido')
  const a = await leggiAddebito(addebitoId)
  if (!a || a.centro !== centro._id) throw new Error('Addebito non trovato')
  await segnaPagatoAMano(a, metodo, utente!.id)
  aggiorna()
}

// Rimborso di una voce pagata (in app: i soldi tornano alla famiglia; a mano: il pagamento si annulla).
// importo in euro, vuoto = tutto.
export async function rimborsaAddebito(addebitoId: string, importoEuro?: string): Promise<{ error?: string; ok?: string }> {
  const centro = await requireCentro()
  const a = await leggiAddebito(addebitoId)
  if (!a || a.centro !== centro._id) return { error: 'Voce non trovata.' }
  const centesimi = importoEuro?.trim() ? Math.round(Number(importoEuro.replace(',', '.')) * 100) : undefined
  if (centesimi !== undefined && !(centesimi > 0)) return { error: 'Scrivi un importo valido.' }
  try {
    const esito = await rimborsa(a, centesimi)
    aggiorna()
    return { ok: esito === 'annullato' ? 'Pagamento annullato: la voce è di nuovo da pagare.' : esito === 'parziale' ? 'Rimborso parziale fatto.' : 'Rimborso fatto: i soldi tornano alla famiglia in 5–10 giorni.' }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Rimborso non riuscito.' }
  }
}

// La voce non va più pagata (dopo un rimborso, un esonero…).
export async function annullaVoce(addebitoId: string) {
  const centro = await requireCentro()
  const a = await leggiAddebito(addebitoId)
  if (!a || a.centro !== centro._id) throw new Error('Voce non trovata')
  await annullaAddebito(a)
  aggiorna()
}

// Sollecito a tutti quelli che devono ancora pagare (scadenza passata o entro una settimana), anche di un gruppo.
export async function sollecitaMancanti(gruppo: string | null): Promise<string> {
  const centro = await requireCentro()
  const utente = await getUtente()
  let lista = (await addebitiDelCentro(centro._id)).filter((a) => a.stato === 'da_pagare' && a.scadenza <= oggiPiu(7))
  if (gruppo) {
    await gruppoDelCentro(centro._id, gruppo)
    const membri = new Set(await sanity.fetch<string[]>(`*[_type == "player" && lega._ref == $g && attivo != false && defined(tesserato)].tesserato`, { g: gruppo }))
    lista = lista.filter((a) => membri.has(a.tesserato))
  }
  const n = await sollecita(lista, utente!.id, gruppo)
  aggiorna()
  return n ? `Sollecito mandato a ${n} ${n === 1 ? 'famiglia' : 'famiglie'}.` : 'Nessuno da sollecitare: tutti in regola.'
}

// ---------- Sollecito a una persona: WhatsApp, email o notifica nell'app ----------

export type Sollecito = { nome: string; email: string | null; telefono: string | null; app: boolean; oggetto: string; testo: string }

// I contatti della famiglia (quelli del tesserato, altrimenti quelli dell'account del genitore o suo) e il testo pronto.
export async function preparaSollecito(addebitoId: string): Promise<Sollecito> {
  const centro = await requireCentro()
  const a = await leggiAddebito(addebitoId)
  if (!a || a.centro !== centro._id) throw new Error('Addebito non trovato')
  const t = await tesserato(a.tesserato)
  if (!t) throw new Error('Tesserato non trovato')
  const famiglia = t.tutore ?? t.account
  let email = t.email
  let telefono = t.telefono
  if (famiglia && (!email || !telefono)) {
    const u = await (await clerkClient()).users.getUser(famiglia).catch(() => null)
    email ||= u?.primaryEmailAddress?.emailAddress ?? u?.emailAddresses[0]?.emailAddress ?? null
    telefono ||= u?.primaryPhoneNumber?.phoneNumber ?? u?.phoneNumbers[0]?.phoneNumber ?? null
  }
  const giorno = a.scadenza.split('-').reverse().join('/')
  const nome = `${t.nome} ${t.cognome}`
  const testo = `Ciao, ti ricordiamo che «${a.descrizione}» di ${nome} (${euro(a.importo)}) ${a.scaduto ? `è scaduta il ${giorno}` : `scade il ${giorno}`}. Puoi pagare dall’app The Cap o in segreteria. Grazie! ${centro.nome}`
  return { nome, email, telefono, app: !!famiglia, oggetto: `Promemoria pagamento: ${a.descrizione} · ${nome}`, testo }
}

// Manda il sollecito: "app" = bacheca + notifica alla famiglia; "whatsapp" ed "email" partono dal telefono o dal
// computer del centro, qui si segna solo che è stato sollecitato. L'importo non cambia mai.
export async function mandaSollecito(addebitoId: string, canale: 'app' | 'whatsapp' | 'email'): Promise<string> {
  const centro = await requireCentro()
  const utente = await getUtente()
  const a = await leggiAddebito(addebitoId)
  if (!a || a.centro !== centro._id) throw new Error('Addebito non trovato')
  if (canale === 'app') {
    const n = await sollecita([a], utente!.id, null)
    aggiorna()
    return n ? 'Notifica mandata alla famiglia.' : 'La famiglia non ha ancora l’app collegata.'
  }
  await sql()`update addebiti set solleciti = solleciti + 1, sollecitato_il = now() where id = ${a.id} and centro = ${centro._id}`
  aggiorna()
  return canale === 'whatsapp' ? 'Sollecito via WhatsApp segnato.' : 'Sollecito via email segnato.'
}

// ---------- Allenatore: sollecito al suo gruppo ----------

export async function sollecitaGruppo(): Promise<string> {
  const [me, utente] = await Promise.all([requireAdmin(), getUtente()])
  if (!me.lega.centro) throw new Error('Questa lega non è un gruppo di un centro')
  const membri = [...new Set(await sanity.fetch<string[]>(`*[_type == "player" && lega._ref == $g && attivo != false && defined(tesserato)].tesserato`, { g: me.lega._id }))]
  const lista = (await addebitiDi(membri)).filter((a) => a.centro === me.lega.centro && a.stato === 'da_pagare' && a.scadenza <= oggiPiu(7))
  const n = await sollecita(lista, utente?.id ?? me._id, me.lega._id)
  revalidatePath('/giocatori/pagamenti')
  return n ? `Sollecito mandato a ${n} ${n === 1 ? 'famiglia' : 'famiglie'}.` : 'Nessuno da sollecitare: tutti in regola.'
}

// ---------- Genitore: paga dall'app ----------

// ritorno: dove tornare dopo Stripe ("I miei tesserati" o i pagamenti del gruppo)
export async function paga(addebitoId: string, ritorno: string) {
  const utente = await getUtente()
  if (!utente) redirect('/sign-in?redirect_url=/tesserati')
  const dopo = ritorno === '/giocatori/pagamenti' ? ritorno : '/tesserati'
  const a = await leggiAddebito(addebitoId)
  const t = a ? await tesserato(a.tesserato) : null
  // paga il genitore (o l'adulto senza genitore), non il figlio con il suo account
  if (!a || !t || (t.tutore ? t.tutore !== utente.id : t.account !== utente.id)) throw new Error('Pagamento non trovato')
  const url = await avviaPagamento(a, { id: utente.id, email: utente.emails[0] }, `${t.nome} ${t.cognome}`, await baseUrl(), dopo)
  redirect(url)
}
