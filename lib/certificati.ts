import 'server-only'
import { randomUUID } from 'node:crypto'
import { sql } from './db/supabase'
import { salvaFile } from './db/foto'

// Certificati medici dei tesserati. Il file (foto o PDF) sta nell'archivio privato e si apre solo dal server
// (/api/certificato/<id>) per il centro e per la famiglia; all'allenatore si dice solo se è valido e fino a quando.

export type TipoCertificato = 'non_agonistico' | 'agonistico'
export const NOME_TIPO: Record<TipoCertificato, string> = { non_agonistico: 'Non agonistico', agonistico: 'Agonistico' }
export type StatoCertificato = 'valido' | 'in_scadenza' | 'scaduto' | 'mancante'
export type Certificato = { id: string; tesserato: string; tipo: TipoCertificato; scadenza: string; tipoFile: string; il: string }

// Avviso di scadenza: un mese prima.
export const GIORNI_PREAVVISO = 30
export const TIPI_FILE = ['image/jpeg', 'image/png', 'image/heic', 'image/webp', 'application/pdf']
export const MAX_BYTE = 4.5 * 1024 * 1024

const oggi = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)

export function statoCertificato(c: Pick<Certificato, 'scadenza'> | null | undefined, giorno = oggi()): StatoCertificato {
  if (!c) return 'mancante'
  if (c.scadenza < giorno) return 'scaduto'
  const tra = new Date(Date.parse(`${giorno}T12:00:00Z`) + GIORNI_PREAVVISO * 86_400_000).toISOString().slice(0, 10)
  return c.scadenza <= tra ? 'in_scadenza' : 'valido'
}

type Riga = { id: string; tesserato: string; tipo: TipoCertificato; scadenza: Date | string; tipo_file: string; il: Date }
const daRiga = (r: Riga): Certificato => ({
  id: r.id,
  tesserato: r.tesserato,
  tipo: r.tipo,
  scadenza: typeof r.scadenza === 'string' ? r.scadenza.slice(0, 10) : r.scadenza.toISOString().slice(0, 10),
  tipoFile: r.tipo_file,
  il: new Date(r.il).toISOString(),
})

// L'ultimo certificato caricato per ogni tesserato.
export async function ultimiCertificati(tesserati: string[]): Promise<Map<string, Certificato>> {
  if (!tesserati.length) return new Map()
  const righe = await sql()<Riga[]>`
    select distinct on (tesserato) id, tesserato, tipo, scadenza, tipo_file, il
    from certificati where tesserato in ${sql()(tesserati)} order by tesserato, il desc`
  return new Map(righe.map((r) => [r.tesserato, daRiga(r)]))
}

export async function certificato(id: string) {
  const [r] = await sql()<(Riga & { file: string })[]>`select id, tesserato, tipo, scadenza, tipo_file, il, file from certificati where id = ${id}`
  return r ? { ...daRiga(r), file: r.file } : null
}

export async function salvaCertificato(c: { tesserato: string; tipo: TipoCertificato; scadenza: string; dati: Buffer; tipoFile: string; caricatoDa: string }) {
  const id = randomUUID()
  const file = `certificato-${id}`
  await salvaFile(file, c.dati, c.tipoFile)
  await sql()`insert into certificati (id, tesserato, tipo, scadenza, file, tipo_file, caricato_da)
    values (${id}, ${c.tesserato}, ${c.tipo}, ${c.scadenza}, ${file}, ${c.tipoFile}, ${c.caricatoDa})`
  return id
}

// Certificato consegnato in segreteria (cartaceo): il centro lo spunta a mano con tipo e scadenza, senza file.
export const CARTACEO = 'cartaceo'
export const haFile = (c: Pick<Certificato, 'tipoFile'> | null | undefined) => !!c && c.tipoFile !== CARTACEO

export async function segnaCertificatoAMano(c: { tesserato: string; tipo: TipoCertificato; scadenza: string; segnatoDa: string }) {
  const id = randomUUID()
  await sql()`insert into certificati (id, tesserato, tipo, scadenza, file, tipo_file, caricato_da)
    values (${id}, ${c.tesserato}, ${c.tipo}, ${c.scadenza}, '', ${CARTACEO}, ${c.segnatoDa})`
  return id
}

// Toglie la spunta: cancella i certificati segnati a mano di quel tesserato (quelli con il file restano).
export async function togliCertificatoAMano(tesserato: string) {
  await sql()`delete from certificati where tesserato = ${tesserato} and tipo_file = ${CARTACEO}`
}

// I certificati (gli ultimi di ogni tesserato) che scadono entro il preavviso, o già scaduti, non ancora avvisati oggi.
export async function certificatiDaAvvisare() {
  const righe = await sql()<(Riga & { centro: string; nome: string; tutore: string | null; account: string | null })[]>`
    select c.id, c.tesserato, c.tipo, c.scadenza, c.tipo_file, c.il, t.centro, t.nome, t.tutore, t.account
    from (select distinct on (tesserato) * from certificati order by tesserato, il desc) c
    join tesserati t on t.id = c.tesserato and t.eliminato is null
    where c.scadenza <= (current_date + ${GIORNI_PREAVVISO}::int)
      and (c.avvisato is null or (c.scadenza < current_date and c.avvisato < c.scadenza))`
  return righe.map((r) => ({ ...daRiga(r), centro: r.centro, nome: r.nome, tutore: r.tutore, account: r.account }))
}

export async function segnaAvvisato(id: string) {
  await sql()`update certificati set avvisato = current_date where id = ${id}`
}
