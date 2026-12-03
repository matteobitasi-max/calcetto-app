import Link from 'next/link'
import { redirect } from 'next/navigation'
import { displayName, requirePlayer, type Membro } from '@/lib/player'
import { mieiPaganti } from '@/lib/pagamenti-famiglia'
import { getPlayers } from '@/lib/matches'
import { QUOTE_ONLINE, addebitiDi, costoServizio, euro, METODI_MANUALI, ricevuteDiAddebiti, stripeConfigurato, stripeDelCentro } from '@/lib/pagamenti-tesserati'
import { paga } from '@/app/pagamenti-tesserati-actions'
import { Card, PageTitle } from '@/components/ui'
import { SubmitButton } from '@/components/submit-button'
import { SollecitaGruppo } from '@/components/sollecita-gruppo'
import { getT } from '@/lib/lingua'

// Gruppo di un centro sportivo › Pagamenti.
// - Allenatore: chi del suo gruppo è in regola con le quote (solo lo stato, non gli importi) e il sollecito.
// - Genitore (o tesserato adulto che paga per sé): le voci dei SUOI tesserati in questo gruppo, da saldare (Paga)
//   e saldate (con la ricevuta). Nessun altro vede gli importi; il figlio con il suo account non vede i pagamenti.
export default async function PagamentiGruppoPage({ searchParams }: PageProps<'/giocatori/pagamenti'>) {
  const [me, { pagamento }] = await Promise.all([requirePlayer(), searchParams])
  if (!me.lega.centro) redirect('/giocatori')
  if (me.isAdmin && !me.ospite) return <Elenco me={me} />
  return <Famiglia me={me} esito={typeof pagamento === 'string' ? pagamento : undefined} />
}

