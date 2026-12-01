import Link from 'next/link'
import { scegliModo } from '@/app/centro-actions'

// Sul telefono, "Altro" nel menu in basso: le sezioni che non stanno nella barra.
export default function AltroPage() {
  const voce = 'flex items-center justify-between rounded-2xl border border-stone-200 bg-white px-4 py-4 text-base font-semibold dark:border-zinc-800 dark:bg-zinc-900'
  return (
    <div className="mx-auto max-w-md space-y-2">
      <h1 className="pb-1 text-xl font-extrabold">Altro</h1>
      <Link href="/centro/tesserati" className={voce}>
        🎽 Tesserati <span className="text-stone-400">›</span>
      </Link>
      <Link href="/centro/quote" className={voce}>
        💶 Quote dei tesserati <span className="text-stone-400">›</span>
      </Link>
      <Link href="/centro/clienti" className={voce}>
        👥 Clienti <span className="text-stone-400">›</span>
      </Link>
      <Link href="/centro/statistiche" className={voce}>
        📊 Statistiche <span className="text-stone-400">›</span>
      </Link>
      <Link href="/centro/impostazioni" className={voce}>
        ⚙️ Impostazioni <span className="text-stone-400">›</span>
      </Link>
      <Link href="/centro?vista=settimana" className={voce}>
        🗓️ Settimana <span className="text-stone-400">›</span>
      </Link>
      <form action={scegliModo.bind(null, 'giocatore')}>
        <button type="submit" className={`${voce} w-full text-left`}>
          ⚽ Versione giocatore <span className="text-stone-400">›</span>
        </button>
      </form>
      <Link href="/supporto" className={voce}>
        💬 Supporto <span className="text-stone-400">›</span>
      </Link>
    </div>
  )
}
