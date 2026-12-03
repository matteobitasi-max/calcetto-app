import Link from 'next/link'
import { notFound } from 'next/navigation'
import { linkMappa } from '@/lib/campo'
import { PassaALega } from '@/components/passa-a-lega'
import { CampoPartita } from '@/components/campo-partita'
import { modiPagamento } from '@/lib/centro'
import { Suspense } from 'react'
import { canEnterResults, displayName, getCurrentPlayer, getUtente, membroDi, mioInCima, type Membro, type Player } from '@/lib/player'
import { indisponibileIl } from '@/lib/roster'
import { posti as postiModulo } from '@/lib/moduli'
import { avatarUrl } from '@/lib/image'
import { CampoTitolari, type Pedina } from '@/components/campo-titolari'
import { isoToRomeLocal } from '@/lib/dates'
import { forza, nomeSquadra, numeroSquadra } from '@/lib/teams'
import { conSelezione, finestra, formatoInCorso, getMatch, isAllenamento, getPlayers, orarioPartita, ordinati, presenti, risultatoDa, type Match, type Risposta } from '@/lib/matches'
import { getCollegamento, stravaConfigurato } from '@/lib/strava'
import { CampoFormazioni } from '@/components/campo-formazioni'
import { conConvocazioniAggiornate } from '@/lib/chiusura'
import { VistaSquadre } from '@/components/vista-squadre'
import { KmPartita } from '@/components/km-partita'
import { MeteoPartita } from '@/components/meteo-partita'
import { getT } from '@/lib/lingua'
import type { T } from '@/lib/i18n'
import { impostaQuotaPartita, correggiKm, salvaPagelle, scambiaConAttesa, aggiungiDaAttesa, allungaFinestra, apriConvocazioni, cambiaSquadra, cambiaStato, convocaGiocatore, togliDallaPartita, togliDallaSquadra } from '@/app/actions'
import { Countdown } from '@/components/countdown'
import { ApriConvocazioni } from '@/components/apri-convocazioni'
import { baseUrl } from '@/lib/url'
import { SubmitButton } from '@/components/submit-button'
import { SwipeRiga } from '@/components/swipe-riga'
import { ScambiaAttesa } from '@/components/scambia-attesa'
import { ButtonLink, Card, PlayerRow, StatoBadge, buttonClass, coloreVoto, inputClass } from '@/components/ui'
import { ActionForm } from '@/components/action-form'
import { FinestraInfo } from '../finestra-info'
import { RispostaButtons } from '../risposta-buttons'
import { Cassa, PagamentoInLista } from './cassa'
import { PagaCampo } from './paga-campo'
import { Tabellino } from '../tabellino'

export default function MatchPage({ params, searchParams }: PageProps<'/partite/[id]'>) {
  return (
    <>
      <MatchDetail params={params} searchParams={searchParams} />
    </>
  )
}

