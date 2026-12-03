import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import sharp from 'sharp'
import type { TipoCertificato } from './certificati'

// Lettura automatica del certificato medico appena caricato (Claude, API di Anthropic): tipo, data di rilascio,
// scadenza, intestatario. Il file va solo ad Anthropic per la lettura e non si salva altrove (vedi la privacy).
// Non garantisce che il certificato sia autentico: legge e confronta, i dubbi li vede il centro.

export type Letto = {
  certificato: boolean // è davvero un certificato medico sportivo
  leggibile: boolean
  intestatario: string | null
  dataNascita: string | null // AAAA-MM-GG
  tipo: TipoCertificato | null
  rilascio: string | null
  scadenza: string | null
  medico: string | null
  note: string | null
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['certificato', 'leggibile', 'intestatario', 'data_nascita', 'tipo', 'data_rilascio', 'scadenza', 'medico', 'note'],
  properties: {
    certificato: { type: 'boolean', description: 'true se il documento è un certificato medico di idoneità sportiva (agonistica o non agonistica)' },
    leggibile: { type: 'boolean', description: 'false se il documento è sfocato, tagliato o i dati principali non si leggono con sicurezza' },
    intestatario: { type: ['string', 'null'], description: 'nome e cognome della persona a cui è intestato' },
    data_nascita: { type: ['string', 'null'], description: "data di nascita dell'intestatario, AAAA-MM-GG" },
    tipo: { anyOf: [{ type: 'string', enum: ['agonistico', 'non_agonistico'] }, { type: 'null' }] },
    data_rilascio: { type: ['string', 'null'], description: 'data di rilascio o della visita, AAAA-MM-GG' },
    scadenza: { type: ['string', 'null'], description: 'data di scadenza scritta sul certificato, AAAA-MM-GG; null se non è scritta' },
    medico: { type: ['string', 'null'], description: 'medico o struttura che lo ha rilasciato' },
    note: { type: ['string', 'null'], description: 'in italiano, breve: cosa non torna o non si legge (null se tutto chiaro)' },
  },
} as const

const ISTRUZIONI = `Leggi il documento allegato: dovrebbe essere un certificato medico sportivo italiano (idoneità agonistica o non agonistica, oppure attività ludico-motoria/non agonistica).
Estrai solo ciò che è scritto, senza inventare. Le date in formato AAAA-MM-GG. Se una data è ambigua o non si legge, mettila a null e spiegalo nelle note.
"tipo": "agonistico" solo se è un certificato di idoneità agonistica (di solito con lo sport indicato e rilasciato da un medico dello sport); altrimenti "non_agonistico".
Se il documento non è un certificato medico (es. un documento d'identità, una ricevuta, una foto qualsiasi) metti certificato=false.`

const GIORNO = /^\d{4}-\d{2}-\d{2}$/
const data = (v: unknown) => (typeof v === 'string' && GIORNO.test(v) && !Number.isNaN(Date.parse(v)) ? v : null)
const testo = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : null)

// Le foto si rimpiccioliscono (meno costo, stessa leggibilità); le HEIC dell'iPhone si convertono se si può.
async function contenuto(dati: Buffer, mime: string): Promise<Anthropic.Beta.BetaContentBlockParam | null> {
  if (mime === 'application/pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: dati.toString('base64') } }
  try {
    const jpg = await sharp(dati).rotate().resize(2000, 2000, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpg.toString('base64') } }
  } catch {
    return null // formato che non si riesce ad aprire (es. HEIC senza supporto): lo controlla il centro
  }
}

// null = lettura non disponibile (chiave mancante, errore, rifiuto): si va avanti con i dati scritti a mano.
export async function leggiCertificato(dati: Buffer, mime: string): Promise<Letto | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null
  const file = await contenuto(dati, mime)
  if (!file) return null
  try {
    const client = new Anthropic({ timeout: 60_000, maxRetries: 1 })
    const risposta = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [file, { type: 'text', text: ISTRUZIONI }] }],
    })
    if (risposta.stop_reason === 'refusal' || risposta.stop_reason === 'max_tokens') return null
    const blocco = risposta.content.find((b) => b.type === 'text')
    if (!blocco || blocco.type !== 'text') return null
    const r = JSON.parse(blocco.text) as Record<string, unknown>
    return {
      certificato: r.certificato === true,
      leggibile: r.leggibile === true,
      intestatario: testo(r.intestatario),
      dataNascita: data(r.data_nascita),
      tipo: r.tipo === 'agonistico' || r.tipo === 'non_agonistico' ? r.tipo : null,
      rilascio: data(r.data_rilascio),
      scadenza: data(r.scadenza),
      medico: testo(r.medico),
      note: testo(r.note),
    }
  } catch (e) {
    console.error('lettura certificato', e instanceof Error ? e.message : e)
    return null
  }
}

// La scadenza: quella scritta, altrimenti un anno dal rilascio (la regola dei certificati sportivi).
export function scadenzaDa(l: Letto): string | null {
  if (l.scadenza) return l.scadenza
  if (!l.rilascio) return null
  const d = new Date(`${l.rilascio}T12:00:00Z`)
  d.setUTCFullYear(d.getUTCFullYear() + 1)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

const pulito = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

// Il nome sul certificato è quello del tesserato? (ordine libero, accenti e secondi nomi non contano)
export function stessoNome(intestatario: string, nome: string, cognome: string) {
  const parole = new Set(pulito(intestatario))
  return [...pulito(nome).slice(0, 1), ...pulito(cognome)].every((p) => parole.has(p))
}
