'use client'

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { nuovaQuota, nuovaRichiesta, segnaPagato, sollecitaMancanti } from '@/app/pagamenti-tesserati-actions'

// Gestionale › Quote, la parte interattiva: nuove quote e richieste, l'elenco di chi deve pagare (filtri,
// segna pagato a mano, sollecita chi manca).

const input = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950'
const bottone = 'rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-60'
const euro = (c: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(c / 100)
const data = (g: string) => g.split('-').reverse().join('/')

type Esito = { error?: string; ok?: string } | undefined
function useModulo(azione: (p: Esito, fd: FormData) => Promise<Esito>) {
  const [stato, invia, inCorso] = useActionState(azione, undefined)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (stato?.ok) form.current?.reset()
  }, [stato])
  return { stato, invia, inCorso, form }
}
const Messaggio = ({ stato }: { stato: Esito }) =>
  stato?.error ? <p className="text-xs font-semibold text-red-600">{stato.error}</p> : stato?.ok ? <p className="text-xs font-semibold text-green-700">✅ {stato.ok}</p> : null

export function FormQuota({ gruppi }: { gruppi: { id: string; nome: string }[] }) {
  const { stato, invia, inCorso, form } = useModulo(nuovaQuota)
  const [mensile, setMensile] = useState(false)
  return (
    <form ref={form} action={invia} className="space-y-2 border-t border-stone-100 pt-3 dark:border-zinc-800">
      <div className="grid grid-cols-2 gap-2">
        <input name="nome" required placeholder="Nome (es. Iscrizione 2026/27)" className={`${input} col-span-2`} />
        <input name="importo" required inputMode="decimal" placeholder="Importo €" className={input} />
        <select name="gruppo" className={input} defaultValue="">
          <option value="">Tutti i tesserati</option>
          {gruppi.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
        </select>
        <select name="ricorrenza" className={input} value={mensile ? 'mensile' : 'unica'} onChange={(e) => setMensile(e.target.value === 'mensile')}>
          <option value="unica">Una volta</option>
          <option value="mensile">Ogni mese</option>
        </select>
        {mensile ? (
          <label className="space-y-0.5 text-xs text-stone-500">
            Scade il giorno
            <input name="giorno" type="number" min={1} max={28} defaultValue={10} className={input} />
          </label>
        ) : (
          <label className="space-y-0.5 text-xs text-stone-500">
            Scadenza
            <input name="scadenza" type="date" required className={input} />
          </label>
        )}
        {mensile && (
          <>
            <label className="space-y-0.5 text-xs text-stone-500">
              Dal (facoltativo)
              <input name="dal" type="date" className={input} />
            </label>
            <label className="space-y-0.5 text-xs text-stone-500">
              Al (facoltativo)
              <input name="al" type="date" className={input} />
            </label>
          </>
        )}
      </div>
      <button type="submit" disabled={inCorso} className={bottone}>
        Crea la quota
      </button>
      <Messaggio stato={stato} />
    </form>
  )
}

export function FormRichiesta({ gruppi, tesserati }: { gruppi: { id: string; nome: string }[]; tesserati: { id: string; nome: string }[] }) {
  const { stato, invia, inCorso, form } = useModulo(nuovaRichiesta)
  return (
    <form ref={form} action={invia} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <input name="descrizione" required placeholder="Per cosa (es. Torneo di Pasqua)" className={`${input} col-span-2`} />
        <input name="importo" required inputMode="decimal" placeholder="Importo €" className={input} />
        <label className="space-y-0.5 text-xs text-stone-500">
          Scadenza
          <input name="scadenza" type="date" className={input} />
        </label>
        <select name="a" className={`${input} col-span-2`} defaultValue="tutti">
          <option value="tutti">A tutti i tesserati</option>
          <optgroup label="A un gruppo">
            {gruppi.map((g) => (
              <option key={g.id} value={`gruppo:${g.id}`}>
                {g.nome}
              </option>
            ))}
          </optgroup>
          <optgroup label="A un tesserato">
            {tesserati.map((t) => (
              <option key={t.id} value={`tesserato:${t.id}`}>
                {t.nome}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <button type="submit" disabled={inCorso} className={bottone}>
        Manda la richiesta
      </button>
      <Messaggio stato={stato} />
    </form>
  )
}

type Riga = {
  id: string
  nome: string
  gruppi: string[]
  descrizione: string
  importo: number
  scadenza: string
  stato: 'da_pagare' | 'in_attesa' | 'pagato' | 'annullato'
  scaduto: boolean
  pagatoIl: string | null
  solleciti: number
}

export function ElencoAddebiti({ addebiti, gruppi }: { addebiti: Riga[]; gruppi: { id: string; nome: string }[] }) {
  const [filtro, setFiltro] = useState<'mancano' | 'scaduti' | 'in_attesa' | 'pagati' | 'tutti'>('mancano')
  const [gruppo, setGruppo] = useState('')
  const [cerca, setCerca] = useState('')
  const [esito, setEsito] = useState<string | null>(null)
  const [inCorso, avvia] = useTransition()
  const nomeGruppo = gruppi.find((g) => g.id === gruppo)?.nome
  const lista = useMemo(
    () =>
      addebiti
        .filter((a) =>
          filtro === 'mancano' ? a.stato === 'da_pagare' : filtro === 'scaduti' ? a.scaduto : filtro === 'in_attesa' ? a.stato === 'in_attesa' : filtro === 'pagati' ? a.stato === 'pagato' : true,
        )
        .filter((a) => !nomeGruppo || a.gruppi.includes(nomeGruppo))
        .filter((a) => !cerca.trim() || `${a.nome} ${a.descrizione}`.toLowerCase().includes(cerca.trim().toLowerCase())),
    [addebiti, filtro, nomeGruppo, cerca],
  )
  return (
    <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-bold">Chi deve pagare</h2>
        <button
          type="button"
          disabled={inCorso}
          onClick={() =>
            confirm(`Mandare un sollecito a tutte le famiglie che devono ancora pagare${nomeGruppo ? ` (${nomeGruppo})` : ''}? Lo ricevono in bacheca e come notifica.`) &&
            avvia(async () => setEsito(await sollecitaMancanti(gruppo || null)))
          }
          className={bottone}
        >
          📣 Sollecita chi manca
        </button>
      </div>
      {esito && <p className="text-sm font-semibold text-green-700">{esito}</p>}
      <div className="flex flex-wrap gap-2">
        <div className="flex rounded-xl border border-stone-300 p-0.5 text-xs font-semibold dark:border-zinc-700">
          {(
            [
              ['mancano', 'Da pagare'],
              ['scaduti', 'Scaduti'],
              ['in_attesa', 'In attesa'],
              ['pagati', 'Pagati'],
              ['tutti', 'Tutti'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFiltro(k)} className={`rounded-lg px-2.5 py-1 ${filtro === k ? 'bg-stone-900 text-white dark:bg-white dark:text-zinc-900' : 'text-stone-600 dark:text-zinc-300'}`}>
              {l}
            </button>
          ))}
        </div>
        <select value={gruppo} onChange={(e) => setGruppo(e.target.value)} className="rounded-xl border border-stone-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950">
          <option value="">Tutti i gruppi</option>
          {gruppi.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
        </select>
        <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="🔍 Cerca" className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950" />
      </div>
      {lista.length === 0 ? (
        <p className="py-4 text-center text-sm text-stone-500">Niente qui.</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-zinc-800">
          {lista.slice(0, 400).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{a.nome}</span>
                <span className="block truncate text-xs text-stone-500">
                  {a.descrizione}
                  {a.gruppi.filter(Boolean).length > 0 && ` · ${a.gruppi.filter(Boolean).join(', ')}`}
                </span>
              </span>
              <span className="text-right">
                <span className="block font-bold tabular-nums">{euro(a.importo)}</span>
                <span
                  className={`block text-xs ${a.stato === 'pagato' ? 'text-green-700 dark:text-green-400' : a.scaduto ? 'font-semibold text-red-600' : a.stato === 'in_attesa' ? 'text-sky-700' : 'text-stone-500'}`}
                >
                  {a.stato === 'pagato'
                    ? `✓ pagato ${a.pagatoIl ? new Date(a.pagatoIl).toLocaleDateString('it-IT') : ''}`
                    : a.stato === 'in_attesa'
                      ? '⏳ in arrivo (SEPA/bonifico)'
                      : a.scaduto
                        ? `scaduto il ${data(a.scadenza)}`
                        : `entro il ${data(a.scadenza)}`}
                  {a.solleciti > 0 && a.stato !== 'pagato' && ` · 📣${a.solleciti}`}
                </span>
              </span>
              {a.stato !== 'pagato' && (
                <select
                  aria-label="Segna pagato"
                  value=""
                  disabled={inCorso}
                  onChange={(e) => {
                    const m = e.target.value as 'contanti' | 'pos' | 'bonifico'
                    if (m && confirm(`Segnare ${euro(a.importo)} di ${a.nome} come pagato (${m})?`)) avvia(() => segnaPagato(a.id, m))
                  }}
                  className="rounded-lg border border-green-600 bg-transparent px-1.5 py-1 text-xs font-semibold text-green-700 dark:text-green-400"
                >
                  <option value="">✓ Pagato</option>
                  <option value="contanti">Contanti</option>
                  <option value="pos">POS</option>
                  <option value="bonifico">Bonifico</option>
                </select>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
