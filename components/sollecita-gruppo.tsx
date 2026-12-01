'use client'

import { useState, useTransition } from 'react'
import { sollecitaGruppo } from '@/app/pagamenti-tesserati-actions'
import { useT } from './lingua'

// L'allenatore sollecita chi del suo gruppo deve ancora pagare (in bacheca e come notifica alla famiglia).
export function SollecitaGruppo() {
  const t = useT()
  const [esito, setEsito] = useState<string | null>(null)
  const [inCorso, avvia] = useTransition()
  if (esito) return <p className="text-sm font-semibold text-green-700 dark:text-green-400">{esito}</p>
  return (
    <button
      type="button"
      disabled={inCorso}
      onClick={() => confirm(t('Mandare un sollecito alle famiglie che devono ancora pagare?')) && avvia(async () => setEsito(await sollecitaGruppo()))}
      className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
    >
      📣 {t('Sollecita chi manca')}
    </button>
  )
}
