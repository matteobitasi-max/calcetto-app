'use client'

import { useState, useTransition } from 'react'
import { linkAccountFiglio } from '@/app/tesserati-actions'
import { useT } from './lingua'

// Il genitore invita il figlio a collegare il suo account (calendario, presenze); i pagamenti restano al genitore.
// Sotto i 14 anni creare il link vale come consenso del genitore (salvato con la data).
export function LinkFiglio({ tesserato, nome, sotto14 }: { tesserato: string; nome: string; sotto14: boolean }) {
  const t = useT()
  const [link, setLink] = useState<string | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [copiato, setCopiato] = useState(false)
  const [inCorso, avvia] = useTransition()
  if (!link)
    return (
      <div className="space-y-1">
        <button
          type="button"
          disabled={inCorso}
          onClick={() =>
            (!sotto14 || confirm(t('{nome} ha meno di 14 anni: creando il link acconsenti come genitore che usi un suo account su The Cap. Continuare?', { nome }))) &&
            avvia(async () => {
              try {
                setLink(await linkAccountFiglio(tesserato))
              } catch (e) {
                setErrore(e instanceof Error ? e.message : t('Non riesco a creare il link.'))
              }
            })
          }
          className="text-sm font-semibold text-green-700 hover:underline dark:text-green-400"
        >
          📱 {t('Collega l’account di {nome}', { nome })}
        </button>
        {errore && <p className="text-xs font-semibold text-red-600">{errore}</p>}
      </div>
    )
  return (
    <div className="space-y-1.5 rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-950">
      <p className="text-xs text-zinc-500">{t('Manda questo link a {nome}: lo apre dal suo telefono, accedendo con il suo account.', { nome })}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopiato(true))} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-semibold dark:border-zinc-700">
          {copiato ? `✓ ${t('Copiato')}` : t('Copia il link')}
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(link)}`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white">
          WhatsApp
        </a>
      </div>
    </div>
  )
}
