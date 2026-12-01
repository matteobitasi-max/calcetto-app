import Link from 'next/link'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { getUtente } from '@/lib/player'
import { mieNotifiche, segnaTutteLette } from '@/lib/notifiche'
import { getT } from '@/lib/lingua'
import { Card } from '@/components/ui'

// Centro notifiche: tutto quello che l'app mi ha mandato negli ultimi 90 giorni (convocazioni, solleciti,
// certificati in scadenza…), anche senza notifiche push. Aprendo la pagina diventano lette.
export default function NotifichePage() {
  return <Elenco />
}

async function Elenco() {
  const utente = await getUtente()
  if (!utente) redirect('/sign-in?redirect_url=/notifiche')
  const [lista, t] = await Promise.all([mieNotifiche(utente.id), getT()])
  if (lista.some((n) => !n.letta)) after(() => segnaTutteLette(utente.id))
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">🔔 {t('Notifiche')}</h1>
      {lista.length === 0 ? (
        <Card className="text-sm text-zinc-500">{t('Nessuna notifica per ora.')}</Card>
      ) : (
        <ul className="space-y-1.5">
          {lista.map((n) => (
            <li key={n.id}>
              <Link
                href={n.url}
                className={`block rounded-xl border px-3 py-2.5 ${n.letta ? 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900' : 'border-green-300 bg-green-50 dark:border-green-900 dark:bg-green-950/40'}`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{n.titolo}</span>
                  <span className="shrink-0 text-xs text-zinc-500">{t.data(n.il, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                </span>
                <span className="block text-sm text-zinc-600 dark:text-zinc-300">{n.testo}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
