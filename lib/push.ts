import 'server-only'
import { createHash } from 'node:crypto'
import webpush from 'web-push'
import { sanity } from './sanity'
import { inviaFcm } from './fcm'
import type { CategoriaNotifica } from './roster'
import { creaT, isLingua, type Lingua, type T } from './i18n'
import { conLega } from './link-lega'
import { registraNotifica } from './notifiche'

// Ogni notifica resta anche nel centro notifiche di chi la riceve (lib/notifiche.ts): un errore lì non ferma l'invio.
const ricorda = (account: string[], messaggio: Messaggio) => registraNotifica(account, messaggio).catch(() => undefined)
const destinatari = (r: { a?: string; t?: string }[]) => r.map((x) => x.a ?? x.t).filter((x): x is string => !!x)

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT ?? 'mailto:organizzatore@example.com',
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!,
)

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } }
export type PushPayload = { title: string; body: string; url: string; tag?: string }
// Il testo di una notifica: fisso, oppure scritto nella lingua di ogni dispositivo.
export type Messaggio = PushPayload | ((t: T) => PushPayload)

// Un documento per dispositivo: riattivare le notifiche non crea doppioni.
const subId = (endpoint: string) => `push-${createHash('sha256').update(endpoint).digest('hex').slice(0, 32)}`

// Le notifiche appartengono all'utente (il dispositivo), non a una lega:
// arrivano da tutte le leghe di cui fa parte.
export async function salvaIscrizione(clerkUserId: string, sub: PushSub, dispositivo: string, lingua: Lingua) {
  await sanity.createOrReplace({
    _id: subId(sub.endpoint),
    _type: 'pushSubscription',
    tipo: 'web',
    clerkUserId,
    endpoint: sub.endpoint,
    keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    dispositivo: dispositivo.slice(0, 200),
    lingua,
  })
}

// App iPhone/Android: il "token" Firebase del dispositivo.
export async function salvaTokenNativo(clerkUserId: string, token: string, tipo: 'ios' | 'android', dispositivo: string, lingua: Lingua) {
  await sanity.createOrReplace({
    _id: subId(`fcm:${token}`),
    _type: 'pushSubscription',
    tipo,
    clerkUserId,
    token,
    dispositivo: dispositivo.slice(0, 200),
    lingua,
  })
}

export async function rimuoviIscrizione(clerkUserId: string, endpoint: string) {
  const id = subId(endpoint)
  const owner = await sanity.fetch<string | null>(`*[_id == $id][0].clerkUserId`, { id })
  if (owner === clerkUserId) await sanity.delete(id)
}

type Iscrizione = { _id: string; tipo?: 'web' | 'ios' | 'android'; endpoint?: string; keys?: PushSub['keys']; token?: string; lingua?: string }

// Invia ai dispositivi indicati: notifica web oppure, per le app native, Firebase.
// I dispositivi che non esistono più (notifiche disattivate, app disinstallata) vengono rimossi.
async function invia(subs: Iscrizione[], messaggio: Messaggio) {
  // versione di prova (NOTIFICHE_SPENTE=1): non manda niente ai telefoni veri
  if (process.env.NOTIFICHE_SPENTE === '1') {
    console.log(`[notifiche spente] non inviata a ${subs.length} dispositivi`)
    return { inviate: 0, totali: subs.length }
  }
  const testo = (s: Iscrizione) => (typeof messaggio === 'function' ? messaggio(creaT(isLingua(s.lingua) ? s.lingua : 'it')) : messaggio)
  const esiti = await Promise.all(
    subs.map(async (s): Promise<'inviata' | 'scaduta' | 'errore'> => {
      const payload = testo(s)
      if (s.tipo === 'ios' || s.tipo === 'android') {
        const esito = s.token ? await inviaFcm(s.token, payload).catch(() => 'errore' as const) : 'token_scaduto'
        return esito === 'token_scaduto' ? 'scaduta' : esito
      }
      try {
        await webpush.sendNotification({ endpoint: s.endpoint!, keys: s.keys! }, JSON.stringify(payload), { TTL: 60 * 60 * 24 })
        return 'inviata'
      } catch (err) {
        return [404, 410].includes((err as { statusCode?: number })?.statusCode ?? 0) ? 'scaduta' : 'errore'
      }
    }),
  )

  const scadute = subs.filter((_, i) => esiti[i] === 'scaduta')
  if (scadute.length) {
    const tx = sanity.transaction()
    for (const s of scadute) tx.delete(s._id)
    await tx.commit()
  }

  return { inviate: esiti.filter((e) => e === 'inviata').length, totali: subs.length }
}

