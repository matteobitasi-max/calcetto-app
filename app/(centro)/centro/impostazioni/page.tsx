import { Suspense } from 'react'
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
import { Field, Loading, inputClass } from '@/components/ui'

// Impostazioni del centro: nome, indirizzo, orari; i campi con tipo e prezzo orario; chi lo gestisce.
export default function ImpostazioniCentroPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Impostazioni />
    </Suspense>
  )
}

const riquadro = 'space-y-4 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900'

async function Impostazioni() {
  const centro = await requireCentro()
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
