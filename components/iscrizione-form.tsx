'use client'

import { useActionState, useState } from 'react'
import { iscriviTesserati } from '@/app/tesserati-actions'
import { inputClass, buttonClass } from './ui-classes'
import { useT } from './lingua'

// Chi iscrivere: una riga per persona (i figli, o "sono io"), con nome, cognome e data di nascita.
// Per i minori serve il consenso del genitore al trattamento dei loro dati (salvato con la data).
export function IscrizioneForm({ codice }: { codice: string }) {
  const t = useT()
  const [righe, setRighe] = useState(1)
  const [stato, invia, inCorso] = useActionState(iscriviTesserati.bind(null, codice), undefined)
  return (
    <form action={invia} className="space-y-4">
      {Array.from({ length: righe }, (_, i) => (
        <fieldset key={i} className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
          <legend className="px-1 text-sm font-semibold">{righe > 1 ? t('Persona {n}', { n: i + 1 }) : t('Chi iscrivi')}</legend>
          <div className="grid grid-cols-2 gap-2">
            <input name={`nome_${i}`} required maxLength={40} placeholder={t('Nome')} className={inputClass} />
            <input name={`cognome_${i}`} required maxLength={40} placeholder={t('Cognome')} className={inputClass} />
          </div>
          <label className="block space-y-0.5 text-xs text-zinc-500">
            {t('Data di nascita')}
            <input name={`nascita_${i}`} type="date" required className={inputClass} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={`io_${i}`} className="h-4 w-4 accent-green-600" /> {t('Sono io (mi iscrivo io, non un figlio)')}
          </label>
        </fieldset>
      ))}
      {righe < 8 && (
        <button type="button" onClick={() => setRighe((n) => n + 1)} className="text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
          ＋ {t('Aggiungi un altro figlio')}
        </button>
      )}
      <label className="flex items-start gap-2 rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
        <input type="checkbox" name="consenso" className="mt-0.5 h-4 w-4 accent-green-600" />
        <span>
          {t('Sono il genitore (o chi ne fa le veci) dei minori che iscrivo e acconsento al trattamento dei loro dati da parte del centro e di The Cap, per gestire l’iscrizione, i gruppi, gli allenamenti, il certificato medico e i pagamenti. Il consenso si salva con la data e si può revocare.')}{' '}
          <a href="/privacy" target="_blank" className="underline">
            {t('Informativa privacy')}
          </a>
        </span>
      </label>
      {stato?.error && <p className="text-sm font-semibold text-red-600">{t(stato.error)}</p>}
      <button type="submit" disabled={inCorso} className={`${buttonClass('primary')} w-full py-3`}>
        {inCorso ? t('Iscrivo…') : t('Iscrivi')}
      </button>
    </form>
  )
}
