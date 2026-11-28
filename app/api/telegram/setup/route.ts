import { isTitolare } from '@/lib/player'
import { baseUrl } from '@/lib/url'
import { impostaWebhook, telegramAttivo, usernameBot } from '@/lib/telegram'

// Solo il titolare, una volta dopo aver messo TELEGRAM_BOT_TOKEN su Vercel: dice a Telegram dove mandare
// i messaggi del bot (il webhook) e con quale segreto.
export async function GET() {
  if (!(await isTitolare())) return new Response('Non autorizzato', { status: 401 })
  if (!telegramAttivo()) return Response.json({ ok: false, errore: 'Manca TELEGRAM_BOT_TOKEN su Vercel' })
  const r = await impostaWebhook(`${await baseUrl()}/api/telegram`)
  return Response.json({ ok: !!r?.ok, bot: await usernameBot(), risposta: r?.description ?? null })
}
