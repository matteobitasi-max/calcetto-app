import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { getUtente } from '@/lib/player'
import { mieNotifiche, segnaTutteLette } from '@/lib/notifiche'
import { getT } from '@/lib/lingua'
import { ElencoNotifiche } from '@/components/elenco-notifiche'

// Centro notifiche: tutto quello che l'app mi ha mandato negli ultimi 90 giorni (convocazioni, solleciti,
// certificati in scadenza…), anche senza notifiche push. Si filtrano per tipo; aprendo la pagina diventano lette.
export default function NotifichePage() {
  return <Elenco />
}

async function Elenco() {
  const utente = await getUtente()
  if (!utente) redirect('/sign-in?redirect_url=/notifiche')
  const [lista, t] = await Promise.all([mieNotifiche(utente.id, 300), getT()])
  if (lista.some((n) => !n.letta)) after(() => segnaTutteLette(utente.id))
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold lg:text-2xl">{t('Notifiche')}</h1>
      <ElencoNotifiche lista={lista} />
    </div>
  )
}
