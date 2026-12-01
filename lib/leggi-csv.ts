// Lettura di un CSV (anche da Excel italiano, con ";"), nel browser: import dei giocatori e dei tesserati.
// CSV con ";" o "," e virgolette.
export function leggiCsv(testo: string): string[][] {
  const separatore = (testo.split('\n')[0].match(/;/g)?.length ?? 0) >= (testo.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const righe: string[][] = []
  let riga: string[] = []
  let cella = ''
  let tra = false
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i]
    if (tra) {
      if (c === '"' && testo[i + 1] === '"') {
        cella += '"'
        i++
      } else if (c === '"') tra = false
      else cella += c
    } else if (c === '"') tra = true
    else if (c === separatore) {
      riga.push(cella)
      cella = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && testo[i + 1] === '\n') i++
      riga.push(cella)
      righe.push(riga)
      riga = []
      cella = ''
    } else cella += c
  }
  if (cella || riga.length) {
    riga.push(cella)
    righe.push(riga)
  }
  return righe
}
