import { displayName, mioInCima, overall, requirePlayer, type Player } from '@/lib/player'
import { getPlayers, getUpcomingMatches } from '@/lib/matches'
import { getT } from '@/lib/lingua'
import { ButtonLink, Card, PageTitle, PlayerRow, buttonClass } from '@/components/ui'
import { COLONNE_ORDINE, righeRosa, type Ordine } from '@/lib/rosa-tabella'
import { RosaTabella } from './rosa-tabella'
import { SwipeRiga } from '@/components/swipe-riga'
import { convocaGiocatore, rimuoviDallaLega } from '@/app/actions'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { statoCertificato, ultimiCertificati } from '@/lib/certificati'
import { formaDellaLega, ioPro, legaPro } from '@/lib/pro'
import { daSaldareNelGruppo } from '@/lib/pagamenti-famiglia'

export default function GiocatoriPage({ searchParams }: PageProps<'/giocatori'>) {
  return (
    <>
      <Rosa searchParams={searchParams} />
    </>
  )
}

async function Rosa({ searchParams }: { searchParams: PageProps<'/giocatori'>['searchParams'] }) {
  const [me, { ordina }] = await Promise.all([requirePlayer(), searchParams])
  // computer: la rosa in tabella, ordinata dalla colonna scelta (di base il voto)
  const club = !!me.lega.club && me.lega.tipo === 'squadra'
  const ordine = (COLONNE_ORDINE as readonly string[]).includes(String(ordina)) ? (ordina as Ordine) : 'voto'
  const righeTabella = await righeRosa(me.lega._id, club, ordine, me.lega.stagioni)
  const [players, prossime, pro, mioPro] = await Promise.all([
    getPlayers(me.lega._id),
    me.isAdmin ? getUpcomingMatches(me.lega._id) : [],
    legaPro(me.lega._id),
    me.isAdmin ? ioPro(me.lega._id) : false,
  ])
  const t = await getT()
  // gruppo di un centro sportivo, genitore (o tesserato adulto): i pagamenti dei miei, con quante voci da saldare
  const daSaldare = !me.isAdmin && me.lega.centro ? await daSaldareNelGruppo(me).catch(() => null) : null
  // gruppo di un centro sportivo: per l'allenatore, quali certificati medici non sono validi (solo la validità, non il file)
  const certificati =
    me.isAdmin && me.lega.centro ? await ultimiCertificati(players.filter((p) => p.attivo !== false && p.tesserato).map((p) => p.tesserato!)).catch(() => null) : null
  const certificatiDaSistemare = certificati
    ? players
        .filter((p) => p.attivo !== false && p.tesserato)
        .map((p) => ({ p, c: certificati.get(p.tesserato!) }))
        .map((x) => ({ ...x, stato: statoCertificato(x.c) }))
        .filter((x) => x.stato !== 'valido')
    : []
  // Pro: forma di ognuno (freccia accanto al voto, la vedono tutti) e, per gli organizzatori con il loro Pro, le proposte di nuovi voti
  const analisi = pro ? await formaDellaLega(me.lega._id) : null
  // la prossima partita (non di un torneo) in cui l'organizzatore può convocare chi non si è ancora convocato
  const prossima = prossime.find((m) => !m.torneo)
  const giaInLista = new Set(prossima?.convocazioni.filter((c) => c.risposta !== 'assente').map((c) => c.giocatore?._id))
  const attivi = players.filter((p) => p.attivo !== false).sort((a, b) => overall(b) - overall(a))
  // chi è stato tolto dalla lega non compare più nemmeno tra i non attivi
  const inattivi = players.filter((p) => p.attivo === false && !p.rimosso)
  // Organizzatore: swipe a sinistra toglie il giocatore dalla lega (non sé stesso),
  // swipe a destra lo convoca alla prossima partita (se non è già in lista).
  const riga = (p: Player, contenuto: ReactNode) => {
    if (!me.isAdmin) return contenuto
    const elimina = p._id !== me._id && {
      azione: rimuoviDallaLega.bind(null, p._id),
      label: t('Elimina'),
      confirm: t('Togliere {nome} dalla rosa e dalla lega? Esce anche dalle partite non ancora giocate.', { nome: displayName(p) }),
    }
    const convoca = prossima &&
      p.attivo !== false &&
      !giaInLista.has(p._id) && {
        azione: convocaGiocatore.bind(null, prossima._id, p._id),
        label: (
          <span className="text-center leading-tight">
            {t('Convoca')}
            <span className="block text-[11px] font-normal capitalize">{t.data(prossima.data, { weekday: 'short', day: 'numeric' })}</span>
          </span>
        ),
      }
    if (!elimina && !convoca) return contenuto
    return (
      <SwipeRiga sinistra={elimina || undefined} destra={convoca || undefined}>
        {contenuto}
      </SwipeRiga>
    )
  }

  return (
    <>
      <PageTitle
        action={
          daSaldare != null ? (
            <ButtonLink href="/giocatori/pagamenti" variant="secondary">
              💶 {t('Pagamenti')}
              {daSaldare > 0 && <span className="ml-1.5 rounded-full bg-red-600 px-1.5 text-xs font-bold leading-5 text-white">{daSaldare}</span>}
            </ButtonLink>
          ) : (
            me.isAdmin && (
              <span className="flex gap-2">
                <a href="/api/rosa" download className={`${buttonClass('secondary')} hidden lg:inline-flex`} title={t('Scarica la rosa per Excel')}>
                  ⬇️ {t('Esporta')}
                </a>
                <ButtonLink href="/giocatori/importa" variant="secondary" title={t('Importa giocatori da Excel o CSV')}>
                  📥 {t('Importa')}
                </ButtonLink>
                {/* gruppo di un centro sportivo: i giocatori arrivano dai tesserati del centro */}
                {me.lega.centro ? (
                  <>
                    <ButtonLink href="/giocatori/pagamenti" variant="secondary">
                      💶 {t('Pagamenti')}
                    </ButtonLink>
                    <ButtonLink href="/giocatori/tesserati">🎽 {t('Dai tesserati')}</ButtonLink>
                  </>
                ) : (
                  <ButtonLink href="/giocatori/nuovo">+ {t('Giocatore')}</ButtonLink>
                )}
              </span>
            )
          )
        }
      >
        {t('Rosa')} <span className="text-base font-normal text-zinc-500">({attivi.length})</span>
      </PageTitle>
      {mioPro && analisi && analisi.proposte.length > 0 && (
        <Link
          href="/giocatori/proposte"
          className="mb-4 flex items-center justify-between gap-2 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-900 hover:bg-green-100 dark:bg-green-950 dark:text-green-200 dark:hover:bg-green-900"
        >
          <span>📈 {t.n(analisi.proposte.length, '{n} proposta di aggiornamento dei voti', '{n} proposte di aggiornamento dei voti')}</span>
          <span aria-hidden>›</span>
        </Link>
      )}
      {certificati && (
        <details className="mb-4 rounded-xl border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          <summary className={`cursor-pointer font-semibold ${certificatiDaSistemare.length ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
            🩺{' '}
            {certificatiDaSistemare.length
              ? t.n(certificatiDaSistemare.length, '{n} certificato medico da sistemare', '{n} certificati medici da sistemare')
              : t('Certificati medici tutti validi')}
          </summary>
          <ul className="mt-2 space-y-1">
            {certificatiDaSistemare.map(({ p, c, stato }) => (
              <li key={p._id} className="flex justify-between gap-2">
                <span>{displayName(p)}</span>
                <span className={stato === 'in_scadenza' ? 'text-amber-700 dark:text-amber-400' : 'text-red-700 dark:text-red-400'}>
                  {stato === 'mancante'
                    ? t('manca')
                    : stato === 'scaduto'
                      ? t('scaduto il {data}', { data: c!.scadenza.split('-').reverse().join('/') })
                      : t('scade il {data}', { data: c!.scadenza.split('-').reverse().join('/') })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {me.isAdmin && !mioPro && (
        <p className="mb-4 rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-300">
          <span className="mr-1 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-zinc-900">PRO</span>
          {t('Forma dei giocatori (↑↓ accanto al voto), formazioni che ne tengono conto e proposte automatiche per aggiornare i voti ogni 5 partite.')}{' '}
          <Link href="/pro" className="font-semibold text-green-700 hover:underline dark:text-green-400">
            {t('Scopri il Pro ›')}
          </Link>
        </p>
      )}
      {/* computer: tabella; telefono: l'elenco con gli swipe */}
      <div className="mb-4 hidden lg:block">
        <RosaTabella righe={righeTabella} ordine={ordine} club={club} mioId={me._id} t={t} />
      </div>
      <Card className="lg:hidden">
        <ul className="space-y-3">
          {mioInCima(attivi, me._id, (p) => p._id).map((p) => (
            <li key={p._id}>
              {riga(
                p,
                <PlayerRow
                  player={p}
                  mio={p._id === me._id}
                  forma={analisi?.forma.get(p._id)}
                  mostraAccesso
                  // ruolo a sinistra del voto, così i voti restano allineati a destra
                  organizzatore={!!p.isAdmin}
                  prima={!p.isAdmin && p.puoInserireRisultati && <span title={t('Può inserire i risultati')}>📝</span>}
                />,
              )}
            </li>
          ))}
        </ul>
      </Card>
      {inattivi.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-semibold text-zinc-500">{t('Non attivi')}</h2>
          <Card className="opacity-70">
            <ul className="space-y-3">
              {inattivi.map((p) => (
                <li key={p._id}>{riga(p, <PlayerRow player={p} mostraAccesso />)}</li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  )
}
