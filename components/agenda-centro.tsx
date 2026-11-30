import Link from 'next/link'
import { annullaPrenotazione, rispondiRichiesta } from '@/app/centro-actions'
import { IncassoRapido } from './incasso-rapido'
import { SubmitButton } from './submit-button'
import { NOME_METODO, type CampoCentro, type Metodo, type Prenotazione } from '@/lib/centro'
import { isoToRomeLocal } from '@/lib/dates'

// Il giorno sul telefono: le prenotazioni in ordine di orario, ognuna con le azioni a un tocco
// (chiama, WhatsApp con il promemoria già scritto, incassa, annulla; per le richieste conferma o rifiuta).

const euro = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
const ora = (iso: string) => isoToRomeLocal(iso).slice(11)

// Il numero per WhatsApp (solo cifre, con il prefisso internazionale; i cellulari italiani senza prefisso diventano +39).
export function numeroWhatsApp(telefono?: string) {
  if (!telefono) return null
  let n = telefono.replace(/[^\d+]/g, '')
  if (n.startsWith('00')) n = `+${n.slice(2)}`
  if (!n.startsWith('+')) n = /^3\d{8,9}$/.test(n) ? `+39${n}` : `+${n}`
  const cifre = n.replace(/\D/g, '')
  return cifre.length >= 8 ? cifre : null
}

export function Agenda({
  prenotazioni,
  campi,
  centro,
  giorno,
  oggi,
  adesso,
  abituale,
}: {
  prenotazioni: Prenotazione[]
  campi: CampoCentro[]
  centro: string
  giorno: string
  oggi: string
  adesso: number
  abituale: Metodo
}) {
  const nomeCampo = new Map(campi.map((c) => [c._key, c.nome]))
  const quando = giorno === oggi ? 'oggi' : giorno === new Date(Date.parse(`${oggi}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10) ? 'domani' : `il ${Number(giorno.slice(8))}/${Number(giorno.slice(5, 7))}`
  // prima le partite finite e non ancora pagate (il momento di incassare), poi tutte in ordine di orario
  const daIncassareOra = (p: Prenotazione) => p.stato === 'confermata' && !p.pagato && Date.parse(p.fine) <= adesso
  const lista = [...prenotazioni].sort((a, b) => Number(daIncassareOra(b)) - Number(daIncassareOra(a)) || a.inizio.localeCompare(b.inizio))

  if (!lista.length) {
    return (
      <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500 dark:border-zinc-700 dark:bg-zinc-900">
        Nessuna prenotazione {quando}.
        <br />
        <span className="text-xs">Scorri a destra o a sinistra per cambiare giorno.</span>
      </div>
    )
  }

  return (
    <ul className="space-y-2">
      {lista.map((p) => {
        const richiesta = p.stato === 'richiesta'
        const campo = nomeCampo.get(p.campo) ?? 'Campo'
        const wa = numeroWhatsApp(p.telefono)
        const testoWa = `Ciao ${p.cliente}, vi ricordiamo il ${campo} ${quando} alle ${ora(p.inizio)} da ${centro}. A presto!`
        const passata = Date.parse(p.fine) < adesso
        return (
          <li
            key={p._id}
            className={`overflow-hidden rounded-2xl border bg-white dark:bg-zinc-900 ${
              richiesta
                ? 'border-2 border-dashed border-sky-500'
                : p.pagato
                  ? 'border-green-300 dark:border-green-900'
                  : daIncassareOra(p)
                    ? 'border-2 border-amber-400'
                    : 'border-stone-200 dark:border-zinc-800'
            }`}
          >
            <Link href={`/centro/prenotazione/${p._id}`} className="flex items-start gap-3 p-3 text-stone-900 dark:text-zinc-100">
              <span className="w-14 shrink-0 text-center">
                <span className="block text-lg font-black tabular-nums leading-tight">{ora(p.inizio)}</span>
                <span className="block text-xs tabular-nums text-stone-500 dark:text-zinc-400">{ora(p.fine)}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">
                  {richiesta && '📥 '}
                  {p.matchId && !richiesta && '📱 '}
                  {p.serie && '🔁 '}
                  {p.cliente}
                  {p.preferenza === 'dentro' && ' · 🏠?'}
                </span>
                <span className="block truncate text-sm text-stone-500 dark:text-zinc-400">
                  {campo} · {euro(p.prezzo ?? 0)}
                </span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                  richiesta
                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200'
                    : p.pagato
                      ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                }`}
              >
                {richiesta
                  ? 'Da confermare'
                  : p.pagato
                    ? `✓ ${NOME_METODO[p.pagato.metodo].split(' ').slice(1).join(' ')}`
                    : daIncassareOra(p)
                      ? '⏰ Da incassare'
                      : p.incassi?.length
                        ? 'Parziale'
                        : 'Da incassare'}
              </span>
            </Link>

            {/* le azioni a un tocco */}
            {/* in fondo allineati: il 📞 resta alto come gli altri pulsanti anche quando sopra "Pagato" c'è la riga del parziale */}
            <div className="flex flex-wrap items-end gap-1.5 border-t border-stone-100 px-3 py-2 text-sm dark:border-zinc-800">
              {richiesta ? (
                <>
                  <form action={rispondiRichiesta.bind(null, p._id, true)} className="flex-1">
                    <SubmitButton className="w-full rounded-xl bg-green-600 py-2 font-bold text-white">{p.serie?.startsWith('fissa-') ? '✅ Conferma serie' : '✅ Conferma'}</SubmitButton>
                  </form>
                  <form action={rispondiRichiesta.bind(null, p._id, false)} className="flex-1">
                    <SubmitButton className="w-full rounded-xl border border-red-300 py-2 font-bold text-red-700 dark:text-red-300" confirm="Rifiutare la richiesta? L’organizzatore riceve un avviso.">
                      Rifiuta
                    </SubmitButton>
                  </form>
                </>
              ) : (
                <>
                  {p.telefono && (
                    <a href={`tel:${p.telefono}`} className="rounded-xl bg-stone-100 px-3 py-2 font-semibold text-stone-900 dark:bg-zinc-800 dark:text-zinc-100" aria-label={`Chiama ${p.cliente}`}>
                      📞
                    </a>
                  )}
                  {wa && !passata && (
                    <a
                      href={`https://wa.me/${wa}?text=${encodeURIComponent(testoWa)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-green-50 px-3 py-2 font-semibold text-green-800 dark:bg-green-950 dark:text-green-200"
                      aria-label={`Promemoria WhatsApp a ${p.cliente}`}
                    >
                      💬 Promemoria
                    </a>
                  )}
                  {!p.pagato && (
                    // se non c'è posto accanto a 📞 e Promemoria, "✓ Pagato" va a capo intero (non si schiaccia)
                    <div className="min-w-[13rem] flex-1">
                      <IncassoRapido p={p} abituale={abituale} compatto />
                    </div>
                  )}
                  {!passata && (
                    <form action={annullaPrenotazione.bind(null, p._id, false)} className="ml-auto">
                      <SubmitButton className="rounded-xl px-3 py-2 font-semibold text-red-600" confirm={`Annullare la prenotazione di ${p.cliente}? Il campo torna libero.`}>
                        ✕
                      </SubmitButton>
                    </form>
                  )}
                </>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
