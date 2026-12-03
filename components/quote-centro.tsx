'use client'

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { annullaVoce, rimborsaAddebito, cambiaQuota, togliQuota, mandaSollecito, nuovaQuota, nuovaRichiesta, preparaSollecito, segnaPagato, sollecitaMancanti, type Sollecito } from '@/app/pagamenti-tesserati-actions'

// Gestionale › Quote, la parte interattiva: nuove quote e richieste, l'elenco di chi deve pagare (filtri,
// segna pagato a mano, sollecita chi manca).

const input = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950'
const bottone = 'rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-60'
const euro = (c: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(c / 100)
const data = (g: string) => g.split('-').reverse().join('/')

type Esito = { error?: string; ok?: string } | undefined
function useModulo(azione: (p: Esito, fd: FormData) => Promise<Esito>) {
  const [stato, invia, inCorso] = useActionState(azione, undefined)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (stato?.ok) form.current?.reset()
  }, [stato])
  return { stato, invia, inCorso, form }
}
const Messaggio = ({ stato }: { stato: Esito }) =>
  stato?.error ? <p className="text-xs font-semibold text-red-600">{stato.error}</p> : stato?.ok ? <p className="text-xs font-semibold text-green-700">✅ {stato.ok}</p> : null

export function FormQuota({ gruppi }: { gruppi: { id: string; nome: string }[] }) {
  const { stato, invia, inCorso, form } = useModulo(nuovaQuota)
  const [mensile, setMensile] = useState(false)
  return (
    <form ref={form} action={invia} className="space-y-2 border-t border-stone-100 pt-3 dark:border-zinc-800">
      <div className="grid grid-cols-2 gap-2">
        <input name="nome" required placeholder="Nome (es. Iscrizione 2026/27)" className={`${input} col-span-2`} />
        <input name="importo" required inputMode="decimal" placeholder="Importo €" className={input} />
        <select name="gruppo" className={input} defaultValue="">
          <option value="">Tutti i tesserati</option>
          {gruppi.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
        </select>
        <select name="ricorrenza" className={input} value={mensile ? 'mensile' : 'unica'} onChange={(e) => setMensile(e.target.value === 'mensile')}>
          <option value="unica">Una volta</option>
          <option value="mensile">Ogni mese</option>
        </select>
        {mensile ? (
          <label className="space-y-0.5 text-xs text-stone-500">
            Scade il giorno
            <input name="giorno" type="number" min={1} max={28} defaultValue={10} className={input} />
          </label>
        ) : (
          <label className="space-y-0.5 text-xs text-stone-500">
            Scadenza
            <input name="scadenza" type="date" required className={input} />
          </label>
        )}
        {mensile && (
          <>
            <label className="space-y-0.5 text-xs text-stone-500">
              Dal (facoltativo)
              <input name="dal" type="date" className={input} />
            </label>
            <label className="space-y-0.5 text-xs text-stone-500">
              Al (facoltativo)
              <input name="al" type="date" className={input} />
            </label>
          </>
        )}
      </div>
      <button type="submit" disabled={inCorso} className={bottone}>
        Crea la quota
      </button>
      <Messaggio stato={stato} />
    </form>
  )
}

type QuotaRiga = { id: string; nome: string; importo: number; ricorrenza: 'unica' | 'mensile'; scadenza: string | null; giorno: number | null; dal: string | null; al: string | null }

// Una quota nell'elenco: ✎ per modificarla (nome, importo, scadenza o giorno e periodo), ✕ per toglierla.
export function RigaQuota({ q, destinatari, conti }: { q: QuotaRiga; destinatari: string; conti?: { saldati: number; nonSaldati: number } }) {
  const [modifica, setModifica] = useState(false)
  // salvata: si torna alla riga (con il messaggio di conferma)
  const [stato, invia, inCorso] = useActionState(async (prima: Esito, fd: FormData) => {
    const esito = await cambiaQuota(q.id, prima, fd)
    if (esito?.ok) setModifica(false)
    return esito
  }, undefined)
  const mensile = q.ricorrenza === 'mensile'
  if (!modifica)
    return (
      <li className="flex items-center gap-2 py-2">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{q.nome}</span>
          <span className="block text-xs text-stone-500">
            {euro(q.importo)} {mensile ? `al mese (entro il ${q.giorno})` : `entro il ${q.scadenza ? data(q.scadenza) : '—'}`} · {destinatari}
          </span>
          {conti && conti.saldati + conti.nonSaldati > 0 && (
            <span className="mt-0.5 flex gap-2 text-xs font-semibold">
              <span className="text-green-700 dark:text-green-400">✓ {conti.saldati} saldati</span>
              {conti.nonSaldati > 0 && <span className="text-red-600 dark:text-red-400">{conti.nonSaldati} non saldati</span>}
            </span>
          )}
          {stato?.ok && <span className="block text-xs font-semibold text-green-700">✅ {stato.ok}</span>}
        </span>
        <button type="button" onClick={() => setModifica(true)} title="Modifica la quota" className="rounded px-1.5 text-xs font-semibold text-orange-700 hover:bg-stone-100 dark:text-orange-400 dark:hover:bg-zinc-800">
          ✎ Modifica
        </button>
        <form action={togliQuota.bind(null, q.id)}>
          <button
            type="submit"
            onClick={(e) => !confirm(`Togliere la quota “${q.nome}”? Le rate non pagate si annullano.`) && e.preventDefault()}
            className="rounded px-1.5 text-xs text-stone-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
            title="Togli la quota (le rate non pagate si annullano)"
          >
            ✕
          </button>
        </form>
      </li>
    )
  return (
    <li className="py-2">
      <form action={invia} className="space-y-2 rounded-xl border border-orange-300 bg-orange-50/50 p-3 dark:border-orange-900 dark:bg-orange-950/20">
        <input type="hidden" name="ricorrenza" value={q.ricorrenza} />
        <div className="grid grid-cols-2 gap-2">
          <input name="nome" required defaultValue={q.nome} placeholder="Nome" className={`${input} col-span-2`} />
          <label className="space-y-0.5 text-xs text-stone-500">
            Importo €
            <input name="importo" required inputMode="decimal" defaultValue={(q.importo / 100).toFixed(2).replace('.', ',')} className={input} />
          </label>
          {mensile ? (
            <label className="space-y-0.5 text-xs text-stone-500">
              Scade il giorno
              <input name="giorno" type="number" min={1} max={28} defaultValue={q.giorno ?? 10} className={input} />
            </label>
          ) : (
            <label className="space-y-0.5 text-xs text-stone-500">
              Scadenza
              <input name="scadenza" type="date" required defaultValue={q.scadenza ?? ''} className={input} />
            </label>
          )}
          {mensile && (
            <>
              <label className="space-y-0.5 text-xs text-stone-500">
                Dal (facoltativo)
                <input name="dal" type="date" defaultValue={q.dal ?? ''} className={input} />
              </label>
              <label className="space-y-0.5 text-xs text-stone-500">
                Al (facoltativo)
                <input name="al" type="date" defaultValue={q.al ?? ''} className={input} />
              </label>
            </>
          )}
        </div>
        <p className="text-xs text-stone-500">
          {destinatari} · {mensile ? 'ogni mese' : 'una volta'}. Cambiano solo le rate non ancora pagate; quelle pagate restano come sono.
        </p>
        <div className="flex items-center gap-2">
          <button type="submit" disabled={inCorso} className={bottone}>
            {inCorso ? 'Salvo…' : 'Salva'}
          </button>
          <button type="button" onClick={() => setModifica(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
            Annulla
          </button>
          <Messaggio stato={stato} />
        </div>
      </form>
    </li>
  )
}

export function FormRichiesta({ gruppi, tesserati }: { gruppi: { id: string; nome: string }[]; tesserati: { id: string; nome: string }[] }) {
  const { stato, invia, inCorso, form } = useModulo(nuovaRichiesta)
  return (
    <form ref={form} action={invia} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <input name="descrizione" required placeholder="Per cosa (es. Torneo di Pasqua)" className={`${input} col-span-2`} />
        <input name="importo" required inputMode="decimal" placeholder="Importo €" className={input} />
        <label className="space-y-0.5 text-xs text-stone-500">
          Scadenza
          <input name="scadenza" type="date" className={input} />
        </label>
        <select name="a" className={`${input} col-span-2`} defaultValue="tutti">
          <option value="tutti">A tutti i tesserati</option>
          <optgroup label="A un gruppo">
            {gruppi.map((g) => (
              <option key={g.id} value={`gruppo:${g.id}`}>
                {g.nome}
              </option>
            ))}
          </optgroup>
          <optgroup label="A un tesserato">
            {tesserati.map((t) => (
              <option key={t.id} value={`tesserato:${t.id}`}>
                {t.nome}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <button type="submit" disabled={inCorso} className={bottone}>
        Manda la richiesta
      </button>
      <Messaggio stato={stato} />
    </form>
  )
}

type Riga = {
  id: string
  nome: string
  gruppi: string[]
  descrizione: string
  importo: number
  scadenza: string
  stato: 'da_pagare' | 'in_attesa' | 'pagato' | 'annullato'
  scaduto: boolean
  pagatoIl: string | null
  solleciti: number
  sollecitatoIl: string | null
  metodo?: string | null
  nota?: string | null
}

// Numero per WhatsApp: solo cifre, con il prefisso (+39 se manca, per i cellulari italiani).
const numeroWa = (tel: string) => {
  let n = tel.replace(/[^\d+]/g, '')
  if (n.startsWith('00')) n = `+${n.slice(2)}`
  if (!n.startsWith('+')) n = /^3\d{8,9}$/.test(n) ? `+39${n}` : `+${n}`
  return n.replace(/\D/g, '')
}

// La finestra del sollecito a una persona: WhatsApp (testo pronto), email (indirizzo e testo pronti) o notifica nell'app.
function FinestraSollecito({ addebito, chiudi }: { addebito: Riga; chiudi: () => void }) {
  const finestra = useRef<HTMLDialogElement>(null)
  const [dati, setDati] = useState<Sollecito | null>(null)
  const [testo, setTesto] = useState('')
  const [errore, setErrore] = useState<string | null>(null)
  const [fatto, setFatto] = useState<string | null>(null)
  const [inCorso, avvia] = useTransition()
  useEffect(() => {
    finestra.current?.showModal()
    preparaSollecito(addebito.id)
      .then((d) => {
        setDati(d)
        setTesto(d.testo)
      })
      .catch(() => setErrore('Non riesco a preparare il sollecito: riprova.'))
  }, [addebito.id])
  const segna = (canale: 'app' | 'whatsapp' | 'email') => avvia(async () => setFatto(await mandaSollecito(addebito.id, canale)))
  const canale = 'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition'
  const attivo = 'border-stone-200 hover:border-orange-400 hover:bg-orange-50 dark:border-zinc-700 dark:hover:bg-orange-950/30'
  const spento = 'cursor-not-allowed border-stone-100 text-stone-400 dark:border-zinc-800 dark:text-zinc-600'
  return (
    <dialog
      ref={finestra}
      onClose={chiudi}
      onClick={(e) => e.target === finestra.current && finestra.current?.close()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-stone-900 backdrop:bg-black/50 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="space-y-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Sollecito a {addebito.nome}</h2>
            <p className="text-sm text-stone-500">
              {addebito.descrizione} · {euro(addebito.importo)}
            </p>
          </div>
          <button type="button" onClick={() => finestra.current?.close()} aria-label="Chiudi" className="rounded-lg px-2 text-xl text-stone-400 hover:bg-stone-100 dark:hover:bg-zinc-800">
            ×
          </button>
        </div>
        {errore && <p className="text-sm font-semibold text-red-600">{errore}</p>}
        {!dati && !errore && <p className="text-sm text-stone-500">Preparo il messaggio…</p>}
        {dati && (
          <>
            <label className="block space-y-1 text-xs font-semibold text-stone-500">
              Messaggio
              <textarea value={testo} onChange={(e) => setTesto(e.target.value)} rows={4} className={`${input} font-normal text-stone-900 dark:text-zinc-100`} />
            </label>
            <div className="space-y-2">
              {dati.telefono ? (
                <a href={`https://wa.me/${numeroWa(dati.telefono)}?text=${encodeURIComponent(testo)}`} target="_blank" rel="noopener" onClick={() => segna('whatsapp')} className={`${canale} ${attivo}`}>
                  <span className="text-xl">💬</span>
                  <span className="min-w-0 flex-1">
                    WhatsApp<span className="block truncate text-xs font-normal text-stone-500">{dati.telefono}</span>
                  </span>
                </a>
              ) : (
                <span className={`${canale} ${spento}`}>
                  <span className="text-xl grayscale">💬</span> WhatsApp<span className="ml-auto text-xs font-normal">nessun telefono</span>
                </span>
              )}
              {dati.email ? (
                <a href={`mailto:${dati.email}?subject=${encodeURIComponent(dati.oggetto)}&body=${encodeURIComponent(testo)}`} onClick={() => segna('email')} className={`${canale} ${attivo}`}>
                  <span className="text-xl">✉️</span>
                  <span className="min-w-0 flex-1">
                    Email<span className="block truncate text-xs font-normal text-stone-500">{dati.email}</span>
                  </span>
                </a>
              ) : (
                <span className={`${canale} ${spento}`}>
                  <span className="text-xl grayscale">✉️</span> Email<span className="ml-auto text-xs font-normal">nessuna email</span>
                </span>
              )}
              <button type="button" disabled={!dati.app || inCorso} onClick={() => segna('app')} className={`${canale} ${dati.app ? attivo : spento}`}>
                <span className={`text-xl ${dati.app ? '' : 'grayscale'}`}>🔔</span>
                <span className="min-w-0 flex-1">
                  Notifica nell’app
                  <span className="block text-xs font-normal text-stone-500">{dati.app ? 'In bacheca e come notifica alla famiglia' : 'La famiglia non ha ancora l’app collegata'}</span>
                </span>
              </button>
            </div>
            {fatto && <p className="text-sm font-semibold text-green-700 dark:text-green-400">✅ {fatto}</p>}
            <p className="text-xs text-stone-500">L’importo da pagare non cambia: il sollecito è solo un promemoria.</p>
          </>
        )}
      </div>
    </dialog>
  )
}

export function ElencoAddebiti({ addebiti, gruppi }: { addebiti: Riga[]; gruppi: { id: string; nome: string }[] }) {
  const [filtro, setFiltro] = useState<'mancano' | 'scaduti' | 'in_attesa' | 'pagati' | 'tutti'>('mancano')
  const [gruppo, setGruppo] = useState('')
  const [cerca, setCerca] = useState('')
  const [esito, setEsito] = useState<string | null>(null)
  const [inCorso, avvia] = useTransition()
  const [sollecito, setSollecito] = useState<Riga | null>(null)
  const nomeGruppo = gruppi.find((g) => g.id === gruppo)?.nome
  const lista = useMemo(
    () =>
      addebiti
        .filter((a) =>
          filtro === 'mancano' ? a.stato === 'da_pagare' : filtro === 'scaduti' ? a.scaduto : filtro === 'in_attesa' ? a.stato === 'in_attesa' : filtro === 'pagati' ? a.stato === 'pagato' : true,
        )
        .filter((a) => !nomeGruppo || a.gruppi.includes(nomeGruppo))
        .filter((a) => !cerca.trim() || `${a.nome} ${a.descrizione}`.toLowerCase().includes(cerca.trim().toLowerCase())),
    [addebiti, filtro, nomeGruppo, cerca],
  )
  return (
    <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-bold">Chi deve pagare</h2>
        <button
          type="button"
          disabled={inCorso}
          onClick={() =>
            confirm(`Mandare un sollecito a tutte le famiglie che devono ancora pagare${nomeGruppo ? ` (${nomeGruppo})` : ''}? Lo ricevono in bacheca e come notifica.`) &&
            avvia(async () => setEsito(await sollecitaMancanti(gruppo || null)))
          }
          className={bottone}
        >
          📣 Sollecita chi manca
        </button>
      </div>
      {esito && <p className="text-sm font-semibold text-green-700">{esito}</p>}
      <div className="flex flex-wrap gap-2">
        <div className="flex rounded-xl border border-stone-300 p-0.5 text-xs font-semibold dark:border-zinc-700">
          {(
            [
              ['mancano', 'Non saldati'],
              ['scaduti', 'Scaduti'],
              ['in_attesa', 'In attesa'],
              ['pagati', 'Saldati'],
              ['tutti', 'Tutti'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFiltro(k)} className={`rounded-lg px-2.5 py-1 ${filtro === k ? 'bg-stone-900 text-white dark:bg-white dark:text-zinc-900' : 'text-stone-600 dark:text-zinc-300'}`}>
              {l}
            </button>
          ))}
        </div>
        <select value={gruppo} onChange={(e) => setGruppo(e.target.value)} className="rounded-xl border border-stone-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950">
          <option value="">Tutti i gruppi</option>
          {gruppi.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
        </select>
        <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="🔍 Cerca" className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950" />
      </div>
      {lista.length === 0 ? (
        <p className="py-4 text-center text-sm text-stone-500">Niente qui.</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-zinc-800">
          {lista.slice(0, 400).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold">{a.nome}</span>
                  {/* saldato o no, a colpo d'occhio */}
                  <span
                    className={`shrink-0 rounded-full px-2 py-px text-[10px] font-bold uppercase tracking-wide ${
                      a.stato === 'pagato'
                        ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
                        : a.stato === 'in_attesa'
                          ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                          : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                    }`}
                  >
                    {a.stato === 'pagato' ? 'Saldato' : a.stato === 'in_attesa' ? 'In arrivo' : 'Non saldato'}
                  </span>
                </span>
                <span className="block truncate text-xs text-stone-500">
                  {a.descrizione}
                  {a.gruppi.filter(Boolean).length > 0 && ` · ${a.gruppi.filter(Boolean).join(', ')}`}
                </span>
                {/* rimborsata, annullata o contestata */}
                {a.nota && <span className="block text-xs font-semibold text-amber-700 dark:text-amber-400">↩️ {a.nota}</span>}
              </span>
              <span className="text-right">
                <span className="block font-bold tabular-nums">{euro(a.importo)}</span>
                <span
                  className={`block text-xs ${a.stato === 'pagato' ? 'text-green-700 dark:text-green-400' : a.scaduto ? 'font-semibold text-red-600' : a.stato === 'in_attesa' ? 'text-sky-700' : 'text-stone-500'}`}
                >
                  {a.stato === 'pagato'
                    ? `✓ pagato ${a.pagatoIl ? new Date(a.pagatoIl).toLocaleDateString('it-IT') : ''}`
                    : a.stato === 'in_attesa'
                      ? '⏳ in arrivo (SEPA/bonifico)'
                      : a.scaduto
                        ? `scaduto il ${data(a.scadenza)}`
                        : `entro il ${data(a.scadenza)}`}
                  {a.sollecitatoIl && a.stato !== 'pagato' && ` · sollecitato il ${new Date(a.sollecitatoIl).toLocaleDateString('it-IT', { day: 'numeric', month: 'numeric' })}`}
                </span>
              </span>
              {a.stato === 'da_pagare' && (
                <button
                  type="button"
                  onClick={() => setSollecito(a)}
                  className="rounded-lg border border-orange-500 px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-950/30"
                >
                  📣 Sollecita
                </button>
              )}
              {a.stato === 'pagato' && (
                <button
                  type="button"
                  disabled={inCorso}
                  onClick={() => {
                    if (a.metodo === 'stripe') {
                      const quanto = prompt(
                        `Rimborsare a ${a.nome} il pagamento in app di ${euro(a.importo)}?\nI soldi tornano sulla sua carta o conto in 5–10 giorni.\n\nLascia vuoto per rimborsare tutto, o scrivi la cifra in euro per un rimborso parziale:`,
                        '',
                      )
                      if (quanto === null) return
                      avvia(async () => {
                        const r = await rimborsaAddebito(a.id, quanto)
                        setEsito(r.error ?? r.ok ?? null)
                      })
                    } else if (confirm(`Annullare il pagamento di ${euro(a.importo)} di ${a.nome} (segnato a mano${a.metodo ? `: ${a.metodo}` : ''})? La voce torna da pagare e la ricevuta si annulla.`))
                      avvia(async () => {
                        const r = await rimborsaAddebito(a.id)
                        setEsito(r.error ?? r.ok ?? null)
                      })
                  }}
                  className="rounded-lg border border-stone-300 px-2 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  title={a.metodo === 'stripe' ? 'Rimborsa il pagamento fatto in app' : 'Annulla il pagamento segnato a mano'}
                >
                  {a.metodo === 'stripe' ? '↩️ Rimborsa' : '↩️ Annulla'}
                </button>
              )}
              {a.stato === 'da_pagare' && a.nota && (
                <button
                  type="button"
                  disabled={inCorso}
                  onClick={() => confirm(`${a.descrizione} di ${a.nome} non va più pagata? La voce sparisce dall’elenco.`) && avvia(() => annullaVoce(a.id))}
                  className="rounded-lg border border-stone-300 px-2 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Non va più pagata
                </button>
              )}
              {a.stato !== 'pagato' && (
                <select
                  aria-label="Segna pagato"
                  value=""
                  disabled={inCorso}
                  onChange={(e) => {
                    const m = e.target.value as 'contanti' | 'pos' | 'bonifico'
                    if (m && confirm(`Segnare ${euro(a.importo)} di ${a.nome} come pagato (${m})?`)) avvia(() => segnaPagato(a.id, m))
                  }}
                  className="rounded-lg border border-green-600 bg-transparent px-1.5 py-1 text-xs font-semibold text-green-700 dark:text-green-400"
                >
                  <option value="">✓ Pagato</option>
                  <option value="contanti">Contanti</option>
                  <option value="pos">POS</option>
                  <option value="bonifico">Bonifico</option>
                </select>
              )}
            </li>
          ))}
        </ul>
      )}
      {sollecito && <FinestraSollecito addebito={sollecito} chiudi={() => setSollecito(null)} />}
    </section>
  )
}
