import { getUtente, isTitolare } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { leggiFile } from '@/lib/db/foto'
import { certificato } from '@/lib/certificati'
import { tesserato } from '@/lib/tesserati'

// Il file di un certificato medico. Lo aprono solo: il genitore (o il tesserato stesso) e i gestori del centro.
// Gli allenatori no (vedono solo se è valido). Mai in cache condivise.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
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
  // ?stampa=1 con una foto: una pagina con l'immagine a tutta pagina che apre la stampa (o "Salva come PDF").
  // Un PDF si apre così com'è: si stampa dal visualizzatore del browser.
  if (new URL(req.url).searchParams.get('stampa') && c.tipoFile !== 'application/pdf') {
    const titolo = `Certificato medico · ${t.nome} ${t.cognome}`.replace(/[<>&"]/g, '')
    return new Response(
      `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${titolo}</title>
<style>@page{margin:12mm}body{margin:0;font-family:system-ui,sans-serif}p{margin:0 0 8px;font-size:13px;color:#555}img{display:block;max-width:100%;max-height:calc(100vh - 40px);margin:0 auto;object-fit:contain}@media print{p{display:none}img{max-height:none}}</style></head>
<body><p>${titolo}</p><img src="/api/certificato/${id}" alt="${titolo}" onload="setTimeout(function(){print()},300)"></body></html>`,
      { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } },
    )
  }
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
