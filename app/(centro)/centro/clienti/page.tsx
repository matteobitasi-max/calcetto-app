import Link from 'next/link'
import { Suspense } from 'react'
import { clientiDa, codiceCliente, prenotazioniCentroTutte, requireCentro, type Cliente } from '@/lib/centro'
import { Loading } from '@/components/ui'

// I clienti del centro, ricavati dalle prenotazioni: quante volte prenotano, quanto spendono, quanto devono
// ancora pagare, l'ultima e la prossima volta, se prenotano dall'app. Cerca e ordina.
export default function ClientiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Clienti searchParams={searchParams} />
    </Suspense>
  )
}

const euro = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
const giorno = (iso: string) => new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'Europe/Rome' }).format(new Date(iso))

const ORDINI = [
  ['fedeli', '🏆 Più fedeli'],
  ['spesa', '💶 Spesa'],
  ['recenti', '🕐 Recenti'],
  ['debiti', '⚠️ Da incassare'],
] as const

async function Clienti({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ q, ordine }, centro] = await Promise.all([searchParams, requireCentro()])
  const adesso = new Date().getTime()
  const tutti = clientiDa(await prenotazioniCentroTutte(centro._id), adesso)
  const cerca = typeof q === 'string' ? q.trim().toLowerCase() : ''
  const o = ORDINI.some(([k]) => k === ordine) ? (ordine as string) : 'fedeli'
  const filtrati = tutti.filter((c) => !cerca || [c.nome, c.telefono, c.email, c.lega].some((x) => x?.toLowerCase().includes(cerca)))
  const ordina: Record<string, (a: Cliente, b: Cliente) => number> = {
    fedeli: (a, b) => b.prenotazioni + b.future - (a.prenotazioni + a.future) || b.spesa - a.spesa,
    spesa: (a, b) => b.spesa - a.spesa,
    recenti: (a, b) => (b.prossima ?? b.ultima ?? '').localeCompare(a.prossima ?? a.ultima ?? ''),
    debiti: (a, b) => b.daIncassare - a.daIncassare,
  }
  const lista = [...filtrati].sort(ordina[o]).filter((c) => o !== 'debiti' || c.daIncassare > 0)

  // i numeri in alto
  const trenta = adesso - 30 * 86_400_000
  const attivi = tutti.filter((c) => (c.ultima && Date.parse(c.ultima) >= trenta) || c.future > 0).length
  const meseInizio = new Date(new Date(adesso).getFullYear(), new Date(adesso).getMonth(), 1).getTime()
  const nuovi = tutti.filter((c) => Date.parse(c.prima) >= meseInizio).length
  const daIncassare = tutti.reduce((s, c) => s + c.daIncassare, 0)
  const conApp = tutti.filter((c) => c.dallApp > 0).length

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold">Clienti</h1>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Clienti', String(tutti.length)],
          ['Attivi (30 giorni)', String(attivi)],
          ['Nuovi questo mese', String(nuovi)],
          ['Da incassare', euro(daIncassare)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs font-medium text-stone-500">{l}</p>
            <p className="text-lg font-extrabold tabular-nums">{v}</p>
          </div>
        ))}
      </div>
      {conApp > 0 && <p className="text-xs text-stone-500">📱 {conApp === 1 ? '1 cliente prenota' : `${conApp} clienti prenotano`} anche dall’app The Cap.</p>}

      <form action="/centro/clienti" className="flex gap-2">
        {o !== 'fedeli' && <input type="hidden" name="ordine" value={o} />}
        <input
          name="q"
          defaultValue={cerca}
          placeholder="Cerca per nome, telefono, email, lega…"
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button type="submit" className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white dark:bg-white dark:text-zinc-900">
          Cerca
        </button>
      </form>
      <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
        {ORDINI.map(([k, l]) => (
          <Link
            key={k}
            href={`/centro/clienti?ordine=${k}${cerca ? `&q=${encodeURIComponent(cerca)}` : ''}`}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${o === k ? 'bg-stone-900 text-white dark:bg-white dark:text-zinc-900' : 'bg-white text-stone-600 dark:bg-zinc-900 dark:text-zinc-300'}`}
          >
            {l}
          </Link>
        ))}
      </nav>

      {lista.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500 dark:border-zinc-700 dark:bg-zinc-900">
          {tutti.length ? 'Nessun cliente trovato.' : 'I clienti compaiono qui con le prime prenotazioni.'}
        </p>
      ) : (
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {lista.map((c, i) => (
            <li key={c.chiave}>
              <Link href={`/centro/clienti/${codiceCliente(c.chiave)}`} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50 dark:hover:bg-zinc-800">
                <span className="w-6 shrink-0 text-right text-sm font-bold text-stone-400">{o === 'fedeli' ? i + 1 : ''}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {c.nome}
                    {c.dallApp > 0 && <span title="Prenota dall’app"> 📱</span>}
                    {c.coperto && <span title="Preferisce il coperto"> 🏠</span>}
                  </span>
                  <span className="block truncate text-xs text-stone-500">
                    {c.prenotazioni} {c.prenotazioni === 1 ? 'volta' : 'volte'} · {euro(c.spesa)}
                    {c.ultima && ` · ultima ${giorno(c.ultima)}`}
                    {c.prossima && ` · prossima ${giorno(c.prossima)}`}
                    {c.annullate > 0 && ` · ${c.annullate} annullate`}
                  </span>
                </span>
                {c.daIncassare > 0 && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-200">{euro(c.daIncassare)}</span>}
                <span className="text-stone-300">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
