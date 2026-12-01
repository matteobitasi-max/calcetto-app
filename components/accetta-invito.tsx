'use client'

import { useActionState } from 'react'
import { accettaInvitoTesserato } from '@/app/tesserati-actions'
import { buttonClass } from './ui-classes'

// Accettare l'invito personale: il genitore (con il consenso per i dati del minore), il tesserato adulto o il figlio.
export function AccettaInvito({ token, tipo, nome, minore }: { token: string; tipo: 'genitore' | 'figlio'; nome: string; minore: boolean }) {
  const [genitore, inviaGenitore, inCorsoG] = useActionState(accettaInvitoTesserato.bind(null, token, 'genitore'), undefined)
  const [io, inviaIo, inCorsoI] = useActionState(accettaInvitoTesserato.bind(null, token, tipo === 'figlio' ? 'figlio' : 'io'), undefined)
  const errore = genitore?.error ?? io?.error
  if (tipo === 'figlio') {
    return (
      <form action={inviaIo} className="space-y-2">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          Il tuo genitore ti ha invitato: collegando il tuo account vedi calendario e allenamenti e confermi le presenze. I pagamenti restano a lui.
        </p>
        <button type="submit" disabled={inCorsoI} className={`${buttonClass('primary')} w-full py-3`}>
          Sono {nome}: collega il mio account
        </button>
        {errore && <p className="text-sm font-semibold text-red-600">{errore}</p>}
      </form>
    )
  }
  return (
    <div className="space-y-3">
      <form action={inviaGenitore} className="space-y-2">
        <label className="flex items-start gap-2 rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
          <input type="checkbox" name="consenso" className="mt-0.5 h-4 w-4 accent-green-600" />
          <span>
            Sono il genitore (o chi ne fa le veci) e acconsento al trattamento dei dati di {nome} da parte del centro e di The Cap (vedi l’
            <a href="/privacy" target="_blank" className="underline">
              informativa
            </a>
            ). Il consenso si salva con la data.
          </span>
        </label>
        <button type="submit" disabled={inCorsoG} className={`${buttonClass('primary')} w-full py-3`}>
          Sono il genitore di {nome}
        </button>
      </form>
      {!minore && (
        <form action={inviaIo}>
          <button type="submit" disabled={inCorsoI} className={`${buttonClass('secondary')} w-full`}>
            Sono io, {nome}
          </button>
        </form>
      )}
      {errore && <p className="text-sm font-semibold text-red-600">{errore}</p>}
    </div>
  )
}
