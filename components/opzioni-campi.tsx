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

// Le possibilità: il ⭐ consigliato (se si sa quanti giocatori), poi tutti i tipi di campo del centro scelto con
// gli orari liberi, poi gli altri centri vicini su The Cap. Un tocco su un orario sceglie centro, campo e ora.
// `soloAllOra`: la partita ha già un orario fisso (dopo le convocazioni): si mostra solo chi è libero a quell'ora.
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
  const top = consigliato(tutti, giocatori, ora, soloAllOra)
  const nome = (g: Gruppo) => `${t('Calcio a {n}', { n: g.tipo })} · ${g.coperto ? `🏠 ${t('dentro')}` : `🌤️ ${t('fuori')}`}`
  const prezzo = (g: Gruppo) => Math.round(((g.prezzoOra * Math.ceil(durata / 30) * 30) / 60) * 100) / 100
  const attivo = (c: CentroLiberi, g: Gruppo, o: string) => scelta?.centroId === c.id && scelta.gruppo === g.chiave && scelta.ora === o

  const orariDi = (c: CentroLiberi, g: Gruppo) => {
    const l = c.perGruppo[g.chiave] ?? []
    return soloAllOra ? l.filter((o) => o === ora) : l
  }

  const gruppiCentro = (c: CentroLiberi) => (
    <div className="space-y-1.5">
      {c.gruppi.map((g) => {
        const orari = orariDi(c, g)
        return (
          <div key={g.chiave} className={`rounded-lg p-2 ${scelta?.centroId === c.id && scelta.gruppo === g.chiave ? 'bg-white ring-2 ring-orange-500 dark:bg-zinc-900' : 'bg-white/60 dark:bg-zinc-900/60'}`}>
            <p className="flex items-center justify-between gap-2 text-xs font-bold">
              <span>{nome(g)}</span>
              <span className="font-medium text-zinc-500">{t('{euro} € la partita', { euro: prezzo(g) })}</span>
            </p>
            {orari.length === 0 ? (
              <p className="mt-1 text-xs text-zinc-500">{soloAllOra ? t('Occupato alle {ora}', { ora }) : t('Nessun orario libero questo giorno.')}</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {orari.map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => onScegli({ centro: c, gruppo: g, ora: o })}
                    className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
                      attivo(c, g, o) ? 'bg-orange-500 text-white' : 'border border-orange-300 bg-white text-orange-800 hover:bg-orange-100 dark:border-orange-700 dark:bg-zinc-900 dark:text-orange-300'
                    }`}
                  >
                    {soloAllOra ? `✓ ${o}` : o}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="space-y-3">
      {top && (
        <button
          type="button"
          onClick={() => onScegli(top)}
          className={`w-full rounded-xl border-2 p-2.5 text-left ${attivo(top.centro, top.gruppo, top.ora) ? 'border-orange-500 bg-white dark:bg-zinc-900' : 'border-amber-400 bg-amber-50 dark:bg-amber-950/40'}`}
        >
          <span className="block text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
            ⭐ {t('Consigliato per {n} giocatori', { n: giocatori ?? 0 })}
          </span>
          <span className="block text-sm font-bold">
            {nome(top.gruppo)} · {top.ora}
            {top.centro.id !== centro?.id && ` · ${top.centro.nome}`}
          </span>
          <span className="block text-xs text-zinc-500">{t('{euro} € la partita', { euro: prezzo(top.gruppo) })}</span>
        </button>
      )}

      {centro && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">🏟️ {centro.nome}</p>
          {gruppiCentro(centro)}
        </div>
      )}

      {vicini.length > 0 && (
        <details open={!centro} className="rounded-lg">
          <summary className="cursor-pointer text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            📍 {centro ? t('Altri centri vicini su The Cap ({n})', { n: vicini.length }) : vicini.some((c) => c.km != null) ? t('Centri su The Cap vicini ({n})', { n: vicini.length }) : t('Strutture su The Cap ({n})', { n: vicini.length })}
          </summary>
          <div className="mt-2 space-y-3">
            {vicini.map((c) => (
              <div key={c.id} className="space-y-1.5">
                <p className="text-xs font-semibold">
                  {c.mio ? '⭐ ' : ''}
                  {c.nome}
                  {c.km != null && <span className="font-normal text-zinc-500"> · {String(c.km).replace('.', ',')} km</span>}
                </p>
                {gruppiCentro(c)}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
