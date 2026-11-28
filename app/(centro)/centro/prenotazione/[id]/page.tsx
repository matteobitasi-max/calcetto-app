import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { NOME_METODO, campiAttivi, getPrenotazione, metodoAbituale, requireCentro } from '@/lib/centro'
import { IncassoRapido } from '@/components/incasso-rapido'
import { sanity } from '@/lib/sanity'
import { ActionForm } from '@/components/action-form'
import { annullaPrenotazione, rispondiRichiesta, salvaPrenotazione, spostaSuCampo, togliPagamento } from '@/app/centro-actions'
import { PrenotazioneForm } from '@/components/prenotazione-form'
import { SubmitButton } from '@/components/submit-button'
import { Loading, inputClass } from '@/components/ui'
import { isoToRomeLocal } from '@/lib/dates'

export default function PrenotazionePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Dettaglio params={params} />
    </Suspense>
  )
}

const euro = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n)

async function Dettaglio({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, centro] = await Promise.all([params, requireCentro()])
  const p = await getPrenotazione(centro._id, id)
  if (!p) notFound()
  const campo = centro.campi.find((c) => c._key === p.campo)
  const giorno = isoToRomeLocal(p.inizio).slice(0, 10)
  const quando = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(p.inizio))
  const annullata = p.stato === 'annullata' || p.stato === 'rifiutata'
  // i campi liberi alla stessa ora (per spostare la prenotazione)
  const prese = await sanity.fetch<string[]>(
    `*[_type == "prenotazione" && centro._ref == $c && _id != $id && coalesce(stato, "confermata") in ["confermata", "richiesta"] && inizio < $fine && fine > $inizio].campo`,
    { c: centro._id, id: p._id, inizio: p.inizio, fine: p.fine },
  )
  const liberi = campiAttivi(centro).filter((c) => c._key !== p.campo && !prese.includes(c._key))
  const richiesta = p.stato === 'richiesta'
  const dallApp = !!p.matchId

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/centro?giorno=${giorno}`} className="text-sm font-medium text-stone-500 hover:underline">
        ‹ Calendario
      </Link>
      <div className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-extrabold">
              {p.serie && '🔁 '}
              {p.cliente}
            </h1>
            <p className="capitalize text-stone-600 dark:text-zinc-300">{quando}</p>
            <p className="text-sm text-stone-500">
              {campo?.nome ?? 'Campo'} · fino alle {isoToRomeLocal(p.fine).slice(11)}
              {p.telefono && (
                <>
                  {' · '}
                  <a href={`tel:${p.telefono}`} className="font-medium text-orange-700 hover:underline">
                    {p.telefono}
                  </a>
                </>
              )}
            </p>
          </div>
          <p className="shrink-0 text-2xl font-black tabular-nums">{euro(p.prezzo ?? 0)}</p>
        </div>

        {p.email && (
          <p className="mt-1 text-sm text-stone-500">
            ✉️ {p.email}
            {dallApp ? ' · 🔗 collegata alla sua partita su The Cap' : ''}
          </p>
        )}
        {dallApp && (
          <p className="mt-2 inline-block rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900 dark:bg-sky-950 dark:text-sky-100">
            📱 Prenotata dall’app{p.lega ? ` · lega ${p.lega}` : ''}
          </p>
        )}
        {dallApp && centro.annullamentoOre > 0 && !annullata && (
          <p className="mt-1 text-xs text-stone-500">
            ⏱️ Dall’app si annulla fino a{' '}
            {new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(Date.parse(p.inizio) - centro.annullamentoOre * 3_600_000))}
            ; dopo decidete voi.
          </p>
        )}
        {annullata ? (
          <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">{p.stato === 'rifiutata' ? '❌ Rifiutata' : '❌ Annullata'}</p>
        ) : richiesta ? (
          <div className="mt-3 space-y-2 rounded-xl bg-sky-50 p-3 dark:bg-sky-950/40">
            <p className="text-sm font-semibold text-sky-900 dark:text-sky-100">
              📥 {p.serie?.startsWith('fissa-') ? 'Prenotazione fissa dall’app (ogni settimana): rispondi una volta per tutte.' : 'Richiesta dall’app: il campo è tenuto finché non rispondi.'}
            </p>
            <div className="flex gap-2">
              <form action={rispondiRichiesta.bind(null, p._id, true)}>
                <SubmitButton className="rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-white hover:bg-green-700">
                  {p.serie?.startsWith('fissa-') ? '✅ Conferma tutta la serie' : '✅ Conferma'}
                </SubmitButton>
              </form>
              <form action={rispondiRichiesta.bind(null, p._id, false)}>
                <SubmitButton className="rounded-xl border border-red-300 px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50 dark:text-red-300" confirm="Rifiutare la richiesta? L’organizzatore riceve un avviso e il campo torna libero.">
                  Rifiuta
                </SubmitButton>
              </form>
            </div>
          </div>
        ) : p.pagato ? (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-green-50 p-3 text-sm dark:bg-green-950">
            <span className="font-semibold text-green-900 dark:text-green-200">
              ✅ Pagata · {NOME_METODO[p.pagato.metodo]} · {new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'Europe/Rome' }).format(new Date(p.pagato.il))}
            </span>
            <form action={togliPagamento.bind(null, p._id)}>
              <SubmitButton className="text-xs text-stone-500 hover:underline" confirm="Togliere il pagamento?">
                Annulla incasso
              </SubmitButton>
            </form>
          </div>
        ) : (
          <div className="mt-3">
            <IncassoRapido p={p} abituale={metodoAbituale(centro)} />
          </div>
        )}
        {/* gli incassi (anche parziali) */}
        {(p.incassi?.length ?? 0) > 0 && (
          <ul className="mt-2 space-y-0.5 text-xs text-stone-500">
            {p.incassi!.map((x) => (
              <li key={x._key}>
                ✓ {x.importo} € · {NOME_METODO[x.metodo]} · {new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(x.il))}
              </li>
            ))}
          </ul>
        )}
        {p.nota && <p className="mt-3 whitespace-pre-line text-sm text-stone-600 dark:text-zinc-300">{p.nota}</p>}
        {p.preferenza === 'dentro' && !annullata && !campo?.coperto && (
          <p className="mt-2 rounded-xl bg-amber-50 p-2.5 text-sm font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">🏠 Preferirebbe un campo coperto, se se ne libera uno.</p>
        )}
        {/* spostare su un altro campo libero alla stessa ora (chi ha prenotato dall'app riceve la notifica) */}
        {!annullata && liberi.length > 0 && (
          <ActionForm action={spostaSuCampo.bind(null, p._id)} className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-stone-200 p-3 dark:border-zinc-800">
            <label className="min-w-0 flex-1 space-y-1 text-sm">
              <span className="font-semibold">🔁 Sposta su un altro campo</span>
              <select name="campo" defaultValue={liberi.find((c) => c.coperto && c.tipo === campo?.tipo)?._key ?? liberi[0]._key} className={inputClass}>
                {liberi.map((c) => (
                  <option key={c._key} value={c._key}>
                    {c.nome} · a {c.tipo} · {c.coperto ? '🏠 dentro' : '🌤️ fuori'}
                  </option>
                ))}
              </select>
            </label>
            <SubmitButton className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white dark:bg-white dark:text-zinc-900">Sposta</SubmitButton>
            {dallApp && <p className="w-full text-xs text-stone-500">Chi ha prenotato dall’app riceve la notifica del cambio campo.</p>}
          </ActionForm>
        )}
      </div>

      {!annullata && (
        <>
          {dallApp ? (
            <p className="rounded-xl bg-white p-3 text-sm text-stone-600 dark:bg-zinc-900 dark:text-zinc-300">
              È collegata a una partita dell’app: se l’organizzatore sposta la partita, la prenotazione si sposta da sola. Se annulli, l’organizzatore riceve un avviso.
            </p>
          ) : (
            <>
              <h2 className="pt-2 font-bold">Modifica o sposta</h2>
              <PrenotazioneForm centro={centro} action={salvaPrenotazione.bind(null, p._id)} p={p} />
            </>
          )}
          <div className="flex flex-wrap gap-4">
            <form action={annullaPrenotazione.bind(null, p._id, false)}>
              <SubmitButton className="text-sm font-semibold text-red-600 hover:underline" confirm="Annullare questa prenotazione? Il campo torna libero.">
                Annulla prenotazione
              </SubmitButton>
            </form>
            {p.serie && (
              <form action={annullaPrenotazione.bind(null, p._id, true)}>
                <SubmitButton className="text-sm font-semibold text-red-600 hover:underline" confirm="Annullare questa e tutte le prossime della serie (quelle non ancora pagate)?">
                  Annulla questa e le prossime 🔁
                </SubmitButton>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  )
}
