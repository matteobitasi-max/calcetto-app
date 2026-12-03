'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { scegliLega } from '@/app/actions'
import { scegliModo } from '@/app/centro-actions'
import { LogoC } from './logo-c'
import { PallinoAdmin } from './pallino-admin'
import { useT } from './lingua'

// Pallino "A" accanto alle leghe in cui sono organizzatore.
export const Admin = () => <PallinoAdmin title={useT()('Sei organizzatore')} />

/** `organizzatore`: sono organizzatore di questa lega (mostra il pallino "A"). `club`: squadra del Club PRO (la C blu). */
export type LegaVoce = { id: string; nome: string; logo: string | null; organizzatore?: boolean; club?: boolean }

// Un solo logo accanto al nome della lega: la C blu per le leghe Club PRO, la C verde per quelle tra amici
// in cui sono organizzatore. I colori sono fissi: non cambiano con il tema della lega attiva.
export function MarchioLega({ club, organizzatore }: { club?: boolean; organizzatore?: boolean }) {
  const t = useT()
  if (!club && !organizzatore) return null
  const titolo = club ? `The Cap Club PRO${organizzatore ? ` · ${t('Sei organizzatore')}` : ''}` : t('Sei organizzatore')
  return (
    <span title={titolo} className="inline-flex shrink-0">
      <LogoC size={20} tinta={club ? 'blu' : 'verde'} />
    </span>
  )
}

export function Stemma({ lega, size = 28 }: { lega: Pick<LegaVoce, 'nome' | 'logo'>; size?: number }) {
  return lega.logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- miniatura già ridimensionata dal CDN di Sanity
    <img src={lega.logo} alt="" width={size} height={size} className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg bg-green-600 font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {lega.nome.slice(0, 1).toUpperCase()}
    </span>
  )
}

