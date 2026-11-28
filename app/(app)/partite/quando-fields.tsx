'use client'

import { createContext, useContext, useState } from 'react'
import { DatePicker } from '@/components/date-picker'
import { DataOraRapida } from '@/components/data-ora-rapida'
import { inputClass } from '@/components/ui-classes'
import { addMinuti, daysBetween } from '@/lib/dates'
import { descriviRicorrenza } from '@/lib/ricorrenza'
import { useT } from '@/components/lingua'
import type { T } from '@/lib/i18n'
import { DURATE_FINESTRA } from '@/lib/limiti'

const Label = ({ children }: { children: React.ReactNode }) => <span className="block text-sm font-medium">{children}</span>

const etichettaDurata = (min: number, t: T) => {
  const nota = DURATE_FINESTRA.find(([m]) => m === min)?.[1]
  return nota ? t(nota) : min % 60 === 0 ? t('{n} ore', { n: min / 60 }) : t('{n} minuti', { n: min })
}

// Data della partita, finestra delle convocazioni (inizio + durata, di default 2 ore) e, per una nuova partita,
// la ripetizione. La chiusura si calcola da sola e non va mai oltre l'inizio della partita.
// I pezzi stanno in punti diversi del modulo (la data in cima, la finestra sotto i giocatori in lista): li tiene
// insieme QuandoProvider, che va messo attorno a tutto il modulo.

type Quando = ReturnType<typeof useQuandoStato>
const QuandoCtx = createContext<Quando | null>(null)
const useQuando = () => {
  const q = useContext(QuandoCtx)
  if (!q) throw new Error('QuandoProvider mancante')
  return q
}

function useQuandoStato(dataIniziale?: string, aperturaIniziale?: string, durataIniziale = 120, nuova = false) {
  const t = useT()
  const [data, setData] = useState(dataIniziale ?? '')
  const [apertura, setApertura] = useState(aperturaIniziale ?? '')
  const [durata, setDurata] = useState(durataIniziale)
  const [ripeti, setRipeti] = useState(false)
  const [ogni, setOgni] = useState(1)

  const fineFinestra = apertura ? addMinuti(apertura, durata) : ''
  // La finestra non può andare oltre il calcio d'inizio.
  const chiusura = fineFinestra && data && fineFinestra > data ? data : fineFinestra
  const tagliata = !!(fineFinestra && data && fineFinestra > data)
  const errore = apertura && data && apertura >= data ? t('Le convocazioni devono aprirsi prima della partita.') : null

  const riepilogo =
    data && apertura && chiusura && !errore
      ? descriviRicorrenza({
          primaData: data.slice(0, 10),
          ora: data.slice(11, 16),
          ogniSettimane: ogni,
          aperturaGiorniPrima: daysBetween(apertura.slice(0, 10), data.slice(0, 10)),
          aperturaOra: apertura.slice(11, 16),
          chiusuraGiorniPrima: daysBetween(chiusura.slice(0, 10), data.slice(0, 10)),
          chiusuraOra: chiusura.slice(11, 16),
        }, t)
      : null
  return { t, nuova, dataIniziale, aperturaIniziale, data, setData, apertura, setApertura, durata, setDurata, ripeti, setRipeti, ogni, setOgni, chiusura, tagliata, errore, riepilogo }
}

export function QuandoProvider({
  data,
  apertura,
  durata,
  nuova,
  children,
}: {
  data?: string
  apertura?: string
  /** Durata della finestra in minuti. */
  durata?: number
  nuova: boolean
  children: React.ReactNode
}) {
  const q = useQuandoStato(data, apertura, durata, nuova)
  return <QuandoCtx.Provider value={q}>{children}</QuandoCtx.Provider>
}

// In cima: data e ora della partita e (nuova partita) la ripetizione.
export function QuandoData() {
  const { t, nuova, dataIniziale, data, setData, ripeti, setRipeti, ogni, setOgni, riepilogo } = useQuando()
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label>{t('Data e ora della partita')}</Label>
        <DataOraRapida name="data" required defaultValue={dataIniziale} onChange={setData} />
      </div>

      {nuova && (
        <div className="space-y-3">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" name="ripeti" checked={ripeti} onChange={(e) => setRipeti(e.target.checked)} className="h-4 w-4 accent-green-600" />
            🔁 {t('Ripeti partita e convocazioni')}
          </label>
          {ripeti && (
            <div className="space-y-3 rounded-lg border border-green-200 p-3 dark:border-green-900">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-sm">
                  <span className="font-medium">{t('Ogni')}</span>
                  <select name="ogniSettimane" value={ogni} onChange={(e) => setOgni(Number(e.target.value))} className={inputClass}>
                    <option value={1}>{t('settimana')}</option>
                    <option value={2}>{t('2 settimane')}</option>
                  </select>
                </label>
                <div className="space-y-1 text-sm">
                  <span className="font-medium">{t('Fino al (facoltativo)')}</span>
                  <DatePicker name="fineData" placeholder={t('Nessuna fine')} min={data.slice(0, 10) || undefined} />
                </div>
              </div>
              {riepilogo ? (
                <p className="text-sm">
                  <b className="capitalize">{riepilogo.quando}</b>
                  <br />
                  {riepilogo.finestra}.
                </p>
              ) : (
                <p className="text-sm text-zinc-500">{t('Scegli data e finestra per vedere come si ripeterà.')}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// La finestra delle convocazioni, compatta: inizio e durata sulla stessa riga.
export function QuandoFinestra() {
  const { t, aperturaIniziale, apertura, setApertura, durata, setDurata, chiusura, tagliata, errore } = useQuando()
  const minuti: number[] = DURATE_FINESTRA.map(([m]) => m)
  const opzioni = (minuti.includes(durata) ? minuti : [...minuti, durata]).map((m) => [m, etichettaDurata(m, t)] as const)
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">{t('Convocazioni')}</span>
      <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-2">
        <div className="space-y-0.5">
          <span className="text-xs text-zinc-500">{t('Si aprono')}</span>
          <DatePicker name="aperturaConvocazioni" withTime required defaultValue={aperturaIniziale} onChange={setApertura} />
        </div>
        <label className="space-y-0.5">
          <span className="text-xs text-zinc-500">{t('Per')}</span>
          <select value={durata} onChange={(e) => setDurata(Number(e.target.value))} className={inputClass}>
            {opzioni.map(([m, label]) => (
              <option key={m} value={m}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <input type="hidden" name="chiusuraConvocazioni" value={chiusura} />
      <input type="hidden" name="durataFinestraMinuti" value={durata} />
      {chiusura && !errore && (
        <p className="text-xs text-zinc-500">
          {chiusura.slice(0, 10) === apertura.slice(0, 10)
            ? t('Chiudono alle {ora}', { ora: chiusura.slice(11, 16) })
            : t('Chiudono il {giorno} alle {ora}', { giorno: `${chiusura.slice(8, 10)}/${chiusura.slice(5, 7)}`, ora: chiusura.slice(11, 16) })}
          {tagliata && ` ${t('(all’inizio della partita)')}`} · {t('l’organizzatore può allungarla dalla partita.')}
        </p>
      )}
      {errore && <p className="text-sm text-red-600">{errore}</p>}
    </div>
  )
}
