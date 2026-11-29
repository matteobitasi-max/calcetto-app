import { salvaGiocatore } from '@/app/actions'
import { requireAdmin } from '@/lib/player'
import { PageTitle } from '@/components/ui'
import { getT } from '@/lib/lingua'
import { PlayerForm } from '../player-form'

export default async function NuovoGiocatorePage() {
  const t = await getT()
  return (
    <>
      <PageTitle>{t('Nuovo giocatore')}</PageTitle>
      <>
        <Form />
      </>
    </>
  )
}

async function Form() {
  const [me, t] = await Promise.all([requireAdmin(), getT()])
  return <PlayerForm action={salvaGiocatore.bind(null, null)} submitLabel={t('Aggiungi alla rosa')} club={!!me.lega.club} />
}
