'use client'

import { useT } from './lingua'

export type Gruppo = { chiave: string; tipo: number; coperto: boolean; prezzoOra: number; campi: number }
export type CentroLiberi = {
  id: string
  nome: string
  modo: 'auto' | 'richiesta'
  gruppi: Gruppo[]
  perGruppo: Record<string, string[]>
  km?: number
  mio?: boolean
  luogo?: string
  posto?: { placeId: string; lat: number; lon: number; indirizzo?: string }
  /** Annullamento gratuito fino a tante ore prima (0 = sempre). */
  annullamentoOre?: number
  /** Come si paga in struttura: "contanti", "POS", "Satispay". */
  pagamento?: string[]
}
export type Scelta = { centro: CentroLiberi; gruppo: Gruppo; ora: string }

// Il tipo di campo adatto a N giocatori: il più piccolo che basta (N/2 per squadra), altrimenti il più grande.
export function tipoAdatto(gruppi: Gruppo[], giocatori: number | null) {
  if (!giocatori || !gruppi.length) return null
  const perSquadra = Math.ceil(giocatori / 2)
  const ordinati = [...gruppi].sort((a, b) => a.tipo - b.tipo)
  return (ordinati.find((g) => g.tipo >= perSquadra) ?? ordinati.at(-1))!.tipo
}

// Il campo consigliato: del tipo adatto, libero all'ora voluta (o all'orario libero più vicino), prima nel
// centro scelto e poi nei centri vicini.
export function consigliato(centri: CentroLiberi[], giocatori: number | null, ora: string, soloAllOra = false): Scelta | null {
  const minuti = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
  const adatti = (c: CentroLiberi) => {
    const tipo = tipoAdatto(c.gruppi, giocatori)
    return tipo == null ? [] : c.gruppi.filter((x) => x.tipo === tipo)
  }
  // prima: il tipo adatto libero proprio all'ora scelta, in qualsiasi centro (nell'ordine: il centro scelto, poi i vicini)
  for (const c of centri) for (const g of adatti(c)) if ((c.perGruppo[g.chiave] ?? []).includes(ora)) return { centro: c, gruppo: g, ora }
  if (soloAllOra) return null
  // poi: l'orario libero più vicino a quello scelto
  for (const c of centri) {
    for (const g of adatti(c)) {
      const orari = c.perGruppo[g.chiave] ?? []
      if (orari.length) return { centro: c, gruppo: g, ora: [...orari].sort((a, b) => Math.abs(minuti(a) - minuti(ora)) - Math.abs(minuti(b) - minuti(ora)))[0] }
    }
  }
  return null
}

