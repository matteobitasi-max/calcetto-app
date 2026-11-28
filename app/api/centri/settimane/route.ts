import { sanity } from '@/lib/sanity'
import { getUtente } from '@/lib/player'
import { giorniSerie, settimaneLibere } from '@/lib/centro-app'
import type { Centro } from '@/lib/centro'

// Prenotazione fissa, prima di salvare: settimana per settimana (fino a 3 mesi) il campo è libero a quell'ora?
export async function GET(request: Request) {
  if (!(await getUtente())) return Response.json({ error: 'Non autorizzato' }, { status: 401 })
  const q = new URL(request.url).searchParams
  const id = q.get('centro') ?? ''
  const gruppo = q.get('gruppo') ?? ''
  const giorno = q.get('giorno') ?? ''
  const ora = q.get('ora') ?? ''
  const fine = q.get('fine') ?? ''
  const ogni = q.get('ogni') === '2' ? 2 : 1
  const durata = Math.min(300, Math.max(30, Math.ceil((Number(q.get('durata')) || 60) / 30) * 30))
  if (!/^[\w-]{1,80}$/.test(id) || !/^\d{1,2}-[01]$/.test(gruppo) || !/^\d{4}-\d{2}-\d{2}$/.test(giorno) || !/^\d{2}:\d{2}$/.test(ora)) return Response.json({ settimane: [] })
  const centro = await sanity.fetch<Centro | null>(
    `*[_type == "centro" && _id == $id && verifica == "approvato"][0]{_id, "apre": coalesce(apre, "08:00"), "chiude": coalesce(chiude, "24:00"), "campi": coalesce(campi, []), orari, "chiusure": coalesce(chiusure, []), soloOreIntere}`,
    { id },
  )
  if (!centro) return Response.json({ settimane: [] })
  const giorni = giorniSerie(giorno, ogni, /^\d{4}-\d{2}-\d{2}$/.test(fine) ? fine : undefined)
  return Response.json({ settimane: await settimaneLibere(centro, gruppo, giorni, ora, durata) })
}
