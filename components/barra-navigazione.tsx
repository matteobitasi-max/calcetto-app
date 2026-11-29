'use client'

import { useEffect, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

// Toccando un link la pagina attuale resta (niente schermo vuoto con "Caricamento…") finché la nuova è
// pronta: intanto in cima scorre una sottile barra verde, come nelle app. Compare solo se il caricamento
// dura più di un attimo e sparisce da sola quando la nuova pagina è arrivata.
export function BarraNavigazione() {
  const pathname = usePathname()
  const ricerca = useSearchParams().toString()
  const qui = `${pathname}?${ricerca}`
  // la pagina da cui è partito il caricamento: la barra si vede finché siamo ancora lì
  const [da, setDa] = useState<string | null>(null)

  useEffect(() => {
    let scadenza: ReturnType<typeof setTimeout> | undefined
    const tocco = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      const url = new URL(a.href, location.href)
      if (url.origin !== location.origin) return
      const ora = `${location.pathname}?${new URLSearchParams(location.search).toString()}`
      const dopo = `${url.pathname}?${url.searchParams.toString()}`
      if (dopo === ora) return
      setDa(ora)
      clearTimeout(scadenza)
      scadenza = setTimeout(() => setDa(null), 8_000)
    }
    document.addEventListener('click', tocco, true)
    return () => {
      document.removeEventListener('click', tocco, true)
      clearTimeout(scadenza)
    }
  }, [])

  if (da !== qui) return null
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 z-[60] h-[3px]" style={{ top: 'var(--safe-area-inset-top, env(safe-area-inset-top))' }}>
      <div className="barra-navigazione h-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.7)]" />
    </div>
  )
}
