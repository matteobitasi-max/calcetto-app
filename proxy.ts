import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'

// /api/google-calendar con lo "state" firmato, /api/cron si protegge con CRON_SECRET, /api/calendario con il codice firmato,
// /api/revenuecat con REVENUECAT_WEBHOOK_AUTH, /api/foto con il link firmato dal server. Gli inviti si aprono anche senza accesso (per scaricare l'app). /accesso-app gestisce da sé
// chi non ha ancora fatto l'accesso (login delle app nel browser).
const isPublicRoute = createRouteMatcher(['/api/telegram', '/api/google-calendar', '/sign-in(.*)', '/sign-up(.*)', '/accesso-app(.*)', '/invito/(.*)', '/iscrizione/(.*)', '/invito-tesserato/(.*)', '/invito-torneo/(.*)', '/invito-squadra/(.*)', '/account-eliminato', '/api/strava/callback', '/api/cron/(.*)', '/api/calendario/(.*)', '/api/revenuecat', '/api/stripe', '/api/modello-giocatori', '/api/foto/(.*)'])

const conClerk = clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) await auth.protect()
})

// L'accesso di produzione di Clerk funziona solo su thecapfc.app: chi apre ancora il vecchio indirizzo
// (le app installate prima della 1.3) trova l'invito ad aggiornare. Finché Clerk è in prova non cambia niente.
const vecchioIndirizzo = (req: NextRequest) =>
  req.nextUrl.hostname.endsWith('.vercel.app') &&
  !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_live') &&
  req.headers.get('accept')?.includes('text/html')

// I link delle notifiche portano la loro lega (?apri=<lega>, vedi lib/link-lega.ts): diventa la lega attiva
// (lo stesso cookie del menu delle leghe) e si apre la pagina senza il parametro. Una lega di cui non si fa
// parte non dà accesso a niente: getCurrentPlayer la ignora e resta sulla prima lega.
function apriLega(req: NextRequest) {
  const legaId = req.nextUrl.searchParams.get('apri')
  if (legaId === null) return null
  const pulito = req.nextUrl.clone()
  pulito.searchParams.delete('apri')
  const risposta = NextResponse.redirect(pulito)
  if (/^[\w.-]{1,100}$/.test(legaId)) {
    risposta.cookies.set('lega', legaId, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true })
    // un link di una lega (notifica, calendario) si apre nella versione giocatore, anche da chi stava usando
    // il gestionale del centro sportivo con lo stesso account (lib/modo.ts)
    risposta.cookies.set('modo', 'giocatore', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  }
  return risposta
}

export default function proxy(req: NextRequest, ev: NextFetchEvent) {
  // manutenzione (MANUTENZIONE=1 su Vercel), es. durante lo spostamento dei dati: nessuno legge o scrive
  if (process.env.MANUTENZIONE === '1') {
    return new NextResponse(PAGINA_MANUTENZIONE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '120' } })
  }
  // i link d'invito già mandati col vecchio indirizzo si aprono nel browser: lì si va sul sito nuovo
  if (vecchioIndirizzo(req) && /^\/invito/.test(req.nextUrl.pathname)) return NextResponse.redirect(`https://www.thecapfc.app${req.nextUrl.pathname}`)
  if (vecchioIndirizzo(req)) return new NextResponse(PAGINA_SPOSTATI, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
  const apri = apriLega(req)
  if (apri) return apri
  return conClerk(req, ev)
}

const PAGINA_SPOSTATI = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Cap</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#bfe3ba;color:#14532d;text-align:center}main{max-width:22rem;padding:1.5rem}img{width:96px;border-radius:22%}a{display:block;margin-top:1.5rem;padding:.8rem;border-radius:.8rem;background:#16a34a;color:#fff;font-weight:600;text-decoration:none}p{color:#3f6212}</style></head>
<body><main><img src="/icon-512.png" alt=""><h1>Aggiorna The Cap</h1><p>Abbiamo un nuovo indirizzo. Se usi l’app, aggiornala dall’App Store o da Google Play. Dal browser, continua qui:</p><p lang="en"><small>We have moved. Please update the app from the store, or continue in your browser:</small></p><a href="https://www.thecapfc.app/">www.thecapfc.app</a></main></body></html>`

const PAGINA_MANUTENZIONE = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Cap</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#bfe3ba;color:#14532d;text-align:center}main{max-width:22rem;padding:1.5rem}img{width:96px;border-radius:22%}p{color:#3f6212}button{margin-top:1rem;padding:.8rem 1.6rem;border:0;border-radius:.8rem;background:#16a34a;color:#fff;font-weight:600;font-size:1rem}</style></head>
<body><main><img src="/icon-512.png" alt=""><h1>Torniamo subito ⚽</h1><p>Stiamo aggiornando The Cap: ci vogliono pochi minuti.</p><p lang="en"><small>We’re updating The Cap: back in a few minutes.</small></p><button onclick="location.reload()">Riprova</button></main>
<script>setTimeout(function(){location.reload()},30000)</script></body></html>`

export const config = {
  // Privacy, Termini, Supporto ed Elimina account restano fuori da Clerk: gli store le controllano
  // con richieste automatiche, che non devono passare dai reindirizzamenti di accesso.
  matcher: ['/((?!_next|privacy|termini|guida|supporto|elimina-account|.*\\..*).*)', '/(api|trpc)(.*)'],
}
