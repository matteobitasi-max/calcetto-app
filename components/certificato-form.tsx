'use client'

import { useActionState, useState } from 'react'
import { caricaCertificato } from '@/app/tesserati-actions'
import { inputClass, buttonClass } from './ui-classes'
import { useT } from './lingua'

// Carica il certificato medico (foto o PDF): tipo e scadenza li legge l'app dal file. Si scrivono a mano solo se
// la lettura non riesce (o per correggere). Lo vede il centro, l'allenatore solo la validità.
export function CertificatoForm({ tesserato, aperto: apertoIniziale = false }: { tesserato: string; aperto?: boolean }) {
  const t = useT()
  const [aperto, setAperto] = useState(apertoIniziale)
  const [aMano, setAMano] = useState(false)
  const [stato, invia, inCorso] = useActionState(caricaCertificato.bind(null, tesserato), undefined)
  const mostraCampi = aMano || !!stato?.aMano
  if (stato?.ok && !inCorso) {
    const l = stato.letto
    return (
      <div className="space-y-1 rounded-xl bg-green-50 p-3 text-sm text-green-900 dark:bg-green-950/40 dark:text-green-200">
        <p className="font-semibold">✅ {t('Certificato caricato: il centro lo vede subito.')}</p>
        {l && (
          <p>
            {l.tipo} · {t('valido fino al')} {l.scadenza}
            {l.verifica === 'ok' && <span className="ml-1 font-semibold">· {t('letto e verificato')}</span>}
          </p>
        )}
        {l?.verifica === 'dubbio' && (
          <p className="text-amber-800 dark:text-amber-300">
            ⚠️ {t('Il centro lo controllerà')}
            {l.note ? `: ${l.note}` : '.'}
          </p>
        )}
      </div>
    )
  }
  if (!aperto)
    return (
      <button type="button" onClick={() => setAperto(true)} className="text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
        📤 {t('Carica il certificato medico')}
      </button>
    )
  return (
    <form action={invia} className="space-y-2 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950">
      <input type="file" name="file" required accept="image/*,application/pdf" className="block w-full text-sm" />
      {mostraCampi ? (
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
      ) : (
        <p className="text-xs text-zinc-500">
          {t('Tipo e scadenza li leggiamo noi dal certificato.')}{' '}
          <button type="button" onClick={() => setAMano(true)} className="font-semibold underline">
            {t('Scrivili a mano')}
          </button>
        </p>
      )}
      {stato?.error && <p className="text-sm font-semibold text-red-600">{t(stato.error)}</p>}
      <button type="submit" disabled={inCorso} className={`${buttonClass('primary')} w-full`}>
        {inCorso ? t('Leggo il certificato…') : t('Carica')}
      </button>
    </form>
  )
}
