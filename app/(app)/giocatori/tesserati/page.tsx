import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/player'
import { appartenenze, eta, gruppiDelCentro, tesseratiDelCentro } from '@/lib/tesserati'
import { aggiungiTesseratoAlGruppo } from '@/app/tesserati-actions'
import { Card, PageTitle } from '@/components/ui'
import { SubmitButton } from '@/components/submit-button'
import { getT } from '@/lib/lingua'

// Gruppo di un centro sportivo (es. "Under 12"): l'allenatore aggiunge al suo gruppo i tesserati del centro.
// In cima quelli ancora senza gruppo; poi gli altri (un tesserato può stare in più gruppi).
export default function TesseratiGruppoPage({ searchParams }: PageProps<'/giocatori/tesserati'>) {
  return <Elenco searchParams={searchParams} />
}

async function Elenco({ searchParams }: { searchParams: PageProps<'/giocatori/tesserati'>['searchParams'] }) {
  const [me, t, { q }] = await Promise.all([requireAdmin(), getT(), searchParams])
  if (!me.lega.centro) redirect('/giocatori')
  const [tesserati, dove, gruppi] = await Promise.all([tesseratiDelCentro(me.lega.centro), appartenenze(me.lega.centro), gruppiDelCentro(me.lega.centro)])
  const nomeGruppo = new Map(gruppi.map((g) => [g._id, g.nome]))
  const cerca = typeof q === 'string' ? q.trim().toLowerCase() : ''
  const fuori = tesserati
    .filter((x) => !(dove.get(x.id) ?? []).includes(me.lega._id))
    .filter((x) => !cerca || `${x.nome} ${x.cognome}`.toLowerCase().includes(cerca))
    .sort((a, b) => Number((dove.get(a.id) ?? []).length > 0) - Number((dove.get(b.id) ?? []).length > 0))

  return (
    <div className="space-y-4">
      <PageTitle>🎽 {t('Tesserati del centro')}</PageTitle>
      <form className="flex gap-2">
        <input name="q" defaultValue={cerca} placeholder={t('Cerca per nome…')} className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
      </form>
      {fuori.length === 0 ? (
        <Card className="text-sm text-zinc-500">{t('Nessun tesserato da aggiungere.')}</Card>
      ) : (
        <ul className="space-y-1.5">
          {fuori.map((x) => {
            const suoi = (dove.get(x.id) ?? []).map((g) => nomeGruppo.get(g)).filter(Boolean)
            return (
              <li key={x.id} className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {x.nome} {x.cognome}
                  </span>
                  <span className="block truncate text-xs text-zinc-500">
                    {eta(x.dataNascita) != null ? t('{n} anni', { n: eta(x.dataNascita)! }) : ''}
                    {suoi.length ? ` · ${suoi.join(', ')}` : ` · ${t('senza gruppo')}`}
                  </span>
                </span>
                <form action={aggiungiTesseratoAlGruppo.bind(null, x.id)}>
                  <SubmitButton className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-semibold text-white">{t('Aggiungi')}</SubmitButton>
                </form>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
