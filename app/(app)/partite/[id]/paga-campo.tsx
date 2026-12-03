import { pagaCampo } from '@/app/campo-actions'
import { SubmitButton } from '@/components/submit-button'
import { campoPagabile, quotaCampo } from '@/lib/campo-online'
import { costoServizio } from '@/lib/pagamenti-tesserati'
import { presenti, type Match } from '@/lib/matches'
import type { Membro } from '@/lib/player'
import { getT } from '@/lib/lingua'

// Il campo di un centro convenzionato pagato dall'app, ognuno la sua quota (come su Playtomic): quanto è già stato
// pagato, il pulsante per pagare la mia quota e, per chi organizza, quello per pagare il resto.
export async function PagaCampo({ match, me, esito }: { match: Match; me: Membro; esito?: { stato?: string; perche?: string } }) {
  const p = match.prenotazione
  if (!p || p.prezzo == null || match.stato === 'annullata') return null
  const conto = await campoPagabile(match)
  if (!conto) return null
  const t = await getT()
  const euro = (n: number) => t.numero(n, { style: 'currency', currency: 'EUR' })
  const incassato = (p.incassi ?? []).reduce((s, x) => s + x.importo, 0)
  const manca = p.pagata ? 0 : Math.max(0, Math.round((p.prezzo - incassato) * 100) / 100)
  const daApp = (p.incassi ?? []).filter((x) => x.metodo === 'app')
  const hoPagato = daApp.some((x) => x.giocatore === me._id)
  const inLista = presenti(match).some((c) => c.giocatore._id === me._id)
  const quota = Math.min(quotaCampo(match, p.prezzo), manca)
  const servizio = (importo: number) => costoServizio(Math.round(importo * 100), conto.commissioneBps) / 100
  return (
    <div className="space-y-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm dark:border-green-900 dark:bg-green-950/30">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold">💳 {t('Campo pagabile dall’app')}</p>
        <p className="text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
          {manca === 0 ? `✅ ${t('Pagato')}` : t('{pagati} di {totale} pagati', { pagati: euro(incassato), totale: euro(p.prezzo) })}
        </p>
      </div>
      {manca > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-green-100 dark:bg-green-900/40">
          <div className="h-full bg-green-600" style={{ width: `${Math.min(100, (incassato / p.prezzo) * 100)}%` }} />
        </div>
      )}
      {esito?.stato === 'pagato' && <p className="font-semibold text-green-700 dark:text-green-400">✅ {t('Pagamento fatto: tra qualche secondo lo vedi qui.')}</p>}
      {esito?.stato === 'errore' && <p className="font-semibold text-red-600">{t(esito.perche ?? 'Pagamento non riuscito: riprova.')}</p>}
      {hoPagato && <p className="text-green-700 dark:text-green-400">✓ {t('La tua quota è pagata.')}</p>}
      {manca > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {inLista && !hoPagato && quota > 0 && (
            <form action={pagaCampo.bind(null, match._id, false)}>
              <SubmitButton className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-bold text-white">
                {t('Paga la tua quota · {euro}', { euro: euro(quota) })}
              </SubmitButton>
              {servizio(quota) > 0 && <span className="ml-2 text-[11px] text-zinc-500">+ {euro(servizio(quota))} {t('costo del servizio')}</span>}
            </form>
          )}
          {me.isAdmin && (
            <form action={pagaCampo.bind(null, match._id, true)}>
              <SubmitButton className="rounded-lg border border-green-600 px-3 py-1.5 text-sm font-semibold text-green-700 dark:text-green-400" confirm={t('Paghi tu tutto quello che manca ({euro})?', { euro: euro(manca) })}>
                {t('Paga il resto · {euro}', { euro: euro(manca) })}
              </SubmitButton>
            </form>
          )}
        </div>
      )}
      {manca > 0 && !inLista && !me.isAdmin && <p className="text-xs text-zinc-500">{t('Quando sei in lista puoi pagare la tua quota da qui.')}</p>}
    </div>
  )
}
