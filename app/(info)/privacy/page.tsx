import type { Metadata } from 'next'
import { getT } from '@/lib/lingua'
import { CONTATTO_EMAIL, TITOLARE } from '@/lib/contatti'

export const metadata: Metadata = { title: 'Privacy · TheCap' }

export default async function PrivacyPage() {
  const t = await getT()
  // in inglese anche per spagnolo, tedesco e francese (testi da far tradurre a parte)
  if (t.lingua !== 'it') return <InEnglish />
  return (
    <>
      <h1>Informativa sulla privacy</h1>
      <p>Ultimo aggiornamento: 1 dicembre 2026.</p>
      <p>
        TheCap è un&apos;app per organizzare partite di calcetto tra amici: convocazioni, formazioni, risultati e quote. Il titolare del
        trattamento è <b>{TITOLARE}</b>, contattabile a <a href={`mailto:${CONTATTO_EMAIL}`}>{CONTATTO_EMAIL}</a>.
      </p>

      <h2>Quali dati trattiamo</h2>
      <ul>
        <li>
          <b>Account</b>: email o numero di telefono, nome e cognome, usati per l&apos;accesso.
        </li>
        <li>
          <b>Scheda giocatore</b>: nome, soprannome, foto, ruolo, piede, età (se indichi la data di nascita), badge e caratteristiche tecniche, inseriti da te o dagli
          organizzatori della tua lega e visibili solo ai membri della lega. Il titolare dell&apos;app può accedere ai dati di una lega
          solo per assistenza e moderazione (ad esempio per correggere un errore o aiutare un organizzatore).
        </li>
        <li>
          <b>Attività nella lega</b>: risposte alle convocazioni, squadre, gol, MVP, statistiche e lo stato di pagamento delle quote.
          Per le quote delle leghe l&apos;app non tratta dati di pagamento: si paga fuori dall&apos;app (es. Satispay). Per le quote dei
          centri sportivi vedi più sotto (&quot;Tesserati dei centri sportivi&quot;).
        </li>
        <li>
          <b>Foto e video</b>: la foto profilo, le foto della lega e, se l&apos;organizzatore le collega, le interviste video
          pubblicate su YouTube, visibili ai membri della lega. Chi le carica deve avere il consenso delle persone riprese (vedi i{' '}
          <a href="/termini">Termini d&apos;uso</a>). In &quot;Il mio account&quot; indichi se acconsenti alla pubblicazione di foto e video
          in cui compari: la scelta si può cambiare quando vuoi.
        </li>
        <li>
          <b>Consensi</b>: l&apos;accettazione dei Termini d&apos;uso e le tue scelte su foto, video e km, con la data, per poterle dimostrare.
        </li>
        <li>
          <b>Notifiche</b>: un identificativo tecnico del dispositivo, se attivi le notifiche, e le tue preferenze sulle notifiche.
        </li>
        <li>
          <b>Km percorsi</b>: i km di ogni partita, visibili ai membri della lega. Solo se lo scegli, li prendiamo
          da <b>Apple Health</b> (l&apos;app Salute di iPhone) o <b>Health Connect</b> (Android): la distanza camminata/corsa, i passi e gli allenamenti registrati durante
          l&apos;orario della partita (i passi servono a stimare i km quando un orologio, per esempio Garmin, non scrive la distanza con l&apos;orario), nient&apos;altro. Sono dati legati alla salute: li trattiamo solo con il tuo{' '}
          <b>consenso esplicito</b>, che ti chiediamo quando attivi la funzione e che puoi revocare disattivandola. I dati di salute non
          vengono usati per pubblicità né venduti.
          In alternativa da <b>Strava</b> (la distanza dell&apos;attività fatta durante la partita).
          Per Strava conserviamo il collegamento al tuo account, che puoi togliere quando vuoi da &ldquo;Il mio account&rdquo;.
        </li>
        <li>
          <b>Campi e prenotazioni</b>: il campo scelto per una partita (nome, indirizzo e posizione sulla mappa, presi da Google Maps). Se
          prenoti il campo di un centro sportivo dall&apos;app, il centro riceve il nome della lega, il tuo nome, il tuo telefono (se lo hai
          indicato), giorno, ora e tipo di campo. Se un centro registra una prenotazione con la tua email e tu hai una partita su The Cap in
          quel centro a quell&apos;ora, le due vengono collegate: tu vedi lo stato del campo e il centro sa che la prenotazione è tua.
        </li>
        <li>
          <b>Posizione</b>: solo se tocchi &quot;Usa la mia posizione&quot; e lo consenti, per ordinare i centri sportivi dal più vicino. È
          arrotondata (circa 100 metri), serve solo per quella ricerca e non viene salvata. La puoi togliere quando vuoi dalle impostazioni
          del telefono o del browser.
        </li>
        <li>
          <b>Cookie tecnici</b>: per mantenere l&apos;accesso, ricordare la lega attiva e se usi l&apos;app come giocatore o come centro
          sportivo. Nessun cookie di profilazione o pubblicità.
        </li>
      </ul>

      <h2>Perché li trattiamo</h2>
      <p>
        Per far funzionare l&apos;app (esecuzione del servizio che richiedi): accesso, gestione delle leghe e delle partite, invio delle
        notifiche. Per foto e video in cui compari e per i km da Apple Salute o Health Connect, sulla base del tuo consenso. Non vendiamo
        dati, non facciamo pubblicità né profilazione.
      </p>

      <h2>Chi li tratta per noi</h2>
      <ul>
        <li>
          <b>Clerk</b> (accesso e account) · <b>Supabase</b> (archivio dei dati, server in UE) · <b>Vercel</b> (server dell&apos;app) ·{' '}
          <b>Google Maps Platform</b> (ricerca dei campi sulla mappa) · <b>Telegram</b> (solo per i centri sportivi che collegano una
          chat per ricevere gli avvisi) · <b>Google Calendar</b> (solo per i centri che lo collegano) ·{' '}
          <b>Google Firebase</b> e i servizi di notifica di <b>Apple</b> e <b>Google</b> (notifiche) · <b>Strava</b> (solo se lo
          colleghi, per i km) · <b>YouTube</b> (solo per le interviste video, se l&apos;organizzatore collega una playlist) ·{' '}
          <b>Apple</b> e <b>Google</b> con <b>RevenueCat</b> (abbonamento Pro) · <b>Stripe</b> (solo per le quote dei centri sportivi
          che lo collegano) · <b>Anthropic</b> (lettura automatica del certificato medico caricato).
        </li>
        <li>Alcuni di questi fornitori possono trattare i dati fuori dall&apos;UE, con le garanzie previste dal GDPR.</li>
      </ul>

      <h2>Quanto li conserviamo</h2>
      <p>
        Finché hai un account. Se lo elimini, cancelliamo account e dati personali; nei risultati delle partite già giocate resti come
        &quot;Ex giocatore&quot;, senza nome né foto, perché le statistiche degli altri restino corrette.
      </p>

      <h2>I tuoi diritti</h2>
      <p>
        Puoi chiedere accesso, rettifica, cancellazione, limitazione e portabilità dei tuoi dati, e opporti al trattamento. Puoi eliminare
        l&apos;account in qualsiasi momento dall&apos;app: <b>Profilo → Elimina account</b>, oppure scrivendo a{' '}
        <a href={`mailto:${CONTATTO_EMAIL}`}>{CONTATTO_EMAIL}</a>. Puoi anche rivolgerti al Garante per la protezione dei dati personali.
      </p>

      <h2>Centri sportivi (gestionale)</h2>
      <p>
        I centri sportivi possono usare The Cap per gestire campi, prenotazioni e incassi. In questo caso:
      </p>
      <ul>
        <li>
          <b>Dati del centro</b>: nome, ragione sociale, partita IVA, indirizzo, telefono e gli account di chi lo gestisce. Per verificare
          che chi registra un centro ne abbia titolo, leggiamo il telefono e il sito della scheda Google del posto e possiamo chiamare quel
          numero. Il titolare di The Cap tratta questi dati per fornire il servizio e prevenire abusi.
        </li>
        <li>
          <b>Dati dei clienti del centro</b> (nome, telefono, email, prenotazioni, incassi registrati): li inserisce il centro, che ne è{' '}
          <b>titolare del trattamento</b> e deve informarne i propri clienti. The Cap li tratta solo per conto del centro, come{' '}
          <b>responsabile del trattamento</b> (art. 28 GDPR), alle condizioni indicate nei <a href="/termini">Termini d&apos;uso</a>. Per
          esercitare i diritti su questi dati, i clienti si rivolgono al centro; noi lo aiutiamo a rispondere.
        </li>
        <li>
          <b>Google Calendar</b> (solo se il centro lo collega): con il permesso dato su Google, The Cap scrive nel calendario principale
          dell&apos;account scelto un evento per ogni prenotazione (campo, cliente, telefono, stato e pagamento) e lo aggiorna o lo toglie
          quando la prenotazione cambia; legge gli impegni dei prossimi 60 giorni (orari e titolo) solo per bloccare quegli orari alle
          prenotazioni dall&apos;app, se il centro lo sceglie. Conserviamo cifrato il codice di accesso dato da Google, e solo per questo. Non
          usiamo questi dati per pubblicità, non li vendiamo né li condividiamo, e nessuno li legge, salvo per sicurezza o per obbligo di
          legge. L&apos;uso dei dati ricevuti dalle API di Google rispetta la{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
            Google API Services User Data Policy
          </a>
          , compresi i requisiti di Limited Use. Scollegando (Impostazioni del gestionale) cancelliamo il codice di accesso, gli impegni
          copiati e gli eventi futuri creati da The Cap; il permesso si può togliere anche da{' '}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
            myaccount.google.com/permissions
          </a>
          .
        </li>
        <li>
          <b>Conservazione</b>: finché il centro usa il servizio. Se smette, su richiesta gli restituiamo i dati (esportazione) e li
          cancelliamo entro 30 giorni, salvo obblighi di legge.
        </li>
      </ul>

      <h2>Tesserati dei centri sportivi</h2>
      <p>
        Un centro sportivo può gestire con The Cap i suoi tesserati (spesso minori): gruppi e allenatori, presenze, certificato medico e quote.
      </p>
      <ul>
        <li>
          <b>Chi è il titolare</b>: per questi dati il titolare del trattamento è il <b>centro sportivo</b> (o l&apos;associazione) a cui
          ci si iscrive; The Cap li tratta per suo conto come <b>responsabile del trattamento</b> (art. 28 GDPR). Per i diritti su questi dati
          ci si rivolge al centro; noi lo aiutiamo a rispondere.
        </li>
        <li>
          <b>Quali dati</b>: nome, cognome e data di nascita del tesserato; contatti del genitore (o del tesserato maggiorenne); gruppi,
          allenatori e presenze; stato del certificato medico; quote, pagamenti e ricevute; i messaggi della bacheca (solleciti).
        </li>
        <li>
          <b>Minori e consenso del genitore</b>: i minori li iscrive un genitore (o chi ne fa le veci), che dà il consenso al trattamento dei
          loro dati; il consenso si salva con la data e si può revocare scrivendo al centro o a noi. Sotto i 14 anni un minore può avere un
          account suo solo se lo attiva il genitore (art. 8 GDPR e art. 2-quinquies del Codice privacy): anche questo consenso si salva con
          la data. I pagamenti restano sempre al genitore.
        </li>
        <li>
          <b>Certificato medico</b>: è un dato relativo alla salute (art. 9 GDPR), trattato perché necessario per l&apos;attività sportiva e
          con il consenso del genitore o del tesserato. Il file sta nel nostro archivio privato e lo vedono solo il centro e la famiglia;
          l&apos;allenatore vede soltanto se è valido e fino a quando. Prima della scadenza mandiamo un avviso alla famiglia e al centro.
          Quando il certificato viene caricato, il file è letto in automatico da un servizio di intelligenza artificiale (Claude di
          Anthropic, nostro fornitore) solo per ricavarne tipo, date e intestatario e confrontarli con la scheda; il file non viene usato per
          altri scopi né conservato da Anthropic oltre il tempo necessario. Se qualcosa non torna, decide il centro.
        </li>
        <li>
          <b>Chi vede cosa</b>: il centro vede tutti i suoi tesserati; ogni allenatore solo quelli dei suoi gruppi (schede, presenze e se sono
          in regola con le quote, non il certificato); ogni famiglia solo i propri.
        </li>
        <li>
          <b>Pagamenti</b>: se il centro collega <b>Stripe</b>, le quote si pagano dall&apos;app con Stripe e i soldi vanno al centro. I dati
          della carta o del conto li tratta Stripe (che per i propri obblighi, ad esempio antiriciclaggio, agisce come titolare autonomo):
          The Cap non li vede né li conserva; riceve solo l&apos;esito del pagamento. Il centro può anche segnare a mano i pagamenti in
          contanti, POS o bonifico. Per ogni pagamento si conserva la ricevuta.
        </li>
        <li>
          <b>Centro notifiche</b>: le notifiche che ricevi restano nell&apos;app per 90 giorni.
        </li>
        <li>
          <b>Conservazione</b>: finché il tesserato è iscritto al centro e poi per il tempo che il centro deve tenerli per legge (ad esempio
          le ricevute, per gli obblighi fiscali); il certificato medico finché è valido e poi fino alla fine della stagione.
        </li>
      </ul>

      <h2>Minori</h2>
      <p>
        L&apos;app è pensata per persone dai 14 anni in su, salvo i tesserati dei centri sportivi iscritti da un genitore (vedi sopra). Per
        pubblicare foto e video di minori di 18 anni serve il consenso di chi ne esercita la responsabilità genitoriale.
      </p>
    </>
  )
}

// English version.
function InEnglish() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p>Last updated: 1 December 2026.</p>
      <p>
        TheCap is an app to organise five-a-side football matches among friends: call-ups, line-ups, results and fees. The data controller
        is <b>{TITOLARE}</b>, reachable at <a href={`mailto:${CONTATTO_EMAIL}`}>{CONTATTO_EMAIL}</a>.
      </p>

      <h2>What data we process</h2>
      <ul>
        <li>
          <b>Account</b>: email or phone number, first and last name, used to sign in.
        </li>
        <li>
          <b>Player card</b>: name, nickname, photo, position, foot, age (if you enter your date of birth), badge and technical attributes,
          entered by you or by your league&apos;s organisers and visible only to league members. The app owner can access a league&apos;s
          data only for support and moderation (for example to fix a mistake or help an organiser).
        </li>
        <li>
          <b>League activity</b>: call-up replies, teams, goals, MVPs, stats and fee payment status. The app does not process payment
          data for league fees: they are paid outside the app (e.g. Satispay). For sports centre fees see below (&quot;Sports centre members&quot;).
        </li>
        <li>
          <b>Photos and videos</b>: your profile photo, league photos and, if the organiser links them, video interviews published on
          YouTube, visible to league members. Whoever uploads them must have the consent of the people shown (see the{' '}
          <a href="/termini">Terms of use</a>). In &quot;My account&quot; you state whether you consent to photos and videos in which you
          appear; you can change this at any time.
        </li>
        <li>
          <b>Consents</b>: your acceptance of the Terms of use and your choices on photos, videos and distance, with their date.
        </li>
        <li>
          <b>Notifications</b>: a technical device identifier, if you turn on notifications, and your notification preferences.
        </li>
        <li>
          <b>Distance run</b>: the km of each match, visible to league members. Only if you choose to, we take them from <b>Apple Health</b>{' '}
          (the iPhone Health app) or <b>Health Connect</b> (Android): the walking/running distance recorded during the match, nothing else.
          This is health-related data: we process it only with your <b>explicit consent</b>, asked when you turn the feature on and
          withdrawn by turning it off. Health data is never used for advertising or sold. Alternatively from <b>Strava</b> (the distance of the activity recorded during
          the match). For Strava we keep the connection to your account, which you can remove any time from &ldquo;My account&rdquo;.
        </li>
        <li>
          <b>Location</b>: only if you tap &quot;Use my location&quot; and allow it, to sort sports centres by distance. It is rounded
          (about 100 metres), used only for that search and never stored. You can revoke it at any time in your phone or browser settings.
        </li>
        <li>
          <b>Technical cookies</b>: to keep you signed in and remember your active league and language. No profiling or advertising cookies.
        </li>
      </ul>

      <h2>Why we process it</h2>
      <p>
        To make the app work (performance of the service you request): sign-in, managing leagues and matches, sending notifications. For
        photos and videos in which you appear and for distance from Apple Health or Health Connect, based on your consent. We don&apos;t
        sell data, and we don&apos;t do advertising or profiling.
      </p>

      <h2>Who processes it for us</h2>
      <ul>
        <li>
          <b>Clerk</b> (sign-in and accounts) · <b>Supabase</b> (data storage, EU servers) · <b>Vercel</b> (app servers) ·{' '}
          <b>Google Maps Platform</b> (searching pitches on the map) · <b>Telegram</b> (only for sports centres that connect a chat for
          alerts) · <b>Google Calendar</b> (only for centres that connect it) · <b>Google Firebase</b> and the
          notification services of <b>Apple</b> and <b>Google</b> (notifications) · <b>Strava</b> (only if you connect it, for km) ·{' '}
          <b>YouTube</b> (only for video interviews, if the organiser links a playlist) · <b>Apple</b> and <b>Google</b> with{' '}
          <b>RevenueCat</b> (Pro subscription) · <b>Stripe</b> (only for the fees of sports centres that connect it) · <b>Anthropic</b> (automatic reading of uploaded medical certificates).
        </li>
        <li>Some of these providers may process data outside the EU, with the safeguards required by the GDPR.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        As long as you have an account. If you delete it, we delete your account and personal data; in the results of matches already
        played you remain as &quot;Former player&quot;, with no name or photo, so that other people&apos;s stats stay correct.
      </p>

      <h2>Your rights</h2>
      <p>
        You can request access, rectification, erasure, restriction and portability of your data, and object to processing. You can delete
        your account at any time from the app: <b>Profile → Delete account</b>, or by writing to{' '}
        <a href={`mailto:${CONTATTO_EMAIL}`}>{CONTATTO_EMAIL}</a>. You can also contact the Italian Data Protection Authority (Garante per
        la protezione dei dati personali).
      </p>

      <h2>Sports centres (management tool)</h2>
      <ul>
        <li>
          <b>Centre data</b>: name, company name, VAT number, address, phone and the accounts of the people who manage it. To check that
          whoever registers a centre is entitled to, we read the phone and website from the Google listing of the place and may call that
          number.
        </li>
        <li>
          <b>Data about the centre&apos;s customers</b> (name, phone, email, bookings, payments recorded): entered by the centre, which is the{' '}
          <b>data controller</b> and must inform its customers. The Cap processes it only on the centre&apos;s behalf, as{' '}
          <b>data processor</b> (Art. 28 GDPR), under the conditions in the <a href="/termini">Terms of use</a>.
        </li>
        <li>
          <b>Google Calendar</b> (only if the centre connects it): with the permission given on Google, The Cap writes an event for each
          booking (pitch, customer, phone, status and payment) in the primary calendar of the chosen account, and updates or removes it when
          the booking changes; it reads the events of the next 60 days (times and title) only to block those times for bookings from the
          app, if the centre chooses so. We keep the access code given by Google encrypted, for this purpose only. We do not use this data for
          advertising, we do not sell or share it, and no one reads it except for security or legal obligations. The Cap&apos;s use of
          information received from Google APIs adheres to the{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Disconnecting (management tool settings) deletes the access code, the copied events and
          the future events created by The Cap; the permission can also be removed at{' '}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
            myaccount.google.com/permissions
          </a>
          .
        </li>
        <li>
          <b>Retention</b>: while the centre uses the service. If it stops, on request we return the data (export) and delete it within 30
          days, unless the law requires otherwise.
        </li>
      </ul>
      <p>
        If you book a centre&apos;s pitch from the app, the centre receives the league name, your name, your phone (if you entered it), day,
        time and type of pitch. If a centre records a booking with your email and you have a match on The Cap at that centre at that time,
        the two are linked.
      </p>

      <h2>Sports centre members</h2>
      <p>A sports centre can manage its members (often minors) with The Cap: groups and coaches, attendance, medical certificate and fees.</p>
      <ul>
        <li>
          <b>Controller</b>: for this data the controller is the <b>sports centre</b> (or club) you join; The Cap processes it on its behalf as{' '}
          <b>processor</b> (Art. 28 GDPR). To exercise your rights on this data, contact the centre; we help it reply.
        </li>
        <li>
          <b>What data</b>: the member&apos;s first name, last name and date of birth; contact details of the parent (or of the adult member);
          groups, coaches and attendance; medical certificate status; fees, payments and receipts; bulletin board messages (reminders).
        </li>
        <li>
          <b>Minors and parental consent</b>: minors are enrolled by a parent (or guardian), who consents to the processing of their data; the
          consent is stored with its date and can be withdrawn by writing to the centre or to us. Under 14, a minor can have their own
          account only if the parent activates it (Art. 8 GDPR and Art. 2-quinquies of the Italian Privacy Code): this consent is also stored
          with its date. Payments always stay with the parent.
        </li>
        <li>
          <b>Medical certificate</b>: it is health data (Art. 9 GDPR), processed because it is required for the sporting activity and with the
          consent of the parent or adult member. The file is kept in our private storage and only the centre and the family can see it; coaches
          only see whether it is valid and until when. Before it expires we notify the family and the centre. When a certificate is uploaded, the
          file is read automatically by an AI service (Claude by Anthropic, our provider) only to extract its type, dates and holder and compare
          them with the member&apos;s profile; it is not used for other purposes nor kept by Anthropic longer than needed. If something does
          not match, the centre decides.
        </li>
        <li>
          <b>Who sees what</b>: the centre sees all its members; each coach only those in their groups (profiles, attendance and whether fees are
          paid, not the certificate); each family only its own.
        </li>
        <li>
          <b>Payments</b>: if the centre connects <b>Stripe</b>, fees are paid in the app with Stripe and the money goes to the centre. Card or
          account details are processed by Stripe (an independent controller for its own obligations, e.g. anti-money laundering): The Cap
          neither sees nor stores them and only receives the payment outcome. The centre can also record cash, card terminal or bank transfer
          payments manually. A receipt is kept for each payment.
        </li>
        <li>
          <b>Notification centre</b>: the notifications you receive stay in the app for 90 days.
        </li>
        <li>
          <b>Retention</b>: while the member is enrolled with the centre and then for as long as the centre must keep them by law (e.g. receipts,
          for tax purposes); the medical certificate while it is valid and then until the end of the season.
        </li>
      </ul>

      <h2>Minors</h2>
      <p>
        The app is intended for people aged 14 and over, except sports centre members enrolled by a parent (see above). Publishing photos or
        videos of under-18s requires the consent of their parent or guardian.
      </p>
    </>
  )
}
