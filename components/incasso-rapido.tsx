import { incassaParziale, pagatoVeloce, segnaPagato } from '@/app/centro-actions'
import { ActionForm } from './action-form'
import { SubmitButton } from './submit-button'
import { METODI, NOME_METODO, incassato, residuo, type Metodo, type Prenotazione } from '@/lib/centro'

const euro = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)

// Incassare in modo semplice: un pulsante grande "✓ Pagato" (metodo abituale del centro, un tocco) e, sotto
// "altro", gli altri metodi o un incasso parziale (es. 40 € in contanti, poi il resto con il POS).
export function IncassoRapido({ p, abituale, compatto = false }: { p: Prenotazione; abituale: Metodo; compatto?: boolean }) {
  if (p.pagato) return null
  const gia = incassato(p)
  const manca = residuo(p)
  const nomeAbituale = NOME_METODO[abituale].split(' ').slice(1).join(' ')
  return (
    <div className={`space-y-1.5 ${compatto ? '' : 'w-full'}`}>
      {gia > 0 && (
        <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
          {euro(gia)} su {euro(p.prezzo ?? 0)} · mancano {euro(manca)}
        </p>
      )}
      <div className="flex items-stretch gap-1.5">
        <form action={pagatoVeloce.bind(null, p._id)} className="flex-1">
          <SubmitButton className="h-full w-full rounded-xl bg-green-600 px-3 py-2 text-sm font-bold text-white hover:bg-green-700">
            ✓ Pagato{gia > 0 ? ` ${euro(manca)}` : ''} · {nomeAbituale}
          </SubmitButton>
        </form>
        <details className="group relative">
          <summary className="flex h-full cursor-pointer list-none items-center rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-600 dark:border-zinc-700 dark:text-zinc-300 [&::-webkit-details-marker]:hidden">
            altro
          </summary>
          <div className="absolute right-0 z-30 mt-1 w-64 space-y-2 rounded-xl border border-stone-200 bg-white p-3 text-stone-900 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
            <p className="text-xs font-semibold text-stone-500">Tutto{gia > 0 ? ' il resto' : ''} con</p>
            <div className="grid grid-cols-2 gap-1.5">
              {METODI.filter((m) => m !== abituale).map((m) => (
                <form key={m} action={segnaPagato.bind(null, p._id, m)}>
                  <SubmitButton className="w-full rounded-lg border border-green-600 px-2 py-1.5 text-xs font-bold text-green-800 dark:text-green-300">{NOME_METODO[m]}</SubmitButton>
                </form>
              ))}
            </div>
            <p className="pt-1 text-xs font-semibold text-stone-500">Solo una parte</p>
            <ActionForm action={incassaParziale.bind(null, p._id)} className="flex gap-1.5">
              <input name="importo" inputMode="decimal" required placeholder="€" className="w-16 rounded-lg border border-stone-300 px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
              <select name="metodo" defaultValue={abituale} className="min-w-0 flex-1 rounded-lg border border-stone-300 px-1 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950">
                {METODI.map((m) => (
                  <option key={m} value={m}>
                    {NOME_METODO[m]}
                  </option>
                ))}
              </select>
              <SubmitButton className="rounded-lg bg-stone-900 px-2 py-1 text-xs font-bold text-white dark:bg-white dark:text-zinc-900">Incassa</SubmitButton>
            </ActionForm>
          </div>
        </details>
      </div>
    </div>
  )
}
