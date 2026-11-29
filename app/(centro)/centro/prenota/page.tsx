import Link from 'next/link'
import { requireCentro } from '@/lib/centro'
import { salvaPrenotazione } from '@/app/centro-actions'
import { PrenotazioneForm } from '@/components/prenotazione-form'

export default function NuovaPrenotazionePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <Nuova searchParams={searchParams} />
    </>
  )
}

async function Nuova({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [q, centro] = await Promise.all([searchParams, requireCentro()])
  const s = (k: string) => (typeof q[k] === 'string' ? (q[k] as string) : undefined)
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/centro${s('giorno') ? `?giorno=${s('giorno')}` : ''}`} className="text-sm font-medium text-stone-500 hover:underline">
        ‹ Calendario
      </Link>
      <h1 className="text-xl font-extrabold">Nuova prenotazione</h1>
      <PrenotazioneForm centro={centro} action={salvaPrenotazione.bind(null, null)} iniziale={{ giorno: s('giorno'), campo: s('campo'), ora: s('ora'), cliente: s('cliente'), telefono: s('telefono'), email: s('email') }} />
    </div>
  )
}
