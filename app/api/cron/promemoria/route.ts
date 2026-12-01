import { timingSafeEqual } from 'node:crypto'
import { sanity } from '@/lib/sanity'
import { inviaAGiocatori } from '@/lib/push'
import { ENTRO_CHIUSURA_MS, chiudiConvocazioni } from '@/lib/chiusura'
import { avvisiApertura } from '@/lib/apertura'
import { sincronizzaTutti } from '@/lib/google-calendar'
import { avvisiTesserati } from '@/lib/avvisi-tesserati'

// "Convocazioni aperte" all'orario di apertura (lib/apertura.ts), promemoria 30 minuti prima della chiusura delle convocazioni, a chi non ha ancora risposto,
// e chiusura delle convocazioni scadute (così si possono fare subito le formazioni).
// Lo chiama ogni 5 minuti un servizio esterno (cron-job.org) con "Authorization: Bearer <CRON_SECRET>".
// Ogni partita riceve un promemoria per ogni orario di chiusura (se l'organizzatore allunga, si ripete).
export async function GET(request: Request) {
  const segreto = process.env.CRON_SECRET
  const ricevuto = request.headers.get('authorization') ?? ''
  const atteso = `Bearer ${segreto}`
  if (!segreto || ricevuto.length !== atteso.length || !timingSafeEqual(Buffer.from(ricevuto), Buffer.from(atteso))) {
    return new Response('Non autorizzato', { status: 401 })
  }

  const ora = new Date()
  const tra30 = new Date(ora.getTime() + 30 * 60_000)
  const partite = await sanity.fetch<
    { _id: string; data: string; luogo: string; chiusura: string; lega: string; mancanti: string[]; convocati: number; posti: number; automatici?: boolean }[]
  >(
    `*[_type == "match" && coalesce(stato, "aperta") == "aperta"
       && aperturaConvocazioni <= $ora && chiusuraConvocazioni > $ora && chiusuraConvocazioni <= $tra30
       && coalesce(promemoriaPer, "") != chiusuraConvocazioni]{
      _id, data, luogo, "chiusura": chiusuraConvocazioni, "lega": lega->nome,
      "convocati": count(convocazioni[risposta == "presente"]), "posti": postiDisponibili, "automatici": postiAutomatici,
      "mancanti": *[_type == "player" && lega._ref == ^.lega._ref && attivo != false
        && !(_id in ^.convocazioni[].giocatore._ref)
        && !(defined(indisponibile) && (!defined(indisponibile.fino) || indisponibile.fino >= $oggi))
        && (!(^.lega->club == true && ^.lega->tipo == "squadra" && ^.lega->autoconvocazione != true && coalesce(^.tipo, "") != "allenamento" && !defined(^.torneo)) || _id in ^.convocati[]._ref)]._id
    }`,
    // leghe "Squadra": solo i convocati dall'allenatore; mai chi è indisponibile
    { ora: ora.toISOString(), tra30: tra30.toISOString(), oggi: ora.toISOString().slice(0, 10) },
  )

  // convocazioni scadute (da meno di un giorno) ancora aperte: si chiudono, con l'avviso a chi è in lista
  const scadute = await sanity.fetch<string[]>(
    `*[_type == "match" && coalesce(stato, "aperta") == "aperta" && chiusuraConvocazioni <= $ora && chiusuraConvocazioni > $da]._id`,
    { ora: ora.toISOString(), da: new Date(ora.getTime() - ENTRO_CHIUSURA_MS).toISOString() },
  )
  const chiuse = []
  for (const id of scadute) if (await chiudiConvocazioni(id).catch(() => false)) chiuse.push(id)

  const esiti = []
  for (const p of partite) {
    // segnato prima di inviare: se il controllo successivo parte mentre questo invia, non si ripete
    await sanity.patch(p._id).set({ promemoriaPer: p.chiusura }).commit()
    const minuti = Math.max(1, Math.round((new Date(p.chiusura).getTime() - ora.getTime()) / 60_000))
    const r = await inviaAGiocatori(
      p.mancanti,
      (t) => ({
        title: `📣 ${t('SOLLECITO CONVOCAZIONI')} – ${p.automatici ? t('{n} convocati', { n: p.convocati }) : t('{n} convocati su {posti}', { n: p.convocati, posti: p.posti })}`,
        body: `${p.lega} · ${t('convocazioni chiudono tra {n} minuti', { n: minuti })}\n${t('Partita di {data} · {luogo}. Ci sei?', {
          data: t.data(p.data, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }),
          luogo: p.luogo,
        })}`,
        url: `/partite/${p._id}`,
        tag: `promemoria-${p._id}`,
      }),
      'convocazioni',
    ).catch(() => ({ inviate: 0, totali: p.mancanti.length }))
    esiti.push({ partita: p._id, destinatari: p.mancanti.length, ...r })
  }
  const aperte = await avvisiApertura(ora).catch((e) => (console.error('avvisi apertura', e), []))
  // i centri collegati a Google Calendar: prenotazioni verso Google, impegni di Google che bloccano gli orari
  const google = await sincronizzaTutti().catch((e) => (console.error('google calendar', e), []))
  const club = await avvisiScadenzaClub(ora).catch(() => 0)
  const fisse = await avvisiRinnovoFissa(ora).catch(() => 0)
  // tesserati dei centri: certificati medici e quote (una volta l'ora basta)
  const tesserati = ora.getUTCMinutes() < 5 ? await avvisiTesserati(ora).catch((e) => (console.error('avvisi tesserati', e), null)) : null
  return Response.json({ aperte, google: google.length, controllate: partite.length, esiti, chiuse, club, fisse, tesserati })
}

