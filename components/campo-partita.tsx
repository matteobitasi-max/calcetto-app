'use client'

import { useEffect, useState, useTransition } from 'react'
import { useT } from './lingua'
import { OpzioniCampi, tipoAdatto, type CentroLiberi, type Scelta } from './opzioni-campi'
import { PosizioneRiga } from './posizione-riga'
import { usePosizione } from './posizione'
import { annullaCampoPartita, prenotaCampoPartita, segnaCampoPartita } from '@/app/actions'

type CentroBase = Omit<CentroLiberi, 'perGruppo'>

// Nella pagina della partita, per chi organizza: il campo. Stato (prenotato su The Cap, già prenotato fuori,
// da prenotare) e, con il numero di chi ha risposto, il ⭐ campo consigliato all'ora della partita con gli altri
// liberi (nello stesso centro e nei centri vicini). Prenota, cambia o annulla con un tocco.
export function CampoPartita({
  matchId,
  giorno,
  ora,
  durata,
  giocatori,
  posto,
  citta,
  prenotato,
  termine,
  giaPrenotato = false,
}: {
  matchId: string
  giorno: string
  ora: string
  durata: number
  giocatori: number
  posto?: { placeId: string; lat: number; lon: number }
  citta?: { lat: number; lon: number }
  /** Il campo prenotato su The Cap: centro e chiave del campo (per sapere il tipo). */
  prenotato?: { centroId?: string; campo?: string; stato: string } | null
  /** Fino a quando il campo prenotato si annulla o cambia gratis dall'app (regola del centro). */
  termine?: string | null
  /** Il campo segnato come già prenotato fuori dall'app (per telefono o di persona). */
  giaPrenotato?: boolean
}) {
  const t = useT()
  const [aperto, setAperto] = useState(false)
  const [centro, setCentro] = useState<CentroLiberi | null>(null)
  const [vicini, setVicini] = useState<CentroLiberi[] | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [inCorso, avvia] = useTransition()
  // i centri vicini: al campo della partita, altrimenti a dove sono io (se consentito), altrimenti alla città
  const posizione = usePosizione()
  const qui = posizione.punto
  // il campo della partita è un centro convenzionato (prenotabile su The Cap)? Solo allora "Prenota il campo"
  const [convenzionato, setConvenzionato] = useState<{ placeId: string; si: boolean } | null>(null)
  useEffect(() => {
    if (!posto?.placeId) return
    const ctrl = new AbortController()
    fetch(`/api/centri?${new URLSearchParams({ posto: posto.placeId })}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<{ centro: CentroBase | null }>)
      .then((d) => setConvenzionato({ placeId: posto.placeId, si: !!d.centro }))
      .catch(() => {})
    return () => ctrl.abort()
  }, [posto?.placeId])
  const suTheCap = !!posto?.placeId && convenzionato?.placeId === posto.placeId && convenzionato.si

  useEffect(() => {
    if (!aperto) return
    const ctrl = new AbortController()
    const durataS = String(durata)
    ;(async () => {
      const c = posto
        ? ((await fetch(`/api/centri?${new URLSearchParams({ posto: posto.placeId })}`, { signal: ctrl.signal }).then((r) => r.json())) as { centro: CentroBase | null }).centro
        : null
      const lib = c
        ? ((await fetch(`/api/centri/liberi?${new URLSearchParams({ centro: c.id, giorno, durata: durataS })}`, { signal: ctrl.signal }).then((r) => r.json())) as { perGruppo?: Record<string, string[]> })
            .perGruppo ?? {}
        : {}
      const punto = posto ?? qui ?? citta
      const v = punto
        ? ((await fetch(`/api/centri/vicini?${new URLSearchParams({ lat: String(punto.lat), lon: String(punto.lon), giorno, durata: durataS, escludi: c?.id ?? '-' })}`, { signal: ctrl.signal }).then((r) =>
            r.json(),
          )) as { centri?: CentroLiberi[] })
        : { centri: [] }
      setCentro(c ? { ...c, perGruppo: lib } : null)
      setVicini(v.centri ?? [])
    })().catch(() => {})
    return () => ctrl.abort()
  }, [aperto, posto, qui, citta, giorno, durata])

  const scegli = (s: Scelta) =>
    avvia(async () => {
      setErrore(null)
      const e = await prenotaCampoPartita(matchId, s.centro.id, s.gruppo.chiave)
      if (e) setErrore(e)
      else setAperto(false)
    })

  const haCampo = prenotato && ['confermata', 'richiesta'].includes(prenotato.stato)
  const consiglio = centro ? tipoAdatto(centro.gruppi, giocatori) : null
  // campo già prenotato fuori dall'app: niente da fare qui
  if (!haCampo && giaPrenotato) return null

  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">🏟️ {t('Il campo')}</p>
        <div className="flex flex-wrap gap-1.5">
          {/* prenotare dall'app: solo nei centri convenzionati (o per cambiare il campo già prenotato qui) */}
          {(haCampo || suTheCap) && (
            <button type="button" onClick={() => setAperto((x) => !x)} className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white">
              {haCampo ? t('Cambia campo') : t('Prenota il campo')}
            </button>
          )}
          {haCampo && (
            <button
              type="button"
              disabled={inCorso}
              onClick={() => {
                if (confirm(t('Annullare il campo prenotato? Il centro viene avvisato.')))
                  avvia(async () => {
                    const e = await annullaCampoPartita(matchId)
                    if (e) setErrore(e)
                  })
              }}
              className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-300"
            >
              {t('Annulla campo')}
            </button>
          )}
          {!haCampo && (
            <button type="button" disabled={inCorso} onClick={() => avvia(() => segnaCampoPartita(matchId, 'prenotato'))} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-semibold dark:border-zinc-700">
              ✅ {t('Prenotato')}
            </button>
          )}
        </div>
      </div>
      {haCampo && termine && (
        <p className={`text-xs ${new Date(termine) > new Date() ? 'text-zinc-500' : 'font-semibold text-amber-700 dark:text-amber-400'}`}>
          {new Date(termine) > new Date()
            ? t('Annullabile o modificabile gratis fino a {quando}.', { quando: t.data(termine, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })
            : t('Il termine per annullare dall’app è passato: per cambiare, chiama il centro.')}
        </p>
      )}
      {errore && !aperto && <p className="text-xs font-semibold text-red-700 dark:text-red-400">{errore}</p>}
      {aperto && (
        <div className="space-y-2 rounded-lg bg-orange-50 p-2 dark:bg-orange-950/30">
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            {t('Siete {n} in lista: alle {ora} sono liberi questi campi.', { n: giocatori, ora })}
            {consiglio && haCampo && ` ${t('Per {n} giocatori va bene il campo a {tipo}.', { n: giocatori, tipo: consiglio })}`}
          </p>
          {!posto && <PosizioneRiga {...posizione} citta={!!citta} />}
          {vicini === null ? (
            <p className="text-xs text-zinc-500">{t('Cerco gli orari liberi…')}</p>
          ) : !centro && vicini.length === 0 ? (
            <p className="text-xs text-zinc-500">{t('Nessun centro su The Cap qui vicino: prenota direttamente al campo.')}</p>
          ) : (
            <OpzioniCampi centro={centro} vicini={vicini} ora={ora} durata={durata} giocatori={giocatori || null} scelta={null} onScegli={scegli} soloAllOra />
          )}
          {inCorso && <p className="text-xs text-zinc-500">{t('Prenoto…')}</p>}
          {errore && <p className="text-xs font-semibold text-red-700 dark:text-red-400">{errore}</p>}
        </div>
      )}
    </div>
  )
}
