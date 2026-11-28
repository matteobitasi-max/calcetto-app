'use client'

import { useRef, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

// Sul telefono: scorrendo il dito a sinistra si va al giorno dopo, a destra al giorno prima.
export function ScorriGiorni({ prima, dopo, children }: { prima: string; dopo: string; children: ReactNode }) {
  const router = useRouter()
  const inizio = useRef<{ x: number; y: number } | null>(null)
  return (
    <div
      onTouchStart={(e) => {
        const t = e.touches[0]
        inizio.current = { x: t.clientX, y: t.clientY }
      }}
      onTouchEnd={(e) => {
        const s = inizio.current
        inizio.current = null
        if (!s) return
        const t = e.changedTouches[0]
        const dx = t.clientX - s.x
        const dy = t.clientY - s.y
        // solo un gesto chiaramente orizzontale (non lo scorrimento della pagina)
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) router.push(dx < 0 ? dopo : prima)
      }}
    >
      {children}
    </div>
  )
}
