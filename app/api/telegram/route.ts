import { timingSafeEqual } from 'node:crypto'
import { sanity } from '@/lib/sanity'
import { centroDelCodice, inviaTelegram, segretoWebhook, telegramAttivo } from '@/lib/telegram'

// Webhook del bot Telegram: /start <codice> collega la chat al centro, /stop la scollega.
// Telegram manda il segreto in X-Telegram-Bot-Api-Secret-Token (impostato con /api/telegram/setup).
export async function POST(request: Request) {
  if (!telegramAttivo()) return new Response('spento', { status: 404 })
  const ricevuto = request.headers.get('x-telegram-bot-api-secret-token') ?? ''
  const atteso = segretoWebhook()
  if (ricevuto.length !== atteso.length || !timingSafeEqual(Buffer.from(ricevuto), Buffer.from(atteso))) return new Response('no', { status: 401 })

  const update = (await request.json().catch(() => null)) as { message?: { text?: string; chat?: { id: number; title?: string; first_name?: string; username?: string } } } | null
  const msg = update?.message
  const chat = msg?.chat
  if (!chat || typeof msg?.text !== 'string') return Response.json({ ok: true })
  const testo = msg.text.trim()
  const nomeChat = (chat.title ?? chat.first_name ?? chat.username ?? 'Telegram').slice(0, 60)

  if (testo.startsWith('/start')) {
    const codice = testo.split(/\s+/)[1] ?? ''
    const centroId = codice ? centroDelCodice(codice) : null
    const centro = centroId ? await sanity.fetch<{ _id: string; nome: string; telegram?: { chatId: string }[] } | null>(`*[_type == "centro" && _id == $id][0]{_id, nome, telegram}`, { id: centroId }) : null
    if (!centro) {
      await inviaTelegram(chat.id, 'The Cap', 'Per ricevere qui le prenotazioni, apri il gestionale del centro › Impostazioni › Notifiche › Collega Telegram.')
      return Response.json({ ok: true })
    }
    const chatId = String(chat.id)
    const giaCollegate = centro.telegram ?? []
    if (!giaCollegate.some((c) => c.chatId === chatId)) {
      if (giaCollegate.length >= 10) {
        await inviaTelegram(chat.id, 'The Cap', 'Questo centro ha già 10 chat collegate: scollegane una dal gestionale.')
        return Response.json({ ok: true })
      }
      await sanity.patch(centro._id).set({ telegram: [...giaCollegate, { _key: chatId.replace(/\D/g, '') || 'c', chatId, nome: nomeChat }] }).commit()
    }
    await inviaTelegram(chat.id, `✅ Collegato a ${centro.nome}`, 'Qui riceverai le prenotazioni e le richieste dall’app, gli spostamenti e gli annullamenti. Per smettere scrivi /stop.')
    return Response.json({ ok: true })
  }

  if (testo.startsWith('/stop')) {
    const chatId = String(chat.id)
    const centri = await sanity.fetch<{ _id: string; telegram: { chatId: string }[] }[]>(`*[_type == "centro" && $c in telegram[].chatId]{_id, telegram}`, { c: chatId })
    for (const c of centri) await sanity.patch(c._id).set({ telegram: c.telegram.filter((x) => x.chatId !== chatId) }).commit()
    await inviaTelegram(chat.id, 'The Cap', centri.length ? 'Scollegato: qui non arriveranno più notifiche.' : 'Questa chat non era collegata a nessun centro.')
    return Response.json({ ok: true })
  }

  await inviaTelegram(chat.id, 'The Cap', 'Questo bot manda le notifiche dei centri sportivi. Per collegarlo usa il gestionale; /stop per scollegare.')
  return Response.json({ ok: true })
}
