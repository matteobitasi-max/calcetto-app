import 'server-only'
import { sanity } from './sanity'
import { assegnaPosti, getMatch, presenti, type Match, type Risposta } from './matches'
import { formatoDaIscritti } from './limiti'
import { inviaAGiocatori } from './push'
import type { T } from './i18n'
import { isoToRomeLocal } from './dates'
import { centroDaPosto, orariLiberi } from './centro-app'
import { gruppi } from './centro'

// Quanto dopo l'orario di chiusura le convocazioni si chiudono ancora da sole (con l'avviso a chi è in lista):
// le partite rimaste aperte da tempo non mandano notifiche vecchie.
const ENTRO = 24 * 3_600_000

// "7 convocati su 10" (o solo "7 convocati" quando il numero lo decidono le convocazioni).
export const convocati = (match: Match, t: T) => {
  const n = presenti(match).length
  return match.postiAutomatici ? t('{n} convocati', { n }) : t('{n} convocati su {posti}', { n, posti: match.postiDisponibili })
}

type Doc = {
  _rev: string
  stato?: string
  postiAutomatici?: boolean
  postiDisponibili?: number
  convocazioni?: { _key: string; risposta: Risposta; rispostoIl?: string; aggiunto?: boolean }[]
}

// Chiude le convocazioni (a mano dall'organizzatore, o da sole a tempo scaduto) e avvisa chi è in lista.
// "In base alle convocazioni": si gioca in numero pari (l'ultimo arrivato, se dispari, va in lista d'attesa).
// Se la partita è già chiusa non fa niente: chi chiude per primo manda l'avviso, una volta sola.
export async function chiudiConvocazioni(matchId: string) {
  for (let tentativo = 0; tentativo < 3; tentativo++) {
    const doc = await sanity.fetch<Doc | null>(`*[_type == "match" && _id == $id][0]{_rev, stato, postiAutomatici, postiDisponibili, convocazioni}`, {
      id: matchId,
    })
    if (!doc || (doc.stato ?? 'aperta') !== 'aperta') return false
    const patch = sanity.patch(matchId).ifRevisionId(doc._rev).set({ stato: 'chiusa' })
    if (doc.postiAutomatici && doc.convocazioni) {
      const iscritti = doc.convocazioni.filter((c) => c.risposta !== 'assente').length
      if (iscritti >= 2) {
        const posti = formatoDaIscritti(iscritti, doc.postiDisponibili).giocano
        patch.set({ postiDisponibili: posti, convocazioni: assegnaPosti(doc.convocazioni, posti) })
      }
    }
    try {
      await patch.commit()
    } catch (err) {
      // qualcuno ha risposto (o chiuso) nel frattempo: si riguarda la partita aggiornata
      if (tentativo === 2) throw err
      continue
    }
    const match = await getMatch(matchId)
    if (match) {
      await inviaAGiocatori(
        presenti(match).map((c) => c.giocatore._id),
        (t) => ({
          // all'allenamento niente squadre, quindi niente pettorine
          title: match.tipo === 'allenamento' ? `🔒 ${t('Allenamento')} · ${t('Convocazioni chiuse')}` : `🔒 ${t('Convocazioni chiuse')} – ${t('Ricordate le pettorine')}`,
          body: `${match.legaNome ? `${match.legaNome} · ` : ''}${t.data(match.data, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${match.luogo}\n${convocati(match, t)}`,
          url: `/partite/${matchId}`,
          tag: matchId,
        }),
        'convocazioni',
      ).catch(() => undefined)
      await promemoriaCampo(match).catch(() => undefined)
    }
    return true
  }
  return false
}

// A convocazioni chiuse si sa quanti siete: a chi organizza, il promemoria per il campo. Se era "da prenotare",
// di prenotarlo; se è prenotato su The Cap ma di un tipo diverso da quello adatto (e quello adatto è libero
// all'ora della partita), che può cambiarlo. Dalla notifica si apre la partita con i campi liberi.
async function promemoriaCampo(match: Match) {
  if (match.torneo || match.tipo === 'allenamento') return
  const n = presenti(match).length
  const organizzatori = await sanity.fetch<string[]>(`*[_type == "player" && lega._ref == $l && isAdmin == true && attivo != false]._id`, { l: match.legaId })
  if (!organizzatori.length) return
  const ora = isoToRomeLocal(match.data).slice(11, 16)
  if (match.campoDaPrenotare && !match.prenotazione) {
    await inviaAGiocatori(organizzatori, (t) => ({
      title: `🏟️ ${t('Siete {n}: prenota il campo', { n })}`,
      body: t('Tocca per vedere i campi liberi alle {ora}, con quello consigliato per quanti siete.', { ora }),
      url: `/partite/${match._id}`,
      tag: `campo-${match._id}`,
    }))
    return
  }
  const p = match.prenotazione
  if (!p || !['confermata', 'richiesta'].includes(p.stato) || !p.centroId || !match.campo?.placeId) return
  const centro = await centroDaPosto(match.campo.placeId)
  if (!centro) return
  const attuale = centro.campi.find((c) => c._key === p.campo)
  const tipi = [...new Set(gruppi(centro).map((g) => g.tipo))].sort((a, b) => a - b)
  const adatto = tipi.find((x) => x >= Math.ceil(n / 2)) ?? tipi.at(-1)
  if (!attuale || adatto == null || adatto === attuale.tipo) return
  const giorno = isoToRomeLocal(match.data).slice(0, 10)
  const durata = Math.ceil((match.durataMinuti ?? 60) / 30) * 30
  const libero = (
    await Promise.all(gruppi(centro).filter((g) => g.tipo === adatto).map((g) => orariLiberi(centro, g.chiave, giorno, durata)))
  ).some((l) => l.includes(ora))
  if (!libero) return
  await inviaAGiocatori(organizzatori, (t) => ({
    title: `🏟️ ${t('Siete {n}: alle {ora} è libero il campo a {tipo}', { n, ora, tipo: adatto })}`,
    body: t('Ora avete il campo a {tipo}. Tocca per cambiarlo.', { tipo: attuale.tipo }),
    url: `/partite/${match._id}`,
    tag: `campo-${match._id}`,
  }))
}

// Le convocazioni scadute da poco si chiudono da sole: si possono fare subito le formazioni.
// La chiamano il controllo ogni 5 minuti e le pagine della partita (così non si aspetta il controllo).
export function scadutaDaChiudere(m: Pick<Match, 'stato' | 'chiusuraConvocazioni'>, ora = Date.now()) {
  const chiusura = m.chiusuraConvocazioni ? new Date(m.chiusuraConvocazioni).getTime() : NaN
  return m.stato === 'aperta' && chiusura <= ora && ora - chiusura < ENTRO
}

export const ENTRO_CHIUSURA_MS = ENTRO

// La partita da mostrare: se le convocazioni sono appena scadute, prima si chiudono.
export async function conConvocazioniAggiornate(match: Match) {
  if (!scadutaDaChiudere(match)) return match
  await chiudiConvocazioni(match._id).catch(() => false)
  return (await getMatch(match._id)) ?? match
}
