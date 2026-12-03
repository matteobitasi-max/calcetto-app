import { Suspense } from 'react'
import { requireCentro, ALLENATORI_CLUB_GRATIS } from '@/lib/centro'
import { appartenenze, eta, gruppiDelCentro, tesseratiDelCentro } from '@/lib/tesserati'
import { baseUrl } from '@/lib/url'
import { CARTACEO, haFile, statoCertificato, ultimiCertificati } from '@/lib/certificati'
import { creaLinkIscrizione } from '@/app/tesserati-actions'
import { ElencoIscritti, LavagnaTesserati, FormAllenatore, FormGruppo, FormTesserato, RigaAllenatore, CopiaLink, BottoneImporta, ElencoInviti } from '@/components/tesserati-centro'
import { invitiDelCentro } from '@/lib/inviti-tesserati'
import { addebitiDelCentro } from '@/lib/pagamenti-tesserati'

// Gestionale › Tesserati: gli allenatori del centro (con The Club Pro gratis per tre), i gruppi (leghe "Squadra"
// del centro, ognuna con il suo allenatore) e i tesserati da trascinare nei gruppi. In alto il link d'iscrizione
// da mandare ai genitori: registrano i figli e li trovi in "Da assegnare".
// le sezioni a destra, chiuse: si aprono con un clic
const pannello = 'group rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900'
const titoloPannello = 'flex cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden'
const freccia = 'ml-auto text-lg leading-none text-stone-400 transition group-open:rotate-90'

export default function TesseratiPage() {
  return (
    <Suspense fallback={<p className="text-sm text-stone-500">Carico i tesserati…</p>}>
      <Tesserati />
    </Suspense>
  )
}

