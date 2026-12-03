import Link from 'next/link'
import { Suspense } from 'react'
import { requireCentro } from '@/lib/centro'
import { gruppiDelCentro, tesseratiDelCentro, appartenenze } from '@/lib/tesserati'
import { addebitiDelCentro, aggiornaStatoStripe, euro, quoteDelCentro, ricevuteDel, stripeConfigurato } from '@/lib/pagamenti-tesserati'
import { apriPannelloStripe, collegaStripe } from '@/app/pagamenti-tesserati-actions'
import { ElencoAddebiti, FormQuota, FormRichiesta, RigaQuota } from '@/components/quote-centro'
import { incassiPerMese } from '@/lib/versamenti'

// Gestionale › Quote: i pagamenti dei tesserati. In alto il collegamento a Stripe (i soldi vanno al centro),
// poi le quote (di un gruppo o di tutti, una volta o ogni mese), le richieste di pagamento, chi deve ancora
// pagare (segna pagato a mano, sollecita) e le ricevute dell'anno.
export default function QuotePage({ searchParams }: PageProps<'/centro/quote'>) {
  return (
    <Suspense fallback={<p className="text-sm text-stone-500">Carico le quote…</p>}>
      <Quote searchParams={searchParams} />
    </Suspense>
  )
}

async function Quote({ searchParams }: { searchParams: PageProps<'/centro/quote'>['searchParams'] }) {
  const [centro, { stripe: esitoStripe }] = await Promise.all([requireCentro(), searchParams])
  const anno = new Date().getFullYear()
  const [tesserati, gruppi, dove, quote, addebiti, ricevute, conto, incassi] = await Promise.all([
    tesseratiDelCentro(centro._id),
    gruppiDelCentro(centro._id),
    appartenenze(centro._id),
    quoteDelCentro(centro._id),
    addebitiDelCentro(centro._id),
    ricevuteDel(centro._id, anno),
    stripeConfigurato() ? aggiornaStatoStripe(centro._id).catch(() => null) : Promise.resolve(null),
    incassiPerMese(centro._id, 12),
  ])
  // incassi per mese e metodo (gli ultimi mesi con incassi)
  const mesi = [...new Set(incassi.map((i) => i.mese))].slice(0, 6)
  const METODI_COLONNE = [
    ['stripe', 'App'],
    ['contanti', 'Contanti'],
    ['pos', 'POS'],
    ['bonifico', 'Bonifico'],
  ] as const
  const cella = (mese: string, metodo: string) => incassi.find((i) => i.mese === mese && i.metodo === metodo)
  const nomeMese = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
  const nomeGruppo = new Map(gruppi.map((g) => [g._id, g.nome]))
  const nome = new Map(tesserati.map((t) => [t.id, `${t.nome} ${t.cognome}`]))
  const daIncassare = addebiti.filter((a) => a.stato === 'da_pagare').reduce((s, a) => s + a.importo, 0)
  const incassato = addebiti.filter((a) => a.stato === 'pagato').reduce((s, a) => s + a.importo, 0)
  const scaduti = addebiti.filter((a) => a.scaduto).length

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold">💶 Quote dei tesserati</h1>
          <p className="text-sm text-stone-500">
            <Link href="/centro/tesserati" className="font-semibold text-orange-700 hover:underline dark:text-orange-400">
              ‹ Tesserati
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/centro/quote/versamenti"
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold dark:border-zinc-700 dark:bg-zinc-900"
            title="I bonifici di Stripe sul vostro conto, con le quote che contengono"
          >
            🏦 Versamenti in banca
          </Link>
        <a
          href="/api/export-quote"
          download
          className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold dark:border-zinc-700 dark:bg-zinc-900"
          title="Scarica in Excel chi ha saldato e chi no, con il riepilogo per quota"
        >
          ⬇ Scarica Excel
        </a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Da incassare', euro(daIncassare)],
          ['Incassato', euro(incassato)],
          ['Scaduti', String(scaduti)],
          [`Ricevute ${anno}`, String(ricevute.length)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs font-medium text-stone-500">{l}</p>
            <p className="text-lg font-extrabold tabular-nums">{v}</p>
          </div>
        ))}
      </div>

      {mesi.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-bold">📊 Incassi per mese</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-stone-500">
                  <th className="py-1 pr-2 font-medium">Mese</th>
                  {METODI_COLONNE.map(([, n]) => (
                    <th key={n} className="py-1 pr-2 text-right font-medium">
                      {n}
                    </th>
                  ))}
                  <th className="py-1 text-right font-medium">Totale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {mesi.map((m) => {
                  const tot = incassi.filter((i) => i.mese === m)
                  return (
                    <tr key={m}>
                      <td className="py-1.5 pr-2 font-semibold capitalize">{nomeMese(m)}</td>
                      {METODI_COLONNE.map(([k]) => {
                        const c = cella(m, k)
                        return (
                          <td key={k} className="py-1.5 pr-2 text-right tabular-nums">
                            {c ? euro(c.lordo) : <span className="text-stone-300 dark:text-zinc-600">—</span>}
                            {c && c.netto !== c.lordo && <span className="block text-xs text-stone-500">netto {euro(c.netto)}</span>}
                          </td>
                        )
                      })}
                      <td className="py-1.5 text-right font-bold tabular-nums">{euro(tot.reduce((t, i) => t + i.lordo, 0))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-stone-500">
            Per data di pagamento. Quelli in app arrivano sul conto con i{' '}
            <Link href="/centro/quote/versamenti" className="font-semibold underline">
              versamenti di Stripe
            </Link>
            , qualche giorno dopo.
          </p>
        </section>
      )}

      {/* Stripe */}
      <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-bold">💳 Pagamenti dall’app</h2>
        {!stripeConfigurato() ? (
          <p className="text-sm text-stone-500">I pagamenti online con Stripe stanno per arrivare. Intanto le quote si segnano a mano (contanti, POS, bonifico).</p>
        ) : conto?.pronto ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-green-700 dark:text-green-400">✅ Stripe collegato: le famiglie pagano dall’app e i soldi arrivano sul vostro conto.</span>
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
              Collega il conto del centro con Stripe: le famiglie pagano con carta, Apple Pay, Google Pay o SEPA e i soldi vanno direttamente a voi.
              {conto && ' La procedura non è ancora finita.'}
            </p>
            {esitoStripe === 'fatto' && !conto?.pronto && <p className="text-amber-700">Stripe sta ancora controllando i dati: riprova tra qualche minuto.</p>}
            {esitoStripe === 'errore' && <p className="font-semibold text-red-600">Stripe non ha accettato il collegamento: riprova tra poco. Se si ripete, scrivici dalla pagina Supporto.</p>}
            <form action={collegaStripe}>
              <button type="submit" className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white">
                {conto ? 'Completa il collegamento a Stripe' : 'Collega Stripe'}
              </button>
            </form>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-bold">📋 Quote</h2>
          {quote.filter((q) => q.attiva).length > 0 && (
            <ul className="divide-y divide-stone-100 text-sm dark:divide-zinc-800">
              {quote
                .filter((q) => q.attiva)
                .map((q) => (
                  <RigaQuota
                    key={q.id}
                    q={{ id: q.id, nome: q.nome, importo: q.importo, ricorrenza: q.ricorrenza, scadenza: q.scadenza, giorno: q.giorno, dal: q.dal, al: q.al }}
                    destinatari={q.gruppo ? (nomeGruppo.get(q.gruppo) ?? 'gruppo') : 'tutti i tesserati'}
                    conti={{
                      saldati: addebiti.filter((a) => a.quota === q.id && a.stato === 'pagato').length,
                      nonSaldati: addebiti.filter((a) => a.quota === q.id && a.stato !== 'pagato').length,
                    }}
                  />
                ))}
            </ul>
          )}
          <FormQuota gruppi={gruppi.map((g) => ({ id: g._id, nome: g.nome }))} />
        </section>
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-bold">✉️ Richiesta di pagamento</h2>
          <p className="text-xs text-stone-500">Una cifra fuori dalle quote (es. torneo, divisa), a un gruppo, a tutti o a un tesserato.</p>
          <FormRichiesta gruppi={gruppi.map((g) => ({ id: g._id, nome: g.nome }))} tesserati={tesserati.map((t) => ({ id: t.id, nome: `${t.cognome} ${t.nome}` }))} />
        </section>
      </div>

      <ElencoAddebiti
        addebiti={addebiti.map((a) => ({ ...a, nome: nome.get(a.tesserato) ?? '—', gruppi: (dove.get(a.tesserato) ?? []).map((g) => nomeGruppo.get(g) ?? '') }))}
        gruppi={gruppi.map((g) => ({ id: g._id, nome: g.nome }))}
      />

      {ricevute.length > 0 && (
        <details className="rounded-2xl border border-stone-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          <summary className="cursor-pointer font-bold">🧾 Ricevute {anno}</summary>
          <ul className="mt-2 divide-y divide-stone-100 dark:divide-zinc-800">
            {ricevute.map((r) => (
              <li key={r.numero} className={`flex gap-3 py-1.5 ${r.annullata_il ? 'text-stone-400 line-through' : ''}`}>
                <span className="w-12 font-mono text-stone-500">n. {r.numero}</span>
                <span className="min-w-0 flex-1 truncate">
                  {r.causale}
                  {r.annullata_il && <span className="ml-1 text-xs font-semibold no-underline">(annullata)</span>}
                </span>
                <span className="tabular-nums">{euro(r.importo)}</span>
                <span className="w-20 text-right text-xs text-stone-500">{new Date(r.il).toLocaleDateString('it-IT')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
