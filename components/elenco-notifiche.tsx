'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useT } from '@/components/lingua'
import type { Notifica } from '@/lib/notifiche'

// Il centro notifiche, la parte interattiva: filtri per tipo (dal link della notifica) e "da leggere".
type Tipo = 'partite' | 'prenotazioni' | 'tesserati' | 'altro'
const tipoDi = (url: string): Tipo => {
  const p = url.replace(/^https?:\/\/[^/]+/, '')
  if (/^\/(partite|tornei)\b/.test(p)) return 'partite'
  if (/^\/(tesserati|centro\/tesserati|centro\/quote)\b/.test(p)) return 'tesserati'
  if (/^\/(centro|centri)\b/.test(p)) return 'prenotazioni'
  return 'altro'
}
const TIPI: { k: Tipo; icona: string; nome: string }[] = [
  { k: 'partite', icona: '⚽', nome: 'Partite' },
  { k: 'prenotazioni', icona: '🏟️', nome: 'Prenotazioni' },
  { k: 'tesserati', icona: '🎽', nome: 'Tesserati e quote' },
  { k: 'altro', icona: '📣', nome: 'Altro' },
]

export function ElencoNotifiche({ lista }: { lista: Notifica[] }) {
  const t = useT()
  const [filtro, setFiltro] = useState<Tipo | 'tutte' | 'da_leggere'>('tutte')
  const conTipo = useMemo(() => lista.map((n) => ({ ...n, tipo: tipoDi(n.url) })), [lista])
  const quante = (k: Tipo) => conTipo.filter((n) => n.tipo === k).length
  const daLeggere = conTipo.filter((n) => !n.letta).length
  const visibili = conTipo.filter((n) => (filtro === 'tutte' ? true : filtro === 'da_leggere' ? !n.letta : n.tipo === filtro))
  const chip = (attivo: boolean) =>
    `flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
      attivo ? 'border-green-700 bg-green-700 text-white dark:border-green-500 dark:bg-green-600' : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800'
    }`
  const numero = (n: number, attivo: boolean) => <span className={`text-xs tabular-nums ${attivo ? 'text-white/80' : 'text-zinc-400'}`}>{n}</span>

  if (lista.length === 0) return <p className="rounded-2xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">{t('Nessuna notifica per ora.')}</p>

  return (
    <div className="space-y-4 md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:items-start md:gap-6 md:space-y-0">
      {/* filtri: in riga sul telefono, colonna a sinistra su tablet e computer */}
      <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:sticky md:top-20 md:mx-0 md:flex-col md:overflow-visible md:px-0">
        <button type="button" onClick={() => setFiltro('tutte')} className={chip(filtro === 'tutte')}>
          {t('Tutte')} <span className="md:ml-auto">{numero(lista.length, filtro === 'tutte')}</span>
        </button>
        {daLeggere > 0 && (
          <button type="button" onClick={() => setFiltro('da_leggere')} className={chip(filtro === 'da_leggere')}>
            <span className="h-2 w-2 rounded-full bg-green-500" /> {t('Da leggere')} <span className="md:ml-auto">{numero(daLeggere, filtro === 'da_leggere')}</span>
          </button>
        )}
        {TIPI.filter((x) => quante(x.k) > 0).map((x) => (
          <button key={x.k} type="button" onClick={() => setFiltro(x.k)} className={chip(filtro === x.k)}>
            {x.icona} {t(x.nome)} <span className="md:ml-auto">{numero(quante(x.k), filtro === x.k)}</span>
          </button>
        ))}
      </nav>

      {visibili.length === 0 ? (
        <p className="rounded-2xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">{t('Nessuna notifica con questo filtro.')}</p>
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {visibili.map((n) => (
            <li key={n.id}>
              <Link href={n.url} className={`flex gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 ${n.letta ? '' : 'bg-green-50/70 dark:bg-green-950/30'}`}>
                <span className="mt-0.5 text-lg leading-none" aria-hidden>
                  {TIPI.find((x) => x.k === n.tipo)?.icona}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-semibold">
                      {!n.letta && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-green-500 align-middle" aria-label={t('Da leggere')} />}
                      {n.titolo}
                    </span>
                    <span className="shrink-0 text-xs text-zinc-500">{t.data(n.il, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                  </span>
                  <span className="block text-sm text-zinc-600 dark:text-zinc-300">{n.testo}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
