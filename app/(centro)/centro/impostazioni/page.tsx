import { bloccaDaGoogleCalendar, scollegaGoogleCalendar, sincronizzaGoogleCalendar } from '@/app/centro-actions'
import { CollegaGoogleCalendar } from '@/components/collega-google-calendar'
import { googleCalendarAttivo } from '@/lib/google-calendar'
import { aggiungiChiusura, aggiungiFestivita, aggiungiGestore, salvaAnnullamento, salvaOreIntere, salvaPagamentoCentro, salvaCentro, salvaModoApp, scollegaTelegram, togliChiusura } from '@/app/centro-actions'
import { NotificheToggle } from '@/components/notifiche-toggle'
import { codiceCollegamento, telegramAttivo, usernameBot } from '@/lib/telegram'
import { EditorCampi, EditorOrari } from '@/components/editor-centro'
import { settimanaCompleta } from '@/lib/orari-centro'
import { METODI, MODI_APP, NOME_METODO, ORE_ANNULLAMENTO, campiAttivi, metodoAbituale, oggiRoma, requireCentro } from '@/lib/centro'
import { ricercaCampiAttiva } from '@/lib/google-maps'
import { ActionForm } from '@/components/action-form'
import { CampoInput } from '@/components/campo-input'
import { PillSalva } from '@/components/pill-salva'
import { SubmitButton } from '@/components/submit-button'
import { Field, inputClass } from '@/components/ui'

// Impostazioni del centro: nome, indirizzo, orari; i campi con tipo e prezzo orario; chi lo gestisce.
export default function ImpostazioniCentroPage({ searchParams }: PageProps<'/centro/impostazioni'>) {
  return (
    <>
      <Impostazioni searchParams={searchParams} />
    </>
  )
}

const riquadro = 'space-y-4 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900'

