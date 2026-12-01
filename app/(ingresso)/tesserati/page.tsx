import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getUtente } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { eta, mieiTesserati } from '@/lib/tesserati'
import { Card } from '@/components/ui'
import { CertificatoForm } from '@/components/certificato-form'
import { statoCertificato, ultimiCertificati } from '@/lib/certificati'

// I miei tesserati: i figli che ho iscritto (o io stesso) nei centri sportivi, con il gruppo in cui sono.
export default function MieiTesseratiPage({ searchParams }: PageProps<'/tesserati'>) {
  return <Elenco searchParams={searchParams} />
}

async function Elenco({ searchParams }: { searchParams: PageProps<'/tesserati'>['searchParams'] }) {
  const utente = await getUtente()
  if (!utente) redirect('/sign-in?redirect_url=/tesserati')
  const [{ iscritti }, tesserati] = await Promise.all([searchParams, mieiTesserati(utente.id)])
  const ids = tesserati.map((t) => t.id)
  const centriIds = [...new Set(tesserati.map((t) => t.centro))]
  const [gruppi, centri, certificati] = await Promise.all([
    sanity.fetch<{ tesserato: string; gruppo: string }[]>(`*[_type == "player" && tesserato in $ids && attivo != false]{tesserato, "gruppo": lega->nome}`, { ids }),
    sanity.fetch<{ _id: string; nome: string }[]>(`*[_type == "centro" && _id in $ids]{_id, nome}`, { ids: centriIds }),
    ultimiCertificati(ids),
  ])
  const nomeCentro = new Map(centri.map((c) => [c._id, c.nome]))

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">🎽 I miei tesserati</h1>
      {iscritti && (
        <p className="rounded-xl bg-green-50 p-3 text-sm text-green-900 dark:bg-green-950 dark:text-green-200">
          ✅ Iscrizione inviata. Il centro vi mette nel gruppo giusto: quando succede, il gruppo compare qui e nell’app.
        </p>
      )}
      {tesserati.length === 0 ? (
        <Card className="text-sm text-zinc-500">Non hai ancora iscritto nessuno. Il centro sportivo ti manda il link d’iscrizione.</Card>
      ) : (
        <ul className="space-y-2">
          {tesserati.map((t) => {
            const suoi = gruppi.filter((g) => g.tesserato === t.id).map((g) => g.gruppo)
            return (
              <li key={t.id}>
                <Card className="space-y-1">
                  <p className="font-semibold">
                    {t.nome} {t.cognome}
                    {t.account === utente.id && <span className="ml-1 text-xs font-normal text-zinc-500">(tu)</span>}
                  </p>
                  <p className="text-sm text-zinc-500">
                    {nomeCentro.get(t.centro) ?? 'Centro sportivo'}
                    {eta(t.dataNascita) != null && ` · ${eta(t.dataNascita)} anni`}
                  </p>
                  <p className="text-sm">{suoi.length ? `👥 ${suoi.join(', ')}` : '⏳ In attesa di un gruppo'}</p>
                  {(() => {
                    const c = certificati.get(t.id)
                    const s = statoCertificato(c)
                    const scade = c ? c.scadenza.split('-').reverse().join('/') : ''
                    return (
                      <div className="space-y-1.5 border-t border-zinc-100 pt-2 dark:border-zinc-800">
                        <p className={`text-sm font-semibold ${s === 'valido' ? 'text-green-700 dark:text-green-400' : s === 'mancante' ? 'text-zinc-500' : 'text-red-600'}`}>
                          🩺{' '}
                          {s === 'mancante'
                            ? 'Certificato medico da caricare'
                            : s === 'scaduto'
                              ? `Certificato scaduto il ${scade}`
                              : s === 'in_scadenza'
                                ? `Certificato in scadenza il ${scade}`
                                : `Certificato valido fino al ${scade}`}
                          {c && (
                            <a href={`/api/certificato/${c.id}`} target="_blank" className="ml-2 font-normal text-zinc-500 underline">
                              vedi
                            </a>
                          )}
                        </p>
                        {s !== 'valido' && <CertificatoForm tesserato={t.id} aperto={s === 'mancante'} />}
                        {s === 'valido' && <CertificatoForm tesserato={t.id} />}
                      </div>
                    )
                  })()}
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      <Link href="/" className="block text-center text-sm font-semibold text-green-700 hover:underline dark:text-green-400">
        Vai all’app ›
      </Link>
    </div>
  )
}
