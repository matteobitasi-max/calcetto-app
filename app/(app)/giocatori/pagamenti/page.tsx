import { redirect } from 'next/navigation'
import { displayName, requireAdmin } from '@/lib/player'
import { getPlayers } from '@/lib/matches'
import { addebitiDi } from '@/lib/pagamenti-tesserati'
import { Card, PageTitle } from '@/components/ui'
import { SollecitaGruppo } from '@/components/sollecita-gruppo'
import { getT } from '@/lib/lingua'

// Gruppo di un centro sportivo: per l'allenatore, chi del suo gruppo è in regola con le quote (solo lo stato,
// non gli importi) e il sollecito a chi deve ancora pagare.
export default function PagamentiGruppoPage() {
  return <Elenco />
}

async function Elenco() {
  const [me, t] = await Promise.all([requireAdmin(), getT()])
  if (!me.lega.centro) redirect('/giocatori')
  const giocatori = (await getPlayers(me.lega._id)).filter((p) => p.attivo !== false && p.tesserato)
  const addebiti = (await addebitiDi(giocatori.map((p) => p.tesserato!))).filter((a) => a.centro === me.lega.centro)
  const righe = giocatori
    .map((p) => {
      const suoi = addebiti.filter((a) => a.tesserato === p.tesserato)
      const scaduti = suoi.filter((a) => a.scaduto).length
      const daPagare = suoi.filter((a) => a.stato === 'da_pagare').length
      const inArrivo = suoi.filter((a) => a.stato === 'in_attesa').length
      return { p, scaduti, daPagare, inArrivo }
    })
    .sort((a, b) => b.scaduti - a.scaduti || b.daPagare - a.daPagare || displayName(a.p).localeCompare(displayName(b.p)))
  const mancano = righe.filter((r) => r.daPagare > 0).length
  return (
    <div className="space-y-4">
      <PageTitle>💶 {t('Pagamenti del gruppo')}</PageTitle>
      <Card className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">
          {mancano ? t.n(mancano, '{n} tesserato deve ancora pagare', '{n} tesserati devono ancora pagare') : `✅ ${t('Tutti in regola')}`}
        </p>
        {mancano > 0 && <SollecitaGruppo />}
      </Card>
      <ul className="space-y-1.5">
        {righe.map(({ p, scaduti, daPagare, inArrivo }) => (
          <li key={p._id} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-900">
            <span className="truncate font-semibold">{displayName(p)}</span>
            <span className={scaduti ? 'font-semibold text-red-600' : daPagare ? 'text-amber-700 dark:text-amber-400' : inArrivo ? 'text-sky-700' : 'text-green-700 dark:text-green-400'}>
              {scaduti ? t('scaduto') : daPagare ? t('da pagare') : inArrivo ? t('in arrivo') : `✓ ${t('in regola')}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
