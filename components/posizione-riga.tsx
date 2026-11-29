'use client'

import { useT } from './lingua'
import type { StatoPosizione } from './posizione'

// Sopra i centri: da dove si misura "vicino". Con la posizione consentita "📍 Vicino a te"; altrimenti il
// pulsante per usarla (la città della lega resta il riferimento finché non la si consente).
export function PosizioneRiga({ stato, chiedi, citta }: { stato: StatoPosizione; chiedi: () => void; citta: boolean }) {
  const t = useT()
  if (stato === 'ok') return <p className="text-xs font-semibold text-green-700 dark:text-green-400">📍 {t('I centri più vicini a te')}</p>
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
      <button
        type="button"
        onClick={chiedi}
        disabled={stato === 'cerco'}
        className="rounded-full border border-green-600 px-2.5 py-1 font-semibold text-green-700 disabled:opacity-60 dark:text-green-400"
      >
        📍 {stato === 'cerco' ? t('Cerco dove sei…') : t('Usa la mia posizione')}
      </button>
      <span>
        {stato === 'negata'
          ? t('Posizione non consentita: puoi attivarla nelle impostazioni del telefono.')
          : stato === 'non-disponibile'
            ? t('Posizione non disponibile, riprova.')
            : citta
              ? t('per i centri più vicini a te (ora: vicino alla città della lega)')
              : t('per vedere i centri più vicini a te')}
      </span>
    </div>
  )
}
