import ExcelJS from 'exceljs'
import { getMioCentro } from '@/lib/centro'
import { gruppiDelCentro } from '@/lib/tesserati'

// Il modello Excel per importare i tesserati nel gestionale: colonne pronte, data di nascita come data e
// un menu a tendina per il Gruppo con i gruppi già creati dal centro.
export async function GET() {
  const centro = await getMioCentro()
  if (!centro) return new Response('Accedi come gestore del centro per scaricare il modello.', { status: 401 })
  const gruppi = (await gruppiDelCentro(centro._id)).map((g) => g.nome)

  const libro = new ExcelJS.Workbook()
  libro.creator = 'The Cap'
  const foglio = libro.addWorksheet('Tesserati', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  foglio.columns = (
    [
      ['Nome *', 18],
      ['Cognome *', 20],
      ['Data di nascita', 16],
      ['Email', 30],
      ['Telefono', 16],
      ['Gruppo', 22],
    ] as const
  ).map(([header, width]) => ({ header, width }))
  const intestazione = foglio.getRow(1)
  intestazione.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  intestazione.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF97316' },
  }
  foglio.getColumn(3).numFmt = 'dd/mm/yyyy'
  foglio.getColumn(5).numFmt = '@' // il telefono resta testo (lo zero e il + non si perdono)

  // il menu dei gruppi, da un foglio nascosto
  const elenchi = libro.addWorksheet('Gruppi', { state: 'veryHidden' })
  gruppi.forEach((g, i) => (elenchi.getCell(i + 1, 1).value = g))
  for (let riga = 2; riga <= 501; riga++) {
    if (gruppi.length)
      foglio.getCell(`F${riga}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`Gruppi!$A$1:$A$${gruppi.length}`],
        showErrorMessage: true,
        errorStyle: 'warning',
        errorTitle: 'Gruppo',
        error: 'Scegli un gruppo dal menu (o lascia vuoto: lo assegni dopo).',
      }
    foglio.getCell(`C${riga}`).dataValidation = {
      type: 'date',
      operator: 'between',
      allowBlank: true,
      formulae: [new Date('1930-01-01'), new Date('2030-12-31')],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Data di nascita',
      error: 'Scrivi la data come 12/03/2015.',
    }
  }

  const istruzioni = libro.addWorksheet('Istruzioni')
  istruzioni.getColumn(1).width = 110
  ;[
    `Modello per importare i tesserati di "${centro.nome}" (The Cap).`,
    '',
    'Obbligatori: Nome e Cognome.',
    'Data di nascita: come 12/03/2015.',
    'Email e Telefono: per i minori quelli del genitore. Ognuno riceve un invito personale da mandare alla famiglia.',
    gruppi.length
      ? `Gruppo: scegli dal menu (${gruppi.join(', ')}). Se lo lasci vuoto il tesserato va in "Da assegnare".`
      : 'Gruppo: non hai ancora creato gruppi. Lascia vuoto: i tesserati vanno in "Da assegnare".',
    '',
    'Chi è già tesserato (stesso nome, cognome e data di nascita) non viene duplicato.',
    'Compila il foglio "Tesserati", salva e trascina il file nel riquadro del gestionale.',
  ].forEach((testo, i) => (istruzioni.getCell(i + 1, 1).value = testo))
  istruzioni.getRow(1).font = { bold: true, size: 13 }

  const file = await libro.xlsx.writeBuffer()
  const nome = `thecap-tesserati-${
    centro.nome
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'centro'
  }.xlsx`
  return new Response(file as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nome}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
