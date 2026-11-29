'use client'

import { Capacitor } from '@capacitor/core'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'

const SOGLIA = 70 // px (già smorzati) oltre i quali, lasciando, si aggiorna
const MASSIMO = 110

// Tira giù per aggiornare: in cima alla pagina, trascinando il dito verso il basso compare il cerchio con la
// freccia; lasciando oltre la soglia la pagina si ricarica (dati nuovi dal server, senza perdere quello che si
// sta scrivendo). Nell'app (iPhone e Android) e nel sito aggiunto alla Home; nel browser lo fa già il browser.
// Non parte sopra le zone che usano il trascinamento (planning del centro, elementi trascinabili).
export function TiraPerAggiornare() {
  const router = useRouter()
  const [tiro, setTiro] = useState(0)
  const [inCorso, avvia] = useTransition()
  const [mostra, setMostra] = useState(false)
  const inizio = useRef<number | null>(null)
  const tiroRef = useRef(0)

  useEffect(() => {
    const attivo = Capacitor.isNativePlatform() || window.matchMedia('(display-mode: standalone)').matches
    if (!attivo) return

    const scorrevoleSopra = (el: Element | null) => {
      for (let x = el; x && x !== document.body; x = x.parentElement) if (x.scrollTop > 0) return true
      return false
    }
    const start = (e: TouchEvent) => {
      inizio.current = null
      if (e.touches.length !== 1 || window.scrollY > 0 || document.querySelector('dialog[open]')) return
      const el = e.target as Element | null
      if (el?.closest?.('[data-niente-aggiorna], .touch-none, input, textarea, select') || scorrevoleSopra(el)) return
      inizio.current = e.touches[0].clientY
    }
    const move = (e: TouchEvent) => {
      if (inizio.current == null) return
      const dy = e.touches[0].clientY - inizio.current
      if (dy <= 0 || window.scrollY > 0) {
        tiroRef.current = 0
        setTiro(0)
        if (dy < -10) inizio.current = null
        return
      }
      // smorzato: il cerchio scende più piano del dito
      const t = Math.min(MASSIMO, dy * 0.5)
      tiroRef.current = t
      setTiro(t)
    }
    const end = () => {
      if (inizio.current == null) return
      inizio.current = null
      const t = tiroRef.current
      tiroRef.current = 0
      setTiro(0)
      if (t < SOGLIA) return
      navigator.vibrate?.(10)
      setMostra(true)
      avvia(() => router.refresh())
      // il cerchio resta almeno un attimo, anche se i dati arrivano subito
      setTimeout(() => setMostra(false), 600)
    }
    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchmove', move, { passive: true })
    document.addEventListener('touchend', end)
    document.addEventListener('touchcancel', end)
    return () => {
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchmove', move)
      document.removeEventListener('touchend', end)
      document.removeEventListener('touchcancel', end)
    }
  }, [router])

  const aggiorna = inCorso || mostra
  if (!aggiorna && tiro < 8) return null
  const pronto = tiro >= SOGLIA
  const y = aggiorna ? SOGLIA * 0.75 : tiro * 0.75
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center"
      style={{ top: 'var(--safe-area-inset-top, env(safe-area-inset-top))', transform: `translateY(${y}px)`, transition: tiro ? 'none' : 'transform 150ms ease-out' }}
    >
      <span
        className={`flex h-10 w-10 items-center justify-center rounded-full border bg-white shadow-md dark:bg-zinc-800 ${pronto || aggiorna ? 'border-green-500 text-green-600' : 'border-zinc-200 text-zinc-400 dark:border-zinc-700'}`}
        style={{ opacity: aggiorna ? 1 : Math.min(1, tiro / SOGLIA) }}
      >
        {aggiorna ? (
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-green-500 border-t-transparent" aria-label="Aggiorno" />
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" style={{ transform: `rotate(${pronto ? 180 : (tiro / SOGLIA) * 180}deg)` }} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        )}
      </span>
    </div>
  )
}