async function Famiglia({ me, esito }: { me: Membro; esito?: string }) {
  const t = await getT()
  const miei = await mieiPaganti(me)
  if (!miei.length) redirect('/giocatori')
  const centro = me.lega.centro!
  const [addebiti, conto] = await Promise.all([addebitiDi(miei.map((x) => x.id)), stripeConfigurato() ? stripeDelCentro(centro) : null])
  const voci = addebiti.filter((a) => a.centro === centro)
  const ricevute = await ricevuteDiAddebiti(voci.filter((a) => a.stato === 'pagato').map((a) => a.id))
  const online = QUOTE_ONLINE && conto?.pronto ? conto.commissioneBps : null
  const data = (g: string) => t.data(`${g.slice(0, 10)}T12:00:00Z`, { day: 'numeric', month: 'numeric', year: 'numeric' })
  const metodo = (m: string | null) => (!m ? '' : m === 'stripe' ? t('in app') : t(METODI_MANUALI[m as keyof typeof METODI_MANUALI] ?? m))
  return (
    <div className="space-y-4">
      <PageTitle>💶 {t('Pagamenti')}</PageTitle>
      {esito === 'fatto' && (
        <p className="rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800 dark:bg-green-950/40 dark:text-green-300">
          ✅ {t('Pagamento fatto: la ricevuta arriva appena la banca conferma.')}
        </p>
      )}
      {miei.map((x) => {
        const sue = voci.filter((a) => a.tesserato === x.id)
        const daSaldare = sue.filter((a) => a.stato !== 'pagato')
        const saldate = sue.filter((a) => a.stato === 'pagato')
        return (
          <Card key={x.id} className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-bold">
                {x.nome} {x.cognome}
              </h2>
              <span
                className={`text-xs font-semibold ${daSaldare.some((a) => a.scaduto) ? 'text-red-600' : daSaldare.length ? 'text-amber-700 dark:text-amber-400' : 'text-green-700 dark:text-green-400'}`}
              >
                {daSaldare.length ? t.n(daSaldare.length, '{n} da saldare', '{n} da saldare') : `✓ ${t('in regola')}`}
              </span>
            </div>
            {sue.length === 0 && <p className="text-sm text-zinc-500">{t('Nessuna quota per ora.')}</p>}
            {daSaldare.length > 0 && (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {daSaldare.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{a.descrizione}</span>
                      <span className={`block text-xs ${a.scaduto ? 'font-semibold text-red-600' : a.stato === 'in_attesa' ? 'text-sky-700' : 'text-zinc-500'}`}>
                        {a.stato === 'in_attesa'
                          ? `⏳ ${t('In arrivo (SEPA o bonifico)')}`
                          : a.scaduto
                            ? t('Scaduto il {data}', { data: data(a.scadenza) })
                            : t('Entro il {data}', { data: data(a.scadenza) })}
                      </span>
                    </span>
                    <span className="font-bold tabular-nums">{euro(a.importo)}</span>
                    {a.stato === 'da_pagare' && online != null && (
                      <form action={paga.bind(null, a.id, '/giocatori/pagamenti')} className="text-right">
                        <SubmitButton className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white">{t('Paga')}</SubmitButton>
                        {costoServizio(a.importo, online) > 0 && (
                          <span className="mt-0.5 block text-[10px] text-zinc-500">
                            + {euro(costoServizio(a.importo, online))} {t('costo del servizio')}
                          </span>
                        )}
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {daSaldare.some((a) => a.stato === 'da_pagare') && online == null && (
              <p className="text-xs text-zinc-500">{t('Si paga al centro (contanti, POS o bonifico): il centro lo segna come pagato.')}</p>
            )}
            {saldate.length > 0 && (
              <details className="text-sm" open={daSaldare.length === 0}>
                <summary className="cursor-pointer font-semibold text-green-700 dark:text-green-400">✓ {t.n(saldate.length, '{n} saldata', '{n} saldate')}</summary>
                <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
                  {saldate.map((a) => {
                    const r = ricevute.get(a.id)
                    return (
                      <li key={a.id} className="flex items-center gap-3 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{a.descrizione}</span>
                          <span className="block text-xs text-zinc-500">
                            {a.pagatoIl ? t('pagata il {data}', { data: data(a.pagatoIl) }) : ''}
                            {a.metodo ? ` · ${metodo(a.metodo)}` : ''}
                          </span>
                        </span>
                        <span className="tabular-nums">{euro(a.importo)}</span>
                        {r && !r.annullata && (
                          <a href={`/api/ricevuta/${r.id}`} target="_blank" rel="noopener" className="text-xs font-semibold text-green-700 hover:underline dark:text-green-400">
                            🧾 {t('Ricevuta')}
                          </a>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </details>
            )}
          </Card>
        )
      })}
      <p className="text-center text-xs text-zinc-500">
        <Link href="/tesserati" className="font-semibold hover:underline">
          {t('Tutti i tesserati, certificati e iscrizioni ›')}
        </Link>
      </p>
    </div>
  )
}

async function Elenco({ me }: { me: Membro }) {
  const t = await getT()
  const giocatori = (await getPlayers(me.lega._id)).filter((p) => p.attivo !== false && p.tesserato)
  const addebiti = (await addebitiDi(giocatori.map((p) => p.tesserato!))).filter((a) => a.centro === me.lega.centro)
  const righe = giocatori
    .map((p) => {
      const suoi = addebiti.filter((a) => a.tesserato === p.tesserato)
      const scaduti = suoi.filter((a) => a.scaduto).length
      const daPagare = suoi.filter((a) => a.stato === 'da_pagare').length
      const inArrivo = suoi.filter((a) => a.stato === 'in_attesa').length
      return { p, scaduti, daPagare, inArrivo }
    })
    .sort((a, b) => b.scaduti - a.scaduti || b.daPagare - a.daPagare || displayName(a.p).localeCompare(displayName(b.p)))
  const mancano = righe.filter((r) => r.daPagare > 0).length
  return (
    <div className="space-y-4">
      <PageTitle>💶 {t('Pagamenti del gruppo')}</PageTitle>
      <Card className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">{mancano ? t.n(mancano, '{n} tesserato deve ancora pagare', '{n} tesserati devono ancora pagare') : `✅ ${t('Tutti in regola')}`}</p>
        {mancano > 0 && <SollecitaGruppo />}
      </Card>
      <ul className="space-y-1.5">
        {righe.map(({ p, scaduti, daPagare, inArrivo }) => (
          <li key={p._id} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-900">
            <span className="truncate font-semibold">{displayName(p)}</span>
            <span
              className={
                scaduti ? 'font-semibold text-red-600' : daPagare ? 'text-amber-700 dark:text-amber-400' : inArrivo ? 'text-sky-700' : 'text-green-700 dark:text-green-400'
              }
            >
              {scaduti ? t('scaduto') : daPagare ? t('da pagare') : inArrivo ? t('in arrivo') : `✓ ${t('in regola')}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
