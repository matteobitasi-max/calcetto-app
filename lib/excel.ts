import 'server-only'
import type ExcelJS from 'exceljs'

// Le esportazioni Excel del gestionale: intestazione arancione, filtri, prima riga ferma, file da scaricare.

export function foglioConColonne(libro: ExcelJS.Workbook, nome: string, colonne: [string, number][]) {
  const foglio = libro.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: 1 }] })
  foglio.columns = colonne.map(([header, width]) => ({ header, width }))
  const testa = foglio.getRow(1)
  testa.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  testa.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF97316' } }
  foglio.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colonne.length } }
  return foglio
}

// Colora una cella di stato: verde (ok), rosso (da sistemare), azzurro (in arrivo).
export function coloraStato(cella: ExcelJS.Cell, tono: 'ok' | 'ko' | 'attesa') {
  const [fondo, testo] = tono === 'ok' ? ['FFDCFCE7', 'FF166534'] : tono === 'ko' ? ['FFFEE2E2', 'FFB91C1C'] : ['FFE0F2FE', 'FF075985']
  cella.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fondo } }
  cella.font = { bold: true, color: { argb: testo } }
}

export async function rispostaExcel(libro: ExcelJS.Workbook, nomeFile: string) {
  const file = await libro.xlsx.writeBuffer()
  return new Response(file as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nomeFile}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}

export const slug = (testo: string) =>
  testo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'centro'

// "2026-12-01" → data di Excel (a mezzogiorno UTC, così non scivola di un giorno)
export const dataExcel = (giorno: string | null | undefined) => (giorno ? new Date(`${giorno.slice(0, 10)}T12:00:00Z`) : null)
