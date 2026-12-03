import ExcelJS from 'exceljs'
import { getMioCentro } from '@/lib/centro'
import { sql } from '@/lib/db/supabase'
import { appartenenze, gruppiDelCentro, tesseratiDelCentro } from '@/lib/tesserati'
import { METODI_MANUALI, addebitiDelCentro, quoteDelCentro } from '@/lib/pagamenti-tesserati'
import { versamentiDelCentro } from '@/lib/versamenti'
import { coloraStato, dataExcel, foglioConColonne, rispostaExcel, slug } from '@/lib/excel'

// Gestionale › Quote › Scarica: ogni voce da pagare (saldata o no, con metodo e data del pagamento, solleciti)
// e un foglio di riepilogo per quota.
export async function GET() {
  const centro = await getMioCentro()
  if (!centro) return new Response('Accedi come gestore del centro.', { status: 401 })
  const [addebiti, quote, tesserati, gruppi, dove, pagamenti, versati] = await Promise.all([
    addebitiDelCentro(centro._id),
    quoteDelCentro(centro._id),
    tesseratiDelCentro(centro._id),
    gruppiDelCentro(centro._id),
    appartenenze(centro._id),
    sql()<{ id: string; addebito: string; metodo: string; importo: number; commissione: number }[]>`select distinct on (addebito) id, addebito, metodo, importo, commissione from pagamenti where centro = ${centro._id} and stato = 'riuscito' and rimborsato < importo order by addebito, il desc`,
    // la data del bonifico di Stripe che contiene ogni pagamento in app (se Stripe non risponde, la colonna resta vuota)
    versamentiDelCentro(centro._id, 50).catch(() => null),
  ])
  const versatoIl = new Map((versati?.versamenti ?? []).flatMap((v) => v.righe.filter((r) => r.pagamento).map((r) => [r.pagamento!, { il: v.arrivo, arrivato: v.stato === 'pagato' }] as const)))
  const chi = new Map(tesserati.map((t) => [t.id, t]))
  const nomeGruppo = new Map(gruppi.map((g) => [g._id, g.nome]))
  const pagamentoDi = new Map(pagamenti.map((p) => [p.addebito, p]))
  const nomeMetodo = (m?: string) => (!m ? '' : m === 'stripe' ? 'App (carta/SEPA)' : (METODI_MANUALI[m as keyof typeof METODI_MANUALI] ?? m))

  const libro = new ExcelJS.Workbook()
  libro.creator = 'The Cap'
  const foglio = foglioConColonne(libro, 'Pagamenti', [
    ['Cognome', 18],
    ['Nome', 16],
    ['Gruppi', 22],
    ['Voce', 34],
    ['Importo (€)', 12],
    ['Scadenza', 12],
    ['Stato', 14],
    ['Scaduto', 9],
    ['Pagato il', 12],
    ['Metodo', 16],
    ['Commissione (€)', 15],
    ['Netto (€)', 11],
    ['Versato in banca', 16],
    ['Solleciti', 9],
    ['Ultimo sollecito', 15],
  ])
  const ordinati = [...addebiti].sort((a, b) => {
    const x = chi.get(a.tesserato)
    const y = chi.get(b.tesserato)
    return `${x?.cognome} ${x?.nome}`.localeCompare(`${y?.cognome} ${y?.nome}`, 'it') || a.scadenza.localeCompare(b.scadenza)
  })
  for (const a of ordinati) {
    const t = chi.get(a.tesserato)
    const p = pagamentoDi.get(a.id)
    const v = p ? versatoIl.get(p.id) : undefined
    const riga = foglio.addRow([
      t?.cognome ?? '',
      t?.nome ?? '',
      (dove.get(a.tesserato) ?? []).map((g) => nomeGruppo.get(g) ?? '').filter(Boolean).join(', '),
      a.descrizione,
      a.importo / 100,
      dataExcel(a.scadenza),
      a.stato === 'pagato' ? 'Saldato' : a.stato === 'in_attesa' ? 'In arrivo' : 'Non saldato',
      a.scaduto ? 'Sì' : '',
      a.pagatoIl ? new Date(a.pagatoIl) : null,
      nomeMetodo(p?.metodo),
      p ? p.commissione / 100 : null,
      p ? (p.importo - p.commissione) / 100 : null,
      v ? (v.arrivato ? new Date(`${v.il}T12:00:00Z`) : `in arrivo il ${v.il.split('-').reverse().join('/')}`) : p?.metodo === 'stripe' ? 'da versare' : null,
      a.solleciti || '',
      a.sollecitatoIl ? new Date(a.sollecitatoIl) : null,
    ])
    coloraStato(riga.getCell(7), a.stato === 'pagato' ? 'ok' : a.stato === 'in_attesa' ? 'attesa' : 'ko')
  }
  for (const col of [5, 11, 12]) foglio.getColumn(col).numFmt = '#,##0.00 €'
  for (const col of [6, 9, 13, 15]) foglio.getColumn(col).numFmt = 'dd/mm/yyyy'

  // riepilogo per quota (e le richieste fuori quota insieme)
  const riepilogo = foglioConColonne(libro, 'Riepilogo quote', [
    ['Quota', 30],
    ['A chi', 20],
    ['Ricorrenza', 14],
    ['Saldati', 9],
    ['Non saldati', 11],
    ['Incassato (€)', 14],
    ['Da incassare (€)', 15],
  ])
  const voci = [...quote.map((q) => ({ id: q.id as string | null, nome: q.attiva ? q.nome : `${q.nome} (tolta)`, a: q.gruppo ? (nomeGruppo.get(q.gruppo) ?? 'Gruppo') : 'Tutti', ricorrenza: q.ricorrenza === 'mensile' ? 'Ogni mese' : 'Una volta' })), { id: null, nome: 'Richieste di pagamento', a: '', ricorrenza: '' }]
  for (const v of voci) {
    const sue = addebiti.filter((a) => a.quota === v.id)
    if (!sue.length) continue
    const saldate = sue.filter((a) => a.stato === 'pagato')
    riepilogo.addRow([v.nome, v.a, v.ricorrenza, saldate.length, sue.length - saldate.length, saldate.reduce((x, a) => x + a.importo, 0) / 100, sue.filter((a) => a.stato !== 'pagato').reduce((x, a) => x + a.importo, 0) / 100])
  }
  for (const col of [6, 7]) riepilogo.getColumn(col).numFmt = '#,##0.00 €'
  // i bonifici di Stripe sul conto, riga per riga (per spuntare l'estratto conto)
  if (versati?.versamenti.length) {
    const fv = foglioConColonne(libro, 'Versamenti Stripe', [
      ['Accredito', 12],
      ['Stato', 14],
      ['Bonifico (€)', 13],
      ['Pagato il', 12],
      ['Tesserato', 22],
      ['Voce', 34],
      ['Lordo (€)', 11],
      ['Commissione (€)', 15],
      ['Netto (€)', 11],
    ])
    const stato = { pagato: 'Accreditato', in_viaggio: 'In arrivo', in_attesa: 'In preparazione', fallito: 'Non riuscito', annullato: 'Annullato' } as const
    for (const v of versati.versamenti) {
      const arrivo = new Date(`${v.arrivo}T12:00:00Z`)
      for (const r of v.righe) fv.addRow([arrivo, stato[v.stato], v.importo / 100, r.il ? new Date(r.il) : null, r.nome, r.voce, r.lordo / 100, r.commissione / 100, r.netto / 100])
      for (const x of v.altro) fv.addRow([arrivo, stato[v.stato], v.importo / 100, null, '', x.descrizione, null, null, x.importo / 100])
    }
    for (const col of [1, 4]) fv.getColumn(col).numFmt = 'dd/mm/yyyy'
    for (const col of [3, 7, 8, 9]) fv.getColumn(col).numFmt = '#,##0.00 €'
  }
  return rispostaExcel(libro, `thecap-quote-${slug(centro.nome)}-${new Date().toISOString().slice(0, 10)}.xlsx`)
}
