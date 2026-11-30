'use client'

import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { useState, useTransition } from 'react'
import { collegaGoogleCalendar } from '@/app/centro-actions'

// "Collega Google Calendar": il permesso si dà sulla pagina di Google, nel browser (nell'app si apre il
// browser di sistema: Google non permette l'accesso dentro l'app).
export function CollegaGoogleCalendar({ etichetta = 'Collega Google Calendar' }: { etichetta?: string }) {
  const [inCorso, avvia] = useTransition()
  const [errore, setErrore] = useState<string | null>(null)
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={inCorso}
        onClick={() =>
          avvia(async () => {
            setErrore(null)
            const app = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Browser')
            const r = await collegaGoogleCalendar(app)
            if (!r.url) return setErrore(r.error ?? 'Riprova tra poco.')
            if (app) await Browser.open({ url: r.url, presentationStyle: 'fullscreen' })
            else window.location.assign(r.url)
          })
        }
        className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 hover:border-stone-400 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
          <rect x="3" y="4" width="18" height="17" rx="3" fill="#fff" stroke="#4285F4" strokeWidth="2" />
          <rect x="3" y="4" width="18" height="5" rx="2" fill="#4285F4" />
          <text x="12" y="18.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="#4285F4" fontFamily="system-ui">31</text>
        </svg>
        {inCorso ? 'Apro Google…' : etichetta}
      </button>
      {errore && <p className="text-xs font-semibold text-red-700 dark:text-red-400">{errore}</p>}
    </div>
  )
}