// Le possibilità, partendo dall'ora della partita:
//   Alle 20:00 sono liberi
//   CENTRO MATTEO ⭐ · 3,4 km
//     ◉ Calcio a 7 · 🌤️ fuori        70 €   ⭐ Consigliato
//     ○ Calcio a 5 · 🌤️ fuori        50 €
//   Altri orari liberi: 18:00 19:00 21:00
// Un tocco su una riga sceglie centro e campo; un altro orario cambia l'ora della partita.
// `soloAllOra`: la partita ha già un orario fisso (dopo le convocazioni): niente altri orari.
export function OpzioniCampi({
  centro,
  vicini,
  ora,
  durata,
  giocatori,
  scelta,
  onScegli,
  soloAllOra = false,
}: {
  centro: CentroLiberi | null
  vicini: CentroLiberi[]
  ora: string
  durata: number
  giocatori: number | null
  scelta: { centroId: string; gruppo: string; ora: string } | null
  onScegli: (s: Scelta) => void
  soloAllOra?: boolean
}) {
  const t = useT()
  const tutti = [...(centro ? [centro] : []), ...vicini]
  const top = consigliato(tutti, giocatori, ora, true)
  const altrove = top ? null : consigliato(tutti, giocatori, ora, false)
  const prezzo = (g: Gruppo) => Math.round(((g.prezzoOra * Math.ceil(durata / 30) * 30) / 60) * 100) / 100
  const nomeCampo = (g: Gruppo) => `${t('Calcio a {n}', { n: g.tipo })} · ${g.coperto ? `🏠 ${t('dentro')}` : `🌤️ ${t('fuori')}`}`
  const liberoAllOra = (c: CentroLiberi, g: Gruppo) => (c.perGruppo[g.chiave] ?? []).includes(ora)
  const minuti = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
  // i centri con almeno un campo libero quel giorno (prima chi è libero all'ora scelta)
  const orariCentro = (c: CentroLiberi) => [...new Set(c.gruppi.flatMap((g) => c.perGruppo[g.chiave] ?? []))].sort((x, y) => minuti(x) - minuti(y))
  const conPosto = tutti.filter((c) => c.gruppi.some((g) => liberoAllOra(c, g)))
  const visibili = soloAllOra ? conPosto : tutti.filter((c) => orariCentro(c).length > 0)
  // un altro orario in quel centro: il campo consigliato lì (o il primo libero), e l'ora della partita cambia
  const scegliOrario = (c: CentroLiberi, o: string) => {
    const s = consigliato([c], giocatori, o, true) ?? (() => {
      const g = c.gruppi.find((x) => (c.perGruppo[x.chiave] ?? []).includes(o))
      return g ? { centro: c, gruppo: g, ora: o } : null
    })()
    if (s) onScegli(s)
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-bold">
        {conPosto.length ? t('Alle {ora} sono liberi', { ora }) : t('Alle {ora} è tutto occupato', { ora })}
      </p>

      {visibili.map((c) => {
        const liberiOra = c.gruppi.filter((g) => liberoAllOra(c, g))
        const altri = soloAllOra ? [] : orariCentro(c).filter((o) => o !== ora)
        return (
          <div key={c.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
            <p className="flex items-center gap-1.5 border-b border-zinc-100 bg-zinc-50 px-3 py-2 text-xs font-bold dark:border-zinc-800 dark:bg-zinc-950">
              🏟️ <span className="min-w-0 flex-1 truncate">{c.nome}</span>
              {c.mio && <span title={t('I miei centri')}>⭐</span>}
              {c.km != null && <span className="font-medium text-zinc-500">{String(c.km).replace('.', ',')} km</span>}
            </p>
            {liberiOra.length === 0 && <p className="px-3 py-2 text-xs text-zinc-500">{t('Alle {ora} è occupato', { ora })}</p>}
            {liberiOra.map((g) => {
              const sel = scelta?.centroId === c.id && scelta.gruppo === g.chiave && scelta.ora === ora
              const consigliatoQui = top?.centro.id === c.id && top.gruppo.chiave === g.chiave
              return (
                <button
                  key={g.chiave}
                  type="button"
                  onClick={() => onScegli({ centro: c, gruppo: g, ora })}
                  aria-pressed={sel}
                  className={`flex w-full items-center gap-3 border-b border-zinc-100 px-3 py-2.5 text-left dark:border-zinc-800 ${sel ? 'bg-orange-50 dark:bg-orange-950/40' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800'}`}
                >
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${sel ? 'border-orange-500' : 'border-zinc-300 dark:border-zinc-600'}`}>
                    {sel && <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{nomeCampo(g)}</span>
                    {consigliatoQui && <span className="block text-xs font-bold text-amber-700 dark:text-amber-400">⭐ {t('Consigliato per {n} giocatori', { n: giocatori ?? 0 })}</span>}
                  </span>
                  <span className="shrink-0 text-sm font-bold tabular-nums">{prezzo(g)} €</span>
                </button>
              )
            })}
            {/* gli altri orari liberi di questo centro */}
            {altri.length > 0 && (
              <div className="px-3 py-2">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{t('Altri orari qui')}</p>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {altri.map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => scegliOrario(c, o)}
                      className="shrink-0 rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-bold tabular-nums text-zinc-800 hover:border-orange-400 hover:bg-orange-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-orange-950/40"
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })}

      {/* nessun campo adatto all'ora scelta, ma c'è a un altro orario */}
      {altrove && !soloAllOra && (
        <button type="button" onClick={() => onScegli(altrove)} className="w-full rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-2.5 text-left text-sm dark:bg-amber-950/40">
          ⭐ {t('Per {n} giocatori: {campo} libero alle {ora}', { n: giocatori ?? 0, campo: `${nomeCampo(altrove.gruppo)} · ${altrove.centro.nome}`, ora: altrove.ora })}
        </button>
      )}

    </div>
  )
}
