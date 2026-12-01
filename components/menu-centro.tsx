'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

const SEZIONI = [
  { href: '/centro', label: '📅 Calendario' },
  { href: '/centro/pagamenti', label: '💶 Pagamenti' },
  { href: '/centro/clienti', label: '👥 Clienti' },
  { href: '/centro/tesserati', label: '🎽 Tesserati' },
  { href: '/centro/statistiche', label: '📊 Statistiche' },
  { href: '/centro/impostazioni', label: '⚙️ Impostazioni' },
]

// Le sezioni del gestionale, a pillole (sul telefono scorrono di lato).
export function MenuCentro() {
  const percorso = usePathname()
  const attiva = (href: string) =>
    href === '/centro' ? percorso === '/centro' || percorso.startsWith('/centro/prenot') : href === '/centro/tesserati' ? percorso.startsWith(href) || percorso.startsWith('/centro/quote') : percorso.startsWith(href)
  return (
    <nav className="-mx-1 hidden gap-1.5 overflow-x-auto px-1 lg:flex">
      {SEZIONI.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          aria-current={attiva(s.href) ? 'page' : undefined}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
            attiva(s.href) ? 'bg-stone-900 text-white dark:bg-white dark:text-zinc-900' : 'text-stone-600 hover:bg-stone-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
          }`}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  )
}

const BASSO = [
  { href: '/centro', label: 'Oggi', icona: '📋' },
  { href: '/centro?vista=mese', label: 'Calendario', icona: '📅' },
  { href: '/centro/pagamenti', label: 'Incassi', icona: '💶' },
  { href: '/centro/altro', label: 'Altro', icona: '☰' },
]

// Sul telefono: il menu in basso, come nelle app (a portata di pollice).
export function MenuCentroBasso() {
  const percorso = usePathname()
  const vista = useSearchParams().get('vista')
  const attiva = (href: string) => {
    if (href === '/centro') return (percorso === '/centro' && (!vista || vista === 'giorno')) || percorso.startsWith('/centro/prenot')
    if (href.startsWith('/centro?')) return percorso === '/centro' && (vista === 'mese' || vista === 'settimana')
    if (href === '/centro/altro') return ['/centro/altro', '/centro/statistiche', '/centro/impostazioni', '/centro/clienti', '/centro/tesserati', '/centro/quote'].some((x) => percorso.startsWith(x))
    return percorso.startsWith(href)
  }
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-stone-200 bg-white/95 pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom))] backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95 lg:hidden">
      {BASSO.map((v) => (
        <Link
          key={v.href}
          href={v.href}
          aria-current={attiva(v.href) ? 'page' : undefined}
          className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${attiva(v.href) ? 'text-orange-600' : 'text-stone-500 dark:text-zinc-400'}`}
        >
          <span className="text-xl leading-none">{v.icona}</span>
          {v.label}
        </Link>
      ))}
    </nav>
  )
}
