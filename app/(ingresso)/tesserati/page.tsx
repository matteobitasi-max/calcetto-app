import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getUtente } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { eta, mieiTesserati } from '@/lib/tesserati'
import { Card } from '@/components/ui'
import { CertificatoForm } from '@/components/certificato-form'
import { haFile, statoCertificato, ultimiCertificati } from '@/lib/certificati'
import { QUOTE_ONLINE, addebitiDi, bachecaDi, costoServizio, euro, stripeConfigurato, stripeDelCentro } from '@/lib/pagamenti-tesserati'
import { paga } from '@/app/pagamenti-tesserati-actions'
import { SubmitButton } from '@/components/submit-button'
import { LinkFiglio } from '@/components/link-figlio'
import { getT } from '@/lib/lingua'

// I miei tesserati: i figli che ho iscritto (o io stesso) nei centri sportivi, con il gruppo in cui sono.
export default function MieiTesseratiPage({ searchParams }: PageProps<'/tesserati'>) {
  return <Elenco searchParams={searchParams} />
}

async function Elenco({ searchParams }: { searchParams: PageProps<'/tesserati'>['searchParams'] }) {
  const utente = await getUtente()
  if (!utente) redirect('/sign-in?redirect_url=/tesserati')
  const [{ iscritti, pagamento }, tesserati, tr] = await Promise.all([searchParams, mieiTesserati(utente.id), getT()])
  const data = (g: string) => tr.data(`${g}T12:00:00Z`, { day: 'numeric', month: 'numeric', year: 'numeric' })
  const ids = tesserati.map((t) => t.id)
  const centriIds = [...new Set(tesserati.map((t) => t.centro))]
  const [gruppi, centri, certificati, addebiti, bacheca, online] = await Promise.all([
    sanity.fetch<{ tesserato: string; gruppo: string }[]>(`*[_type == "player" && tesserato in $ids && attivo != false]{tesserato, "gruppo": lega->nome}`, { ids }),
    sanity.fetch<{ _id: string; nome: string }[]>(`*[_type == "centro" && _id in $ids]{_id, nome}`, { ids: centriIds }),
    ultimiCertificati(ids),
    addebitiDi(ids),
    bachecaDi(ids),
    // i centri che hanno attivato i pagamenti dall'app
    // (con la commissione di The Cap, per il costo del servizio): null se non li ha attivati
    Promise.all(
      centriIds.map(async (c) => {
        const s = stripeConfigurato() ? await stripeDelCentro(c) : null
        return [c, QUOTE_ONLINE && s?.pronto ? s.commissioneBps : null] as const
      }),
    ).then((x) => new Map(x)),
  ])
  const nomeCentro = new Map(centri.map((c) => [c._id, c.nome]))

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">🎽 {tr('I miei tesserati')}</h1>
      {iscritti && (
        <p className="rounded-xl bg-green-50 p-3 text-sm text-green-900 dark:bg-green-950 dark:text-green-200">
          ✅ {tr('Iscrizione inviata. Il centro vi mette nel gruppo giusto: quando succede, il gruppo compare qui e nell’app.')}
        </p>
      )}
      {pagamento === 'fatto' && (
        <p className="rounded-xl bg-green-50 p-3 text-sm text-green-900 dark:bg-green-950 dark:text-green-200">
          ✅ {tr('Grazie! Con carta il pagamento è subito registrato; con SEPA o bonifico risulta “in arrivo” finché la banca lo conferma.')}
        </p>
      )}
      {tesserati.length === 0 ? (
        <Card className="text-sm text-zinc-500">{tr('Non hai ancora iscritto nessuno. Il centro sportivo ti manda il link d’iscrizione.')}</Card>
      ) : (
        <ul className="space-y-2">
          {tesserati.map((t) => {
            const suoi = gruppi.filter((g) => g.tesserato === t.id).map((g) => g.gruppo)
            return (
              <li key={t.id}>
                <Card className="space-y-1">
                  <p className="font-semibold">
                    {t.nome} {t.cognome}
                    {t.account === utente.id && <span className="ml-1 text-xs font-normal text-zinc-500">({tr('tu')})</span>}
                  </p>
                  <p className="text-sm text-zinc-500">
                    {nomeCentro.get(t.centro) ?? tr('Centro sportivo')}
                    {eta(t.dataNascita) != null && ` · ${tr('{n} anni', { n: eta(t.dataNascita)! })}`}
                  </p>
                  <p className="text-sm">{suoi.length ? `👥 ${suoi.join(', ')}` : `⏳ ${tr('In attesa di un gruppo')}`}</p>
                  {t.tutore === utente.id && !t.account && <LinkFiglio tesserato={t.id} nome={t.nome} sotto14={(eta(t.dataNascita) ?? 0) < 14} />}
                  {t.tutore === utente.id && t.account && <p className="text-xs text-zinc-500">📱 {tr('Ha il suo account collegato')}</p>}
                  {(() => {
                    const c = certificati.get(t.id)
                    const s = statoCertificato(c)
                    const scade = c ? data(c.scadenza) : ''
                    return (
                      <div className="space-y-1.5 border-t border-zinc-100 pt-2 dark:border-zinc-800">
                        <p className={`text-sm font-semibold ${s === 'valido' ? 'text-green-700 dark:text-green-400' : s === 'mancante' ? 'text-zinc-500' : 'text-red-600'}`}>
                          🩺{' '}
                          {s === 'mancante'
                            ? tr('Certificato medico da caricare')
                            : s === 'scaduto'
                              ? tr('Certificato scaduto il {data}', { data: scade })
                              : s === 'in_scadenza'
                                ? tr('Certificato in scadenza il {data}', { data: scade })
                                : tr('Certificato valido fino al {data}', { data: scade })}
                          {c && !haFile(c) && <span className="ml-2 font-normal text-zinc-500">({tr('consegnato in segreteria')})</span>}
                          {haFile(c) && c?.verifica === 'dubbio' && <span className="ml-2 font-normal text-amber-600">({tr('il centro lo sta controllando')})</span>}
                          {haFile(c) && c && (
                            <a href={`/api/certificato/${c.id}`} target="_blank" className="ml-2 font-normal text-zinc-500 underline">
                              {tr('vedi')}
                            </a>
                          )}
                        </p>
                        {s !== 'valido' && <CertificatoForm tesserato={t.id} aperto={s === 'mancante'} />}
                        {s === 'valido' && <CertificatoForm tesserato={t.id} />}
                      </div>
                    )
                  })()}
                  {/* da pagare */}
                  {/* i pagamenti sono del genitore (o dell'adulto che si è iscritto da solo), non del figlio */}
                  {(t.tutore ? t.tutore === utente.id : t.account === utente.id) && addebiti.some((a) => a.tesserato === t.id) && (
                    <div className="space-y-1.5 border-t border-zinc-100 pt-2 dark:border-zinc-800">
                      <p className="text-sm font-semibold">💶 {tr('Quote')}</p>
                      <ul className="space-y-1.5">
                        {addebiti
                          .filter((a) => a.tesserato === t.id)
                          .slice(0, 8)
                          .map((a) => (
                            <li key={a.id} className="flex items-center gap-2 text-sm">
                              <span className="min-w-0 flex-1">
                                <span className="block truncate">{a.descrizione}</span>
                                <span className={`block text-xs ${a.stato === 'pagato' ? 'text-green-700 dark:text-green-400' : a.scaduto ? 'font-semibold text-red-600' : 'text-zinc-500'}`}>
                                  {a.stato === 'pagato'
                                    ? `✓ ${tr('Pagato')}`
                                    : a.stato === 'in_attesa'
                                      ? `⏳ ${tr('In arrivo (SEPA o bonifico)')}`
                                      : a.scaduto
                                        ? tr('Scaduto il {data}', { data: data(a.scadenza) })
                                        : tr('Entro il {data}', { data: data(a.scadenza) })}
                                </span>
                              </span>
                              <span className="font-bold tabular-nums">{euro(a.importo)}</span>
                              {a.stato === 'da_pagare' && online.get(t.centro) != null && (
                                <form action={paga.bind(null, a.id, '/tesserati')} className="text-right">
                                  <SubmitButton className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white">{tr('Paga')}</SubmitButton>
                                  {costoServizio(a.importo, online.get(t.centro)!) > 0 && (
                                    <span className="mt-0.5 block text-[10px] text-zinc-500">
                                      + {euro(costoServizio(a.importo, online.get(t.centro)!))} {tr('costo del servizio')}
                                    </span>
                                  )}
                                </form>
                              )}
                            </li>
                          ))}
                      </ul>
                      {addebiti.some((a) => a.tesserato === t.id && a.stato === 'da_pagare') && online.get(t.centro) == null && (
                        <p className="text-xs text-zinc-500">{tr('Si paga al centro (contanti, POS o bonifico): il centro lo segna come pagato.')}</p>
                      )}
                    </div>
                  )}
                  {/* bacheca: i messaggi del centro e dell'allenatore per questo tesserato */}
                  {bacheca.some((b) => b.tesserato === t.id) && (
                    <div className="space-y-1 border-t border-zinc-100 pt-2 dark:border-zinc-800">
                      <p className="text-sm font-semibold">📌 {tr('Bacheca')}</p>
                      {bacheca
                        .filter((b) => b.tesserato === t.id)
                        .slice(0, 3)
                        .map((b) => (
                          <p key={b.id} className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
                            <span className="mr-1 text-xs text-amber-700 dark:text-amber-400">{tr.data(b.il, { day: 'numeric', month: 'short' })}</span>
                            {b.testo}
                          </p>
                        ))}
                    </div>
                  )}
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      <Link href="/" className="block text-center text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
        {tr('Vai all’app ›')}
      </Link>
    </div>
  )
}