// Prenotazione fissa del campo (partite ricorrenti) che scade entro 14 giorni, con la ricorrenza che continua:
// agli organizzatori della lega l'invito a rinnovarla (una volta per scadenza).
async function avvisiRinnovoFissa(ora: Date) {
  const oggi = ora.toISOString().slice(0, 10)
  const tra14 = new Date(ora.getTime() + 14 * 86_400_000).toISOString().slice(0, 10)
  const serie = await sanity.fetch<{ _id: string; lega: string; centro: string; fino: string }[]>(
    `*[_type == "series" && attiva != false && defined(prenotazioneFissa.fino) && prenotazioneFissa.fino >= $oggi && prenotazioneFissa.fino <= $tra14
      && (!defined(prenotazioneFissa.avvisoRinnovo) || prenotazioneFissa.avvisoRinnovo != prenotazioneFissa.fino)
      && (!defined(fineData) || fineData > prenotazioneFissa.fino)]{_id, "lega": lega._ref, "centro": prenotazioneFissa.centro, "fino": prenotazioneFissa.fino}`,
    { oggi, tra14 },
  )
  for (const s of serie) {
    const organizzatori = await sanity.fetch<string[]>(`*[_type == "player" && lega._ref == $l && isAdmin == true && attivo != false]._id`, { l: s.lega })
    if (organizzatori.length) {
      await inviaAGiocatori(organizzatori, (t) => ({
        title: `🔁 ${t('La prenotazione fissa a {centro} scade il {data}', { centro: s.centro, data: t.data(`${s.fino}T12:00:00Z`, { day: 'numeric', month: 'long' }) })}`,
        body: t('Rinnovala per altri 3 mesi per non perdere il campo.'),
        url: `/partite/ricorrenti/${s._id}`,
        tag: `fissa-${s._id}`,
      })).catch(() => undefined)
    }
    await sanity.patch(s._id).set({ 'prenotazioneFissa.avvisoRinnovo': s.fino }).commit()
  }
  return serie.length
}

// Club PRO disdetto che scade entro 7 giorni: un avviso all'allenatore (una volta per scadenza),
// con le leghe in cui il suo Club è acceso. Dopo la scadenza c'è la tolleranza (lib/club-stato.ts).
async function avvisiScadenzaClub(ora: Date) {
  const tra7 = new Date(ora.getTime() + 7 * 86_400_000)
  const abbonamenti = await sanity.fetch<{ _id: string; utente: string; scadenza: string }[]>(
    `*[_type == "abbonamento" && piano == "club" && attivo != false && rinnovo == false && scadenza > $ora && scadenza < $tra7
      && (!defined(avvisoScadenza) || avvisoScadenza != scadenza)]{_id, "utente": clerkUserId, scadenza}`,
    { ora: ora.toISOString(), tra7: tra7.toISOString() },
  )
  for (const a of abbonamenti) {
    const schede = await sanity.fetch<string[]>(
      `*[_type == "player" && clerkUserId == $u && attivo != false && lega->clubDi == $u]._id`,
      { u: a.utente },
    )
    if (schede.length) {
      await inviaAGiocatori(schede, (t) => ({
        title: `⏳ ${t('Il tuo Club PRO scade il {data}', { data: t.data(a.scadenza, { day: 'numeric', month: 'long' }) })}`,
        body: t('Rinnovalo per continuare a usare convocati, formazioni e pagelle della squadra. Dopo la scadenza hai ancora 14 giorni.'),
        url: '/club',
        tag: `club-scade-${a._id}`,
      })).catch(() => undefined)
    }
    await sanity.patch(a._id).set({ avvisoScadenza: a.scadenza }).commit()
  }
  return abbonamenti.length
}
