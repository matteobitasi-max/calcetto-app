import 'server-only'
import { sql } from './db/supabase'
import { sanity } from './sanity'
import { creaT, isLingua } from './i18n'
import type { Messaggio, PushPayload } from './push'

// Centro notifiche: ogni notifica mandata dall'app (lib/push.ts) resta salvata per chi la riceve, anche se non
// ha le notifiche push attive (es. un genitore che non le ha consentite). La 🔔 in alto mostra le non lette.

export type Notifica = { id: string; titolo: string; testo: string; url: string; il: string; letta: boolean }

const GIORNI = 90

// Salva la notifica per questi account (nella loro lingua, se si sa da un loro dispositivo).
export async function registraNotifica(account: string[], messaggio: Messaggio) {
  const unici = [...new Set(account.filter(Boolean))]
  if (!unici.length) return
  const lingue =
    typeof messaggio === 'function'
      ? new Map(
          (await sanity.fetch<{ a: string; l?: string }[]>(`*[_type == "pushSubscription" && clerkUserId in $a]{"a": clerkUserId, "l": lingua}`, { a: unici })).map((x) => [x.a, x.l]),
        )
      : new Map<string, string | undefined>()
  const righe = unici.map((a) => {
    const l = lingue.get(a)
    const p: PushPayload = typeof messaggio === 'function' ? messaggio(creaT(isLingua(l) ? l : 'it')) : messaggio
    return { account: a, titolo: p.title.slice(0, 200), testo: p.body.slice(0, 1000), url: p.url.slice(0, 500), tag: p.tag ?? null }
  })
  await sql()`insert into notifiche ${sql()(righe, 'account', 'titolo', 'testo', 'url', 'tag')}`
  // ogni tanto si tolgono le vecchie
  if (Math.random() < 0.02) await sql()`delete from notifiche where il < now() - make_interval(days => ${GIORNI})`
}

export async function nonLette(account: string) {
  const [r] = await sql()<{ n: number }[]>`select count(*)::int as n from notifiche where account = ${account} and letta is null and il > now() - make_interval(days => ${GIORNI})`
  return r?.n ?? 0
}

export async function mieNotifiche(account: string, quante = 60): Promise<Notifica[]> {
  const righe = await sql()<{ id: string; titolo: string; testo: string; url: string; il: Date; letta: Date | null }[]>`
    select id::text, titolo, testo, url, il, letta from notifiche where account = ${account} order by il desc limit ${quante}`
  return righe.map((r) => ({ id: r.id, titolo: r.titolo, testo: r.testo, url: r.url, il: new Date(r.il).toISOString(), letta: !!r.letta }))
}

export async function segnaTutteLette(account: string) {
  await sql()`update notifiche set letta = now() where account = ${account} and letta is null`
}
