import Link from 'next/link'
import { Suspense } from 'react'
import { requireCentro } from '@/lib/centro'
import { euro } from '@/lib/pagamenti-tesserati'
import { versamentiDelCentro, type Versamento } from '@/lib/versamenti'
import { apriPannelloStripe } from '@/app/pagamenti-tesserati-actions'

// Gestionale › Quote › Versamenti: i bonifici di Stripe sul conto del centro, ognuno aperto nelle quote che
// contiene. Serve a spuntare l'estratto conto: la cifra in grassetto è quella che arriva in banca.
export default function VersamentiPage() {
  return (
    <Suspense fallback={<p className="text-sm text-stone-500">Chiedo i versamenti a Stripe…</p>}>
      <Versamenti />
    </Suspense>
  )
}

const data = (g: string) => g.split('-').reverse().join('/')
const STATO: Record<Versamento['stato'], [string, string]> = {
  pagato: ['Accreditato', 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'],
  in_viaggio: ['In arrivo in banca', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'],
  in_attesa: ['In preparazione', 'bg-stone-100 text-stone-700 dark:bg-zinc-800 dark:text-zinc-300'],
  fallito: ['Non riuscito', 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'],
  annullato: ['Annullato', 'bg-stone-100 text-stone-500 dark:bg-zinc-800 dark:text-zinc-400'],
}

async function Versamenti() {
  const centro = await requireCentro()
  const v = await versamentiDelCentro(centro._id).catch((e) => {
    console.error('versamenti', e instanceof Error ? e.message : e)
    return undefined
  })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold">🏦 Versamenti in banca</h1>
        <p className="text-sm text-stone-500">
          <Link href="/centro/quote" className="font-semibold text-orange-700 hover:underline dark:text-orange-400">
            ‹ Quote
          </Link>
        </p>
      </div>
      <p className="max-w-3xl text-sm text-stone-600 dark:text-zinc-300">
        Stripe non accredita ogni quota da sola: raccoglie i pagamenti fatti dall’app e ogni pochi giorni fa <b>un bonifico unico</b> sul vostro conto, già
        al netto delle commissioni. Qui ogni bonifico è aperto nelle quote che contiene: la cifra in grassetto è quella che trovate sull’estratto conto
        (di solito come “STRIPE”). Contanti, POS e bonifici diretti non passano da qui.
      </p>

      {v === null ? (
        <p className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500 dark:border-zinc-800 dark:bg-zinc-900">
          Stripe non è ancora collegato: quando le famiglie pagheranno dall’app, qui vedrete i versamenti.{' '}
          <Link href="/centro/quote" className="font-semibold underline">
            Collega Stripe
          </Link>
        </p>
      ) : v === undefined ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          Non riesco a leggere i versamenti da Stripe in questo momento. Riprova tra poco o aprite il pannello di Stripe.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs font-medium text-stone-500">Incassato, non ancora versato</p>
              <p className="text-lg font-extrabold tabular-nums">{euro(v.daVersare)}</p>
            </div>
            <form action={apriPannelloStripe}>
              <button type="submit" className="rounded-xl border border-stone-300 px-3 py-1.5 text-sm font-semibold dark:border-zinc-700">
                Apri Stripe ↗
              </button>
            </form>
          </div>

          {v.versamenti.length === 0 ? (
            <p className="text-sm text-stone-500">Ancora nessun versamento: il primo arriva qualche giorno dopo il primo pagamento dall’app.</p>
          ) : (
            <ul className="space-y-2">
              {v.versamenti.map((p) => {
                const lordo = p.righe.reduce((t, r) => t + r.lordo, 0)
                const commissioni = p.righe.reduce((t, r) => t + r.commissione, 0)
                const [testo, colore] = STATO[p.stato]
                return (
                  <li key={p.id}>
                    <details className="group rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 p-4 [&::-webkit-details-marker]:hidden">
                        <span className="font-semibold tabular-nums">{data(p.arrivo)}</span>
                        <span className="text-lg font-extrabold tabular-nums">{euro(p.importo)}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${colore}`}>{testo}</span>
                        <span className="text-sm text-stone-500">
                          {p.righe.length} {p.righe.length === 1 ? 'pagamento' : 'pagamenti'}
                        </span>
                        <span className="ml-auto text-lg leading-none text-stone-400 transition group-open:rotate-90">›</span>
                      </summary>
                      <div className="overflow-x-auto border-t border-stone-100 px-4 pb-4 dark:border-zinc-800">
                        <table className="mt-2 w-full min-w-[34rem] text-sm">
                          <thead>
                            <tr className="text-left text-xs text-stone-500">
                              <th className="py-1 pr-2 font-medium">Pagato il</th>
                              <th className="py-1 pr-2 font-medium">Tesserato</th>
                              <th className="py-1 pr-2 font-medium">Voce</th>
                              <th className="py-1 pr-2 text-right font-medium">Lordo</th>
                              <th className="py-1 pr-2 text-right font-medium">Commissione</th>
                              <th className="py-1 text-right font-medium">Netto</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                            {p.righe.map((r, i) => (
                              <tr key={r.pagamento ?? i}>
                                <td className="py-1.5 pr-2 tabular-nums">{r.il ? data(r.il.slice(0, 10)) : ''}</td>
                                <td className="py-1.5 pr-2 font-semibold">{r.nome}</td>
                                <td className="py-1.5 pr-2 text-stone-600 dark:text-zinc-300">{r.voce}</td>
                                <td className="py-1.5 pr-2 text-right tabular-nums">{euro(r.lordo)}</td>
                                <td className="py-1.5 pr-2 text-right tabular-nums text-stone-500">{r.commissione ? `−${euro(r.commissione)}` : '—'}</td>
                                <td className="py-1.5 text-right tabular-nums">{euro(r.netto)}</td>
                              </tr>
                            ))}
                            {p.altro.map((a, i) => (
                              <tr key={`a${i}`} className="text-stone-600 dark:text-zinc-300">
                                <td className="py-1.5 pr-2" />
                                <td className="py-1.5 pr-2" colSpan={4}>
                                  {a.descrizione}
                                </td>
                                <td className="py-1.5 text-right tabular-nums">{euro(a.importo)}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t-2 border-stone-200 font-bold dark:border-zinc-700">
                              <td className="pt-2 pr-2" colSpan={3}>
                                Bonifico sul conto
                              </td>
                              <td className="pt-2 pr-2 text-right tabular-nums">{euro(lordo)}</td>
                              <td className="pt-2 pr-2 text-right tabular-nums text-stone-500">{commissioni ? `−${euro(commissioni)}` : '—'}</td>
                              <td className="pt-2 text-right tabular-nums">{euro(p.importo)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </details>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
