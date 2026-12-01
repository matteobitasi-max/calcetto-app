'use client'

import { useRouter } from 'next/navigation'
import { useT } from '@/components/lingua'

// "‹ Indietro": torna alla pagina di prima; se la pagina è stata aperta da sola (link, notifica) va alla home.
export function TornaIndietro({ casa = '/' }: { casa?: string }) {
  const router = useRouter()
  const t = useT()
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(casa))}
      className="flex items-center gap-1 rounded-xl px-2 py-1.5 text-sm font-semibold text-green-700 hover:bg-zinc-100 dark:text-green-400 dark:hover:bg-zinc-800"
    >
      <span className="text-lg leading-none">‹</span> {t('Indietro')}
    </button>
  )
}
