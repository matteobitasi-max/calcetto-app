'use client'

import { useActionState, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from 'react'
import type { AllenatoreCentro } from '@/lib/centro'
import {
  aggiungiAllenatore,
  cambiaAllenatoreGruppo,
  creaGruppo,
  eliminaTesseratoCentro,
  impostaClubAllenatore,
  nuovoTesserato,
  spostaTesserato,
  togliAllenatore,
  importaTesserati,
  segnaSollecitato,
  spuntaCertificato,
  togliSpuntaCertificato,
  approvaCertificatoCentro,
  rifiutaCertificatoCentro,
  type EsitoImportTesserati,
  type RigaTesserato,
} from '@/app/tesserati-actions'

// Gestionale › Tesserati, la parte interattiva: la lavagna dei gruppi (trascina i tesserati da una colonna
// all'altra; sul telefono "Sposta in…"), gli allenatori e i moduli per nuovi gruppi e tesserati.

const input = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950'
const bottone = 'rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-60'

type TesseratoLavagna = {
  id: string
  nome: string
  eta: number | null
  genitore: boolean
  gruppi: string[]
  certificato: {
    stato: 'valido' | 'in_scadenza' | 'scaduto' | 'mancante'
    scadenza?: string
    id?: string
    aMano?: boolean
    tipo?: 'agonistico' | 'non_agonistico'
    // lettura automatica: 'ok' letto e verificato, 'dubbio' da controllare (motivo in note), 'approvato' dal centro
    verifica?: 'ok' | 'dubbio' | 'approvato' | null
    note?: string | null
  }
  dataNascita?: string | null
  email?: string | null
  telefono?: string | null
  account?: boolean
  pagamenti?: { scaduti: number; importoScaduto: number; daPagare: number; inArrivo: number; pagati: number }
}

// Pallino di stato: verde certificato valido e nessun pagamento scaduto, arancio se manca una delle due, rosso se mancano entrambe.
const certificatoOk = (t: TesseratoLavagna) => (t.certificato.stato === 'valido' || t.certificato.stato === 'in_scadenza') && t.certificato.verifica !== 'dubbio'
const daControllare = (t: TesseratoLavagna) => t.certificato.verifica === 'dubbio' && !!t.certificato.id
const pagamentiOk = (t: TesseratoLavagna) => !t.pagamenti?.scaduti
function Pallino({ t }: { t: TesseratoLavagna }) {
  const ok = Number(certificatoOk(t)) + Number(pagamentiOk(t))
  const [colore, testo] =
    ok === 2
      ? ['bg-green-500', 'Tutto in regola']
      : ok === 1
        ? ['bg-orange-500', certificatoOk(t) ? 'Pagamento scaduto' : daControllare(t) ? 'Certificato medico da controllare' : 'Certificato medico assente o scaduto']
        : ['bg-red-600', 'Certificato medico e pagamenti da sistemare']
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${colore}`} title={testo} aria-label={testo} />
}
const euro = (c: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(c / 100)

type GruppoLavagna = {
  id: string
  nome: string
  allenatori: string[]
  allenatoreKey?: string
}

const DA_ASSEGNARE = '__da-assegnare'

// La spunta del certificato medico: il centro segna a mano chi lo ha consegnato in segreteria (tipo e scadenza,
// di base tra un anno) o toglie la spunta messa a mano. Un certificato caricato con il file non si toglie da qui.
const traUnAnno = () => {
  const d = new Date()
  d.setFullYear(d.getFullYear() + 1)
  return d.toISOString().slice(0, 10)
}
function SpuntaCertificato({ t, conTesto = false }: { t: TesseratoLavagna; conTesto?: boolean }) {
  const [aperta, setAperta] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const [inCorso, avvia] = useTransition()
  const finestra = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (aperta) finestra.current?.showModal()
  }, [aperta])
  const dubbio = daControllare(t)
  const ok = certificatoOk(t)
  const scade = t.certificato.scadenza?.split('-').reverse().join('/')
  const testo = dubbio ? 'Da controllare' : ok ? `Certificato al ${scade}` : t.certificato.stato === 'scaduto' ? 'Certificato scaduto' : 'Certificato assente'
  const decidi = (azione: () => Promise<{ error?: string } | undefined>) =>
    avvia(async () => {
      setErrore(null)
      const r = await azione()
      if (r?.error) setErrore(r.error)
      else finestra.current?.close()
    })
  const salva = (fd: FormData) =>
    avvia(async () => {
      setErrore(null)
      const r = await spuntaCertificato(t.id, String(fd.get('tipo')) as 'agonistico' | 'non_agonistico', String(fd.get('scadenza')))
      if (r?.error) setErrore(r.error)
      else finestra.current?.close()
    })
  return (
    <>
      <button
        type="button"
        onClick={() => setAperta(true)}
        title={
          dubbio
            ? `Certificato da controllare: ${t.certificato.note ?? ''}`
            : ok
              ? `Certificato medico valido fino al ${scade}${t.certificato.aMano ? ' (consegnato in segreteria)' : t.certificato.verifica === 'ok' ? ' (letto e verificato)' : ''}`
              : 'Spunta se ha consegnato il certificato'
        }
        className={`flex shrink-0 items-center gap-1.5 rounded-md text-xs font-semibold hover:opacity-80 ${dubbio ? 'text-amber-600 dark:text-amber-400' : ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
      >
        <span
          aria-hidden
          className={`flex h-4 w-4 items-center justify-center rounded border-2 text-[10px] font-black leading-none ${dubbio ? 'border-amber-500 bg-amber-500 text-white' : ok ? 'border-green-600 bg-green-600 text-white' : 'border-red-500'}`}
        >
          {dubbio ? '!' : ok ? '✓' : ''}
        </span>
        <span className={conTesto ? '' : 'hidden sm:inline'}>{testo}</span>
      </button>
      {aperta && (
        <dialog
          ref={finestra}
          onClose={() => setAperta(false)}
          onClick={(e) => e.target === finestra.current && finestra.current?.close()}
          className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-stone-900 backdrop:bg-black/50 dark:bg-zinc-900 dark:text-zinc-100"
        >
          <form action={salva} className="space-y-3 p-5">
            <div>
              <h2 className="font-bold">Certificato medico</h2>
              <p className="text-sm text-stone-500">{t.nome}</p>
            </div>
            {dubbio && t.certificato.id && (
              <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="font-semibold">⚠️ Da controllare</p>
                {t.certificato.note && <p>{t.certificato.note}</p>}
                <a href={`/api/certificato/${t.certificato.id}`} target="_blank" rel="noopener" className="inline-block font-semibold underline">
                  📎 Apri il file
                </a>
                <p className="text-xs">Se va bene, controlla tipo e scadenza e approva. Se no, rifiutalo: la famiglia riceve una notifica per caricarne un altro.</p>
                <div className="grid grid-cols-2 gap-2">
                  <select name="tipo-ok" defaultValue={t.certificato.tipo ?? 'non_agonistico'} className={input}>
                    <option value="non_agonistico">Non agonistico</option>
                    <option value="agonistico">Agonistico</option>
                  </select>
                  <input name="scadenza-ok" type="date" defaultValue={t.certificato.scadenza} className={input} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={inCorso}
                    onClick={(e) => {
                      const f = e.currentTarget.form!
                      const id = t.certificato.id!
                      const tipo = (f.elements.namedItem('tipo-ok') as HTMLSelectElement).value as 'agonistico' | 'non_agonistico'
                      const scadenza = (f.elements.namedItem('scadenza-ok') as HTMLInputElement).value
                      decidi(() => approvaCertificatoCentro(id, tipo, scadenza))
                    }}
                    className="rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                  >
                    ✓ Approva
                  </button>
                  <button
                    type="button"
                    disabled={inCorso}
                    onClick={() => {
                      const motivo = prompt('Perché lo rifiuti? (lo legge la famiglia)', t.certificato.note ?? '')
                      if (motivo === null) return
                      const id = t.certificato.id!
                      decidi(() => rifiutaCertificatoCentro(id, motivo))
                    }}
                    className="rounded-xl border border-red-300 px-4 py-2 text-sm font-bold text-red-600 disabled:opacity-60 dark:border-red-800"
                  >
                    Rifiuta
                  </button>
                </div>
              </div>
            )}
            {ok && (
              <p className="rounded-xl bg-green-50 p-2.5 text-sm text-green-900 dark:bg-green-950 dark:text-green-200">
                ✓ Valido fino al {scade}
                {t.certificato.aMano
                  ? ' · consegnato in segreteria'
                  : t.certificato.verifica === 'ok'
                    ? ' · letto e verificato in automatico'
                    : t.certificato.verifica === 'approvato'
                      ? ' · controllato dal centro'
                      : ' · caricato con il file'}
              </p>
            )}
            <p className="text-sm text-stone-600 dark:text-zinc-300">
              {ok || dubbio ? 'Ne ha consegnato uno in segreteria? Aggiorna la scadenza:' : 'Spunta se lo ha consegnato in segreteria:'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-0.5 text-xs text-stone-500">
                Tipo
                <select name="tipo" defaultValue="non_agonistico" className={input}>
                  <option value="non_agonistico">Non agonistico</option>
                  <option value="agonistico">Agonistico</option>
                </select>
              </label>
              <label className="space-y-0.5 text-xs text-stone-500">
                Valido fino al
                <input name="scadenza" type="date" required defaultValue={traUnAnno()} className={input} />
              </label>
            </div>
            {errore && <p className="text-xs font-semibold text-red-600">{errore}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={inCorso} className={bottone}>
                {inCorso ? 'Salvo…' : '✓ Consegnato'}
              </button>
              <button type="button" onClick={() => finestra.current?.close()} className="rounded-xl px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
                Annulla
              </button>
              {t.certificato.aMano && (
                <button
                  type="button"
                  disabled={inCorso}
                  onClick={() =>
                    confirm('Togliere la spunta del certificato consegnato a mano?') &&
                    avvia(async () => {
                      await togliSpuntaCertificato(t.id)
                      finestra.current?.close()
                    })
                  }
                  className="ml-auto rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  Togli la spunta
                </button>
              )}
            </div>
          </form>
        </dialog>
      )}
    </>
  )
}

// Tutti gli iscritti in un riquadro che scorre: nome, età, gruppi, certificato; cerca e filtra per gruppo.
export function ElencoIscritti({ tesserati, gruppi }: { tesserati: TesseratoLavagna[]; gruppi: { id: string; nome: string }[] }) {
  const [cerca, setCerca] = useState('')
  // i gruppi scelti nel filtro (anche più di uno; DA_ASSEGNARE = chi non ha gruppo); vuoto = tutti
  const [scelti, setScelti] = useState<string[]>([])
  const [aperto, setAperto] = useState(false)
  // la scheda del tesserato, aperta toccando il nome
  const [scheda, setScheda] = useState<string | null>(null)
  const [, avviaScheda] = useTransition()
  const aperta = tesserati.find((t) => t.id === scheda)
  const filtro = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aperto) return
    const chiudi = (e: PointerEvent) => !filtro.current?.contains(e.target as Node) && setAperto(false)
    document.addEventListener('pointerdown', chiudi)
    return () => document.removeEventListener('pointerdown', chiudi)
  }, [aperto])
  const cambia = (id: string) => setScelti((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))
  const nome = new Map(gruppi.map((g) => [g.id, g.nome]))
  const lista = useMemo(() => {
    const q = cerca.trim().toLowerCase()
    return tesserati
      .filter((t) => !scelti.length || (scelti.includes(DA_ASSEGNARE) && t.gruppi.length === 0) || t.gruppi.some((g) => scelti.includes(g)))
      .filter((t) => !q || t.nome.toLowerCase().includes(q))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
  }, [tesserati, cerca, scelti])
  return (
    <section className="flex flex-col gap-2.5 rounded-2xl border border-stone-200 bg-white p-3 lg:h-[calc(100dvh-14rem)] lg:min-h-[28rem] dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">Iscritti</h2>
        <span className="rounded-full bg-stone-100 px-2 text-xs tabular-nums text-stone-600 dark:bg-zinc-800 dark:text-zinc-300">
          {lista.length === tesserati.length ? tesserati.length : `${lista.length} / ${tesserati.length}`}
        </span>
      </div>
      <div className="flex gap-2">
        <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca per nome…" className={`${input} min-w-0 flex-1`} />
        {/* filtro per gruppi: uno o più insieme */}
        <div ref={filtro} className="relative">
          <button
            type="button"
            onClick={() => setAperto((x) => !x)}
            aria-label="Filtra per gruppo"
            aria-expanded={aperto}
            className={`relative flex h-full items-center justify-center rounded-xl border px-3 ${
              scelti.length ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300' : 'border-stone-300 text-stone-600 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
            }`}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            {scelti.length > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white">{scelti.length}</span>
            )}
          </button>
          {aperto && (
            <div className="absolute right-0 top-full z-20 mt-1.5 w-56 rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
              <p className="px-2 pb-1 pt-0.5 text-xs font-semibold text-stone-500">Gruppi</p>
              {[...gruppi, { id: DA_ASSEGNARE, nome: 'Da assegnare' }].map((g) => (
                <label key={g.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-stone-100 dark:hover:bg-zinc-800">
                  <input type="checkbox" checked={scelti.includes(g.id)} onChange={() => cambia(g.id)} className="h-4 w-4 accent-orange-500" />
                  <span className="min-w-0 flex-1 truncate">{g.nome}</span>
                  <span className="text-xs tabular-nums text-stone-400">{g.id === DA_ASSEGNARE ? tesserati.filter((t) => !t.gruppi.length).length : tesserati.filter((t) => t.gruppi.includes(g.id)).length}</span>
                </label>
              ))}
              {scelti.length > 0 && (
                <button type="button" onClick={() => setScelti([])} className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-orange-700 hover:bg-stone-100 dark:text-orange-400 dark:hover:bg-zinc-800">
                  Togli i filtri (tutti)
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-stone-500">{tesserati.length ? 'Nessuno con questi filtri.' : 'Ancora nessun iscritto.'}</p>
      ) : (
        <ul className="-mx-1 max-h-[60vh] flex-1 divide-y divide-stone-100 overflow-y-auto overscroll-contain px-1 lg:max-h-none dark:divide-zinc-800">
          {lista.map((t) => {
            return (
              <li key={t.id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <button type="button" onClick={() => setScheda(t.id)} className="font-semibold hover:text-orange-700 hover:underline dark:hover:text-orange-400">
                    {t.nome}
                  </button>
                  {t.eta != null && <span className="text-stone-500"> · {t.eta}</span>}
                  <span className="ml-2 text-xs text-stone-500">
                    {t.gruppi.length ? t.gruppi.map((g) => nome.get(g) ?? 'gruppo').join(', ') : <span className="text-amber-700 dark:text-amber-400">Da assegnare</span>}
                  </span>
                </span>
                {/* certificato medico: spuntato (verde) se c'è ed è valido, vuoto (rosso) se manca o è scaduto; si spunta a mano */}
                <SpuntaCertificato t={t} />
                {/* il file caricato: si apre e si stampa (o si salva in PDF) */}
                <span className="w-5 shrink-0 text-center">
                  {t.certificato.id && (
                    <a href={`/api/certificato/${t.certificato.id}?stampa=1`} target="_blank" rel="noopener" title="Apri e stampa il certificato" className="text-base hover:opacity-70">
                      📎
                    </a>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {aperta && (
        <SchedaTesserato
          t={aperta}
          gruppi={gruppi}
          chiudi={() => setScheda(null)}
          aggiungi={(g) => avviaScheda(() => spostaTesserato(aperta.id, null, g))}
          togli={(g) => avviaScheda(() => spostaTesserato(aperta.id, g, null))}
          elimina={() => {
            if (!confirm(`Eliminare ${aperta.nome} dai tesserati? Esce da tutti i gruppi.`)) return
            setScheda(null)
            avviaScheda(() => eliminaTesseratoCentro(aperta.id, aperta.gruppi))
          }}
        />
      )}
    </section>
  )
}

export function LavagnaTesserati({ tesserati, gruppi, allenatori }: { tesserati: TesseratoLavagna[]; gruppi: GruppoLavagna[]; allenatori: { key: string; nome: string }[] }) {
  // le modifiche si vedono subito; il server conferma (e la pagina si aggiorna) subito dopo, o si torna indietro
  type Modifica = { id: string; da: string | null; a: string | null } | { elimina: string }
  const [locale, applica] = useOptimistic(tesserati, (l: TesseratoLavagna[], m: Modifica) =>
    'elimina' in m
      ? l.filter((x) => x.id !== m.elimina)
      : l.map((t) =>
          t.id !== m.id
            ? t
            : {
                ...t,
                gruppi: [...new Set([...t.gruppi.filter((g) => g !== m.da), ...(m.a ? [m.a] : [])])],
              },
        ),
  )
  const [cerca, setCerca] = useState('')
  const [sopra, setSopra] = useState<string | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [, avvia] = useTransition()
  const trascinato = useRef<{ id: string; da: string | null } | null>(null)
  const [scheda, setScheda] = useState<string | null>(null)
  const aperta = locale.find((t) => t.id === scheda)

  const filtrati = useMemo(() => {
    const q = cerca.trim().toLowerCase()
    return q ? locale.filter((t) => t.nome.toLowerCase().includes(q)) : locale
  }, [locale, cerca])

  const muovi = (id: string, da: string | null, a: string | null) => {
    if (da === a) return
    setErrore(null)
    avvia(async () => {
      applica({ id, da, a })
      try {
        await spostaTesserato(id, da, a)
      } catch {
        setErrore('Non sono riuscito a spostarlo: riprova.')
      }
    })
  }

  const colonne: {
    id: string
    nome: string
    sotto?: string
    allenatoreKey?: string
    lista: TesseratoLavagna[]
  }[] = [
    {
      id: DA_ASSEGNARE,
      nome: 'Da assegnare',
      sotto: 'Iscritti senza gruppo',
      lista: filtrati.filter((t) => t.gruppi.length === 0),
    },
    ...gruppi.map((g) => ({
      id: g.id,
      nome: g.nome,
      sotto: g.allenatori.length ? `🧢 ${g.allenatori.join(', ')}` : 'Senza allenatore',
      allenatoreKey: g.allenatoreKey,
      lista: filtrati.filter((t) => t.gruppi.includes(g.id)),
    })),
  ]

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold">Gruppi</h2>
        <span className="text-xs text-stone-500">Trascina un tesserato in un altro gruppo (sul telefono: “Sposta in…”).</span>
        <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="🔍 Cerca un tesserato…" className={`${input} sm:ml-auto sm:max-w-xs`} />
      </div>
      {errore && <p className="text-sm font-semibold text-red-600">{errore}</p>}
      {gruppi.length === 0 && <p className="text-sm text-stone-500">Crea il primo gruppo (es. “Under 12”) qui sopra.</p>}
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 xl:grid-cols-4">
        {colonne.map((c) => {
          const verso = c.id === DA_ASSEGNARE ? null : c.id
          return (
            <div
              key={c.id}
              onDragOver={(e) => {
                e.preventDefault()
                setSopra(c.id)
              }}
              onDragLeave={() => setSopra((x) => (x === c.id ? null : x))}
              onDrop={(e) => {
                e.preventDefault()
                setSopra(null)
                const t = trascinato.current
                trascinato.current = null
                if (t) muovi(t.id, t.da, verso)
              }}
              className={`w-72 shrink-0 snap-start space-y-2 rounded-2xl border-2 p-3 transition lg:w-auto ${
                sopra === c.id
                  ? 'border-orange-400 bg-orange-50 dark:bg-orange-950/30'
                  : c.id === DA_ASSEGNARE
                    ? 'border-dashed border-stone-300 bg-stone-50 dark:border-zinc-700 dark:bg-zinc-900/50'
                    : 'border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
              }`}
            >
              <div>
                <p className="flex items-center justify-between font-bold">
                  {c.nome} <span className="rounded-full bg-stone-100 px-2 text-xs tabular-nums text-stone-600 dark:bg-zinc-800 dark:text-zinc-300">{c.lista.length}</span>
                </p>
                {c.id !== DA_ASSEGNARE ? (
                  <select
                    aria-label={`Allenatore di ${c.nome}`}
                    value={c.allenatoreKey ?? ''}
                    onChange={(e) => e.target.value && avvia(() => cambiaAllenatoreGruppo(c.id, e.target.value))}
                    className="mt-1 w-full rounded-lg border border-stone-200 bg-transparent px-2 py-1 text-xs text-stone-600 dark:border-zinc-700 dark:text-zinc-300"
                  >
                    <option value="">{allenatori.length ? '🧢 Scegli l’allenatore…' : '🧢 Aggiungi prima un allenatore'}</option>
                    {allenatori.map((a) => (
                      <option key={a.key} value={a.key}>
                        🧢 {a.nome}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-stone-500">{c.sotto}</p>
                )}
              </div>
              <ul className="max-h-[28rem] space-y-1.5 overflow-y-auto">
                {c.lista.map((t) => (
                  <li
                    key={t.id}
                    draggable
                    onDragStart={() => (trascinato.current = { id: t.id, da: verso })}
                    className="flex cursor-grab items-center gap-2 rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-sm active:cursor-grabbing dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <Pallino t={t} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{t.nome}</span>
                      <span className="block text-xs text-stone-500">
                        {t.eta != null ? `${t.eta} anni` : 'età ?'}
                        {t.gruppi.length > 1 && ` · ${t.gruppi.length} gruppi`}
                      </span>
                    </span>
                    {/* la scheda del tesserato */}
                    <button
                      type="button"
                      onClick={() => setScheda(t.id)}
                      aria-label={`Scheda di ${t.nome}`}
                      title="Apri la scheda"
                      className="flex h-6 w-6 shrink-0 items-center justify-center self-start rounded-full border border-stone-300 font-serif text-xs font-bold italic text-stone-600 hover:border-orange-500 hover:text-orange-600 dark:border-zinc-600 dark:text-zinc-300"
                    >
                      i
                    </button>
                  </li>
                ))}
                {c.lista.length === 0 && <li className="py-3 text-center text-xs text-stone-400">{c.id === DA_ASSEGNARE ? 'Nessuno da assegnare' : 'Trascina qui i tesserati'}</li>}
              </ul>
            </div>
          )
        })}
      </div>
      {aperta && (
        <SchedaTesserato
          t={aperta}
          gruppi={gruppi}
          chiudi={() => setScheda(null)}
          aggiungi={(g) => muovi(aperta.id, null, g)}
          togli={(g) => muovi(aperta.id, g, null)}
          elimina={() => {
            if (!confirm(`Eliminare ${aperta.nome} dai tesserati? Esce da tutti i gruppi.`)) return
            setScheda(null)
            avvia(async () => {
              applica({ elimina: aperta.id })
              await eliminaTesseratoCentro(aperta.id, aperta.gruppi)
            })
          }}
        />
      )}
    </section>
  )
}

// La scheda del tesserato (in stile The Cap: testata sul campo a strisce, iniziali, gruppi), con certificato,
// pagamenti, contatti e le azioni: aggiungi o togli da un gruppo (comodo sul telefono, dove non si trascina), elimina.
function SchedaTesserato({
  t,
  gruppi,
  chiudi,
  aggiungi,
  togli,
  elimina,
}: {
  t: TesseratoLavagna
  gruppi: { id: string; nome: string }[]
  chiudi: () => void
  aggiungi: (g: string) => void
  togli: (g: string) => void
  elimina: () => void
}) {
  const finestra = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    finestra.current?.showModal()
  }, [])
  const iniziali = t.nome
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
  const nascita = t.dataNascita ? t.dataNascita.split('-').reverse().join('/') : null
  const p = t.pagamenti
  const altri = gruppi.filter((g) => !t.gruppi.includes(g.id))
  const riga = 'flex items-center justify-between gap-3 py-2 text-sm'
  return (
    <dialog
      ref={finestra}
      onClose={chiudi}
      onClick={(e) => e.target === finestra.current && finestra.current?.close()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-white p-0 text-stone-900 shadow-2xl backdrop:bg-black/50 dark:bg-zinc-900 dark:text-zinc-100"
    >
      {/* testata */}
      <div className="relative bg-[repeating-linear-gradient(90deg,#008538_0_28px,#00a049_28px_56px)] px-5 pb-5 pt-6 text-white">
        <button type="button" onClick={() => finestra.current?.close()} aria-label="Chiudi" className="absolute right-3 top-3 rounded-full bg-black/20 px-2.5 py-0.5 text-lg leading-none hover:bg-black/30">
          ×
        </button>
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white text-xl font-extrabold text-green-800 ring-4 ring-white/40">{iniziali}</span>
          <div className="min-w-0">
            <p className="truncate text-xl font-extrabold leading-tight drop-shadow">{t.nome}</p>
            <p className="text-sm text-white/90">
              {t.eta != null ? `${t.eta} anni` : 'Età non indicata'}
              {nascita && ` · ${nascita}`}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
              <Pallino t={t} />
              {certificatoOk(t) && pagamentiOk(t) ? 'Tutto in regola' : 'Da sistemare'}
            </p>
          </div>
        </div>
      </div>

      <div className="max-h-[60vh] space-y-4 overflow-y-auto px-5 py-4">
        {/* gruppi */}
        <section className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-stone-500">Gruppi</h3>
          <div className="flex flex-wrap gap-1.5">
            {t.gruppi.length === 0 && <span className="text-sm text-amber-700 dark:text-amber-400">Da assegnare</span>}
            {t.gruppi.map((g) => (
              <span key={g} className="flex items-center gap-1 rounded-full bg-green-100 py-0.5 pl-2.5 pr-1 text-xs font-semibold text-green-900 dark:bg-green-950 dark:text-green-200">
                {gruppi.find((x) => x.id === g)?.nome ?? 'Gruppo'}
                <button type="button" onClick={() => togli(g)} aria-label="Togli dal gruppo" title="Togli dal gruppo" className="rounded-full px-1 hover:bg-green-200 dark:hover:bg-green-900">
                  ×
                </button>
              </span>
            ))}
          </div>
          {altri.length > 0 && (
            <select value="" onChange={(e) => e.target.value && aggiungi(e.target.value)} className={`${input} py-1.5`} aria-label="Aggiungi a un gruppo">
              <option value="">+ Aggiungi a un gruppo…</option>
              {altri.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nome}
                </option>
              ))}
            </select>
          )}
        </section>

        <section className="divide-y divide-stone-100 dark:divide-zinc-800">
          {/* certificato */}
          <div className={riga}>
            <span className="font-semibold">Certificato medico</span>
            <span className="flex items-center gap-2">
              <SpuntaCertificato t={t} conTesto />
              {t.certificato.id && (
                <a href={`/api/certificato/${t.certificato.id}?stampa=1`} target="_blank" rel="noopener" title="Apri e stampa il certificato">
                  📎
                </a>
              )}
            </span>
          </div>
          {/* pagamenti */}
          <div className={riga}>
            <span className="font-semibold">Pagamenti</span>
            <span className="text-right text-xs">
              {p?.scaduti ? (
                <span className="block font-semibold text-red-600 dark:text-red-400">
                  {p.scaduti} {p.scaduti === 1 ? 'scaduto' : 'scaduti'} · {euro(p.importoScaduto)}
                </span>
              ) : (
                <span className="block font-semibold text-green-700 dark:text-green-400">✓ in regola</span>
              )}
              {!!p?.daPagare && <span className="block text-stone-500">{euro(p.daPagare)} da pagare</span>}
              {!!p?.inArrivo && <span className="block text-sky-700 dark:text-sky-400">{p.inArrivo} in arrivo (SEPA/bonifico)</span>}
            </span>
          </div>
          {/* famiglia e contatti */}
          <div className={riga}>
            <span className="font-semibold">{t.genitore ? 'Genitore' : 'Account'}</span>
            <span className="text-xs text-stone-600 dark:text-zinc-300">
              {t.genitore ? '✓ collegato' : t.account ? '✓ ha il suo account' : 'non ancora collegato'}
              {t.genitore && t.account && ' · figlio con account'}
            </span>
          </div>
          {(t.email || t.telefono) && (
            <div className={riga}>
              <span className="font-semibold">Contatti</span>
              <span className="min-w-0 text-right text-xs">
                {t.email && (
                  <a href={`mailto:${t.email}`} className="block truncate text-orange-700 hover:underline dark:text-orange-400">
                    {t.email}
                  </a>
                )}
                {t.telefono && (
                  <a href={`tel:${t.telefono}`} className="block text-orange-700 hover:underline dark:text-orange-400">
                    {t.telefono}
                  </a>
                )}
              </span>
            </div>
          )}
        </section>

        <div className="flex items-center justify-between gap-2 border-t border-stone-100 pt-3 dark:border-zinc-800">
          <a href="/centro/quote" className="text-sm font-semibold text-orange-700 hover:underline dark:text-orange-400">
            Quote e pagamenti ›
          </a>
          <button type="button" onClick={elimina} className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
            Elimina tesserato
          </button>
        </div>
      </div>
    </dialog>
  )
}

export function RigaAllenatore({ a, gruppi, puoClub }: { a: AllenatoreCentro; gruppi: string[]; puoClub: boolean }) {
  const [inCorso, avvia] = useTransition()
  const [errore, setErrore] = useState<string | null>(null)
  return (
    <li className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{a.nome}</span>
        <span className="block truncate text-xs text-stone-500">{gruppi.length ? gruppi.join(', ') : 'Nessun gruppo'}</span>
      </span>
      <label
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${a.clubPro ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200' : 'bg-stone-100 text-stone-600 dark:bg-zinc-800 dark:text-zinc-300'}`}
      >
        <input
          type="checkbox"
          checked={!!a.clubPro}
          disabled={inCorso || (!a.clubPro && !puoClub)}
          onChange={(e) =>
            avvia(async () => {
              setErrore(await impostaClubAllenatore(a._key, e.target.checked))
            })
          }
          className="accent-blue-600"
        />
        The Club Pro
      </label>
      <button
        type="button"
        disabled={inCorso}
        onClick={() => confirm(`Togliere ${a.nome} dagli allenatori del centro?`) && avvia(() => togliAllenatore(a._key))}
        className="rounded px-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
        aria-label={`Togli ${a.nome}`}
      >
        ✕
      </button>
      {errore && <p className="w-full text-xs font-semibold text-red-600">{errore}</p>}
    </li>
  )
}

// Un modulo che si svuota quando va a buon fine.
function useModulo(azione: (p: { error?: string; ok?: boolean } | undefined, fd: FormData) => Promise<{ error?: string; ok?: boolean } | undefined>) {
  const [stato, invia, inCorso] = useActionState(azione, undefined)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (stato?.ok) form.current?.reset()
  }, [stato])
  return { stato, invia, inCorso, form }
}

export function FormAllenatore() {
  const { stato, invia, inCorso, form } = useModulo(aggiungiAllenatore)
  return (
    <form ref={form} action={invia} className="space-y-1.5">
      <div className="flex gap-2">
        <input name="email" type="email" required placeholder="Email dell’allenatore su The Cap" className={input} />
        <button type="submit" disabled={inCorso} className={bottone}>
          Aggiungi
        </button>
      </div>
      {stato?.error && <p className="text-xs font-semibold text-red-600">{stato.error}</p>}
    </form>
  )
}

export function FormGruppo({ allenatori }: { allenatori: { key: string; nome: string }[] }) {
  const { stato, invia, inCorso, form } = useModulo(creaGruppo)
  return (
    <form ref={form} action={invia} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <input name="nome" required maxLength={40} placeholder="Nome (es. Under 12)" className={input} />
        <select name="allenatore" className={input} defaultValue="">
          <option value="">Allenatore (anche dopo)</option>
          {allenatori.map((a) => (
            <option key={a.key} value={a.key}>
              🧢 {a.nome}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={inCorso} className={bottone}>
        Crea il gruppo
      </button>
      {stato?.error && <p className="text-xs font-semibold text-red-600">{stato.error}</p>}
    </form>
  )
}

export function FormTesserato({ gruppi }: { gruppi: { id: string; nome: string }[] }) {
  const { stato, invia, inCorso, form } = useModulo(nuovoTesserato)
  return (
    <form ref={form} action={invia} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <input name="nome" required maxLength={40} placeholder="Nome" className={input} />
        <input name="cognome" required maxLength={40} placeholder="Cognome" className={input} />
        <label className="col-span-2 space-y-0.5 text-xs text-stone-500 sm:col-span-1">
          Data di nascita
          <input name="dataNascita" type="date" className={input} />
        </label>
        <label className="col-span-2 space-y-0.5 text-xs text-stone-500 sm:col-span-1">
          Gruppo
          <select name="gruppo" className={input} defaultValue="">
            <option value="">Da assegnare</option>
            {gruppi.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nome}
              </option>
            ))}
          </select>
        </label>
        <input name="email" type="email" placeholder="Email (facoltativa)" className={input} />
        <input name="telefono" type="tel" placeholder="Telefono (facoltativo)" className={input} />
      </div>
      <button type="submit" disabled={inCorso} className={bottone}>
        Aggiungi tesserato
      </button>
      {stato?.error && <p className="text-xs font-semibold text-red-600">{stato.error}</p>}
    </form>
  )
}

export function CopiaLink({ link, testo }: { link: string; testo: string }) {
  const [copiato, setCopiato] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg bg-white px-3 py-2 text-xs dark:bg-zinc-900">{link}</code>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(link).then(() => setCopiato(true))}
        className="rounded-xl border border-orange-300 bg-white px-3 py-2 text-sm font-semibold dark:bg-zinc-900"
      >
        {copiato ? '✓ Copiato' : 'Copia'}
      </button>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(testo)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white"
      >
        WhatsApp
      </a>
    </div>
  )
}

// ---------- Import da Excel / CSV ----------

const COLONNE: Record<string, 'nome' | 'cognome' | 'nascita' | 'email' | 'telefono' | 'gruppo'> = {
  nome: 'nome',
  cognome: 'cognome',
  'data di nascita': 'nascita',
  'data nascita': 'nascita',
  nascita: 'nascita',
  'nato il': 'nascita',
  data: 'nascita',
  email: 'email',
  'e-mail': 'email',
  mail: 'email',
  'email genitore': 'email',
  telefono: 'telefono',
  cellulare: 'telefono',
  cell: 'telefono',
  'telefono genitore': 'telefono',
  gruppo: 'gruppo',
  squadra: 'gruppo',
  categoria: 'gruppo',
}

export function ImportaTesserati() {
  const [righe, setRighe] = useState<RigaTesserato[] | null>(null)
  const [file, setFile] = useState<string | null>(null)
  const [sopra, setSopra] = useState(false)
  const scegli = useRef<HTMLInputElement>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [esito, setEsito] = useState<EsitoImportTesserati | null>(null)
  const [inCorso, avvia] = useTransition()

  const carica = async (f: File) => {
    setErrore(null)
    setEsito(null)
    setRighe(null)
    setFile(f.name)
    try {
      const { leggiCsv } = await import('@/lib/leggi-csv')
      const tabella: unknown[][] = /\.csv$|\.txt$/i.test(f.name) ? leggiCsv(await f.text()) : await (await import('read-excel-file/browser')).readSheet(f)
      const [testata, ...resto] = tabella
      const campi = (testata ?? []).map(
        (c) =>
          COLONNE[
            String(c ?? '')
              .replace(/\*/g, '')
              .trim()
              .toLowerCase()
          ],
      )
      if (!campi.includes('nome') || !campi.includes('cognome')) {
        setErrore('Nella prima riga servono almeno le colonne “Nome” e “Cognome” (poi Data di nascita, Email, Telefono, Gruppo).')
        return
      }
      const lette = resto
        .map((r) => {
          const x: RigaTesserato = {}
          campi.forEach((c, i) => {
            const v = r[i]
            if (!c || v == null || v === '') return
            x[c] = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim()
          })
          return x
        })
        .filter((x) => x.nome || x.cognome)
      setRighe(lette)
    } catch {
      setErrore('Non riesco a leggere il file: usa un Excel (.xlsx) o un CSV.')
    }
  }

  return (
    <div className="space-y-2">
      <a
        href="/api/modello-tesserati"
        download
        className="flex items-center gap-3 rounded-xl border border-stone-200 p-3 text-sm hover:bg-stone-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        <span className="text-2xl">📄</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Scarica il modello Excel</span>
          <span className="block text-xs text-stone-500">Nome, Cognome, Data di nascita, Email, Telefono e Gruppo, con il menu a tendina dei tuoi gruppi.</span>
        </span>
        <span className="text-stone-400">⬇</span>
      </a>
      {/* il riquadro dove trascinare il file (o toccare per sceglierlo) */}
      <button
        type="button"
        onClick={() => scegli.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setSopra(true)
        }}
        onDragLeave={() => setSopra(false)}
        onDrop={(e) => {
          e.preventDefault()
          setSopra(false)
          const f = e.dataTransfer.files?.[0]
          if (f) carica(f)
        }}
        className={`flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed p-4 text-center transition sm:aspect-[2/1] ${
          sopra ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30' : 'border-stone-300 bg-stone-50 hover:border-orange-400 dark:border-zinc-700 dark:bg-zinc-900/50'
        }`}
      >
        <span className="text-3xl">{sopra ? '📂' : '📥'}</span>
        <span className="font-semibold">{file ?? 'Trascina qui il file Excel o CSV'}</span>
        <span className="text-xs text-stone-500">{file ? 'Trascinane un altro per cambiarlo' : 'oppure tocca per sceglierlo'}</span>
      </button>
      <input
        ref={scegli}
        type="file"
        accept=".xlsx,.csv,.txt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) carica(f)
        }}
      />
      <p className="text-xs text-stone-500">Ognuno riceve un invito personale da mandare alla famiglia. Chi è già tesserato non viene duplicato.</p>
      {errore && <p className="text-xs font-semibold text-red-600">{errore}</p>}
      {righe && !esito && (
        <button type="button" disabled={inCorso || !righe.length} onClick={() => avvia(async () => setEsito(await importaTesserati(righe)))} className={bottone}>
          {inCorso ? 'Importo…' : `Importa ${righe.length} ${righe.length === 1 ? 'tesserato' : 'tesserati'}`}
        </button>
      )}
      {esito && (
        <div className="space-y-1 rounded-xl bg-green-50 p-3 text-sm text-green-900 dark:bg-green-950 dark:text-green-200">
          <p className="font-semibold">
            ✅ {esito.creati} {esito.creati === 1 ? 'tesserato importato' : 'tesserati importati'}
            {esito.doppioni > 0 && ` · ${esito.doppioni} già presenti (saltati)`}
          </p>
          {esito.gruppiSconosciuti.length > 0 && <p>Gruppi non trovati (sono in “Da assegnare”): {esito.gruppiSconosciuti.join(', ')}</p>}
          {esito.scartate.length > 0 && (
            <p className="text-red-700">
              Scartate: {esito.scartate.slice(0, 5).join('; ')}
              {esito.scartate.length > 5 ? '…' : ''}
            </p>
          )}
          <p>Gli inviti da mandare alle famiglie sono qui sotto.</p>
        </div>
      )}
    </div>
  )
}

// Il bottone "Importa da Excel" (accanto a Quote e pagamenti): apre la finestra con il modello e il riquadro.
export function BottoneImporta() {
  const finestra = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        type="button"
        onClick={() => finestra.current?.showModal()}
        className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold dark:border-zinc-700 dark:bg-zinc-900"
      >
        📥 Importa da Excel
      </button>
      <dialog
        ref={finestra}
        onClick={(e) => e.target === finestra.current && finestra.current?.close()}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-stone-900 backdrop:bg-black/50 dark:bg-zinc-900 dark:text-zinc-100"
      >
        <div className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">📥 Importa da Excel o CSV</h2>
            <button
              type="button"
              onClick={() => finestra.current?.close()}
              aria-label="Chiudi"
              className="rounded-lg px-2 text-xl text-stone-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
            >
              ×
            </button>
          </div>
          <ImportaTesserati />
        </div>
      </dialog>
    </>
  )
}

// Gli inviti personali (dall'import): chi non ha ancora accettato, con il link da mandare o da sollecitare.
export function ElencoInviti({
  inviti,
  centro,
}: {
  inviti: {
    tesserato: string
    nome: string
    email: string | null
    telefono: string | null
    link: string | null
    accettato: boolean
    sollecitato: string | null
  }[]
  centro: string
}) {
  const [, avvia] = useTransition()
  const [solo, setSolo] = useState(true)
  const lista = solo ? inviti.filter((i) => !i.accettato) : inviti
  const accettati = inviti.filter((i) => i.accettato).length
  const numero = (tel: string) => {
    let n = tel.replace(/[^\d+]/g, '')
    if (n.startsWith('00')) n = `+${n.slice(2)}`
    if (!n.startsWith('+')) n = /^3\d{8,9}$/.test(n) ? `+39${n}` : `+${n}`
    return n.replace(/\D/g, '')
  }
  const testo = (i: (typeof inviti)[number]) => `Ciao! ${centro} usa The Cap per allenamenti, presenze e quote. Questo è il link personale per ${i.nome}: ${i.link}`
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">
          {accettati}/{inviti.length} accettati
        </span>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-stone-500">
          <input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} /> Solo da accettare
        </label>
      </div>
      <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto text-sm dark:divide-zinc-800">
        {lista.map((i) => (
          <li key={i.tesserato} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{i.nome}</span>
              <span className="block truncate text-xs text-stone-500">
                {i.accettato ? '✅ accettato' : i.sollecitato ? `sollecitato il ${new Date(i.sollecitato).toLocaleDateString('it-IT')}` : 'da mandare'}
                {i.telefono && ` · ${i.telefono}`}
                {i.email && ` · ${i.email}`}
              </span>
            </span>
            {i.link && (
              <span className="flex gap-1.5">
                {i.telefono && (
                  <a
                    href={`https://wa.me/${numero(i.telefono)}?text=${encodeURIComponent(testo(i))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => avvia(() => segnaSollecitato(i.tesserato))}
                    className="rounded-lg bg-green-600 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    WhatsApp
                  </a>
                )}
                {i.email && (
                  <a
                    href={`mailto:${i.email}?subject=${encodeURIComponent(`${centro}: iscrizione su The Cap`)}&body=${encodeURIComponent(testo(i))}`}
                    onClick={() => avvia(() => segnaSollecitato(i.tesserato))}
                    className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-semibold dark:border-zinc-700"
                  >
                    Email
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(i.link!).then(() => avvia(() => segnaSollecitato(i.tesserato)))}
                  className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-semibold dark:border-zinc-700"
                >
                  Copia
                </button>
              </span>
            )}
          </li>
        ))}
        {lista.length === 0 && <li className="py-3 text-center text-xs text-stone-500">Tutti hanno accettato 🎉</li>}
      </ul>
    </div>
  )
}
