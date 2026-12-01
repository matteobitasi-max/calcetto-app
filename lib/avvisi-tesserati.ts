import 'server-only'
import { sanity } from './sanity'
import { inviaAUtenti } from './push'
import { certificatiDaAvvisare, segnaAvvisato } from './certificati'
import { allineaAddebiti, sollecitiAutomatici } from './pagamenti-tesserati'

// Avvisi automatici dei tesserati, dal controllo programmato (app/api/cron/promemoria):
// certificato medico in scadenza (un mese prima) e scaduto, alla famiglia e al centro.
export async function avvisiCertificati(oggi = new Date().toISOString().slice(0, 10)) {
  const lista = await certificatiDaAvvisare()
  if (!lista.length) return 0
  const centri = [...new Set(lista.map((c) => c.centro))]
  const gestori = new Map(
    (await sanity.fetch<{ _id: string; gestori?: string[] }[]>(`*[_type == "centro" && _id in $ids]{_id, gestori}`, { ids: centri })).map((c) => [c._id, c.gestori ?? []]),
  )
  for (const c of lista) {
    const scaduto = c.scadenza < oggi
    const data = c.scadenza.split('-').reverse().join('/')
    const famiglia = c.tutore ?? c.account
    const titolo = scaduto ? `🩺 Certificato scaduto: ${c.nome}` : `🩺 Certificato in scadenza: ${c.nome}`
    if (famiglia) {
      await inviaAUtenti([famiglia], {
        title: titolo,
        body: scaduto ? `È scaduto il ${data}: carica quello nuovo per continuare ad allenarsi.` : `Scade il ${data}: carica quello nuovo quando ce l'hai.`,
        url: '/tesserati',
        tag: `certificato-${c.tesserato}`,
      }).catch(() => undefined)
    }
    const g = gestori.get(c.centro) ?? []
    if (g.length) await inviaAUtenti(g, { title: titolo, body: `${scaduto ? 'Scaduto' : 'Scade'} il ${data}.`, url: '/centro/tesserati', tag: `certificato-${c.tesserato}` }).catch(() => undefined)
    await segnaAvvisato(c.id)
  }
  return lista.length
}

// Tutti gli avvisi dei tesserati (il controllo programmato li chiama una volta l'ora).
export async function avvisiTesserati(ora: Date) {
  const certificati = await avvisiCertificati(ora.toISOString().slice(0, 10))
  // le quote mensili del nuovo mese (e quelle di chi è entrato in un gruppo), poi i solleciti di chi non ha pagato
  const addebiti = await allineaAddebiti().catch((e) => (console.error('addebiti', e), 0))
  const solleciti = await sollecitiAutomatici().catch((e) => (console.error('solleciti', e), 0))
  return { certificati, addebiti, solleciti }
}
