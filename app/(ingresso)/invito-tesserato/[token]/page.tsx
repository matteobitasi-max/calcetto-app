import Link from 'next/link'
import { VaiA } from '@/components/vai-a'
import { getUtente } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { eta, tesserato } from '@/lib/tesserati'
import { leggiInvito } from '@/lib/inviti-tesserati'
import { Card, buttonClass } from '@/components/ui'
import { AccettaInvito } from '@/components/accetta-invito'
import { getT } from '@/lib/lingua'

// L'invito personale di un tesserato: dalla famiglia (import del centro) o dal figlio (account collegato dal genitore).
export default function InvitoTesseratoPage({ params }: PageProps<'/invito-tesserato/[token]'>) {
  return <Invito params={params} />
}

async function Invito({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const percorso = `/invito-tesserato/${encodeURIComponent(token)}`
  const [utente, tr] = await Promise.all([getUtente(), getT()])
  if (utente?.daCompletare) return <VaiA href={`/completa-profilo?dopo=${percorso}`} />
  const invito = await leggiInvito(token)
  const t = invito ? await tesserato(invito.tesserato) : null
  if (!invito || !t || invito.accettato) {
    return (
      <Card className="space-y-2 text-center">
        <h1 className="text-lg font-semibold">{tr('Invito non valido')}</h1>
        <p className="text-sm text-zinc-500">{invito?.accettato ? tr('Questo invito è già stato usato.') : tr('Il link è sbagliato o non vale più: chiedine uno nuovo.')}</p>
        <Link href="/tesserati" className="text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
          {tr('I miei tesserati')} ›
        </Link>
      </Card>
    )
  }
  const centro = await sanity.fetch<string | null>(`*[_type == "centro" && _id == $c][0].nome`, { c: t.centro })
  const anni = eta(t.dataNascita)
  return (
    <Card className="space-y-4">
      <div className="text-center">
        <p className="text-4xl">🎽</p>
        <p className="text-sm text-zinc-500">{centro ?? tr('Centro sportivo')}</p>
        <h1 className="text-2xl font-bold">
          {t.nome} {t.cognome}
        </h1>
        {anni != null && <p className="text-xs text-zinc-500">{tr('{n} anni', { n: anni })}</p>}
      </div>
      {!utente ? (
        <div className="space-y-2 text-center">
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {invito.tipo === 'figlio' ? tr('Accedi con il tuo account (o crealo) per collegarlo.') : tr('Accedi o crea il tuo account per collegarti.')}
          </p>
          <Link href={`/sign-up?redirect_url=${encodeURIComponent(percorso)}`} className={`${buttonClass('primary')} w-full`}>
            {tr('Crea l’account')}
          </Link>
          <Link href={`/sign-in?redirect_url=${encodeURIComponent(percorso)}`} className="block text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
            {tr('Ho già un account: accedi')}
          </Link>
        </div>
      ) : (
        <AccettaInvito token={token} tipo={invito.tipo} nome={t.nome} minore={anni == null || anni < 18} />
      )}
    </Card>
  )
}