async function MatchDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: PageProps<'/partite/[id]'>['searchParams'] }) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  // dopo il pagamento del campo (Stripe) o se non è partito
  const esitoCampo = { stato: typeof sp.campo === 'string' ? sp.campo : undefined, perche: typeof sp.perche === 'string' ? sp.perche : undefined }
  const trovata = await getMatch(id)
  // Le partite si vedono solo tra membri della lega; vale la mia scheda in quella lega.
  const player = await membroDi(trovata?.legaId)
  if (!trovata || !player) notFound()
  // tempo scaduto: le convocazioni risultano già chiuse e si possono fare le formazioni
  const match = await conConvocazioniAggiornate(trovata)
  const [rosa, attiva, t] = await Promise.all([getPlayers(match.legaId), getCurrentPlayer(), getT()])

  const count = presenti(match).length
  const formato = formatoInCorso(match)
  const gestisci = !!player.isAdmin && match.stato !== 'giocata' && match.stato !== 'annullata'
  // orario, campo, convocazioni, posti, quota e note: finché la partita non è giocata (anche a convocazioni chiuse)
  const modificabile = gestisci && !match.torneo
  const risposto = new Set(match.convocazioni.map((c) => c.giocatore?._id))
  // L'organizzatore può convocare chi manca con uno swipe a destra (anche a convocazioni chiuse).
  const convoca = gestisci && !match.torneo
  // leghe "Squadra": l'allenatore sceglie i convocati; tra chi non ha risposto contano solo loro
  const selezione = conSelezione(match)
  const convocati = new Set(match.convocati ?? [])
  const giornoPartita = isoToRomeLocal(match.data).slice(0, 10)
  const mancanti =
    finestra(match) === 'aperta' || convoca
      ? rosa.filter((p) => p.attivo !== false && !risposto.has(p._id) && (!selezione || convocati.has(p._id)) && !indisponibileIl(p, giornoPartita))
      : []

  return (
    <div className="space-y-4">
      {attiva && attiva.lega._id !== match.legaId && <PassaALega legaId={match.legaId} nome={player.lega.nome} testo={t('Questa partita è della lega')} />}
      <Card className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-lg font-bold leading-tight">
            <span className="block capitalize">{t.giorno(match.data)}</span>
            <span className="block">
              {t('Inizio {ora}', { ora: t.ora(match.data) })}
              <Suspense>
                <MeteoPartita citta={match.campo ?? player.lega.citta} data={match.data} compatto />
              </Suspense>
            </span>
          </h1>
          <StatoBadge match={match} />
        </div>
        <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">
          {isAllenamento(match) && <span className="mr-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800 dark:bg-sky-950 dark:text-sky-300">🏃 {t('Allenamento')}</span>}
          🏟️ {player.lega.nome}
        </p>
        {match.torneo && (
          <Link href={`/tornei/${match.torneo._id}`} className="block text-sm font-semibold text-amber-700 hover:underline dark:text-amber-400">
            🏆 {match.torneo.nome} ·{' '}
            {match.fase === 'eliminazione' || match.torneo.formato === 'eliminazione'
              ? t('Tabellone · turno {n}', { n: match.turno ?? 1 })
              : `${match.girone ? `${t('Girone {g}', { g: match.girone })} · ` : ''}${t('Giornata {n}', { n: match.turno ?? 1 })}`}{' '}
            · {match.nomeA} – {match.nomeB}
          </Link>
        )}
        <p className="text-sm text-zinc-500">
          {/* il campo apre la mappa (il posto preciso se è stato scelto dalla mappa, altrimenti una ricerca col nome) */}
          <a href={linkMappa(match.luogo, match.campo)} target="_blank" rel="noopener noreferrer" className="hover:underline">
            📍 {match.luogo}
            <span className="ml-1 text-xs font-medium text-green-700 dark:text-green-400">{t('Mappa')} ↗</span>
          </a>
          {match.quota != null && ` · ${t('{quota} € a testa', { quota: match.quota })}`}
        </p>
        {match.campo?.indirizzo && <p className="-mt-1 text-xs text-zinc-500">{match.campo.indirizzo}</p>}
        {/* il campo prenotato su The Cap (gestionale del centro) */}
        {match.prenotazione && (
          <p
            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              match.prenotazione.stato === 'confermata'
                ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
                : match.prenotazione.stato === 'richiesta'
                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                  : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
            }`}
          >
            {match.prenotazione.stato === 'confermata'
              ? `✅ ${t('Campo prenotato su The Cap')}`
              : match.prenotazione.stato === 'richiesta'
                ? `⏳ ${t('Prenotazione del campo in attesa di conferma')}`
                : `❌ ${t('Il centro non ha confermato il campo')}`}
            {match.prenotazione.centro && ` · ${match.prenotazione.centro}`}
          </p>
        )}
        {/* il campo prenotato su The Cap: prezzo e come si paga; a chi organizza, la quota a testa suggerita */}
        {match.prenotazione && ['confermata', 'richiesta'].includes(match.prenotazione.stato) && match.prenotazione.prezzo != null && (
          <div className="space-y-1 text-sm">
            <p className="text-zinc-600 dark:text-zinc-300">
              💶 {t('Campo {euro} € · si paga in struttura', { euro: match.prenotazione.prezzo })}
              {` (${modiPagamento(match.prenotazione.pagamento).map((m) => t(m)).join(', ')})`}
              {match.prenotazione.pagamento?.satispay && (
                <>
                  {' · '}
                  <a href={match.prenotazione.pagamento.satispay} target="_blank" rel="noopener noreferrer" className="font-semibold text-red-600 hover:underline">
                    {t('Satispay del centro')}
                  </a>
                </>
              )}
            </p>
            <PagaCampo match={match} me={player} esito={esitoCampo} />
            {player.isAdmin && match.quota == null && (() => {
              const n = presenti(match).length || match.postiDisponibili
              const quota = n ? Math.ceil((match.prenotazione.prezzo / n) * 2) / 2 : null
              return quota ? (
                <form action={impostaQuotaPartita.bind(null, match._id, quota)} className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  💡 {t('Quota suggerita: {euro} € ÷ {n} = {quota} € a testa', { euro: match.prenotazione.prezzo, n, quota })}
                  <SubmitButton className="rounded-lg border border-green-600 px-2 py-0.5 font-semibold text-green-700 dark:text-green-400">{t('Imposta')}</SubmitButton>
                </form>
              ) : null
            })()}
          </div>
        )}
        {!match.prenotazione && match.campoPrenotato && (
          <p className="inline-block rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800 dark:bg-green-950 dark:text-green-300">✅ {t('Campo prenotato')}</p>
        )}
        {!match.prenotazione && match.campoDaPrenotare && (
          <p className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">⏳ {t('Campo da prenotare')}</p>
        )}
        {/* chi organizza: prenota, cambia o annulla il campo (con il campo consigliato per quanti siete) */}
        {player.isAdmin && !match.torneo && (match.stato === 'aperta' || match.stato === 'chiusa') && new Date(match.data) > new Date() && (
          <CampoPartita
            matchId={match._id}
            giorno={isoToRomeLocal(match.data).slice(0, 10)}
            ora={isoToRomeLocal(match.data).slice(11, 16)}
            durata={match.durataMinuti ?? 60}
            giocatori={presenti(match).length}
            posto={match.campo ? { placeId: match.campo.placeId, lat: match.campo.lat, lon: match.campo.lon } : undefined}
            citta={player.lega.citta ? { lat: player.lega.citta.lat, lon: player.lega.citta.lon } : undefined}
            prenotato={match.prenotazione ? { centroId: match.prenotazione.centroId, campo: match.prenotazione.campo, stato: match.prenotazione.stato } : null}
            giaPrenotato={!!match.campoPrenotato}
            termine={
              match.prenotazione?.ore && match.prenotazione.inizio && match.prenotazione.stato === 'confermata'
                ? new Date(Date.parse(match.prenotazione.inizio) - match.prenotazione.ore * 3_600_000).toISOString()
                : null
            }
          />
        )}

        {match.note && <p className="whitespace-pre-line text-sm">{match.note}</p>}
        <FinestraInfo match={match} />
        {(match.serieId || modificabile) && (
          <p className="text-sm text-zinc-500">
            {match.serieId && `🔁 ${isAllenamento(match) ? t('Allenamento ricorrente') : t('Partita ricorrente')}`}
            {modificabile && (
              <>
                {match.serieId && ' · '}
                <Link href={`/partite/${match._id}/modifica`} className="font-medium text-green-700 hover:underline dark:text-green-400">
                  ✏️ {isAllenamento(match) ? t('Modifica allenamento') : t('Modifica partita')}
                </Link>
              </>
            )}
          </p>
        )}
        {selezione && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50 p-2 text-sm dark:bg-zinc-950">
            <span>
              📋 {convocati.size ? t('{n} convocati dall’allenatore', { n: convocati.size }) : t('L’allenatore non ha ancora scelto i convocati')}
            </span>
            {gestisci && (
              <ButtonLink href={`/partite/${match._id}/convocati`} variant={convocati.size ? 'secondary' : 'primary'}>
                {convocati.size ? t('Modifica convocati') : t('Scegli i convocati')}
              </ButtonLink>
            )}
          </div>
        )}
        {match.stato === 'giocata' && match.risultato?.golA != null && <Tabellino match={match} />}
        {canEnterResults(player) && <RisultatoAzione match={match} t={t} />}
        <div className="border-t border-zinc-200 pt-3 empty:hidden dark:border-zinc-800">
          {!player.ospite && <RispostaButtons match={match} playerId={player._id} indisponibile={indisponibileIl(player, giornoPartita)} />}
        </div>
      </Card>

      <KmCard match={match} me={player} rosa={rosa} />

      <PagelleCard match={match} me={player} />

      {/* a partita finita (oltre l'orario previsto) riaprire le convocazioni o annullarla non serve più */}
      {player.isAdmin && match.stato !== 'giocata' && new Date() < orarioPartita(match).fine && <AdminPanel match={match} whatsappUrl={await whatsappUrl(match, player.lega.nome, t)} t={t} />}

      <FormazioneClub match={match} me={player} />

      {match.squadraA.length + match.squadraB.length > 0 && (
        <Squadre match={match} mioId={player._id} gestisci={!!player.isAdmin && match.stato === 'chiusa'} t={t} />
      )}

      {player.isAdmin && <Cassa match={match} mioId={player._id} />}

      <Card>
        <h2 className="mb-3 font-semibold">
          {t('Convocati')}{' '}
          <span className="font-normal text-zinc-500">
            · {formato ? t('{n} iscritti', { n: formato.iscritti }) : `${count}/${match.postiDisponibili}`}
          </span>
        </h2>
        {formato && (
          <p className="mb-3 rounded-lg bg-zinc-50 p-2 text-xs text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
            📋 {t('Numero in base alle convocazioni:')} <TestoFormato f={formato} t={t} />
          </p>
        )}
        <Gruppo titolo={t('In lista')} match={match} risposta="presente" numerati gestisci={gestisci} escludi={convoca} me={player} mioId={player._id} t={t} />
        <Gruppo titolo={t('Lista d’attesa')} match={match} risposta="riserva" numerati gestisci={gestisci} escludi={convoca} mioId={player._id} t={t} />
        <Gruppo titolo={t('Non ci sono')} match={match} risposta="assente" convoca={convoca} mioId={player._id} t={t} />
        {mancanti.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              {t('Non hanno ancora risposto ({n})', { n: mancanti.length })}
            </h3>
            <ul className="space-y-2 opacity-60">
              {mancanti.map((p) => (
                <li key={p._id}>
                  {convoca ? (
                    <SwipeRiga destra={{ azione: convocaGiocatore.bind(null, match._id, p._id), label: t('Convoca') }}>
                      <PlayerRow player={p} />
                    </SwipeRiga>
                  ) : (
                    <PlayerRow player={p} />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {match.convocazioni.length === 0 && mancanti.length === 0 && <p className="text-sm text-zinc-500">{t('Nessuna risposta.')}</p>}
      </Card>
    </div>
  )
}

function Gruppo({
  titolo,
  match,
  risposta,
  numerati,
  gestisci,
  convoca,
  escludi,
  me,
  mioId,
  t,
}: {
  t: T
  titolo: string
  match: Match
  risposta: Risposta
  numerati?: boolean
  /** L'organizzatore può spostare persone tra lista e lista d'attesa. */
  gestisci?: boolean
  /** L'organizzatore convoca con uno swipe a destra (chi non c'è). */
  convoca?: boolean
  /** L'organizzatore esclude con uno swipe a sinistra (chi è in lista o in attesa): passa tra i "non ci sono". */
  escludi?: boolean
  /** Per mostrare accanto ai nomi in lista chi ha pagato la quota (e l'icona per pagare). */
  me?: Membro
  /** Il mio nome va in cima e in grassetto (il numero resta la mia posizione in lista). */
  mioId?: string
}) {
  const items = mioInCima(
    ordinati(match, risposta).map((c, i) => ({ ...c, posizione: i + 1 })),
    mioId,
    (c) => c.giocatore?._id,
  )
  if (items.length === 0) return null
  // per lo scambio dalla lista d'attesa: chi è in lista
  const inLista = risposta === 'riserva' ? ordinati(match, 'presente').map((c) => ({ key: c._key, nome: displayName(c.giocatore) })) : []
  return (
    <div className="mb-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        {titolo} ({items.length})
      </h3>
      <ul className="space-y-2">
        {items.map((c) => {
          const riga = (
            <PlayerRow
              player={c.giocatore}
              mio={c.giocatore?._id === mioId}
              // pagamento a sinistra del voto: l'icona Satispay apre Satispay
              prima={me && <PagamentoInLista match={match} me={me} playerId={c.giocatore._id} />}
              // in lista ufficiale tutti uguali: chi è stato aggiunto dall'organizzatore non ha segni a parte
            />
          )
          // lista d'attesa (organizzatore): "Scambia" e "Aggiungi" su una riga sotto, così il nome resta leggibile
          const azioniAttesa = gestisci && risposta === 'riserva' && (
            <div className="mt-1.5 flex flex-wrap justify-end gap-2">
              {inLista.length > 0 && (
                <ScambiaAttesa nome={displayName(c.giocatore)} inLista={inLista} scambia={scambiaConAttesa.bind(null, match._id, c._key)} />
              )}
              <form action={aggiungiDaAttesa.bind(null, match._id, c._key)}>
                <SubmitButton className={`${buttonClass('secondary')} px-2 py-1 text-xs`} title={t('Mettilo in lista: i partecipanti salgono di uno')}>
                  ➕ {t('Aggiungi')}
                </SubmitButton>
              </form>
            </div>
          )
          return (
            <li key={c._key} className="flex items-start gap-2">
              {numerati && <span className="mt-2.5 w-5 text-right text-xs tabular-nums text-zinc-400">{c.posizione}</span>}
              <div className="min-w-0 flex-1">
                {convoca ? (
                  <SwipeRiga destra={{ azione: convocaGiocatore.bind(null, match._id, c.giocatore._id), label: t('Convoca') }}>{riga}</SwipeRiga>
                ) : escludi ? (
                  <SwipeRiga
                    sinistra={{
                      azione: togliDallaPartita.bind(null, match._id, c.giocatore._id),
                      label: t('Escludi'),
                      confirm: t('Escludere {nome} dalla partita? Passa tra i “non ci sono”.', { nome: displayName(c.giocatore) }),
                    }}
                  >
                    {riga}
                  </SwipeRiga>
                ) : (
                  riga
                )}
                {azioniAttesa}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Squadre({ match, mioId, gestisci, t }: { match: Match; mioId: string; gestisci: boolean; t: T }) {
  const teams: ['A' | 'B', Player[], string][] = [
    ['A', match.squadraA, 'border-t-blue-500'],
    ['B', match.squadraB, 'border-t-orange-500'],
  ]
  const mia = match.squadraA.some((p) => p._id === mioId) ? 'A' : match.squadraB.some((p) => p._id === mioId) ? 'B' : null
  // Nelle partite dei tornei le squadre hanno un nome.
  const nome = (l: 'A' | 'B') => (l === 'A' ? match.nomeA : match.nomeB) ?? nomeSquadra(l, t)
  const inSquadra = new Set([...match.squadraA, ...match.squadraB].map((p) => p._id))
  const senzaSquadra = presenti(match)
    .map((c) => c.giocatore)
    .filter((p) => p && !inSquadra.has(p._id))
  const elenco = (
    <div className="grid gap-4 sm:grid-cols-2">
      {teams.map(([lettera, players, color]) => {
        const totale = players.reduce((s, p) => s + forza(p), 0)
        return (
          <Card key={lettera} className={`border-t-4 ${color}`}>
            <h2 className="mb-3 flex items-center justify-between gap-2 font-semibold">
              <span>
                {nome(lettera)}
                {match.pettorine === lettera && <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-normal dark:bg-zinc-800">🦺 {t('pettorine')}</span>}
              </span>
              <span className="text-sm font-normal text-zinc-500">{t('forza')} {t.numero(totale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
            </h2>
            <ul className="space-y-2">
              {mioInCima(players, mioId, (p) => p._id).map((p) => (
                <li key={p._id}>
                  {gestisci ? (
                    // swipe a sinistra: torna tra quelli da allocare; a destra: passa nell'altra squadra
                    <SwipeRiga
                      sinistra={{ azione: togliDallaSquadra.bind(null, match._id, p._id), label: t('Togli') }}
                      destra={{ azione: cambiaSquadra.bind(null, match._id, p._id, lettera === 'A' ? 'B' : 'A'), label: t('Scambia') }}
                    >
                      <PlayerRow player={p} mio={p._id === mioId} prima={<Prestazione match={match} playerId={p._id} />} />
                    </SwipeRiga>
                  ) : (
                    <PlayerRow player={p} mio={p._id === mioId} prima={<Prestazione match={match} playerId={p._id} />} />
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )
      })}
    </div>
  )
  return (
    <div className="space-y-3">
      {mia && match.stato !== 'giocata' && (
        <p className={`rounded-xl p-3 text-center text-sm font-medium text-white ${mia === 'A' ? 'bg-blue-600' : 'bg-orange-500'}`}>
          {match.torneo ? t('La tua squadra: {squadra}', { squadra: nome(mia) }) : t('Sei nella {squadra}', { squadra: nome(mia) })}
          {match.pettorine === mia && ` · 🦺 ${t('porta la pettorina!')}`}
        </p>
      )}
      {match.squadraA.length > 0 && match.squadraB.length > 0 ? (
        <VistaSquadre
          campo={<CampoFormazioni seme={match._id} squadre={{ A: match.squadraA, B: match.squadraB }} nomi={{ A: nome('A'), B: nome('B') }} pettorine={match.pettorine} mioId={mioId} />}
          elenco={elenco}
        />
      ) : (
        elenco
      )}
      {gestisci && senzaSquadra.length > 0 && (
        <Card className="space-y-2 border-dashed">
          <h2 className="font-semibold">{t('Senza squadra')}</h2>
          <p className="text-xs text-zinc-500">{t('In lista ma non ancora in una squadra: scegli dove metterli, o fai swipe a sinistra per toglierli dalla partita.')}</p>
          <ul className="space-y-2">
            {senzaSquadra.map((p) => (
              <li key={p._id}>
                <SwipeRiga
                  sinistra={{
                    azione: togliDallaPartita.bind(null, match._id, p._id),
                    label: t('Elimina'),
                    confirm: t('Togliere {nome} dalla partita? Passa tra i “non ci sono”.', { nome: displayName(p) }),
                  }}
                >
                  <PlayerRow
                    player={p}
                    mio={p._id === mioId}
                    right={
                      <span className="flex shrink-0 gap-1">
                        {(['A', 'B'] as const).map((l) => (
                          <form key={l} action={cambiaSquadra.bind(null, match._id, p._id, l)}>
                            <SubmitButton
                              className={`rounded-lg px-2 py-1 text-xs font-semibold text-white ${l === 'A' ? 'bg-blue-600' : 'bg-orange-500'}`}
                            >
                              → {match.torneo ? (l === 'A' ? match.nomeA : match.nomeB) : numeroSquadra(l)}
                            </SubmitButton>
                          </form>
                        ))}
                      </span>
                    }
                  />
                </SwipeRiga>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

async function whatsappUrl(match: Match, legaNome: string, t: T) {
  const breve = { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' } as const
  const testo = [
    `${isAllenamento(match) ? `🏃 *${t('Allenamento')}* · ` : '⚽ '}*${t('Convocazioni aperte!')}* · ${legaNome}`,
    `📅 ${t.data(match.data, breve)}`,
    `📍 ${match.luogo} · ${linkMappa(match.luogo, match.campo)}`,
    `👥 ${t('{n} posti', { n: match.postiDisponibili })}${match.quota != null ? ` · ${match.quota} €` : ''}`,
    `⏳ ${t('Rispondi entro {data}', { data: t.data(match.chiusuraConvocazioni, breve) })}`,
    '',
    `👉 ${await baseUrl()}/partite/${match._id}`,
  ].join('\n')
  return `https://wa.me/?text=${encodeURIComponent(testo)}`
}

function AdminPanel({ match, whatsappUrl, t }: { match: Match; whatsappUrl: string; t: T }) {
  const count = presenti(match).length
  const fin = finestra(match)
  const scaduta = fin === 'scaduta'
  const statoForm = (stato: Match['stato'], label: string, variant: 'primary' | 'secondary' | 'danger', confirm?: string) => (
    <form action={cambiaStato.bind(null, match._id, stato)}>
      <SubmitButton className={buttonClass(variant)} confirm={confirm}>
        {label}
      </SubmitButton>
    </form>
  )

  return (
    <Card className="space-y-4 border-dashed">
      <h2 className="font-semibold">{t('Gestione organizzatore')}</h2>

      {(fin === 'non_ancora' || fin === 'aperta') && (
        <div className="space-y-2">
          <ApriConvocazioni
            action={apriConvocazioni.bind(null, match._id)}
            label={fin === 'non_ancora' ? `📣 ${t('Apri convocazioni')}` : `🔔 ${t('Avvisa di nuovo')}`}
            conferma={fin === 'non_ancora' ? t('Aprire adesso le convocazioni e avvisare tutti?') : t('Mandare di nuovo la notifica a chi non ha ancora risposto?')}
            whatsappUrl={whatsappUrl}
          />
          {match.notificaInviataIl && (
            <p className="text-xs text-zinc-500">
              {t('Giocatori avvisati {data}', { data: t.data(match.notificaInviataIl, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
            </p>
          )}
        </div>
      )}

      {match.stato === 'aperta' && (
        <div className="space-y-2">
          <p className="text-xs text-zinc-500">⚖️ {t('Le formazioni si fanno dopo aver chiuso le convocazioni.')}</p>
          {scaduta && <p className="text-sm text-amber-700 dark:text-amber-400">{t('Il tempo per convocarsi è finito: chiudi le convocazioni per fare le squadre, oppure allunga la finestra.')}</p>}
          {new Date(match.chiusuraConvocazioni) < new Date(match.data) && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-zinc-500">⏱ {t('Allunga la finestra:')}</span>
              {(
                [
                  [60, t('+1 ora')],
                  [1440, t('+1 giorno')],
                ] as const
              ).map(([minuti, label]) => (
                <form key={minuti} action={allungaFinestra.bind(null, match._id, minuti)}>
                  <SubmitButton className={`${buttonClass('secondary')} px-3 py-1`}>{label}</SubmitButton>
                </form>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {statoForm('chiusa', `🔒 ${t('Chiudi convocazioni')}`, scaduta ? 'primary' : 'secondary', scaduta ? undefined : t('Chiudere le convocazioni prima della scadenza?'))}
            <ButtonLink href={`/partite/${match._id}/modifica`} variant="secondary">
              {t('Modifica')}
            </ButtonLink>
          </div>
        </div>
      )}

      {/* Nei tornei le squadre sono fisse: niente formazioni né convocazioni da riaprire */}
      {match.stato === 'chiusa' && !match.torneo && (
        <>
          <div className="flex flex-wrap gap-2">
            {count >= 2 && !isAllenamento(match) && new Date() < risultatoDa(match) && (
              <ButtonLink href={`/partite/${match._id}/formazioni`} variant={match.squadraA.length ? 'secondary' : 'primary'}>
                ⚖️ {match.squadraA.length ? t('Modifica formazioni') : t('Fai le formazioni')}
              </ButtonLink>
            )}
            {statoForm('aperta', t('Riapri convocazioni'), 'secondary')}
          </div>
        </>
      )}


      <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        {match.stato === 'annullata'
          ? statoForm('aperta', isAllenamento(match) ? t('Ripristina allenamento') : t('Ripristina partita'), 'secondary')
          : match.stato !== 'giocata' &&
            (isAllenamento(match)
              ? statoForm('annullata', t('Annulla allenamento'), 'danger', t('Annullare l’allenamento?'))
              : statoForm('annullata', t('Annulla partita'), 'danger', t('Annullare la partita?')))}
      </div>
    </Card>
  )
}

// Km percorsi: i miei (da aggiungere a partita finita) e la classifica della partita.
async function KmCard({ match, me, rosa }: { match: Match; me: Membro; rosa: Player[] }) {
  const { inizio, fine } = orarioPartita(match)
  const inLista = presenti(match).some((c) => c.giocatore._id === me._id)
  const mostroMiei = match.stato !== 'annullata' && inLista && !me.ospite && new Date() >= fine
  // l'organizzatore può correggere i km di chi era in lista, a partita finita
  const correggo = !!me.isAdmin && match.stato !== 'annullata' && new Date() >= fine && presenti(match).length > 0
  if (!mostroMiei && !correggo && match.distanze.length === 0) return null
  const [utente, t] = await Promise.all([mostroMiei ? getUtente() : null, getT()])
  const collegato = !!(utente && stravaConfigurato() && (await getCollegamento(utente.id)))
  const nomi = new Map([...rosa, ...presenti(match).map((c) => c.giocatore)].map((p) => [p._id, displayName(p)]))
  const classifica = [...match.distanze].sort((a, b) => b.km - a.km)

  return (
    <Card className="space-y-4 empty:hidden">
      {mostroMiei && (
        <KmPartita
          matchId={match._id}
          miei={match.distanze.find((d) => d.giocatoreId === me._id)}
          inizio={inizio.getTime()}
          fine={fine.getTime()}
          stravaAttivo={stravaConfigurato()}
          stravaCollegato={collegato}
        />
      )}
      {classifica.length > 0 && (
        <div className={mostroMiei ? 'border-t border-zinc-200 pt-3 dark:border-zinc-800' : ''}>
          <h2 className="mb-2 font-semibold">🏃 {t('Km percorsi')}</h2>
          <ol className="space-y-1 text-sm">
            {classifica.map((d, i) => (
              <li key={d.giocatoreId} className={`flex justify-between ${d.giocatoreId === me._id ? 'font-bold' : ''}`}>
                <span>
                  <span className="mr-2 tabular-nums text-zinc-400">{i + 1}</span>
                  {nomi.get(d.giocatoreId) ?? t('Giocatore')}
                </span>
                <span className="tabular-nums">
                  {d.fonte === 'manuale' && <span className="mr-1 text-xs font-normal text-zinc-500">✍️ {t('a mano')}</span>}
                  {t.numero(d.km, { maximumFractionDigits: 2 })} km
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {correggo && (
        <details className="group border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <summary className="cursor-pointer list-none text-sm font-semibold text-green-700 dark:text-green-400 [&::-webkit-details-marker]:hidden">
            ✏️ {t('Correggi i km di un giocatore')}
          </summary>
          <ActionForm action={correggiKm.bind(null, match._id)} className="mt-3 space-y-2">
            <div className="flex gap-2">
              <select name="giocatore" required defaultValue="" className={`${inputClass} min-w-0 flex-1`}>
                <option value="" disabled>
                  {t('Giocatore')}
                </option>
                {presenti(match).map((c) => {
                  const km = match.distanze.find((d) => d.giocatoreId === c.giocatore._id)?.km
                  return (
                    <option key={c.giocatore._id} value={c.giocatore._id}>
                      {displayName(c.giocatore)}
                      {km != null ? ` · ${t.numero(km, { maximumFractionDigits: 2 })} km` : ''}
                    </option>
                  )
                })}
              </select>
              <input name="km" inputMode="decimal" autoComplete="off" placeholder="km" className={`${inputClass} w-20`} />
              <SubmitButton className={buttonClass('primary')} pendingText="…">
                {t('Salva')}
              </SubmitButton>
            </div>
            <p className="text-xs text-zinc-500">{t('Per chi non riesce a prenderli dall’orologio. Tutti li vedono come “a mano”. Lascia vuoto per togliere i km.')}</p>
          </ActionForm>
        </details>
      )}
    </Card>
  )
}

// Club: la formazione titolare con il modulo, sul campo, e la panchina. L'allenatore la fa o la cambia da qui.
async function FormazioneClub({ match, me }: { match: Match; me: Membro }) {
  if (!match.club || match.tipo === 'allenamento' || match.torneo || match.stato === 'annullata') return null
  const inLista = presenti(match).map((c) => c.giocatore)
  const salvata = match.formazione
  if (!salvata && !(me.isAdmin && inLista.length)) return null
  const t = await getT()
  const perId = new Map(inLista.map((p) => [p._id, p]))
  const pedina = (id: string): Pedina | null => {
    const p = perId.get(id)
    return p ? { id: p._id, nome: p.cognome ? `${p.nome} ${p.cognome[0]}.` : displayName(p), numero: p.numero, foto: avatarUrl(p.foto, 96) } : null
  }
  const campo = salvata ? postiModulo(salvata.modulo).map((ps) => {
    const id = salvata.posti.find((x) => x.posto === ps.indice)?.id
    return id ? pedina(id) : null
  }) : []
  const inCampo = new Set(campo.filter(Boolean).map((g) => g!.id))
  const panchina = inLista.filter((p) => !inCampo.has(p._id))
  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">🧢 {t('Formazione')}</h2>
        {me.isAdmin && inLista.length > 0 && (
          <ButtonLink href={`/partite/${match._id}/formazione`} variant={salvata ? 'secondary' : 'primary'}>
            {salvata ? t('Modifica formazione') : t('Fai la formazione')}
          </ButtonLink>
        )}
      </div>
      {salvata ? (
        <>
          <CampoTitolari modulo={salvata.modulo} giocatori={campo} mioId={me._id} />
          {panchina.length > 0 && (
            <p className="text-sm">
              <span className="font-semibold">🪑 {t('Panchina')}:</span> {panchina.map((p) => `${p.numero != null ? `${p.numero} ` : ''}${displayName(p)}`).join(' · ')}
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-zinc-500">{t('Scegli il modulo e chi va in campo: l’app propone i titolari da ruoli e caratteristiche.')}</p>
      )}
    </Card>
  )
}

// Leghe "Squadra": pagelle dell'allenatore a fine partita. Il voto lo vedono tutti; la nota solo il giocatore
// interessato e gli organizzatori. L'allenatore le scrive (e le corregge) da qui.
async function PagelleCard({ match, me }: { match: Match; me: Membro }) {
  if (!match.pagelleAttive || match.tipo === 'allenamento' || match.torneo || match.stato === 'annullata') return null
  if (new Date() < orarioPartita(match).fine) return null
  const t = await getT()
  const inLista = presenti(match)
  const pagella = new Map(match.pagelle.map((p) => [p.giocatoreId, p]))
  if (me.isAdmin) {
    if (!inLista.length) return null
    const voti = Array.from({ length: 19 }, (_, i) => 10 - i * 0.5)
    return (
      <Card className="space-y-3">
        <h2 className="font-semibold">📝 {t('Pagelle')}</h2>
        <p className="text-xs text-zinc-500">{t('Il voto lo vedono tutti, la nota solo il giocatore e gli organizzatori. Lascia il voto vuoto per non dare la pagella.')}</p>
        <ActionForm action={salvaPagelle.bind(null, match._id)} className="space-y-3">
          {inLista.map((c) => {
            const p = pagella.get(c.giocatore._id)
            return (
              // computer: nome | voto | nota sulla stessa riga; telefono: nome e voto, la nota sotto
              <div
                key={c.giocatore._id}
                className="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-x-2 gap-y-1.5 border-b border-zinc-100 pb-3 last:border-0 dark:border-zinc-800 lg:grid-cols-[12rem_6rem_minmax(0,1fr)] lg:pb-2"
              >
                <span className="min-w-0 truncate text-sm font-medium">
                  {c.giocatore.numero != null && <span className="mr-1 text-zinc-400">{c.giocatore.numero}</span>}
                  {displayName(c.giocatore)}
                </span>
                <select name={`voto-${c.giocatore._id}`} defaultValue={p?.voto ?? ''} aria-label={t('Voto di {nome}', { nome: displayName(c.giocatore) })} className={`${inputClass} w-24`}>
                  <option value="">—</option>
                  {voti.map((v) => (
                    <option key={v} value={v}>
                      {t.numero(v)}
                    </option>
                  ))}
                </select>
                <input
                  name={`nota-${c.giocatore._id}`}
                  maxLength={280}
                  defaultValue={p?.nota}
                  placeholder={t('Nota per il giocatore (facoltativa)')}
                  className={`${inputClass} col-span-2 lg:col-span-1`}
                />
              </div>
            )
          })}
          <SubmitButton className={buttonClass('primary')} pendingText={t('Salvo…')}>
            {t('Salva pagelle')}
          </SubmitButton>
        </ActionForm>
      </Card>
    )
  }
  if (!match.pagelle.length) return null
  const mia = pagella.get(me._id)
  const nomi = new Map(inLista.map((c) => [c.giocatore._id, displayName(c.giocatore)]))
  const elenco = [...match.pagelle].sort((a, b) => b.voto - a.voto)
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">📝 {t('Pagelle')}</h2>
      {mia && (
        <div className="rounded-lg bg-green-50 p-3 text-sm dark:bg-green-950">
          <p className="font-semibold">
            {t('Il tuo voto')}: <span className={`ml-1 rounded-md px-1.5 py-0.5 tabular-nums ${coloreVoto(mia.voto)}`}>{t.numero(mia.voto)}</span>
          </p>
          {mia.nota && <p className="mt-1 whitespace-pre-line text-zinc-700 dark:text-zinc-300">“{mia.nota}”</p>}
        </div>
      )}
      <ol className="space-y-1 text-sm">
        {elenco.map((p) => (
          <li key={p.giocatoreId} className={`flex justify-between ${p.giocatoreId === me._id ? 'font-bold' : ''}`}>
            <span>{nomi.get(p.giocatoreId) ?? t('Giocatore')}</span>
            <span className={`rounded-md px-1.5 tabular-nums ${coloreVoto(p.voto)}`}>{t.numero(p.voto)}</span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

// Gol, MVP e km del giocatore in questa partita (i km accanto al voto).
async function Prestazione({ match, playerId }: { match: Match; playerId: string }) {
  const gol = match.marcatori.find((m) => m.giocatoreId === playerId)?.gol ?? 0
  const km = match.distanze.find((d) => d.giocatoreId === playerId)?.km
  if (!gol && match.mvpId !== playerId && km == null) return null
  const t = await getT()
  return (
    // gol e MVP, poi i km subito accanto al voto
    <span className="flex shrink-0 items-center gap-1.5 text-sm">
      {gol > 0 && <span title={t('{n} gol', { n: gol })}>⚽{gol > 1 && <sub>{gol}</sub>}</span>}
      {match.mvpId === playerId && <span title="MVP">🫑</span>}
      {km != null && (
        <span title={t('Km percorsi')} className="whitespace-nowrap text-xs font-semibold text-zinc-600 dark:text-zinc-300">
          {t.numero(km, { maximumFractionDigits: 1 })} km
        </span>
      )}
    </span>
  )
}

// Pulsante per risultato, marcatori e MVP: attivo 1 minuto dopo la fine della partita.
function RisultatoAzione({ match, t }: { match: Match; t: T }) {
  if (match.stato === 'annullata' || !match.squadraA.length || !match.squadraB.length) return null
  const da = risultatoDa(match)
  if (new Date() < da) {
    if (match.stato !== 'chiusa') return null
    return (
      <p className="text-sm text-zinc-500">
        📝 {t('Risultato inseribile tra')} <Countdown target={da.toISOString()} />
      </p>
    )
  }
  return (
    <ButtonLink href={`/partite/${match._id}/risultato`} variant={match.stato === 'giocata' ? 'secondary' : 'primary'}>
      {match.stato === 'giocata' ? `✏️ ${t('Modifica risultato')}` : `📝 ${t('Inserisci risultato, marcatori e MVP')}`}
    </ButtonLink>
  )
}

function TestoFormato({ f, t }: { f: NonNullable<ReturnType<typeof formatoInCorso>>; t: T }) {
  if (f.iscritti < 2) return <>{t('in base alle convocazioni')}</>
  return (
    <>
      {t('se si chiudesse ora: {n} contro {n}', { n: f.perSquadra })}
      {f.inAttesa > 0 && ` (${t('{n} in lista d’attesa', { n: f.inAttesa })})`}
    </>
  )
}