async function Tesserati() {
  const centro = await requireCentro()
  const [tesserati, gruppi, dove] = await Promise.all([tesseratiDelCentro(centro._id), gruppiDelCentro(centro._id), appartenenze(centro._id)])
  const [certificati, inviti, base, addebiti] = await Promise.all([
    ultimiCertificati(tesserati.map((t) => t.id)),
    invitiDelCentro(centro._id),
    baseUrl(),
    addebitiDelCentro(centro._id).catch(() => []),
  ])
  const allenatori = centro.allenatori ?? []
  const conClub = allenatori.filter((a) => a.clubPro).length
  // lo stato dei pagamenti di ognuno: scaduti (importo), da pagare non ancora scaduti, in arrivo (SEPA/bonifico)
  const pagamentiDi = (id: string) => {
    const suoi = addebiti.filter((a) => a.tesserato === id)
    const somma = (l: typeof suoi) => l.reduce((x, a) => x + a.importo, 0)
    const scaduti = suoi.filter((a) => a.scaduto)
    return {
      scaduti: scaduti.length,
      importoScaduto: somma(scaduti),
      daPagare: somma(suoi.filter((a) => a.stato === 'da_pagare' && !a.scaduto)),
      inArrivo: suoi.filter((a) => a.stato === 'in_attesa').length,
      pagati: suoi.filter((a) => a.stato === 'pagato').length,
    }
  }
  const schede = tesserati.map((t) => ({
    id: t.id,
    nome: `${t.nome} ${t.cognome}`,
    eta: eta(t.dataNascita),
    genitore: !!t.tutore,
    gruppi: dove.get(t.id) ?? [],
    certificato: {
      stato: statoCertificato(certificati.get(t.id)),
      scadenza: certificati.get(t.id)?.scadenza,
      // il file solo se c'è (non per quelli spuntati a mano)
      id: haFile(certificati.get(t.id)) ? certificati.get(t.id)?.id : undefined,
      aMano: certificati.get(t.id)?.tipoFile === CARTACEO,
      tipo: certificati.get(t.id)?.tipo,
      verifica: certificati.get(t.id)?.verifica,
      note: certificati.get(t.id)?.note,
    },
    dataNascita: t.dataNascita,
    email: t.email,
    telefono: t.telefono,
    account: !!t.account,
    pagamenti: pagamentiDi(t.id),
  }))
  const link = centro.codiceIscrizione ? `${await baseUrl()}/iscrizione/${centro.codiceIscrizione}` : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold">🎽 Tesserati</h1>
          <p className="text-sm text-stone-500">
            {tesserati.length} {tesserati.length === 1 ? 'tesserato' : 'tesserati'} · {gruppi.length} {gruppi.length === 1 ? 'gruppo' : 'gruppi'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BottoneImporta />
          <a
            href="/api/export-tesserati"
            download
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold dark:border-zinc-700 dark:bg-zinc-900"
            title="Scarica in Excel l'elenco dei tesserati con certificato, pagamenti e stato"
          >
            ⬇ Scarica elenco
          </a>
          <a href="/centro/quote" className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white dark:bg-white dark:text-zinc-900">
            💶 Quote e pagamenti
          </a>
        </div>
      </div>

      {/* il link per i genitori */}
      <section className="space-y-2 rounded-2xl border border-orange-200 bg-orange-50 p-4 dark:border-orange-900 dark:bg-orange-950/30">
        <h2 className="font-bold">🔗 Link d’iscrizione per i genitori</h2>
        <p className="text-sm text-stone-600 dark:text-zinc-300">
          Chi lo apre accede a The Cap e registra i figli (o sé stesso): li trovi qui sotto in <b>Da assegnare</b>, pronti da mettere in un gruppo.
        </p>
        {link ? (
          <CopiaLink link={link} testo={`Iscrivi i tuoi figli a ${centro.nome} su The Cap: ${link}`} />
        ) : (
          <form action={creaLinkIscrizione}>
            <button type="submit" className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white">
              Crea il link d’iscrizione
            </button>
          </form>
        )}
      </section>

      {/* sito: a sinistra tutti gli iscritti (il riquadro scorre), a destra le sezioni da aprire */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <ElencoIscritti tesserati={schede} gruppi={gruppi.map((g) => ({ id: g._id, nome: g.nome }))} />

        <div className="space-y-3">
          <details className={pannello}>
            <summary className={titoloPannello}>
              ➕ Nuovo gruppo <span className={freccia}>›</span>
            </summary>
            <div className="pt-3">
              <FormGruppo
                allenatori={allenatori.map((a) => ({
                  key: a._key,
                  nome: a.nome,
                }))}
              />
            </div>
          </details>

          <details className={pannello}>
            <summary className={titoloPannello}>
              ➕ Nuovo tesserato <span className={freccia}>›</span>
            </summary>
            <div className="pt-3">
              <FormTesserato gruppi={gruppi.map((g) => ({ id: g._id, nome: g.nome }))} />
            </div>
          </details>

          <details className={pannello}>
            <summary className={titoloPannello}>
              🧢 Allenatori
              <span className="ml-auto mr-1 rounded-full bg-stone-100 px-2 text-xs font-normal tabular-nums text-stone-600 dark:bg-zinc-800 dark:text-zinc-300">
                {allenatori.length}
              </span>
              <span className={freccia.replace('ml-auto ', '')}>›</span>
            </summary>
            <div className="space-y-3 pt-3">
              <p className="text-xs text-stone-500">
                Hanno un account The Cap. A {ALLENATORI_CLUB_GRATIS} di loro puoi dare <b>The Club Pro gratis</b> ({conClub}/{ALLENATORI_CLUB_GRATIS} usati).
                {centro.verifica !== 'approvato' && ' Si attiva quando il centro è verificato.'}
              </p>
              {allenatori.length > 0 && (
                <ul className="divide-y divide-stone-100 dark:divide-zinc-800">
                  {allenatori.map((a) => (
                    <RigaAllenatore
                      key={a._key}
                      a={a}
                      gruppi={gruppi.filter((g) => g.allenatori.some((x) => x.clerkUserId === a.clerkUserId)).map((g) => g.nome)}
                      puoClub={!!a.clubPro || conClub < ALLENATORI_CLUB_GRATIS}
                    />
                  ))}
                </ul>
              )}
              <FormAllenatore />
            </div>
          </details>
        </div>
      </div>

      {inviti.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-bold">✉️ Inviti alle famiglie</h2>
          <ElencoInviti
            centro={centro.nome}
            inviti={inviti.map((i) => ({
              ...i,
              link: i.token ? `${base}/invito-tesserato/${i.token}` : null,
            }))}
          />
        </section>
      )}

      <LavagnaTesserati
        gruppi={gruppi.map((g) => ({
          id: g._id,
          nome: g.nome,
          allenatori: g.allenatori.map((a) => [a.nome, a.cognome].filter(Boolean).join(' ')),
          allenatoreKey: allenatori.find((a) => g.allenatori.some((x) => x.clerkUserId === a.clerkUserId))?._key,
        }))}
        allenatori={allenatori.map((a) => ({ key: a._key, nome: a.nome }))}
        tesserati={schede}
      />
    </div>
  )
}
