'use client'

import { useActionState, useState } from 'react'
import { caricaCertificato } from '@/app/tesserati-actions'
import { inputClass, buttonClass } from './ui-classes'
import { useT } from './lingua'

// Carica il certificato medico (foto o PDF) con il tipo e la scadenza: lo vede il centro, l'allenatore solo la validità.
export function CertificatoForm({ tesserato, aperto: apertoIniziale = false }: { tesserato: string; aperto?: boolean }) {
  const t = useT()
  const [aperto, setAperto] = useState(apertoIniziale)
  const [stato, invia, inCorso] = useActionState(caricaCertificato.bind(null, tesserato), undefined)
  if (stato?.ok && !inCorso) return <p className="text-sm font-semibold text-green-700 dark:text-green-400">✅ {t('Certificato caricato: il centro lo vede subito.')}</p>
  if (!aperto)
    return (
      <button type="button" onClick={() => setAperto(true)} className="text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
        📤 {t('Carica il certificato medico')}
      </button>
    )
  return (
    <form action={invia} className="space-y-2 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950">
      <input type="file" name="file" required accept="image/*,application/pdf" className="block w-full text-sm" />
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-0.5 text-xs text-zinc-500">
          {t('Tipo')}
          <select name="tipo" required defaultValue="non_agonistico" className={inputClass}>
            <option value="non_agonistico">{t('Non agonistico')}</option>
            <option value="agonistico">{t('Agonistico')}</option>
          </select>
        </label>
        <label className="space-y-0.5 text-xs text-zinc-500">
          {t('Scade il')}
          <input type="date" name="scadenza" required className={inputClass} />
        </label>
      </div>
      {stato?.error && <p className="text-sm font-semibold text-red-600">{t(stato.error)}</p>}
      <button type="submit" disabled={inCorso} className={`${buttonClass('primary')} w-full`}>
        {inCorso ? t('Carico…') : t('Carica')}
      </button>
    </form>
  )
}
