import { getUtente, isTitolare } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { leggiFile } from '@/lib/db/foto'
import { certificato } from '@/lib/certificati'
import { tesserato } from '@/lib/tesserati'

// Il file di un certificato medico. Lo aprono solo: il genitore (o il tesserato stesso) e i gestori del centro.
// Gli allenatori no (vedono solo se è valido). Mai in cache condivise.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const utente = await getUtente()
  if (!utente) return new Response('Accesso richiesto', { status: 401 })
  if (!/^[\w-]{36}$/.test(id)) return new Response('Non trovato', { status: 404 })
  const c = await certificato(id)
  const t = c ? await tesserato(c.tesserato) : null
  if (!c || !t) return new Response('Non trovato', { status: 404 })
  const famiglia = t.tutore === utente.id || t.account === utente.id
  const gestore =
    !famiglia && ((await sanity.fetch<number>(`count(*[_type == "centro" && _id == $c && $u in gestori])`, { c: t.centro, u: utente.id })) > 0 || (await isTitolare()))
  if (!famiglia && !gestore) return new Response('Non autorizzato', { status: 403 })
  const file = await leggiFile(c.file)
  if (!file) return new Response('File non trovato', { status: 404 })
  const estensione = c.tipoFile === 'application/pdf' ? 'pdf' : (c.tipoFile.split('/')[1] ?? 'jpg')
  return new Response(new Uint8Array(file.dati), {
    headers: {
      'Content-Type': c.tipoFile,
      'Content-Disposition': `inline; filename="certificato-${t.cognome}-${t.nome}.${estensione}"`.replace(/[^\x20-\x7e]/g, ''),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
