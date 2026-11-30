import 'server-only'
import { after } from 'next/server'
import { archivioSupabase, dopoScrittura } from './db/supabase'

// L'archivio dei dati, privato: tutte le letture/scritture passano dal server. Sta su Supabase
// (lib/db/supabase.ts: documenti JSON su Postgres interrogati con GROQ). Il nome `sanity` è rimasto dai
// tempi in cui l'archivio era su Sanity: l'interfaccia (fetch, patch, transaction…) è la stessa.
export const sanity = archivioSupabase

// Prenotazioni cambiate: i centri collegati a Google Calendar le ricevono subito (dopo la risposta alla
// richiesta, senza farla aspettare). Fuori da una richiesta (script) partono e basta; il controllo
// programmato rimette comunque in pari.
dopoScrittura((scritti) => {
  if (!process.env.GOOGLE_OAUTH_CLIENT_ID) return
  const centri = new Set(
    scritti.filter((d) => d._type === 'prenotazione').map((d) => (d.centro as { _ref?: string } | undefined)?._ref).filter((x): x is string => !!x),
  )
  if (!centri.size) return
  const invia = async () => {
    const { inviaPrenotazioni } = await import('./google-calendar')
    for (const c of centri) await inviaPrenotazioni(c).catch(() => undefined)
  }
  try {
    after(invia)
  } catch {
    void invia()
  }
})
