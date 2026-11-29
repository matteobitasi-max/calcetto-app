import 'server-only'
import { sanity } from './sanity'
import { conSelezione, getMatch, type Match } from './matches'
import { inviaAGiocatori, type PushPayload } from './push'
import { getAllSeriesAttive, assicuraRicorrenze } from './series'
import type { T } from './i18n'

// La notifica "Convocazioni aperte": all'orario di apertura scelto dall'organizzatore (dal controllo ogni
// pochi minuti, /api/cron/promemoria) o subito con "Apri convocazioni". Una volta sola per partita:
// notificaInviataIl segna l'invio (e "Avvisa di nuovo" manda il sollecito).

// Le partite aperte da poco (o create da poco con l'apertura già passata) e non ancora avvisate: le partite
// vecchie rimaste aperte non mandano notifiche in ritardo.
const ENTRO = 2 * 3_600_000

const breve = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } as const

export const messaggioApertura = (match: Match, legaNome: string, chiusura: string) => (t: T): PushPayload => ({
  title: match.tipo === 'allenamento' ? `🏃 ${t('Allenamento')} · ${t('Convocazioni aperte')}` : `⚽ ${t('Convocazioni aperte')}`,
  body: `${legaNome} · ${t.data(match.data, breve)} · ${match.luogo}\n${
    match.postiAutomatici ? t('Rispondi entro {data}', { data: t.data(chiusura, breve) }) : t('{n} posti, rispondi entro {data}', { n: match.postiDisponibili, data: t.data(chiusura, breve) })
  }`,
  url: `/partite/${match._id}`,
  tag: match._id,
})

// A chi va l'avviso: solo a chi non ha ancora risposto (presente, assente o in forse) e non è indisponibile;
// nelle leghe "Squadra" solo tra i convocati dall'allenatore, altrimenti tra tutta la lega.
export async function senzaRisposta(match: Match) {
  const risposto = match.convocazioni.map((c) => c.giocatore?._id).filter((x): x is string => !!x)
  return sanity.fetch<string[]>(
    `*[_type == "player" && lega._ref == $lega && attivo != false && !(_id in $risposto)
      && !(defined(indisponibile) && (!defined(indisponibile.fino) || indisponibile.fino >= $oggi))
      && (!$soloConvocati || _id in $convocati)]._id`,
    { lega: match.legaId, risposto, oggi: new Date().toISOString().slice(0, 10), soloConvocati: conSelezione(match), convocati: match.convocati ?? [] },
  )
}

export const inviaApertura = async (match: Match, messaggio: (t: T) => PushPayload) => inviaAGiocatori(await senzaRisposta(match), messaggio, 'convocazioni')

export async function avvisiApertura(ora: Date) {
  // le partite delle serie devono esistere già (di solito le crea chi apre l'app; qui anche se nessuno la apre)
  const serie = await getAllSeriesAttive().catch(() => [])
  for (const s of serie) await assicuraRicorrenze({ serie: s }).catch(() => undefined)

  const da = new Date(ora.getTime() - ENTRO).toISOString()
  const daAvvisare = await sanity.fetch<{ _id: string; _rev: string }[]>(
    `*[_type == "match" && coalesce(stato, "aperta") == "aperta" && !defined(torneo)
       && aperturaConvocazioni <= $ora && chiusuraConvocazioni > $ora && data > $ora
       && (aperturaConvocazioni > $da || _createdAt > $da)
       && (!defined(notificaInviataIl) || notificaInviataIl < aperturaConvocazioni)]{_id, _rev}`,
    { ora: ora.toISOString(), da },
  )
  const esiti = []
  for (const { _id, _rev } of daAvvisare) {
    // segnato prima di inviare (solo se nessuno l'ha toccata nel frattempo): due controlli insieme non la ripetono
    const segnata = await sanity
      .patch(_id)
      .ifRevisionId(_rev)
      .set({ notificaInviataIl: ora.toISOString() })
      .commit()
      .then(
        () => true,
        () => false,
      )
    if (!segnata) continue
    const match = await getMatch(_id)
    if (!match) continue
    const r = await inviaApertura(match, messaggioApertura(match, match.legaNome ?? 'The Cap', match.chiusuraConvocazioni)).catch(() => ({ inviate: 0, totali: 0 }))
    esiti.push({ partita: _id, ...r })
  }
  return esiti
}