async function Impostazioni({ searchParams }: { searchParams: PageProps<'/centro/impostazioni'>['searchParams'] }) {
  const centro = await requireCentro()
  const esitoGoogle = (await searchParams).google
  const campi = campiAttivi(centro)
  const bot = telegramAttivo() ? await usernameBot().catch(() => null) : null
  const anno = Number(oggiRoma().slice(0, 4))
  // le chiusure di oggi e future (le passate non servono più)
  const prossime = centro.chiusure.filter((c) => c.al >= oggiRoma())
  const data = (d: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`))
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-xl font-extrabold">Impostazioni</h1>

      <ActionForm action={salvaCentro} className={riquadro}>
        <h2 className="font-bold">🏟️ Il centro</h2>
        <Field label="Nome">
          <input name="nome" required maxLength={60} defaultValue={centro.nome} className={inputClass} />
        </Field>
        <Field label="Indirizzo (dalla mappa)" group>
          <CampoInput defaultLuogo={centro.indirizzo} defaultCampo={centro.posto} ricerca={ricercaCampiAttiva()} placeholder="Cerca il centro sulla mappa…" maxLength={120} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Ragione sociale">
            <input name="ragioneSociale" maxLength={100} defaultValue={centro.ragioneSociale} className={inputClass} />
          </Field>
          <Field label="Partita IVA">
            <input name="piva" maxLength={20} defaultValue={centro.piva} className={inputClass} />
          </Field>
          <Field label="Telefono">
            <input name="telefono" type="tel" maxLength={30} defaultValue={centro.telefono} className={inputClass} />
          </Field>
        </div>
        <p className="text-xs text-stone-500">Cambiando il posto sulla mappa, il centro torna in verifica.</p>
        <PillSalva label="Salva il centro" />
      </ActionForm>

      <section className={riquadro}>
        <h2 className="font-bold">⚽ Campi e prezzi</h2>
        <EditorCampi iniziali={campi.map((c) => ({ key: c._key, nome: c.nome, tipo: c.tipo, coperto: c.coperto, prezzoOra: c.prezzoOra }))} />
      </section>

      <section className={riquadro}>
        <h2 className="font-bold">🕘 Orari di apertura</h2>
        <p className="text-sm text-stone-500">Inizio e fine attività di ogni giorno, e i giorni di chiusura. Il planning e gli orari prenotabili dall’app seguono questi orari.</p>
        <EditorOrari iniziali={settimanaCompleta(centro)} />
      </section>

      <section className={riquadro}>
        <h2 className="font-bold">🎄 Festività e chiusure</h2>
        <p className="text-sm text-stone-500">In questi giorni il centro è chiuso: niente prenotazioni (neanche dall’app) e il planning lo segnala.</p>
        <div className="flex flex-wrap gap-2">
          {[anno, anno + 1].map((a) => (
            <form key={a} action={aggiungiFestivita.bind(null, a)}>
              <SubmitButton className="rounded-full border border-stone-300 px-3 py-1.5 text-sm font-semibold hover:bg-stone-100 dark:border-zinc-700 dark:hover:bg-zinc-800">+ Festività italiane {a}</SubmitButton>
            </form>
          ))}
        </div>
        <ActionForm action={aggiungiChiusura} className="grid items-end gap-2 sm:grid-cols-[1fr_9.5rem_9.5rem_auto]">
          <Field label="Motivo">
            <input name="nome" maxLength={60} placeholder="Es. Ferie estive, Torneo…" className={inputClass} />
          </Field>
          <Field label="Dal">
            <input name="dal" type="date" required className={inputClass} />
          </Field>
          <Field label="Al (facoltativo)">
            <input name="al" type="date" className={inputClass} />
          </Field>
          <SubmitButton className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white dark:bg-white dark:text-zinc-900">Aggiungi</SubmitButton>
        </ActionForm>
        {prossime.length === 0 ? (
          <p className="text-sm text-stone-500">Nessuna chiusura in programma.</p>
        ) : (
          <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 dark:divide-zinc-800 dark:border-zinc-800">
            {prossime.map((c) => (
              <li key={c._key} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{c.nome}</span>
                  <span className="text-stone-500"> · {c.dal === c.al ? data(c.dal) : `${data(c.dal)} – ${data(c.al)}`}</span>
                </span>
                <form action={togliChiusura.bind(null, c._key)}>
                  <SubmitButton className="rounded px-2 text-stone-400 hover:text-red-600" aria-label={`Togli ${c.nome}`}>
                    ✕
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={riquadro}>
        <h2 className="font-bold">🔔 Notifiche</h2>
        <p className="text-sm text-stone-500">Per sapere subito di nuove richieste e prenotazioni dall’app, spostamenti e annullamenti.</p>
        <div className="rounded-xl bg-stone-50 p-3 dark:bg-zinc-950">
          <p className="mb-2 text-sm font-semibold">Su questo dispositivo (computer o telefono)</p>
          <NotificheToggle variant="impostazione" />
        </div>
        {bot && (
          <div className="space-y-2 rounded-xl bg-sky-50 p-3 dark:bg-sky-950/40">
            <p className="text-sm font-semibold">📨 Su Telegram</p>
            <p className="text-xs text-stone-600 dark:text-zinc-300">Ricevi gli avvisi come messaggi su Telegram, anche in un gruppo con i collaboratori (aggiungi il bot al gruppo e usa lo stesso link).</p>
            {(centro.telegram ?? []).length > 0 && (
              <ul className="space-y-1 text-sm">
                {(centro.telegram ?? []).map((c) => (
                  <li key={c.chatId} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 dark:bg-zinc-900">
                    <span>✅ {c.nome}</span>
                    <form action={scollegaTelegram.bind(null, c.chatId)}>
                      <SubmitButton className="text-xs text-red-600 hover:underline">Scollega</SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <a
              href={`https://t.me/${bot}?start=${codiceCollegamento(centro._id)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded-xl bg-sky-500 px-4 py-2 text-sm font-bold text-white hover:bg-sky-600"
            >
              {(centro.telegram ?? []).length ? '+ Collega un’altra chat' : 'Collega Telegram'}
            </a>
            <p className="text-xs text-stone-500">Si apre Telegram: premi “Avvia” (Start) e la chat è collegata.</p>
          </div>
        )}
      </section>

      {googleCalendarAttivo() && (
        <section className={riquadro}>
          <h2 className="font-bold">📅 Google Calendar</h2>
          {esitoGoogle === 'ok' && <p className="rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800 dark:bg-green-950 dark:text-green-200">✅ Google Calendar collegato: le prenotazioni stanno arrivando nel calendario.</p>}
          {esitoGoogle === 'no' && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">Collegamento non riuscito: riprova e lascia il permesso sul calendario.</p>}
          {centro.googleCalendar ? (
            <>
              <p className="text-sm">
                ✅ Collegato{centro.googleCalendar.email ? <> a <b>{centro.googleCalendar.email}</b></> : null}: ogni prenotazione (anche cambiata o annullata) compare subito nel calendario principale, con
                ⚽ prenotate da voi, 📱 dall’app, ⏳ da confermare.
              </p>
              {centro.googleCalendar.errore && (
                <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                  <p className="font-semibold">⚠️ Google ha tolto il permesso (password cambiata o accesso revocato): ricollega il calendario.</p>
                  <CollegaGoogleCalendar etichetta="Ricollega Google Calendar" />
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  [true, 'Gli impegni bloccano l’app', 'es. “Manutenzione Campo 2” in Google: quegli orari non si prenotano dall’app (un campo se il titolo ne contiene il nome, altrimenti tutti)'],
                  [false, 'Solo prenotazioni verso Google', 'gli impegni del calendario non toccano le prenotazioni dall’app'],
                ] as const).map(([si, titolo, testo]) => (
                  <form key={String(si)} action={bloccaDaGoogleCalendar.bind(null, si)}>
                    <SubmitButton
                      className={`h-full w-full rounded-xl border-2 p-3 text-left text-sm ${(centro.googleCalendar!.blocca !== false) === si ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40' : 'border-stone-200 hover:border-stone-400 dark:border-zinc-700'}`}
                    >
                      <span className="block font-bold">
                        {(centro.googleCalendar!.blocca !== false) === si ? '● ' : ''}
                        {titolo}
                      </span>
                      <span className="block text-xs text-stone-500">{testo}</span>
                    </SubmitButton>
                  </form>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <ActionForm action={sincronizzaGoogleCalendar}>
                  <SubmitButton className="rounded-xl border border-stone-300 px-3 py-1.5 text-sm font-semibold dark:border-zinc-700" pendingText="Aggiorno…">🔄 Aggiorna adesso</SubmitButton>
                </ActionForm>
                <form action={scollegaGoogleCalendar}>
                  <SubmitButton className="text-sm text-red-600 hover:underline" confirm="Scollegare Google Calendar? Gli eventi futuri messi da The Cap spariscono dal calendario.">
                    Scollega
                  </SubmitButton>
                </form>
              </div>
              <p className="text-xs text-stone-500">Gli impegni di Google vengono riletti ogni pochi minuti (o con “Aggiorna adesso”); nel planning si vedono a righe con 📅 e si tolgono da Google.</p>
            </>
          ) : (
            <>
              <p className="text-sm text-stone-500">
                Le prenotazioni compaiono da sole nel vostro Google Calendar (e quindi anche sul telefono di chi lo condivide). E se volete, gli impegni che segnate su Google bloccano quegli orari per le prenotazioni dall’app.
              </p>
              <CollegaGoogleCalendar />
              <p className="text-xs text-stone-500">Si apre Google: scegliete l’account del centro e lasciate il permesso sul calendario.</p>
            </>
          )}
        </section>
      )}

      <section className={riquadro}>
        <h2 className="font-bold">📱 Prenotazioni dall’app</h2>
        {centro.verifica !== 'approvato' && (
          <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100">⏳ Si attivano quando il centro è verificato.</p>
        )}
        <p className="text-sm text-stone-500">
          Chi crea una partita su The Cap e sceglie il vostro centro sulla mappa può prenotare il campo da lì: vede solo gli orari liberi e voi trovate la prenotazione nel calendario.
          {!centro.posto && ' Per farvi trovare, scegliete il centro sulla mappa qui sopra.'}
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {MODI_APP.map((m) => (
            <form key={m} action={salvaModoApp.bind(null, m)}>
              <SubmitButton
                className={`w-full rounded-xl border-2 p-3 text-left text-sm ${centro.prenotazioniApp === m ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40' : 'border-stone-200 hover:border-stone-400 dark:border-zinc-700'}`}
              >
                <span className="block font-bold">
                  {centro.prenotazioniApp === m ? '● ' : ''}
                  {m === 'richiesta' ? 'Da confermare' : m === 'auto' ? 'Conferma automatica' : 'Spente'}
                </span>
                <span className="block text-xs text-stone-500">
                  {m === 'richiesta' ? 'Arriva una richiesta, la confermate voi (il campo intanto è tenuto)' : m === 'auto' ? 'Se il campo è libero, è subito prenotato' : 'Dall’app non si prenota: si chiama il centro'}
                </span>
              </SubmitButton>
            </form>
          ))}
        </div>
      </section>

      <ActionForm action={salvaPagamentoCentro} className={riquadro}>
        <h2 className="font-bold">💶 Come si paga</h2>
        <p className="text-sm text-stone-500">Chi prenota dall’app vede che il campo si paga in struttura e in che modo. Gli incassi li segnate voi nel gestionale.</p>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="contanti" defaultChecked={centro.pagamento?.contanti !== false} /> 💶 Contanti
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="pos" defaultChecked={centro.pagamento?.pos !== false} /> 💳 POS (carta)
          </label>
        </div>
        <Field label="✓ Il pulsante “Pagato” usa (un tocco)">
          <select name="abituale" defaultValue={metodoAbituale(centro)} className={inputClass}>
            {METODI.map((m) => (
              <option key={m} value={m}>
                {NOME_METODO[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="📱 Link Satispay del centro (facoltativo)">
          <input name="satispay" type="url" defaultValue={centro.pagamento?.satispay} placeholder="https://web.satispay.com/app/match/link/…" className={inputClass} />
        </Field>
        <PillSalva label="Salva pagamenti" />
      </ActionForm>

      <section className={riquadro}>
        <h2 className="font-bold">🕐 Orari di inizio dall’app</h2>
        <p className="text-sm text-stone-500">A che ora possono iniziare le partite prenotate dall’app. Dal gestionale potete sempre prenotare a qualsiasi orario.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {([
            [false, 'Anche alle mezze', 'es. 19:00, 19:30, 20:00, 20:30…'],
            [true, 'Solo a ore intere', 'es. 19:00, 20:00, 21:00…'],
          ] as const).map(([solo, titolo, esempio]) => (
            <form key={String(solo)} action={salvaOreIntere.bind(null, solo)}>
              <SubmitButton
                className={`w-full rounded-xl border-2 p-3 text-left text-sm ${!!centro.soloOreIntere === solo ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40' : 'border-stone-200 hover:border-stone-400 dark:border-zinc-700'}`}
              >
                <span className="block font-bold">
                  {!!centro.soloOreIntere === solo ? '● ' : ''}
                  {titolo}
                </span>
                <span className="block text-xs text-stone-500">{esempio}</span>
              </SubmitButton>
            </form>
          ))}
        </div>
      </section>

      <section className={riquadro}>
        <h2 className="font-bold">⏱️ Regola di annullamento</h2>
        <p className="text-sm text-stone-500">
          Fino a quando chi prenota dall’app può annullare o cambiare il campo da solo, gratis. Dopo quel termine dall’app non si può più: deve chiamarvi, e voi decidete (dal gestionale potete sempre annullare). La regola si vede quando prenotano.
        </p>
        <div className="flex flex-wrap gap-2">
          {ORE_ANNULLAMENTO.map((o) => (
            <form key={o} action={salvaAnnullamento.bind(null, o)}>
              <SubmitButton
                className={`rounded-full border-2 px-3 py-1.5 text-sm font-semibold ${centro.annullamentoOre === o ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40' : 'border-stone-200 hover:border-stone-400 dark:border-zinc-700'}`}
              >
                {o === 0 ? 'Sempre (nessun limite)' : `Fino a ${o} ore prima`}
              </SubmitButton>
            </form>
          ))}
        </div>
      </section>

      <section className={riquadro}>
        <h2 className="font-bold">👥 Chi gestisce il centro</h2>
        <p className="text-sm text-stone-500">
          {centro.gestori.length === 1 ? 'Per ora solo tu.' : `${centro.gestori.length} persone.`} Aggiungi un collaboratore con la sua email: deve aver già fatto l’accesso a The Cap.
        </p>
        <ActionForm action={aggiungiGestore} className="flex flex-wrap gap-2">
          <input name="email" type="email" required placeholder="email@esempio.it" className={`${inputClass} min-w-0 flex-1`} />
          <SubmitButton className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white dark:bg-white dark:text-zinc-900">Aggiungi</SubmitButton>
        </ActionForm>
      </section>
    </div>
  )
}
