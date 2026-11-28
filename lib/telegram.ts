import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

// Notifiche su Telegram per i centri sportivi: un bot di The Cap (TELEGRAM_BOT_TOKEN, creato con @BotFather).
// Il centro tocca "Collega Telegram" nel gestionale: si apre il bot con un codice firmato (t.me/bot?start=…),
// il bot riceve /start <codice> (webhook /api/telegram) e da lì in poi quella chat riceve prenotazioni,
// richieste e annullamenti. /stop scollega. Senza token, Telegram è semplicemente spento.

const token = () => process.env.TELEGRAM_BOT_TOKEN
export const telegramAttivo = () => !!token()

// Il segreto che Telegram rimanda a ogni chiamata del webhook (derivato dal token: niente da configurare).
export const segretoWebhook = () => createHmac('sha256', `telegram:${token()}`).update('webhook').digest('base64url').slice(0, 48)

// Codice per collegare una chat a un centro (max 64 caratteri, solo lettere, numeri, _ e -).
const firma = (centroId: string) => createHmac('sha256', `telegram:${process.env.CLERK_SECRET_KEY}`).update(centroId).digest('base64url').slice(0, 16)
export const codiceCollegamento = (centroId: string) => `${centroId}_${firma(centroId)}`.replace(/[^\w-]/g, '')
export function centroDelCodice(codice: string) {
  const i = codice.lastIndexOf('_')
  if (i < 1) return null
  const id = codice.slice(0, i)
  const attesa = Buffer.from(firma(id).replace(/[^\w-]/g, ''))
  const data = Buffer.from(codice.slice(i + 1))
  return attesa.length === data.length && timingSafeEqual(attesa, data) ? id : null
}

async function chiama<T = unknown>(metodo: string, corpo: Record<string, unknown>) {
  const t = token()
  if (!t) return null
  const r = await fetch(`https://api.telegram.org/bot${t}/${metodo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null)
  if (!r) return null
  const d = (await r.json().catch(() => null)) as { ok: boolean; result?: T; description?: string } | null
  return d
}

// Il nome del bot (per il link t.me/…): da TELEGRAM_BOT_USERNAME o chiesto a Telegram.
let nomeBot: string | null = null
export async function usernameBot() {
  if (process.env.TELEGRAM_BOT_USERNAME) return process.env.TELEGRAM_BOT_USERNAME.replace(/^@/, '')
  if (nomeBot) return nomeBot
  const d = await chiama<{ username: string }>('getMe', {})
  nomeBot = d?.result?.username ?? null
  return nomeBot
}

const escape = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

export async function inviaTelegram(chatId: string | number, titolo: string, testo: string, link?: string) {
  const html = `<b>${escape(titolo)}</b>${testo ? `\n${escape(testo)}` : ''}${link ? `\n<a href="${escape(link)}">Apri nel gestionale</a>` : ''}`
  return chiama('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true })
}

export async function impostaWebhook(url: string) {
  return chiama('setWebhook', { url, secret_token: segretoWebhook(), allowed_updates: ['message'], drop_pending_updates: true })
}
