import Link from 'next/link'
import { getUtente } from '@/lib/player'
import { nonLette } from '@/lib/notifiche'

// La campanella (disegnata a linee, del colore del testo) in alto: apre il centro notifiche, con il numero di quelle non lette.
export async function Campanella({ className = '' }: { className?: string }) {
  const utente = await getUtente()
  if (!utente) return null
  const n = await nonLette(utente.id).catch(() => 0)
  return (
    <Link href="/notifiche" aria-label={n ? `Notifiche: ${n} da leggere` : 'Notifiche'} className={`relative shrink-0 rounded-full p-1.5 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800 ${className}`}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {n > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tabular-nums">{n > 99 ? '99+' : n}</span>
      )}
    </Link>
  )
}
