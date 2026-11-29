import { ProfiloGiocatore } from '../profilo-giocatore'

export default function GiocatorePage({ params }: PageProps<'/giocatori/[id]'>) {
  return (
    <>
      <Profilo params={params} />
    </>
  )
}

async function Profilo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ProfiloGiocatore id={id} />
}
