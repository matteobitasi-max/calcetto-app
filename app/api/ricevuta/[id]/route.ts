import { clerkClient } from '@clerk/nextjs/server'
import { getUtente, isTitolare } from '@/lib/player'
import { sanity } from '@/lib/sanity'
import { tesserato } from '@/lib/tesserati'
import { METODI_MANUALI, euro, ricevuta } from '@/lib/pagamenti-tesserati'

// La ricevuta di un pagamento, pronta da stampare o salvare in PDF. La aprono solo la famiglia (chi paga per il
// tesserato, o il tesserato stesso) e i gestori del centro. Mai in cache condivise.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const utente = await getUtente()
  if (!utente) return new Response('Accesso richiesto', { status: 401 })
  if (!/^[\w-]{36}$/.test(id)) return new Response('Non trovata', { status: 404 })
  const r = await ricevuta(id)
  const t = r ? await tesserato(r.tesserato) : null
  if (!r || !t) return new Response('Non trovata', { status: 404 })
  const famiglia = t.tutore === utente.id || t.account === utente.id || r.intestatario === utente.id
  const gestore =
    !famiglia && ((await sanity.fetch<number>(`count(*[_type == "centro" && _id == $c && $u in gestori])`, { c: r.centro, u: utente.id })) > 0 || (await isTitolare()))
  if (!famiglia && !gestore) return new Response('Non autorizzata', { status: 403 })

  const centro = await sanity.fetch<{ nome: string; ragioneSociale?: string; piva?: string; indirizzo?: string } | null>(
    `*[_type == "centro" && _id == $c][0]{nome, ragioneSociale, piva, indirizzo}`,
    { c: r.centro },
  )
  // chi ha pagato: il nome dell'account (se c'è), altrimenti il genitore o il tesserato
  let pagante = ''
  if (r.intestatario.startsWith('user_')) {
    const u = await (await clerkClient()).users.getUser(r.intestatario).catch(() => null)
    pagante = [u?.firstName, u?.lastName].filter(Boolean).join(' ')
  }
  const metodo = r.metodo === 'stripe' ? 'Pagamento online (carta/SEPA)' : (METODI_MANUALI[r.metodo as keyof typeof METODI_MANUALI] ?? r.metodo)
  const data = new Date(r.il).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })
  const riga = (k: string, v: string) => (v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : '')

  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ricevuta n. ${r.numero}/${r.anno}</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;color:#1c1917;background:#fff;margin:0;padding:32px 16px}
main{max-width:640px;margin:0 auto}
h1{font-size:22px;margin:0 0 4px}
.centro{color:#57534e;font-size:14px;line-height:1.5;margin-bottom:24px}
table{width:100%;border-collapse:collapse;font-size:15px}
th{text-align:left;color:#78716c;font-weight:500;padding:8px 12px 8px 0;width:38%;vertical-align:top}
td{padding:8px 0;border-bottom:1px solid #e7e5e4}
.importo{font-size:28px;font-weight:800;margin:24px 0}
.annullata{border:2px solid #dc2626;color:#dc2626;font-weight:800;padding:8px 12px;border-radius:8px;display:inline-block;margin-bottom:16px}
.nota{color:#78716c;font-size:12px;margin-top:32px}
button{margin-top:24px;padding:10px 18px;border-radius:10px;border:0;background:#f97316;color:#fff;font-weight:700;font-size:15px;cursor:pointer}
@media print{button{display:none}body{padding:0}}
</style></head><body><main>
${r.annullata_il ? '<p class="annullata">RICEVUTA ANNULLATA (pagamento rimborsato)</p>' : ''}
<h1>Ricevuta n. ${r.numero}/${r.anno}</h1>
<div class="centro"><b>${esc(centro?.ragioneSociale || centro?.nome || '')}</b>${centro?.piva ? `<br>P. IVA / C.F. ${esc(centro.piva)}` : ''}${centro?.indirizzo ? `<br>${esc(centro.indirizzo)}` : ''}</div>
<table>
${riga('Data', data)}
${riga('Ricevuto da', pagante)}
${riga('Per', `${t.nome} ${t.cognome}`)}
${riga('Causale', r.causale)}
${riga('Metodo', metodo)}
</table>
<p class="importo">${esc(euro(r.importo))}</p>
<p class="nota">Ricevuta emessa tramite The Cap per conto di ${esc(centro?.ragioneSociale || centro?.nome || 'il centro sportivo')}.</p>
<button onclick="print()">Stampa o salva in PDF</button>
</main></body></html>`
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } })
}
