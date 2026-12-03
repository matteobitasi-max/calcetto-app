import Link from 'next/link'
import { NOME_METODO, cassa, conIncassiTra, daIncassare, metodoAbituale, requireCentro, residuo, type Prenotazione } from '@/lib/centro'
import { IncassoRapido } from '@/components/incasso-rapido'
import { StripeCentro } from '@/components/stripe-centro'
import { romeLocalToISO } from '@/lib/dates'

// Pagamenti: in alto quello che c'è da incassare (prenotazioni già giocate e non pagate), con l'incasso a un
// tocco; sotto gli incassi del mese, divisi per metodo.
export default function PagamentiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <Pagamenti searchParams={searchParams} />
    </>
  )
}

const euro = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n)
const quando = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(iso))
const meseDi = (d: Date) => new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: 'Europe/Rome' }).format(d).slice(0, 7)
const spostaMese = (mese: string, n: number) => {
  const [y, m] = mese.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

async function Pagamenti({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ mese: m, stripe: esitoStripe }, centro] = await Promise.all([searchParams, requireCentro()])
  const mese = typeof m === 'string' && /^\d{4}-\d{2}$/.test(m) ? m : meseDi(new Date())
  const [aperti, presi] = await Promise.all([
    daIncassare(centro._id),
    conIncassiTra(centro._id, romeLocalToISO(`${mese}-01T00:00`), romeLocalToISO(`${spostaMese(mese, 1)}-01T00:00`)),
  ])
  const campo = new Map(centro.campi.map((c) => [c._key, c.nome]))
  const totaleAperti = aperti.reduce((s, p) => s + residuo(p), 0)
  const abituale = metodoAbituale(centro)
  // la cassa di oggi: quanto è entrato oggi, per metodo (per controllare i contanti nel cassetto a fine giornata)
  const oggi = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date())
  const [daOggi, aOggi] = [romeLocalToISO(`${oggi}T00:00`), romeLocalToISO(`${oggi}T23:59`)]
  const cassaOggi = cassa(await conIncassiTra(centro._id, daOggi, aOggi), daOggi, aOggi)
  // gli incassi del mese (anche parziali), per metodo
  const [daMese, aMese] = [romeLocalToISO(`${mese}-01T00:00`), romeLocalToISO(`${spostaMese(mese, 1)}-01T00:00`)]
  const perMetodo = cassa(presi, daMese, aMese).map((x) => ({ m: x.metodo, tot: x.totale }))
  const totalePresi = perMetodo.reduce((s, x) => s + x.tot, 0)
  const titoloMese = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mese}-15T12:00:00Z`))

  const riga = (p: Prenotazione, azioni: boolean) => (
    <li key={p._id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <Link href={`/centro/prenotazione/${p._id}`} className="min-w-0 flex-1 hover:underline">
        <p className="truncate font-semibold">{p.cliente}</p>
        <p className="text-xs capitalize text-stone-500">
          {quando(p.inizio)} · {campo.get(p.campo) ?? 'Campo'}
          {p.pagato && ` · ${NOME_METODO[p.pagato.metodo]}`}
        </p>
      </Link>
      <span className="text-right font-bold tabular-nums">
        {azioni ? euro(residuo(p)) : euro(p.prezzo ?? 0)}
        {azioni && p.incassi?.length ? <span className="block text-[11px] font-medium text-stone-500">su {euro(p.prezzo ?? 0)}</span> : null}
      </span>
      {azioni && (
        <span className="w-full sm:w-72">
          <IncassoRapido p={p} abituale={abituale} />
        </span>
      )}
    </li>
  )

  return (
    <div className="space-y-6">
      <StripeCentro centroId={centro._id} esito={typeof esitoStripe === 'string' ? esitoStripe : undefined} />
      <section className="space-y-2 rounded-2xl border border-green-300 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/40">
        <div className="flex items-end justify-between gap-2">
          <h2 className="text-lg font-extrabold">🧾 Cassa di oggi</h2>
          <p className="text-lg font-black tabular-nums text-green-700 dark:text-green-400">{euro(cassaOggi.reduce((s, x) => s + x.totale, 0))}</p>
        </div>
        {cassaOggi.length === 0 ? (
          <p className="text-sm text-stone-500">Ancora nessun incasso oggi.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {cassaOggi.map((x) => (
              <span key={x.metodo} className="rounded-full bg-white px-3 py-1 text-sm font-semibold shadow-sm dark:bg-zinc-900">
                {NOME_METODO[x.metodo]} · {euro(x.totale)}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-end justify-between gap-2">
          <h1 className="text-xl font-extrabold">Da incassare</h1>
          <p className="text-lg font-black tabular-nums text-amber-600">{euro(totaleAperti)}</p>
        </div>
        {aperti.length === 0 ? (
          <p className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500 dark:border-zinc-800 dark:bg-zinc-900">✅ Tutto incassato: niente in sospeso.</p>
        ) : (
          <ul className="divide-y divide-stone-100 rounded-2xl border border-amber-300 bg-white dark:divide-zinc-800 dark:border-amber-800 dark:bg-zinc-900">{aperti.map((p) => riga(p, true))}</ul>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-extrabold">Incassi</h2>
          <Link href={`/centro/pagamenti?mese=${spostaMese(mese, -1)}`} className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900" aria-label="Mese prima">
            ‹
          </Link>
          <span className="font-semibold capitalize">{titoloMese}</span>
          <Link href={`/centro/pagamenti?mese=${spostaMese(mese, 1)}`} className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900" aria-label="Mese dopo">
            ›
          </Link>
          <p className="ml-auto text-lg font-black tabular-nums text-green-700 dark:text-green-400">{euro(totalePresi)}</p>
        </div>
        {perMetodo.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {perMetodo.map((x) => (
              <span key={x.m} className="rounded-full bg-white px-3 py-1 text-sm font-semibold shadow-sm dark:bg-zinc-900">
                {NOME_METODO[x.m]} · {euro(x.tot)}
              </span>
            ))}
          </div>
        )}
        {presi.length === 0 ? (
          <p className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500 dark:border-zinc-800 dark:bg-zinc-900">Nessun incasso in questo mese.</p>
        ) : (
          <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">{presi.map((p) => riga(p, false))}</ul>
        )}
      </section>
    </div>
  )
}
