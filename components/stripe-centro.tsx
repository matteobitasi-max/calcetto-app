import Link from 'next/link'
import { aggiornaStatoStripe, stripeConfigurato } from '@/lib/pagamenti-tesserati'
import { apriPannelloStripe, collegaStripe } from '@/app/pagamenti-tesserati-actions'

// Gestionale › Pagamenti: il collegamento del centro ai pagamenti dall'app (Stripe di The Cap, come Playtomic).
// I giocatori pagano dall'app la loro quota del campo; Stripe gira i soldi al centro e li versa sul suo IBAN.
// Il centro fa una volta la registrazione guidata (dati della società, legale rappresentante, IBAN).
export async function StripeCentro({ centroId, esito }: { centroId: string; esito?: string }) {
  const conto = stripeConfigurato() ? await aggiornaStatoStripe(centroId).catch(() => null) : null
  return (
    <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="font-bold">💳 Campi pagati dall’app</h2>
      {!stripeConfigurato() ? (
        <p className="text-sm text-stone-500">I pagamenti dall’app stanno per arrivare. Intanto si paga in struttura.</p>
      ) : conto?.pronto ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-green-700 dark:text-green-400">
            ✅ Attivo: i giocatori pagano la loro quota del campo dall’app e i soldi arrivano sul vostro conto.
          </span>
          <Link href="/centro/quote/versamenti" className="rounded-xl border border-stone-300 px-3 py-1.5 text-sm font-semibold dark:border-zinc-700">
            🏦 Versamenti
          </Link>
          <form action={apriPannelloStripe}>
            <button type="submit" className="rounded-xl border border-stone-300 px-3 py-1.5 text-sm font-semibold dark:border-zinc-700">
              Apri Stripe ↗
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <p className="text-stone-600 dark:text-zinc-300">
            Fate pagare il campo dall’app: ogni giocatore paga la sua quota con carta, Apple Pay o Google Pay e i soldi arrivano sul vostro IBAN ogni pochi
            giorni. Basta una registrazione guidata di pochi minuti (dati della società, legale rappresentante, IBAN), una volta sola.
            {conto && ' La registrazione non è ancora finita.'}
          </p>
          {esito === 'fatto' && !conto?.pronto && <p className="text-amber-700">Stripe sta ancora controllando i dati: riprova tra qualche minuto.</p>}
          {esito === 'errore' && <p className="font-semibold text-red-600">Stripe non ha accettato il collegamento: riprova tra poco. Se si ripete, scrivici dalla pagina Supporto.</p>}
          <form action={collegaStripe}>
            <button type="submit" className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white">
              {conto ? 'Completa la registrazione' : 'Attiva i pagamenti dall’app'}
            </button>
          </form>
        </div>
      )}
    </section>
  )
}
