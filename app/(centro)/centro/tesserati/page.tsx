import { Suspense } from 'react'
import { requireCentro, ALLENATORI_CLUB_GRATIS } from '@/lib/centro'
import { appartenenze, eta, gruppiDelCentro, tesseratiDelCentro } from '@/lib/tesserati'
import { baseUrl } from '@/lib/url'
import { statoCertificato, ultimiCertificati } from '@/lib/certificati'
import { creaLinkIscrizione } from '@/app/tesserati-actions'
import { LavagnaTesserati, FormAllenatore, FormGruppo, FormTesserato, RigaAllenatore, CopiaLink, ImportaTesserati, ElencoInviti } from '@/components/tesserati-centro'
import { invitiDelCentro } from '@/lib/inviti-tesserati'

// Gestionale › Tesserati: gli allenatori del centro (con The Club Pro gratis per tre), i gruppi (leghe "Squadra"
// del centro, ognuna con il suo allenatore) e i tesserati da trascinare nei gruppi. In alto il link d'iscrizione
// da mandare ai genitori: registrano i figli e li trovi in "Da assegnare".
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
  const [certificati, inviti, base] = await Promise.all([ultimiCertificati(tesserati.map((t) => t.id)), invitiDelCentro(centro._id), baseUrl()])
  const allenatori = centro.allenatori ?? []
  const conClub = allenatori.filter((a) => a.clubPro).length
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
        <a href="/centro/quote" className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white dark:bg-white dark:text-zinc-900">
          💶 Quote e pagamenti
        </a>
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

      <div className="grid gap-4 lg:grid-cols-2">
        {/* allenatori */}
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <h2 className="font-bold">🧢 Allenatori</h2>
            <p className="text-xs text-stone-500">
              Hanno un account The Cap. A {ALLENATORI_CLUB_GRATIS} di loro puoi dare <b>The Club Pro gratis</b> ({conClub}/{ALLENATORI_CLUB_GRATIS} usati).
              {centro.verifica !== 'approvato' && ' Si attiva quando il centro è verificato.'}
            </p>
          </div>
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
        </section>

        {/* nuovo gruppo e nuovo tesserato */}
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="space-y-2">
            <h2 className="font-bold">➕ Nuovo gruppo</h2>
            <FormGruppo allenatori={allenatori.map((a) => ({ key: a._key, nome: a.nome }))} />
          </div>
          <div className="space-y-2 border-t border-stone-100 pt-4 dark:border-zinc-800">
            <h2 className="font-bold">➕ Nuovo tesserato</h2>
            <FormTesserato gruppi={gruppi.map((g) => ({ id: g._id, nome: g.nome }))} />
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-bold">📥 Importa da Excel o CSV</h2>
          <ImportaTesserati />
        </section>
        {inviti.length > 0 && (
          <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="font-bold">✉️ Inviti alle famiglie</h2>
            <ElencoInviti centro={centro.nome} inviti={inviti.map((i) => ({ ...i, link: i.token ? `${base}/invito-tesserato/${i.token}` : null }))} />
          </section>
        )}
      </div>

      <LavagnaTesserati
        gruppi={gruppi.map((g) => ({ id: g._id, nome: g.nome, allenatori: g.allenatori.map((a) => [a.nome, a.cognome].filter(Boolean).join(' ')), allenatoreKey: allenatori.find((a) => g.allenatori.some((x) => x.clerkUserId === a.clerkUserId))?._key }))}
        allenatori={allenatori.map((a) => ({ key: a._key, nome: a.nome }))}
        tesserati={tesserati.map((t) => ({
          id: t.id,
          nome: `${t.nome} ${t.cognome}`,
          eta: eta(t.dataNascita),
          genitore: !!t.tutore,
          gruppi: dove.get(t.id) ?? [],
          certificato: { stato: statoCertificato(certificati.get(t.id)), scadenza: certificati.get(t.id)?.scadenza, id: certificati.get(t.id)?.id },
        }))}
      />
    </div>
  )
}
