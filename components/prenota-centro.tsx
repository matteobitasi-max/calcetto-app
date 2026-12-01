'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LogoC } from './logo-c'
import { useT } from './lingua'
import { OpzioniCampi, consigliato, type CentroLiberi, type Scelta } from './opzioni-campi'
import { PosizioneRiga } from './posizione-riga'
import { usePosizione } from './posizione'

type CentroBase = Omit<CentroLiberi, 'perGruppo'>
type Stato = 'prenotato' | 'app' | 'dopo'

// Nel modulo di una nuova partita, sotto il campo: come si gioca con il campo.
//  ✅ Ho già il campo (prenotato per telefono o di persona)
//  📅 Prenota ora su The Cap: ⭐ il campo consigliato per il numero di giocatori, gli altri tipi del centro
//     scelto e i centri vicini su The Cap (vicino al campo scelto o alla città della lega), con gli orari liberi
//  ⏳ Lo prenoto dopo: alla chiusura delle convocazioni arriva il promemoria con il campo consigliato
// Segue il modulo: posto ("campo"), data ("data"), durata, giocatori ("postiDisponibili"), "ripeti".
export function PrenotaCentro({ citta }: { citta?: { lat: number; lon: number } }) {
  const t = useT()
  const box = useRef<HTMLDivElement>(null)
  const [posto, setPosto] = useState<{ placeId: string; lat?: number; lon?: number } | null>(null)
  const [quando, setQuando] = useState({ data: '', durata: 60, ripeti: false, giocatori: null as number | null, ogni: 1, fine: '' })
  const [centro, setCentro] = useState<{ placeId: string; centro: CentroBase | null } | null>(null)
  const [liberi, setLiberi] = useState<{ chiave: string; base: CentroBase | null; centro: Record<string, string[]>; vicini: CentroLiberi[] } | null>(null)
  const [stato, setStato] = useState<Stato | null>(null)
  const [scelta, setScelta] = useState<{ centroId: string; gruppo: string; ora: string } | null>(null)

  // segue il modulo
  useEffect(() => {
    const form = box.current?.closest('form')
    if (!form) return
    const leggi = () => {
      const fd = new FormData(form)
      let p: { placeId: string; lat?: number; lon?: number } | null = null
      try {
        p = JSON.parse(String(fd.get('campo') || 'null'))
      } catch {}
      const automatici = fd.get('postiAutomatici') === 'on'
      const nuovo = {
        data: String(fd.get('data') ?? ''),
        durata: Number(fd.get('durataMinuti')) || 60,
        ripeti: fd.get('ripeti') === 'on',
        giocatori: automatici ? null : Number(fd.get('postiDisponibili')) || null,
        ogni: fd.get('ogniSettimane') === '2' ? 2 : 1,
        fine: String(fd.get('fineData') ?? ''),
      }
      setPosto((x) => (x?.placeId === p?.placeId ? x : p))
      setQuando((x) =>
        x.data === nuovo.data && x.durata === nuovo.durata && x.ripeti === nuovo.ripeti && x.giocatori === nuovo.giocatori && x.ogni === nuovo.ogni && x.fine === nuovo.fine ? x : nuovo,
      )
    }
    const avvio = setTimeout(leggi, 300)
    // anche dopo un tocco (selettori di data, posti…): un attimo dopo, quando i campi nascosti sono aggiornati
    const dopoTocco = () => setTimeout(leggi, 60)
    form.addEventListener('input', leggi)
    form.addEventListener('change', leggi)
    form.addEventListener('click', dopoTocco)
    return () => {
      clearTimeout(avvio)
      form.removeEventListener('input', leggi)
      form.removeEventListener('change', leggi)
      form.removeEventListener('click', dopoTocco)
    }
  }, [])

  // il posto scelto è un centro su The Cap?
  useEffect(() => {
    if (!posto?.placeId) return
    const ctrl = new AbortController()
    fetch(`/api/centri?${new URLSearchParams({ posto: posto.placeId })}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d: { centro: CentroBase | null }) => setCentro({ placeId: posto.placeId, centro: d.centro }))
      .catch(() => {})
    return () => ctrl.abort()
  }, [posto?.placeId])

  // mentre arriva il centro del nuovo posto resta quello di prima (niente salti: "Prenota su" resta scelto)
  const centroOk = posto?.placeId && centro ? centro.centro : null
  const giorno = quando.data.slice(0, 10)
  const ora = quando.data.slice(11, 16)
  // i centri vicini: al campo scelto, altrimenti a dove sono io (se l'ho consentito), altrimenti alla città della lega
  const posizione = usePosizione()
  const riferimento = posto?.lat != null && posto.lon != null ? { lat: posto.lat, lon: posto.lon } : (posizione.punto ?? citta)
  const chiave = giorno ? `${centroOk?.id ?? '-'}|${giorno}|${quando.durata}|${riferimento ? `${riferimento.lat},${riferimento.lon}` : '-'}` : ''
  // "Prenota su The Cap" si può sempre scegliere: senza un centro scelto si propongono le strutture su The Cap

  // il centro scelto, per legarlo agli orari arrivati (letto quando arrivano)
  const centroRef = useRef(centroOk)
  useEffect(() => {
    centroRef.current = centroOk
  })
  // orari liberi del centro scelto e dei centri vicini
  useEffect(() => {
    if (!chiave) return
    const [id, d, durata, punto] = chiave.split('|')
    const ctrl = new AbortController()
    const centroP =
      id !== '-'
        ? fetch(`/api/centri/liberi?${new URLSearchParams({ centro: id, giorno: d, durata })}`, { signal: ctrl.signal }).then((r) => r.json() as Promise<{ perGruppo?: Record<string, string[]> }>)
        : Promise.resolve({ perGruppo: {} })
    const parametri = new URLSearchParams({ giorno: d, durata, escludi: id, ...(punto !== '-' && { lat: punto.split(',')[0], lon: punto.split(',')[1] }) })
    const viciniP = fetch(`/api/centri/vicini?${parametri}`, { signal: ctrl.signal }).then((r) => r.json() as Promise<{ centri?: CentroLiberi[] }>)
    Promise.all([centroP, viciniP])
      .then(([c, v]) => setLiberi({ chiave, base: id !== '-' && centroRef.current?.id === id ? centroRef.current : null, centro: c.perGruppo ?? {}, vicini: v.centri ?? [] }))
      .catch(() => {})
    return () => ctrl.abort()
  }, [chiave])

  // mentre arrivano gli orari nuovi (altro centro, giorno o durata) restano quelli di prima, appena sbiaditi:
  // la lista non sparisce e la scelta si vede subito
  const dati = chiave ? liberi : null
  const aggiorno = !!dati && dati.chiave !== chiave
  const centroLiberi: CentroLiberi | null = dati?.base ? { ...dati.base, perGruppo: dati.centro } : null
  const vicini = dati?.vicini ?? []
  // anche per le partite ricorrenti: diventa una prenotazione fissa (le prossime settimane, fino a 3 mesi)
  const puoPrenotare = true
  // di base: prenota se il campo scelto è un centro su The Cap, altrimenti "ho già il campo"
  // "Prenota su The Cap" solo se il campo scelto è un centro convenzionato; altrimenti Prenotato / Da prenotare
  const statoOra: Stato = stato === 'app' && !centroOk ? 'prenotato' : (stato ?? (centroOk ? 'app' : 'prenotato'))
  const prenota = statoOra === 'app' && puoPrenotare && !!centroOk

  // la scelta in vigore: quella toccata, se ancora libera; altrimenti il consigliato all'ora della partita
  const tutti = [...(centroLiberi ? [centroLiberi] : []), ...vicini]
  const valida = scelta && tutti.some((c) => c.id === scelta.centroId && (c.perGruppo[scelta.gruppo] ?? []).includes(scelta.ora)) && scelta.ora === ora ? scelta : null
  const primoLibero = (c: CentroLiberi) => {
    const g = c.gruppi.find((x) => (c.perGruppo[x.chiave] ?? []).includes(ora))
    return g ? { centro: c, gruppo: g, ora } : null
  }
  const auto = !valida && centroLiberi ? (consigliato([centroLiberi], quando.giocatori, ora, true) ?? primoLibero(centroLiberi)) : null
  const inVigore = valida ?? (auto ? { centroId: auto.centro.id, gruppo: auto.gruppo.chiave, ora } : null)
  const centroScelto = tutti.find((c) => c.id === inVigore?.centroId)
  const gruppoScelto = centroScelto?.gruppi.find((g) => g.chiave === inVigore?.gruppo)

  // prenotazione fissa: settimana per settimana, il campo scelto è libero a quell'ora?
  const chiaveSett = prenota && quando.ripeti && inVigore && giorno ? `${inVigore.centroId}|${inVigore.gruppo}|${giorno}|${inVigore.ora}|${quando.durata}|${quando.ogni}|${quando.fine}` : ''
  const [settimane, setSettimane] = useState<{ chiave: string; lista: { giorno: string; libero: boolean; motivo?: string }[] } | null>(null)
  useEffect(() => {
    if (!chiaveSett) return
    const [centroId, gruppo, g, o, durata, ogni, fine] = chiaveSett.split('|')
    const ctrl = new AbortController()
    fetch(`/api/centri/settimane?${new URLSearchParams({ centro: centroId, gruppo, giorno: g, ora: o, durata, ogni, fine })}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d: { settimane?: { giorno: string; libero: boolean; motivo?: string }[] }) => setSettimane({ chiave: chiaveSett, lista: d.settimane ?? [] }))
      .catch(() => {})
    return () => ctrl.abort()
  }, [chiaveSett])
  const sett = settimane?.chiave === chiaveSett ? settimane.lista : null
  const dataBreve = (d: string) => new Intl.DateTimeFormat(t.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`))

  const scegli = (s: Scelta) => {
    setScelta({ centroId: s.centro.id, gruppo: s.gruppo.chiave, ora: s.ora })
    // un altro centro: diventa il campo della partita
    if (s.centro.id !== centroOk?.id && s.centro.posto) {
      window.dispatchEvent(new CustomEvent('imposta-campo', { detail: { luogo: s.centro.luogo ?? s.centro.nome, campo: s.centro.posto } }))
    }
    // un altro orario: diventa l'ora della partita
    if (s.ora !== ora && giorno) window.dispatchEvent(new CustomEvent('imposta-data', { detail: { name: 'data', value: `${giorno}T${s.ora}` } }))
  }

  const scelte: [Stato, ReactNode, boolean][] = [
    ['prenotato', `✅ ${t('Prenotato')}`, true],
    ...(centroOk
      ? ([
          [
            'app',
            <span key="app" className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
              {t('Prenota su')}
              <LogoC size={16} />
            </span>,
            puoPrenotare,
          ],
        ] as [Stato, ReactNode, boolean][])
      : []),
    ['dopo', `⏳ ${t('Da prenotare')}`, true],
  ]

  return (
    <div ref={box} className="space-y-3 rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-700">
      <p className="font-semibold">🏟️ {t('Il campo')}</p>
      <input type="hidden" name="campoStato" value={prenota ? 'app' : statoOra === 'app' ? 'dopo' : statoOra} />
      <div className={`grid gap-1.5 ${scelte.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {scelte.map(([s, label, ok]) => (
          <button
            key={s}
            type="button"
            disabled={!ok}
            onClick={() => setStato(s)}
            className={`rounded-xl border px-2 py-2 text-xs font-bold leading-tight disabled:opacity-40 ${
              // centro convenzionato: "Prenota su The Cap" arancione pieno
              s === 'app'
                ? `border-orange-500 bg-orange-500 text-white ${prenota ? 'ring-2 ring-orange-300 ring-offset-1 dark:ring-offset-zinc-900' : 'opacity-80'}`
                : statoOra === s && !prenota
                  ? 'border-orange-500 bg-orange-50 text-orange-900 dark:bg-orange-950/40 dark:text-orange-100'
                  : 'border-zinc-300 dark:border-zinc-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {statoOra === 'prenotato' && !prenota && <p className="text-xs text-zinc-500">{t('I giocatori vedranno che il campo è già prenotato.')}</p>}
      {statoOra === 'dopo' && <p className="text-xs text-zinc-500">{t('Quando si chiudono le convocazioni ti avviso con il campo consigliato per quanti siete.')}</p>}

      {prenota && (
        <>
          {inVigore && <input type="hidden" name="centroId" value={inVigore.centroId} />}
          {inVigore && <input type="hidden" name="gruppoCentro" value={inVigore.gruppo} />}
          {!(posto?.lat != null) && <PosizioneRiga {...posizione} citta={!!citta} />}
          {!giorno ? (
            <p className="text-xs text-zinc-500">{t('Scegli il giorno della partita per vedere i campi liberi.')}</p>
          ) : !dati ? (
            <p className="text-xs text-zinc-500">{t('Cerco gli orari liberi…')}</p>
          ) : (
            !centroLiberi && vicini.length === 0 ? (
              <p className="text-xs text-zinc-500">{t('Per ora non ci sono strutture su The Cap qui: scegli “Già prenotato” e prenota direttamente.')}</p>
            ) : (
            <>
              <div className={`transition-opacity duration-150 ${aggiorno ? 'pointer-events-none opacity-60' : ''}`} aria-busy={aggiorno}>
                <OpzioniCampi centro={centroLiberi} vicini={vicini} ora={ora} durata={quando.durata} giocatori={quando.giocatori} scelta={inVigore} onScegli={scegli} />
              </div>
              {centroScelto && gruppoScelto ? (
                <p className="text-xs font-semibold text-green-700 dark:text-green-400">
                  ✅ {t('Prenoti: {campo} alle {ora}', { campo: `${centroScelto.nome} · ${t('Calcio a {n}', { n: gruppoScelto.tipo })}`, ora })}
                  <span className="block font-normal text-zinc-500">
                    {centroScelto.modo === 'auto' ? t('Il campo viene confermato subito.') : t('Il centro conferma la prenotazione: ti arriva una notifica.')}
                    {centroScelto.annullamentoOre
                      ? ` ${t('Annullabile gratis fino a {n} ore prima.', { n: centroScelto.annullamentoOre })}`
                      : ` ${t('Annullabile gratis fino all’inizio.')}`}
                  </span>
                  <span className="mt-0.5 block font-normal text-zinc-600 dark:text-zinc-300">
                    💶 {t('Si paga in struttura')}
                    {centroScelto.pagamento?.length ? `: ${centroScelto.pagamento.map((m) => t(m)).join(', ')}` : ''}
                  </span>
                </p>
              ) : null}
              {/* campo all'aperto scelto, ma il centro ne ha anche di coperti dello stesso tipo: preferenza */}
              {centroScelto && gruppoScelto && !gruppoScelto.coperto && centroScelto.gruppi.some((g) => g.coperto && g.tipo === gruppoScelto.tipo) && (
                <label className="flex items-start gap-2 rounded-lg bg-zinc-50 p-2 text-xs dark:bg-zinc-950">
                  <input type="checkbox" name="preferisciDentro" className="mt-0.5" />
                  <span>
                    🏠 {t('Se si libera, preferisco un campo coperto')}
                    <span className="block text-zinc-500">{t('Il centro lo vede e, se può, ti sposta: ti arriva una notifica.')}</span>
                  </span>
                </label>
              )}
              {quando.ripeti && centroScelto && gruppoScelto && (
                <div className="space-y-1.5 rounded-lg bg-sky-50 p-2.5 text-xs dark:bg-sky-950/40">
                  <p className="font-bold">
                    🔁 {t('Prenotazione fissa: le prossime {n} partite', { n: sett?.length ?? '…' })}
                    {sett?.length ? ` (${t('fino al {data}', { data: dataBreve(sett.at(-1)!.giorno) })})` : ''}
                  </p>
                  {sett === null ? (
                    <p className="text-zinc-500">{t('Controllo le settimane…')}</p>
                  ) : (
                    <>
                      <p>
                        ✅ {t('{n} libere', { n: sett.filter((x) => x.libero).length })}
                        {sett.some((x) => !x.libero) && ` · ❌ ${t('{n} da prenotare a parte', { n: sett.filter((x) => !x.libero).length })}`}
                      </p>
                      {sett
                        .filter((x) => !x.libero)
                        .map((x) => (
                          <p key={x.giorno} className="text-zinc-600 dark:text-zinc-300">
                            ❌ {dataBreve(x.giorno)}: {x.motivo === 'occupato' ? t('campo occupato') : x.motivo}
                          </p>
                        ))}
                      <p className="text-zinc-500">{t('Il centro riceve una sola richiesta per tutte. Prima della scadenza ti ricordo di rinnovarla.')}</p>
                    </>
                  )}
                </div>
              )}
              {!(centroScelto && gruppoScelto) && (
                <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                  {centroLiberi ? `👆 ${t('Scegli un campo dall’elenco o un altro orario.')}` : `👆 ${t('Scegli un campo dall’elenco.')}`}
                </p>
              )}
            </>
            )
          )}
        </>
      )}
    </div>
  )
}