// Nome della lega attiva nell'intestazione: toccandolo si cambia lega o se ne aggiunge una.
// Il titolare dell'app (super admin) ha anche "Tutte le leghe"; `ospite` = è in una lega non sua.
export function LegaMenu({
  corrente,
  altre,
  organizzatore,
  titolare = false,
  ospite = false,
  centro,
  centriDaVerificare,
  figli = [],
  tesserati = false,
}: {
  corrente: LegaVoce
  altre: LegaVoce[]
  organizzatore: boolean
  titolare?: boolean
  ospite?: boolean
  /** Il centro sportivo che gestisco: dal menu si passa al gestionale. */
  centro?: string
  /** Titolare: quanti centri sportivi aspettano la verifica. */
  centriDaVerificare?: number
  /** I gruppi dei miei figli (tesserati di un centro): si vedono da "I miei tesserati", non tra le mie leghe. */
  figli?: LegaVoce[]
  /** Ho dei tesserati (figli o io stesso) in un centro sportivo: mostra "I miei tesserati". */
  tesserati?: boolean
}) {
  const t = useT()
  const [open, setOpenStato] = useState(false)
  // "leghe": il menu di sempre; "figli": solo i gruppi dei miei figli (da "I miei tesserati").
  // Se sono dentro il gruppo di un figlio il menu si apre già sui gruppi dei figli.
  const modoFigli = figli.some((f) => f.id === corrente.id)
  const iniziale = modoFigli ? 'figli' : 'leghe'
  const [vista, setVista] = useState<'leghe' | 'figli'>(iniziale)
  const setOpen = (v: boolean | ((o: boolean) => boolean)) =>
    setOpenStato((o) => {
      const nuovo = typeof v === 'function' ? v(o) : v
      if (!nuovo) setVista(iniziale)
      return nuovo
    })
  const [pending, startTransition] = useTransition()
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) {
        setOpenStato(false)
        setVista(iniziale)
      }
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open, iniziale])

  const voce = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800'

  return (
    <div ref={box} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex max-w-full items-center gap-2 rounded-lg px-1 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="truncate font-semibold">{pending ? t('Cambio lega…') : corrente.nome}</span>
        {!pending && <MarchioLega club={corrente.club} organizzatore={corrente.organizzatore} />}
        <span className="text-xs text-zinc-500" aria-hidden>
          ▾
        </span>
      </button>
      {ospite && (
        <span className="ml-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
          👑 Super admin
        </span>
      )}

      {open && vista === 'figli' && (
        <div role="menu" className="absolute left-0 z-30 mt-1 w-72 rounded-xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          <button type="button" onClick={() => setVista('leghe')} className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            ‹ {modoFigli ? t('Le mie leghe') : t('Indietro')}
          </button>
          <p className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">🎽 {t('I miei tesserati')}</p>
          {figli.length === 0 ? (
            <p className="px-3 py-2 text-sm text-zinc-500">{t('Non sono ancora in un gruppo.')}</p>
          ) : (
            figli.map((l) => (
              <button
                key={l.id}
                type="button"
                role="menuitem"
                className={`${voce} ${l.id === corrente.id ? 'bg-zinc-100 font-semibold dark:bg-zinc-800' : ''}`}
                onClick={() => {
                  setOpen(false)
                  if (l.id !== corrente.id) startTransition(() => scegliLega(l.id))
                }}
              >
                <Stemma lega={l} size={24} />
                <span className="min-w-0 flex-1 truncate">{l.nome}</span>
              </button>
            ))
          )}
          <hr className="my-2 border-zinc-200 dark:border-zinc-800" />
          <Link href="/tesserati" role="menuitem" className={voce} onClick={() => setOpen(false)}>
            💶 {t('Quote, certificati e iscrizioni')}
          </Link>
        </div>
      )}
      {open && vista === 'leghe' && (
        <div role="menu" className="absolute left-0 z-30 mt-1 w-72 rounded-xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {altre.length > 0 && (
            <>
              <p className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t('Le mie leghe')}</p>
              {altre.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="menuitem"
                  className={voce}
                  onClick={() => {
                    setOpen(false)
                    startTransition(() => scegliLega(l.id))
                  }}
                >
                  <Stemma lega={l} size={24} />
                  <span className="min-w-0 flex-1 truncate">{l.nome}</span>
                  <MarchioLega club={l.club} organizzatore={l.organizzatore} />
                </button>
              ))}
              <hr className="my-2 border-zinc-200 dark:border-zinc-800" />
            </>
          )}
          {organizzatore && (
            <Link href="/lega" role="menuitem" className={voce} onClick={() => setOpen(false)}>
              ⚙️ {t('Impostazioni lega')}
            </Link>
          )}
          {titolare && (
            <Link href="/leghe" role="menuitem" className={voce} onClick={() => setOpen(false)}>
              👑 {t('Tutte le leghe')}
            </Link>
          )}
          {titolare && (
            <Link href="/centri" role="menuitem" className={voce} onClick={() => setOpen(false)}>
              🏟️ Centri sportivi
              {!!centriDaVerificare && <span className="ml-auto rounded-full bg-sky-600 px-2 text-xs font-bold text-white">{centriDaVerificare}</span>}
            </Link>
          )}
          {centro && (
            <form action={scegliModo.bind(null, 'centro')}>
              <button type="submit" role="menuitem" className={`${voce} font-semibold`}>
                🏟️ <span className="min-w-0 flex-1 truncate">{centro}</span>
                <span className="text-xs font-normal text-orange-600">{t('gestionale')}</span>
              </button>
            </form>
          )}
          <Link href="/benvenuto" role="menuitem" className={voce} onClick={() => setOpen(false)}>
            ➕ {t('Crea o entra in una lega')}
          </Link>
          <hr className="my-2 border-zinc-200 dark:border-zinc-800" />
          {/* I miei tesserati: i gruppi dei miei figli, da soli (e quote, certificati, iscrizioni) */}
          {(tesserati || figli.length > 0) && (
            <button type="button" role="menuitem" className={`${voce} font-semibold`} onClick={() => setVista('figli')}>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center">🎽</span>
              <span className="flex-1">{t('I miei tesserati')}</span>
              {figli.length > 0 && <span className="text-xs font-normal text-zinc-400">{figli.length}</span>}
              <span className="text-zinc-400">›</span>
            </button>
          )}
          {/* I tornei sono una sezione a sé: quelli di tutte le mie leghe, non solo della lega attiva */}
          <Link href="/tornei" role="menuitem" className={`${voce} font-semibold`} onClick={() => setOpen(false)}>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center">🏆</span>
            <span className="flex-1">{t('I miei tornei')}</span>
            <span className="text-xs font-normal text-zinc-400">{t('tutte le leghe')}</span>
          </Link>
          <Link href="/pro" role="menuitem" className={`${voce} font-semibold`} onClick={() => setOpen(false)}>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center">
              <LogoC />
            </span>
            <span className="flex-1">The Cap Pro</span>
            <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-zinc-900">PRO</span>
          </Link>
        </div>
      )}
    </div>
  )
}
