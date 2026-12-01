import Link from 'next/link'
import { getUtente } from '@/lib/player'
import { nonLette } from '@/lib/notifiche'

// La 🔔 in alto: apre il centro notifiche, con il numero di quelle non lette.
export async function Campanella({ className = '' }: { className?: string }) {
  const utente = await getUtente()
  if (!utente) return null
  const n = await nonLette(utente.id).catch(() => 0)
  return (
    <Link href="/notifiche" aria-label={n ? `Notifiche: ${n} da leggere` : 'Notifiche'} className={`relative shrink-0 rounded-full p-1.5 text-xl leading-none hover:bg-zinc-100 dark:hover:bg-zinc-800 ${className}`}>
      🔔
      {n > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tabular-nums">{n > 99 ? '99+' : n}</span>
      )}
    </Link>
  )
}
