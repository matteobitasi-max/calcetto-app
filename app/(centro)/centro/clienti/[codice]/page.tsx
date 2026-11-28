import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { NOME_METODO, chiaveDaCodice, clientiDa, prenotazioniCentroTutte, requireCentro } from '@/lib/centro'
import { numeroWhatsApp } from '@/components/agenda-centro'
import { Loading } from '@/components/ui'

// La scheda di un cliente: contatti, numeri (prenotazioni, spesa, da incassare, annullate) e lo storico.
export default function ClientePage({ params }: { params: Promise<{ codice: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Scheda params={params} />
    </Suspense>
  )
}

const euro = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
const quando = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(iso))

async function Scheda({ params }: { params: Promise<{ codice: string }> }) {
  const [{ codice }, centro] = await Promise.all([params, requireCentro()])
  const chiave = chiaveDaCodice(codice)
  const adesso = new Date().getTime()
  const c = clientiDa(await prenotazioniCentroTutte(centro._id), adesso).find((x) => x.chiave === chiave)
  if (!c) notFound()
  const campo = new Map(centro.campi.map((x) => [x._key, x.nome]))
  const wa = numeroWhatsApp(c.telefono)
  const media = c.prenotazioni ? (c.spesa + c.daIncassare) / c.prenotazioni : 0
  const prenota = new URLSearchParams({ cliente: c.nome, ...(c.telefono && { telefono: c.telefono }), ...(c.email && { email: c.email }) })

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/centro/clienti" className="text-sm font-medium text-stone-500 hover:underline">
        ‹ Clienti
      </Link>
      <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h1 className="text-xl font-extrabold">{c.nome}</h1>
          <p className="text-sm text-stone-500">
            Cliente dal {new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'Europe/Rome' }).format(new Date(c.prima))}
            {c.lega && ` · lega ${c.lega} su The Cap`}
            {c.coperto && ' · 🏠 preferisce il coperto'}
          </p>
          <p className="mt-1 text-sm">
            {c.telefono && <a href={`tel:${c.telefono}`} className="mr-3 font-medium text-orange-700 hover:underline">📞 {c.telefono}</a>}
            {c.email && <a href={`mailto:${c.email}`} className="font-medium text-orange-700 hover:underline">✉️ {c.email}</a>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/centro/prenota?${prenota}`} className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white hover:bg-orange-600">
            📅 Prenota per {c.nome.split(' ')[0]}
          </Link>
          {wa && (
            <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-green-50 px-4 py-2 text-sm font-bold text-green-800 dark:bg-green-950 dark:text-green-200">
              💬 WhatsApp
            </a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Prenotazioni', String(c.prenotazioni), c.future ? `+${c.future} in programma` : ''],
          ['Pagato', euro(c.spesa), media ? `media ${euro(media)}` : ''],
          ['Da incassare', euro(c.daIncassare), ''],
          ['Annullate', String(c.annullate), c.dallApp ? `📱 ${c.dallApp} dall’app` : ''],
        ].map(([l, v, sotto]) => (
          <div key={l} className="rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs font-medium text-stone-500">{l}</p>
            <p className={`text-lg font-extrabold tabular-nums ${l === 'Da incassare' && c.daIncassare > 0 ? 'text-amber-600' : ''}`}>{v}</p>
            {sotto && <p className="text-[11px] text-stone-500">{sotto}</p>}
          </div>
        ))}
      </div>

      <section className="space-y-2">
        <h2 className="font-bold">Storico</h2>
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {c.righe.map((p) => {
            const annullata = p.stato === 'annullata' || p.stato === 'rifiutata'
            return (
              <li key={p._id}>
                <Link href={`/centro/prenotazione/${p._id}`} className={`flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-stone-50 dark:hover:bg-zinc-800 ${annullata ? 'opacity-50' : ''}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block capitalize">{quando(p.inizio)}</span>
                    <span className="block text-xs text-stone-500">
                      {campo.get(p.campo) ?? 'Campo'}
                      {p.matchId && ' · 📱 app'}
                      {p.serie && ' · 🔁'}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-bold tabular-nums">{euro(p.prezzo ?? 0)}</span>
                    <span className={`block text-xs ${annullata ? 'text-red-600' : p.pagato ? 'text-green-700 dark:text-green-400' : Date.parse(p.inizio) > adesso ? 'text-stone-500' : 'text-amber-600'}`}>
                      {annullata ? (p.stato === 'rifiutata' ? 'rifiutata' : 'annullata') : p.pagato ? NOME_METODO[p.pagato.metodo] : Date.parse(p.inizio) > adesso ? (p.stato === 'richiesta' ? 'da confermare' : 'in programma') : 'da incassare'}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
