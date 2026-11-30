import { after } from 'next/server'
import { sanity } from '@/lib/sanity'
import { getUtente } from '@/lib/player'
import { completaCollegamento, leggiStato, sincronizzaCentro } from '@/lib/google-calendar'

// Google rimanda qui dopo "Collega Google Calendar" (anche nel browser di sistema, senza accesso a The Cap:
// centro e chi collega sono scritti nello "state" firmato, valido 20 minuti). Si salva il collegamento, si
// avvia la prima sincronizzazione e si torna nel gestionale (o nell'app).
export async function GET(request: Request) {
  const url = new URL(request.url)
  const stato = leggiStato(url.searchParams.get('state'))
  if (!stato) return pagina('Il collegamento è scaduto: riprova dal gestionale.', null)

  let errore: string | null = url.searchParams.get('error') ? 'Permesso non dato su Google.' : null
  const code = url.searchParams.get('code')
  // dal sito (non dall'app) si è nel browser con l'accesso: deve essere la stessa persona che ha avviato il collegamento
  if (!errore && !stato.app && (await getUtente().catch(() => null))?.id !== stato.u) errore = 'Collegamento avviato da un altro account.'
  if (!errore && code) {
    // chi ha collegato deve gestire ancora quel centro
    const gestisce = await sanity.fetch<number>(`count(*[_type == "centro" && _id == $c && $u in gestori])`, { c: stato.c, u: stato.u })
    errore = gestisce ? await completaCollegamento(stato.c, code).catch(() => 'Google non risponde: riprova.') : 'Non gestisci più questo centro.'
  } else if (!code) errore ??= 'Risposta di Google non valida.'
  if (!errore) after(() => sincronizzaCentro(stato.c).then(() => undefined))

  const ok = !errore
  if (!stato.app) return Response.redirect(new URL(`/centro/impostazioni?google=${ok ? 'ok' : 'no'}`, url), 303)
  return pagina(ok ? 'Google Calendar collegato ✅' : (errore ?? 'Collegamento non riuscito.'), `thecap://google-calendar?ok=${ok ? 1 : 0}`)
}

// Pagina minima nel browser di sistema: torna da sola nell'app (o con il pulsante).
function pagina(messaggio: string, app: string | null) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>The Cap · Google Calendar</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;display:flex;min-height:100vh;margin:0;align-items:center;justify-content:center;text-align:center;background:#fafafa;color:#18181b}
a{display:inline-block;margin-top:16px;padding:14px 28px;border-radius:12px;background:#16a34a;color:#fff;font-weight:600;text-decoration:none}</style></head>
<body><div><img src="/icon-512.png" width="80" height="80" style="border-radius:22%" alt=""><p style="font-size:18px">${esc(messaggio)}</p>
${app ? `<a href="${esc(app)}">Torna nell’app</a><script>location.href=${JSON.stringify(app)}</script>` : '<a href="/centro/impostazioni">Torna al gestionale</a>'}</div></body></html>`
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
}