const subFields = `{_id, tipo, endpoint, keys, token, lingua}`

// Filtro sulle preferenze del giocatore (la categoria arriva solo dal codice, mai dall'utente).
const vuole = (categoria?: CategoriaNotifica) => (categoria ? ` && coalesce(notifiche.${categoria}, true)` : '')

// Il link di una notifica porta con sé la sua lega: toccandola si apre la lega giusta (vedi lib/link-lega.ts).
const nellaLega = (messaggio: Messaggio, legaId: string): Messaggio => {
  const metti = (p: PushPayload) => ({ ...p, url: conLega(p.url, legaId) })
  return typeof messaggio === 'function' ? (t: T) => metti(messaggio(t)) : metti(messaggio)
}

// A tutti i giocatori attivi della lega che non hanno spento questo tipo di notifica.
export async function inviaATutti(legaId: string, payload: Messaggio, categoria?: CategoriaNotifica) {
  const account = await sanity.fetch<{ a?: string; t?: string }[]>(
    `*[_type == "player" && lega._ref == $legaId && attivo != false${vuole(categoria)}]{"a": clerkUserId, "t": tutore}`,
    { legaId },
  )
  await ricorda(destinatari(account), nellaLega(payload, legaId))
  const subs = await sanity.fetch<Iscrizione[]>(
    `*[_type == "pushSubscription"
      && coalesce(clerkUserId, giocatore->clerkUserId) in (*[_type == "player" && lega._ref == $legaId && attivo != false${vuole(categoria)}].clerkUserId
        + *[_type == "player" && lega._ref == $legaId && attivo != false && defined(tutore) && !defined(clerkUserId)${vuole(categoria)}].tutore)
    ]${subFields}`,
    { legaId },
  )
  return invia(subs, nellaLega(payload, legaId))
}

// Solo ad alcuni giocatori (per ID della loro scheda).
export async function inviaAGiocatori(playerIds: string[], payload: Messaggio, categoria?: CategoriaNotifica) {
  if (playerIds.length === 0) return { inviate: 0, totali: 0 }
  const [subs, schede] = await Promise.all([
    sanity.fetch<Iscrizione[]>(
      `*[_type == "pushSubscription"
        && coalesce(clerkUserId, giocatore->clerkUserId) in (*[_type == "player" && _id in $ids${vuole(categoria)}].clerkUserId
        + *[_type == "player" && _id in $ids && defined(tutore) && !defined(clerkUserId)${vuole(categoria)}].tutore)
      ]${subFields}`,
      { ids: playerIds },
    ),
    sanity.fetch<{ legaId?: string; a?: string; t?: string }[]>(`*[_type == "player" && _id in $ids${vuole(categoria)}]{"legaId": lega._ref, "a": clerkUserId, "t": tutore}`, { ids: playerIds }),
  ])
  // le schede sono sempre di una lega sola (quella della partita o del torneo): il link la porta con sé
  const leghe = [...new Set(schede.map((s) => s.legaId).filter((x): x is string => !!x))]
  const messaggio = leghe.length === 1 ? nellaLega(payload, leghe[0]) : payload
  await ricorda(destinatari(schede), messaggio)
  return invia(subs, messaggio)
}

// Ad alcuni account (per ID Clerk): es. i gestori di un centro sportivo, che non sono giocatori di una lega.
export async function inviaAUtenti(utenti: string[], payload: Messaggio) {
  if (utenti.length === 0) return { inviate: 0, totali: 0 }
  await ricorda(utenti, payload)
  const subs = await sanity.fetch<Iscrizione[]>(`*[_type == "pushSubscription" && clerkUserId in $utenti]${subFields}`, { utenti })
  return invia(subs, payload)
}
