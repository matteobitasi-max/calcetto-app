import Link from 'next/link'
import { VaiA } from '@/components/vai-a'
import { getUtente } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { Card, buttonClass } from '@/components/ui'
import { IscrizioneForm } from '@/components/iscrizione-form'
import { getT } from '@/lib/lingua'

// Il link d'iscrizione di un centro sportivo (gestionale › Tesserati): un genitore accede e registra i figli
// (o sé stesso). Il centro li trova in "Da assegnare" e li mette nei gruppi.
export default function IscrizionePage({ params }: PageProps<'/iscrizione/[codice]'>) {
  return <Iscrizione params={params} />
}

async function Iscrizione({ params }: { params: Promise<{ codice: string }> }) {
  const { codice } = await params
  const percorso = `/iscrizione/${encodeURIComponent(codice)}`
  const [utente, t] = await Promise.all([getUtente(), getT()])
  if (utente?.daCompletare) return <VaiA href={`/completa-profilo?dopo=${percorso}`} />
  const centro = await sanity.fetch<{ nome: string; indirizzo?: string } | null>(`*[_type == "centro" && codiceIscrizione == $c][0]{nome, indirizzo}`, { c: codice.toUpperCase() })
  if (!centro) {
    return (
      <Card className="space-y-3 text-center">
        <h1 className="text-lg font-semibold">{t('Link non valido')}</h1>
        <p className="text-sm text-zinc-500">{t('Il link d’iscrizione è sbagliato o il centro l’ha cambiato: chiedine uno nuovo.')}</p>
      </Card>
    )
  }
  return (
    <Card className="space-y-4">
      <div className="text-center">
        <p className="text-4xl">🎽</p>
        <p className="text-sm text-zinc-500">{t('Iscrizione a')}</p>
        <h1 className="text-2xl font-bold">{centro.nome}</h1>
        {centro.indirizzo && <p className="text-xs text-zinc-500">{centro.indirizzo}</p>}
      </div>
      {!utente ? (
        <div className="space-y-2 text-center">
          <p className="text-sm text-zinc-600 dark:text-zinc-300">{t('Accedi o crea il tuo account: poi registri i tuoi figli (o te stesso) in un minuto.')}</p>
          <Link href={`/sign-up?redirect_url=${encodeURIComponent(percorso)}`} className={`${buttonClass('primary')} w-full`}>
            {t('Crea l’account')}
          </Link>
          <Link href={`/sign-in?redirect_url=${encodeURIComponent(percorso)}`} className="block text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
            {t('Ho già un account: accedi')}
          </Link>
        </div>
      ) : (
        <IscrizioneForm codice={codice.toUpperCase()} />
      )}
    </Card>
  )
}
