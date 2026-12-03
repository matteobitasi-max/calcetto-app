import ExcelJS from 'exceljs'
import { getMioCentro } from '@/lib/centro'
import { appartenenze, eta, gruppiDelCentro, tesseratiDelCentro } from '@/lib/tesserati'
import { CARTACEO, statoCertificato, ultimiCertificati } from '@/lib/certificati'
import { addebitiDelCentro } from '@/lib/pagamenti-tesserati'
import { coloraStato, dataExcel, foglioConColonne, rispostaExcel, slug } from '@/lib/excel'

// Gestionale › Tesserati › Scarica: l'elenco dei tesserati con gruppi, contatti, certificato, pagamenti e stato.
export async function GET() {
  const centro = await getMioCentro()
  if (!centro) return new Response('Accedi come gestore del centro.', { status: 401 })
  const [tesserati, gruppi, dove, addebiti] = await Promise.all([tesseratiDelCentro(centro._id), gruppiDelCentro(centro._id), appartenenze(centro._id), addebitiDelCentro(centro._id)])
  const certificati = await ultimiCertificati(tesserati.map((t) => t.id))
  const nomeGruppo = new Map(gruppi.map((g) => [g._id, g.nome]))

  const libro = new ExcelJS.Workbook()
  libro.creator = 'The Cap'
  const foglio = foglioConColonne(libro, 'Tesserati', [
    ['Cognome', 18],
    ['Nome', 16],
    ['Data di nascita', 14],
    ['Età', 6],
    ['Gruppi', 24],
    ['Email', 28],
    ['Telefono', 16],
    ['Genitore / account', 18],
    ['Certificato', 14],
    ['Tipo certificato', 16],
    ['Valido fino al', 14],
    ['Consegnato', 14],
    ['Pagamenti', 14],
    ['Scaduti (€)', 12],
    ['Da pagare (€)', 13],
    ['Stato', 14],
  ])
  for (const t of tesserati) {
    const c = certificati.get(t.id)
    const sc = statoCertificato(c)
    const dubbio = c?.verifica === 'dubbio' && c.tipoFile !== CARTACEO
    const certOk = (sc === 'valido' || sc === 'in_scadenza') && !dubbio
    const suoi = addebiti.filter((a) => a.tesserato === t.id)
    const scaduti = suoi.filter((a) => a.scaduto)
    const daPagare = suoi.filter((a) => a.stato === 'da_pagare' && !a.scaduto)
    const pagOk = scaduti.length === 0
    const riga = foglio.addRow([
      t.cognome,
      t.nome,
      dataExcel(t.dataNascita),
      eta(t.dataNascita),
      (dove.get(t.id) ?? []).map((g) => nomeGruppo.get(g) ?? '').filter(Boolean).join(', ') || 'Da assegnare',
      t.email ?? '',
      t.telefono ?? '',
      t.tutore ? 'Genitore collegato' : t.account ? 'Account suo' : 'Non collegato',
      sc === 'mancante' ? 'Assente' : sc === 'scaduto' ? 'Scaduto' : dubbio ? 'Da controllare' : sc === 'in_scadenza' ? 'In scadenza' : 'Valido',
      c ? (c.tipo === 'agonistico' ? 'Agonistico' : 'Non agonistico') : '',
      dataExcel(c?.scadenza),
      c
        ? c.tipoFile === CARTACEO
          ? 'In segreteria'
          : c.verifica === 'ok'
            ? 'File, verificato'
            : c.verifica === 'approvato'
              ? 'File, controllato'
              : dubbio
                ? `File, da controllare${c.note ? `: ${c.note}` : ''}`
                : 'File caricato'
        : '',
      pagOk ? 'In regola' : `${scaduti.length} scaduti`,
      scaduti.reduce((x, a) => x + a.importo, 0) / 100,
      daPagare.reduce((x, a) => x + a.importo, 0) / 100,
      certOk && pagOk ? 'In regola' : certOk || pagOk ? 'Da sistemare' : 'Da sistemare (tutto)',
    ])
    coloraStato(riga.getCell(9), certOk ? 'ok' : 'ko')
    coloraStato(riga.getCell(13), pagOk ? 'ok' : 'ko')
    coloraStato(riga.getCell(16), certOk && pagOk ? 'ok' : 'ko')
  }
  for (const col of [3, 11]) foglio.getColumn(col).numFmt = 'dd/mm/yyyy'
  for (const col of [14, 15]) foglio.getColumn(col).numFmt = '#,##0.00 €'
  return rispostaExcel(libro, `thecap-tesserati-${slug(centro.nome)}-${new Date().toISOString().slice(0, 10)}.xlsx`)
}
