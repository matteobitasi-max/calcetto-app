'use client'

import { useEffect, useRef, useState } from 'react'
import { useT } from './lingua'

const pad = (n: number) => String(n).padStart(2, '0')
const oggiRoma = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date())
const piuGiorni = (giorno: string, n: number) => {
  const [y, m, d] = giorno.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
// gli orari più usati in bella vista, tutti gli altri nel menu
const COMUNI = ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30']
const TUTTI = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`)

// Giorno e ora della partita in due tocchi: i prossimi giorni come pulsanti (Oggi, Domani, Gio 4…) più
// "Altro giorno" per le date lontane, e gli orari più comuni come pulsanti più "Altro orario".
// Il valore va nel modulo come "AAAA-MM-GGTHH:MM" (campo `name`). Accetta anche l'evento 'imposta-data'
// (es. toccando un orario libero di un centro sportivo) e avvisa il modulo a ogni scelta.
export function DataOraRapida({
  name,
  defaultValue,
  onChange,
  required = false,
}: {
  name: string
  defaultValue?: string
  onChange?: (value: string) => void
  required?: boolean
}) {
  const t = useT()
  const [giorno, setGiorno] = useState(defaultValue?.slice(0, 10) ?? '')
  const [ora, setOra] = useState(defaultValue?.slice(11, 16) || '20:30')
  const box = useRef<HTMLDivElement>(null)
  const dataAltro = useRef<HTMLInputElement>(null)
  const [oggi] = useState(oggiRoma)
  const valore = giorno ? `${giorno}T${ora}` : ''

  const aggiorna = (g: string, o: string) => {
    setGiorno(g)
    setOra(o)
    // il giorno e l'ora scelti restano in vista nelle file che scorrono
    setTimeout(() => box.current?.querySelectorAll('[aria-pressed="true"]').forEach((el) => el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })), 50)
    onChange?.(g ? `${g}T${o}` : '')
    setTimeout(() => box.current?.closest('form')?.dispatchEvent(new Event('input', { bubbles: true })), 0)
  }
  // all'apertura: il giorno e l'ora già scelti in vista nelle file che scorrono
  useEffect(() => {
    box.current?.querySelectorAll('[aria-pressed="true"]').forEach((el) => {
      const fila = el.parentElement
      if (fila) fila.scrollLeft = (el as HTMLElement).offsetLeft - fila.clientWidth / 2 + (el as HTMLElement).clientWidth / 2
    })
  }, [])
  const aggiornaRef = useRef(aggiorna)
  useEffect(() => {
    aggiornaRef.current = aggiorna
  })
  useEffect(() => {
    const imposta = (e: Event) => {
      const d = (e as CustomEvent<{ name: string; value: string }>).detail
      if (d?.name !== name || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.value)) return
      aggiornaRef.current(d.value.slice(0, 10), d.value.slice(11, 16))
    }
    window.addEventListener('imposta-data', imposta)
    return () => window.removeEventListener('imposta-data', imposta)
  }, [name])

  const giorni = Array.from({ length: 14 }, (_, i) => piuGiorni(oggi, i))
  const lontano = giorno && !giorni.includes(giorno)
  const etichetta = (g: string, i: number) => {
    if (i === 0) return [t('Oggi'), '']
    if (i === 1) return [t('Domani'), '']
    const d = new Date(`${g}T12:00:00Z`)
    return [new Intl.DateTimeFormat(t.locale, { weekday: 'short', timeZone: 'UTC' }).format(d), String(d.getUTCDate())]
  }
  const chip = (attivo: boolean) =>
    `shrink-0 rounded-xl border px-3 py-2 text-center text-sm font-semibold leading-tight ${
      attivo ? 'border-green-600 bg-green-600 text-white' : 'border-zinc-300 bg-white text-zinc-800 hover:border-green-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100'
    }`

  return (
    <div ref={box} className="relative space-y-3">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t('Giorno')}</p>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {giorni.map((g, i) => {
            const [a, b] = etichetta(g, i)
            return (
              <button key={g} type="button" aria-pressed={g === giorno} onClick={() => aggiorna(g, ora)} className={`${chip(g === giorno)} min-w-[3.6rem] capitalize`}>
                {a}
                {b && <span className="block text-base font-bold">{b}</span>}
              </button>
            )
          })}
          <label className={`${chip(!!lontano)} relative cursor-pointer`}>
            {lontano ? new Intl.DateTimeFormat(t.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${giorno}T12:00:00Z`)) : `📅 ${t('Altro')}`}
            <input
              ref={dataAltro}
              type="date"
              min={oggi}
              value={lontano ? giorno : ''}
              onChange={(e) => e.target.value && aggiorna(e.target.value, ora)}
              onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t('Altro giorno')}
            />
          </label>
        </div>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t('Ora')}</p>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {COMUNI.map((o) => (
            <button key={o} type="button" aria-pressed={o === ora && !!giorno} onClick={() => aggiorna(giorno || oggi, o)} className={`${chip(o === ora && !!giorno)} tabular-nums`}>
              {o}
            </button>
          ))}
          <select
            value={COMUNI.includes(ora) ? '' : ora}
            onChange={(e) => e.target.value && aggiorna(giorno || oggi, e.target.value)}
            aria-label={t('Altro orario')}
            className={`${chip(!COMUNI.includes(ora) && !!giorno)} appearance-none pr-3`}
          >
            <option value="">{t('Altro…')}</option>
            {TUTTI.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      </div>

      {giorno && (
        <p className="text-sm font-semibold capitalize text-green-700 dark:text-green-400">
          ✓ {new Intl.DateTimeFormat(t.locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${giorno}T12:00:00Z`))} · {ora}
        </p>
      )}

      {/* il campo vero del modulo: invisibile ma "required" (l'avviso compare qui) */}
      <input name={name} value={valore} required={required} onChange={() => {}} tabIndex={-1} aria-hidden className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0" />
    </div>
  )
}
