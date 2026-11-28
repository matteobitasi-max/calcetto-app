import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { approvaCentro, revocaCentro, rifiutaCentro } from '@/app/centro-actions'
import { ActionForm } from '@/components/action-form'
import { SubmitButton } from '@/components/submit-button'
import { Card, Loading, PageTitle, inputClass } from '@/components/ui'
import { isTitolare } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { linkMappa } from '@/lib/campo'
import type { Centro } from '@/lib/centro'

// Solo il titolare: i centri sportivi registrati, da verificare (chiamando il numero della scheda Google)
// prima che siano collegati all'app. Approva, rifiuta (con il motivo) o revoca.
export default function CentriPage() {
  return (
    <>
      <PageTitle>🏟️ Centri sportivi</PageTitle>
      <Suspense fallback={<Loading />}>
        <Elenco />
      </Suspense>
    </>
  )
}

type Riga = Pick<Centro, '_id' | 'nome' | 'indirizzo' | 'posto' | 'telefono' | 'ragioneSociale' | 'piva' | 'google' | 'verifica' | 'motivoRifiuto'> & {
  _createdAt: string
  campi: number
  email?: string
}

const STATI = [
  ['in_attesa', '⏳ Da verificare'],
  ['approvato', '✅ Approvati'],
  ['rifiutato', '❌ Rifiutati'],
] as const

async function Elenco() {
  if (!(await isTitolare())) notFound()
  const centri = await sanity.fetch<Riga[]>(
    `*[_type == "centro"] | order(_createdAt desc){_id, _createdAt, nome, indirizzo, posto, telefono, ragioneSociale, piva, google, "verifica": coalesce(verifica, "in_attesa"), motivoRifiuto, "campi": count(campi[attivo != false]), "gestori": gestori}`,
  )
  // l'email dell'account che ha registrato il centro (il primo gestore)
  const { clerkClient } = await import('@clerk/nextjs/server')
  const client = await clerkClient()
  const email = new Map<string, string>()
  await Promise.all(
    centri.map(async (c) => {
      const primo = (c as unknown as { gestori?: string[] }).gestori?.[0]
      if (!primo) return
      const u = await client.users.getUser(primo).catch(() => null)
      const e = u?.primaryEmailAddress?.emailAddress ?? u?.emailAddresses[0]?.emailAddress
      if (e) email.set(c._id, e)
    }),
  )
  const quando = (iso: string) => new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Rome' }).format(new Date(iso))

  if (!centri.length) return <Card className="text-sm text-zinc-500">Nessun centro registrato.</Card>
  return (
    <div className="space-y-6">
      {STATI.map(([stato, titolo]) => {
        const lista = centri.filter((c) => c.verifica === stato)
        if (!lista.length) return null
        return (
          <section key={stato} className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
              {titolo} ({lista.length})
            </h2>
            {lista.map((c) => (
              <Card key={c._id} className="space-y-3">
                <div>
                  <p className="text-lg font-bold">{c.nome}</p>
                  <p className="text-sm text-zinc-500">
                    {c.indirizzo ?? '—'} · {c.campi} campi · registrato il {quando(c._createdAt)}
                  </p>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-zinc-500">Ragione sociale</dt>
                  <dd className="font-medium">{c.ragioneSociale ?? '—'}</dd>
                  <dt className="text-zinc-500">Partita IVA</dt>
                  <dd className="font-medium tabular-nums">{c.piva ?? '—'}</dd>
                  <dt className="text-zinc-500">Telefono scritto</dt>
                  <dd>{c.telefono ? <a href={`tel:${c.telefono}`} className="font-medium text-green-700 hover:underline dark:text-green-400">{c.telefono}</a> : '—'}</dd>
                  <dt className="text-zinc-500">Telefono su Google</dt>
                  <dd>
                    {c.google?.telefono ? (
                      <a href={`tel:${c.google.telefono}`} className="font-bold text-green-700 hover:underline dark:text-green-400">
                        📞 {c.google.telefono}
                      </a>
                    ) : (
                      'non presente sulla scheda'
                    )}
                  </dd>
                  <dt className="text-zinc-500">Account</dt>
                  <dd className="break-all">{email.get(c._id) ?? '—'}</dd>
                  {c.motivoRifiuto && (
                    <>
                      <dt className="text-zinc-500">Motivo</dt>
                      <dd>{c.motivoRifiuto}</dd>
                    </>
                  )}
                </dl>
                <div className="flex flex-wrap gap-3 text-sm">
                  {c.posto && (
                    <a href={c.google?.mappa ?? linkMappa(c.nome, c.posto)} target="_blank" rel="noopener noreferrer" className="font-semibold text-green-700 hover:underline dark:text-green-400">
                      Scheda Google Maps ↗
                    </a>
                  )}
                  {c.google?.sito && (
                    <a href={c.google.sito} target="_blank" rel="noopener noreferrer" className="font-semibold text-green-700 hover:underline dark:text-green-400">
                      Sito ↗
                    </a>
                  )}
                </div>
                {stato === 'in_attesa' && <p className="text-xs text-zinc-500">Chiama il numero di Google e chiedi se si sono iscritti loro a The Cap. Poi approva o rifiuta.</p>}
                <div className="flex flex-wrap items-start gap-2">
                  {stato !== 'approvato' && (
                    <form action={approvaCentro.bind(null, c._id)}>
                      <SubmitButton className="rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-white hover:bg-green-700">✅ Approva</SubmitButton>
                    </form>
                  )}
                  {stato === 'approvato' && (
                    <form action={revocaCentro.bind(null, c._id)}>
                      <SubmitButton className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-semibold dark:border-zinc-700" confirm={`Togliere l’approvazione a ${c.nome}? Non sarà più collegato all’app.`}>
                        Revoca approvazione
                      </SubmitButton>
                    </form>
                  )}
                  {stato !== 'rifiutato' && (
                    <details className="min-w-0 flex-1">
                      <summary className="cursor-pointer rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 dark:text-red-300">❌ Rifiuta</summary>
                      <ActionForm action={rifiutaCentro.bind(null, c._id)} className="mt-2 space-y-2">
                        <input name="motivo" maxLength={200} placeholder="Motivo (lo vede il centro)" className={inputClass} />
                        <SubmitButton className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">Conferma rifiuto</SubmitButton>
                      </ActionForm>
                    </details>
                  )}
                </div>
              </Card>
            ))}
          </section>
        )
      })}
    </div>
  )
}
