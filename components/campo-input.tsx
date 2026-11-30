'use client'

import { useEffect, useRef, useState } from 'react'
import type { Campo } from '@/lib/campo'
import { linkMappa } from '@/lib/campo'
import { inputClass } from './ui-classes'
import { useT } from './lingua'
import { cambiaCentroPreferito } from '@/app/actions'
import { usePosizione } from './posizione'
import { LogoC } from './logo-c'

export type CampoUsato = { luogo: string; campo?: Campo }
type Suggerimento = { id: string; nome: string; dettaglio?: string }
type Vicino = Campo & { nome: string; km: number; thecap: boolean }

const nuovaSessione = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/[^\w-]/g, '')

// Il campo della partita: si scrive come prima oppure si sceglie un posto vero. Mentre si scrive compaiono
// i campi già usati dalla lega e (con la ricerca di Google Maps accesa) i posti trovati su Google.
// Scelto un posto, si salvano anche indirizzo e coordinate (campo nascosto "campo"): così la partita ha il
// link alla mappa e il meteo del campo. Cambiando il testo a mano, il posto scelto si scollega.
export function CampoInput({
  defaultLuogo,
  defaultCampo,
  usati = [],
  preferiti: preferitiIniziali,
  ricerca,
  placeholder,
  maxLength,
}: {
  defaultLuogo?: string
  defaultCampo?: Campo | null
  usati?: CampoUsato[]
  /** "I miei centri" (preferiti dell'utente): in cima all'elenco, con la stella per aggiungere o togliere. */
  preferiti?: CampoUsato[]
  ricerca: boolean
  placeholder?: string
  maxLength?: number
}) {
  const t = useT()
  const [testo, setTesto] = useState(defaultLuogo ?? '')
  const [campo, setCampo] = useState<Campo | null>(defaultCampo ?? null)
  const [aperto, setAperto] = useState(false)
  const [trovati, setTrovati] = useState<Suggerimento[]>([])
  const [cerco, setCerco] = useState(false)
  const [errore, setErrore] = useState(false)
  const sessione = useRef(nuovaSessione())
  const box = useRef<HTMLDivElement>(null)
  const campoNascosto = useRef<HTMLInputElement>(null)
  const [preferiti, setPreferiti] = useState<CampoUsato[] | undefined>(preferitiIniziali)
  const [salvoStella, setSalvoStella] = useState(false)
  // "📍 Vicino a me": i campi più vicini a dove sono (prima i centri su The Cap)
  const posizione = usePosizione()
  const qui = posizione.punto
  const [vicinoChiesto, setVicinoChiesto] = useState(false)
  const [vicini, setVicini] = useState<{ da: string; lista: Vicino[] | null } | null>(null)
  const chiaveVicini = vicinoChiesto && qui ? `${qui.lat},${qui.lon}` : ''
  useEffect(() => {
    if (!chiaveVicini) return
    const [lat, lon] = chiaveVicini.split(',')
    const ctrl = new AbortController()
    fetch(`/api/campi?${new URLSearchParams({ vicino: '1', lat, lon })}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d: { vicini?: Vicino[] }) => setVicini({ da: chiaveVicini, lista: d.vicini ?? [] }))
      .catch(() => {
        if (!ctrl.signal.aborted) setVicini({ da: chiaveVicini, lista: [] })
      })
    return () => ctrl.abort()
  }, [chiaveVicini])
  const viciniOra = vicini?.da === chiaveVicini ? vicini.lista : null
  const chiediVicini = () => {
    setVicinoChiesto(true)
    setAperto(true)
    if (!qui) posizione.chiedi()
  }

  // un altro pezzo della pagina può scegliere il campo (es. un centro vicino su The Cap):
  // window.dispatchEvent(new CustomEvent('imposta-campo', { detail: { luogo, campo } }))
  useEffect(() => {
    const imposta = (e: Event) => {
      const d = (e as CustomEvent<CampoUsato>).detail
      if (!d?.luogo) return
      setTesto(d.luogo)
      setCampo(d.campo ?? null)
      setAperto(false)
      setTimeout(() => campoNascosto.current?.form?.dispatchEvent(new Event('input', { bubbles: true })), 0)
    }
    window.addEventListener('imposta-campo', imposta)
    return () => window.removeEventListener('imposta-campo', imposta)
  }, [])

  const stesso = (a: CampoUsato, b: CampoUsato) =>
    a.campo?.placeId && b.campo?.placeId ? a.campo.placeId === b.campo.placeId : a.luogo.trim().toLowerCase() === b.luogo.trim().toLowerCase()
  const attuale: CampoUsato | null = testo.trim() ? { luogo: testo.trim(), ...(campo && { campo }) } : null
  const preferito = !!(attuale && preferiti?.some((x) => stesso(x, attuale)))
  const stella = async () => {
    if (!attuale || salvoStella) return
    setSalvoStella(true)
    try {
      const ora = await cambiaCentroPreferito(attuale.luogo, attuale.campo ? JSON.stringify(attuale.campo) : null)
      setPreferiti((l) => (ora ? [attuale, ...(l ?? [])] : (l ?? []).filter((x) => !stesso(x, attuale))))
    } finally {
      setSalvoStella(false)
    }
  }

  // il modulo deve accorgersi della scelta (pillola "Salva"): si avvisa dopo che i campi sono aggiornati
  const avvisaModulo = () => setTimeout(() => campoNascosto.current?.form?.dispatchEvent(new Event('input', { bubbles: true })), 0)

  // ricerca su Google, mezzo secondo dopo l'ultima lettera
  useEffect(() => {
    const q = testo.trim()
    if (!ricerca || !aperto || campo || q.length < 3) return
    const ctrl = new AbortController()
    const attesa = setTimeout(async () => {
      setCerco(true)
      setErrore(false)
      try {
        // con la posizione consentita i suggerimenti partono da dove sono (altrimenti dalla città della lega)
        const dove = qui ? { lat: String(qui.lat), lon: String(qui.lon) } : null
        const r = await fetch(`/api/campi?${new URLSearchParams({ q, s: sessione.current, ...dove })}`, { signal: ctrl.signal })
        const dati = (await r.json()) as { suggerimenti?: Suggerimento[] }
        if (!r.ok) throw new Error()
        setTrovati(dati.suggerimenti ?? [])
      } catch {
        if (!ctrl.signal.aborted) setErrore(true)
      } finally {
        if (!ctrl.signal.aborted) setCerco(false)
      }
    }, 450)
    return () => {
      clearTimeout(attesa)
      ctrl.abort()
    }
  }, [testo, aperto, campo, ricerca, qui])

  // toccando fuori si chiude
  useEffect(() => {
    if (!aperto) return
    const chiudi = (e: MouseEvent | TouchEvent) => {
      if (!box.current?.contains(e.target as Node)) setAperto(false)
    }
    document.addEventListener('mousedown', chiudi)
    document.addEventListener('touchstart', chiudi)
    return () => {
      document.removeEventListener('mousedown', chiudi)
      document.removeEventListener('touchstart', chiudi)
    }
  }, [aperto])

  const q = testo.trim().toLowerCase()
  // i risultati di Google valgono solo mentre si cerca (non dopo una scelta o con meno di 3 lettere)
  const cercaAttiva = ricerca && aperto && !campo && q.length >= 3
  const trovatiOra = cercaAttiva ? trovati : []
  const cercoOra = cercaAttiva && cerco
  const erroreOra = cercaAttiva && errore
  const filtro = (u: CampoUsato) => u.luogo.toLowerCase() !== q && (!q || u.luogo.toLowerCase().includes(q))
  const mieiFiltrati = (preferiti ?? []).filter(filtro).slice(0, 6)
  const giaUsati = usati.filter((u) => filtro(u) && !(preferiti ?? []).some((x) => stesso(x, u))).slice(0, 4)

  const scegliUsato = (u: CampoUsato) => {
    setTesto(u.luogo)
    setCampo(u.campo ?? null)
    setAperto(false)
    avvisaModulo()
  }

  const scegliTrovato = async (s: Suggerimento) => {
    setAperto(false)
    setTesto(s.nome)
    setCerco(true)
    try {
      const r = await fetch(`/api/campi?${new URLSearchParams({ id: s.id, s: sessione.current })}`)
      const dati = (await r.json()) as { posto?: Campo & { nome: string } }
      if (r.ok && dati.posto) {
        const { nome, ...posto } = dati.posto
        setTesto(nome || s.nome)
        setCampo(posto)
      }
    } catch {
      // resta il nome scritto
    } finally {
      setCerco(false)
      // la scelta chiude la sessione di Google: la prossima ricerca ne apre un'altra
      sessione.current = nuovaSessione()
      avvisaModulo()
    }
  }

  const scegliVicino = (v: Vicino) => {
    setTesto(v.nome)
    setCampo({ placeId: v.placeId, lat: v.lat, lon: v.lon, ...(v.indirizzo && { indirizzo: v.indirizzo }) })
    setAperto(false)
    setVicinoChiesto(false)
    avvisaModulo()
  }
  // il pulsante "Vicino a me" c'è finché non si sta scrivendo un nome (o con la lista già aperta)
  const mostraVicino = ricerca && !campo && (q.length < 3 || vicinoChiesto)
  const mostra = aperto && (mostraVicino || mieiFiltrati.length > 0 || giaUsati.length > 0 || trovatiOra.length > 0 || cercoOra || erroreOra)

  return (
    <div ref={box} className="relative">
      <input
        name="luogo"
        required
        autoComplete="off"
        maxLength={maxLength}
        placeholder={placeholder ?? (ricerca ? t('Cerca il centro sportivo…') : t('Centro sportivo…'))}
        value={testo}
        onChange={(e) => {
          setTesto(e.target.value)
          setCampo(null)
          setAperto(true)
        }}
        onFocus={() => setAperto(true)}
        className={inputClass}
      />
      <input ref={campoNascosto} type="hidden" name="campo" value={campo ? JSON.stringify(campo) : ''} />

      {preferiti && attuale && (
        <button
          type="button"
          onClick={stella}
          disabled={salvoStella}
          className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
            preferito ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          {preferito ? `⭐ ${t('Tra i miei centri')}` : `☆ ${t('Aggiungi ai miei centri')}`}
        </button>
      )}
      {campo && (
        <p className="mt-1 flex items-center gap-2 text-xs text-zinc-500">
          <span className="min-w-0 flex-1 truncate">📍 {campo.indirizzo ?? t('Posizione sulla mappa')}</span>
          <a href={linkMappa(testo, campo)} target="_blank" rel="noopener noreferrer" className="shrink-0 font-medium text-green-700 hover:underline dark:text-green-400">
            {t('Mappa')} ↗
          </a>
          <button
            type="button"
            onClick={() => {
              setCampo(null)
              avvisaModulo()
            }}
            aria-label={t('Togli il posto sulla mappa')}
            className="shrink-0 rounded px-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            ✕
          </button>
        </p>
      )}

      {mostra && (
        <div role="listbox" className="absolute inset-x-0 z-30 mt-1 max-h-80 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {mostraVicino && (
            <>
              {!vicinoChiesto ? (
                <button type="button" onClick={chiediVicini} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left font-semibold text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950/40">
                  <span aria-hidden>📍</span>
                  {t('Vicino a me')}
                </button>
              ) : (
                <>
                  <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-green-700 dark:text-green-400">📍 {t('Vicino a te')}</p>
                  {posizione.stato === 'negata' ? (
                    <p className="px-3 py-2 text-xs text-zinc-500">{t('Posizione non consentita: puoi attivarla nelle impostazioni del telefono.')}</p>
                  ) : posizione.stato === 'non-disponibile' ? (
                    <p className="px-3 py-2 text-xs text-zinc-500">{t('Posizione non disponibile, riprova.')}</p>
                  ) : !qui ? (
                    <p className="px-3 py-2 text-zinc-500">{t('Cerco dove sei…')}</p>
                  ) : viciniOra === null ? (
                    <p className="px-3 py-2 text-zinc-500">{t('Cerco…')}</p>
                  ) : viciniOra.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-zinc-500">{t('Nessun campo trovato qui vicino: scrivi il nome.')}</p>
                  ) : (
                    viciniOra.map((v) => (
                      <button key={`v-${v.placeId}`} type="button" role="option" aria-selected={false} onClick={() => scegliVicino(v)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800">
                        <span aria-hidden className="flex w-5 justify-center">{v.thecap ? <LogoC size={16} /> : '📍'}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{v.nome}</span>
                          <span className="block truncate text-xs text-zinc-500">
                            {v.thecap ? `${t('Prenotabile su The Cap')} · ` : ''}
                            {v.indirizzo}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-500">{String(v.km).replace('.', ',')} km</span>
                      </button>
                    ))
                  )}
                  {viciniOra?.some((v) => !v.thecap) && <p className="px-3 pb-1 text-right text-[10px] text-zinc-400">powered by Google</p>}
                </>
              )}
            </>
          )}
          {mieiFiltrati.length > 0 && (
            <>
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">⭐ {t('I miei centri')}</p>
              {mieiFiltrati.map((u) => (
                <button key={`m-${u.luogo}`} type="button" role="option" aria-selected={false} onClick={() => scegliUsato(u)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800">
                  <span aria-hidden>⭐</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{u.luogo}</span>
                    {u.campo?.indirizzo && <span className="block truncate text-xs text-zinc-500">{u.campo.indirizzo}</span>}
                  </span>
                </button>
              ))}
            </>
          )}
          {giaUsati.length > 0 && (
            <>
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t('Campi già usati')}</p>
              {giaUsati.map((u) => (
                <button key={u.luogo} type="button" role="option" aria-selected={false} onClick={() => scegliUsato(u)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800">
                  <span aria-hidden>{u.campo ? '📍' : '🏟️'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{u.luogo}</span>
                    {u.campo?.indirizzo && <span className="block truncate text-xs text-zinc-500">{u.campo.indirizzo}</span>}
                  </span>
                </button>
              ))}
            </>
          )}
          {(trovatiOra.length > 0 || cercoOra || erroreOra) && (
            <>
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t('Sulla mappa')}</p>
              {trovatiOra.map((s) => (
                <button key={s.id} type="button" role="option" aria-selected={false} onClick={() => scegliTrovato(s)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800">
                  <span aria-hidden>📍</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.nome}</span>
                    {s.dettaglio && <span className="block truncate text-xs text-zinc-500">{s.dettaglio}</span>}
                  </span>
                </button>
              ))}
              {cercoOra && trovatiOra.length === 0 && <p className="px-3 py-2 text-zinc-500">{t('Cerco…')}</p>}
              {erroreOra && <p className="px-3 py-2 text-zinc-500">{t('Ricerca non disponibile: scrivi il nome del campo.')}</p>}
              {/* i risultati di Google vanno indicati come tali */}
              <p className="px-3 pb-1 pt-2 text-right text-[10px] text-zinc-400">powered by Google</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
