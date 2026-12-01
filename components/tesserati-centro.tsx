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
  certificato: { stato: 'valido' | 'in_scadenza' | 'scaduto' | 'mancante'; scadenza?: string; id?: string }
}

// Il certificato medico sulla scheda: verde valido, arancio in scadenza, rosso scaduto o mancante (con il file da aprire).
function Certificato({ c }: { c: TesseratoLavagna['certificato'] }) {
  const data = c.scadenza ? c.scadenza.slice(5).split('-').reverse().join('/') + '/' + c.scadenza.slice(2, 4) : ''
  const testo = c.stato === 'mancante' ? 'manca' : c.stato === 'scaduto' ? `scaduto ${data}` : `fino ${data}`
  const colore =
    c.stato === 'valido'
      ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200'
      : c.stato === 'in_scadenza'
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
        : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200'
  const pill = <span className={`rounded-full px-1.5 py-px text-[10px] font-bold ${colore}`}>🩺 {testo}</span>
  return c.id ? (
    <a href={`/api/certificato/${c.id}`} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()} title="Apri il certificato">
      {pill}
    </a>
  ) : (
    pill
  )
}
type GruppoLavagna = { id: string; nome: string; allenatori: string[]; allenatoreKey?: string }

const DA_ASSEGNARE = '__da-assegnare'

export function LavagnaTesserati({ tesserati, gruppi, allenatori }: { tesserati: TesseratoLavagna[]; gruppi: GruppoLavagna[]; allenatori: { key: string; nome: string }[] }) {
  // le modifiche si vedono subito; il server conferma (e la pagina si aggiorna) subito dopo, o si torna indietro
  type Modifica = { id: string; da: string | null; a: string | null } | { elimina: string }
  const [locale, applica] = useOptimistic(tesserati, (l: TesseratoLavagna[], m: Modifica) =>
    'elimina' in m ? l.filter((x) => x.id !== m.elimina) : l.map((t) => (t.id !== m.id ? t : { ...t, gruppi: [...new Set([...t.gruppi.filter((g) => g !== m.da), ...(m.a ? [m.a] : [])])] })),
  )
  const [cerca, setCerca] = useState('')
  const [sopra, setSopra] = useState<string | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [, avvia] = useTransition()
  const trascinato = useRef<{ id: string; da: string | null } | null>(null)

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

  const colonne: { id: string; nome: string; sotto?: string; allenatoreKey?: string; lista: TesseratoLavagna[] }[] = [
    { id: DA_ASSEGNARE, nome: 'Da assegnare', sotto: 'Iscritti senza gruppo', lista: filtrati.filter((t) => t.gruppi.length === 0) },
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
                sopra === c.id ? 'border-orange-400 bg-orange-50 dark:bg-orange-950/30' : c.id === DA_ASSEGNARE ? 'border-dashed border-stone-300 bg-stone-50 dark:border-zinc-700 dark:bg-zinc-900/50' : 'border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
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
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{t.nome}</span>
                      <span className="mt-0.5 block">
                        <Certificato c={t.certificato} />
                      </span>
                      <span className="block text-xs text-stone-500">
                        {t.eta != null ? `${t.eta} anni` : 'età ?'}
                        {t.genitore && ' · 👪 genitore'}
                        {t.gruppi.length > 1 && ` · ${t.gruppi.length} gruppi`}
                      </span>
                    </span>
                    <select
                      aria-label={`Sposta ${t.nome}`}
                      value=""
                      onChange={(e) => {
                        const v = e.target.value
                        if (v.startsWith('sposta:')) muovi(t.id, verso, v.slice(7) || null)
                        else if (v.startsWith('anche:')) muovi(t.id, null, v.slice(6))
                        else if (v === 'togli') muovi(t.id, verso, null)
                        else if (v === 'elimina' && confirm(`Eliminare ${t.nome} dai tesserati? Esce da tutti i gruppi.`)) {
                          avvia(async () => {
                            applica({ elimina: t.id })
                            await eliminaTesseratoCentro(t.id, t.gruppi)
                          })
                        }
                      }}
                      className="w-9 shrink-0 rounded-lg border border-stone-200 bg-transparent py-1 text-center text-xs dark:border-zinc-700"
                    >
                      <option value="">⋯</option>
                      <optgroup label="Sposta in">
                        {gruppi
                          .filter((g) => g.id !== verso)
                          .map((g) => (
                            <option key={g.id} value={`sposta:${g.id}`}>
                              → {g.nome}
                            </option>
                          ))}
                      </optgroup>
                      {verso && (
                        <optgroup label="Aggiungi anche a">
                          {gruppi
                            .filter((g) => !t.gruppi.includes(g.id))
                            .map((g) => (
                              <option key={g.id} value={`anche:${g.id}`}>
                                + {g.nome}
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {verso && <option value="togli">Togli da {c.nome}</option>}
                      <option value="elimina">Elimina tesserato</option>
                    </select>
                  </li>
                ))}
                {c.lista.length === 0 && <li className="py-3 text-center text-xs text-stone-400">{c.id === DA_ASSEGNARE ? 'Nessuno da assegnare' : 'Trascina qui i tesserati'}</li>}
              </ul>
            </div>
          )
        })}
      </div>
    </section>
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
      <label className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${a.clubPro ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200' : 'bg-stone-100 text-stone-600 dark:bg-zinc-800 dark:text-zinc-300'}`}>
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
      <a href={`https://wa.me/?text=${encodeURIComponent(testo)}`} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white">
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
  const [errore, setErrore] = useState<string | null>(null)
  const [esito, setEsito] = useState<EsitoImportTesserati | null>(null)
  const [inCorso, avvia] = useTransition()

  const carica = async (f: File) => {
    setErrore(null)
    setEsito(null)
    try {
      const { leggiCsv } = await import('@/lib/leggi-csv')
      const tabella: unknown[][] = /\.csv$|\.txt$/i.test(f.name) ? leggiCsv(await f.text()) : await (await import('read-excel-file/browser')).readSheet(f)
      const [testata, ...resto] = tabella
      const campi = (testata ?? []).map((c) => COLONNE[String(c ?? '').trim().toLowerCase()])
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
      <p className="text-xs text-stone-500">
        Colonne: <b>Nome, Cognome</b>, Data di nascita, Email, Telefono (del genitore, per i minori), Gruppo (come lo hai chiamato qui). Ognuno riceve un
        invito personale da mandare alla famiglia.
      </p>
      <input type="file" accept=".xlsx,.csv,.txt" onChange={(e) => e.target.files?.[0] && carica(e.target.files[0])} className="block w-full text-sm" />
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
          {esito.scartate.length > 0 && <p className="text-red-700">Scartate: {esito.scartate.slice(0, 5).join('; ')}{esito.scartate.length > 5 ? '…' : ''}</p>}
          <p>Gli inviti da mandare alle famiglie sono qui sotto.</p>
        </div>
      )}
    </div>
  )
}

// Gli inviti personali (dall'import): chi non ha ancora accettato, con il link da mandare o da sollecitare.
export function ElencoInviti({ inviti, centro }: { inviti: { tesserato: string; nome: string; email: string | null; telefono: string | null; link: string | null; accettato: boolean; sollecitato: string | null }[]; centro: string }) {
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
