import 'server-only'
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

// Segreti da tenere nell'archivio (token di Google, chiavi di Satispay…): cifrati con AES-256-GCM, chiave
// derivata da CLERK_SECRET_KEY (niente da configurare; se quel segreto cambia, i collegamenti vanno rifatti).
// `scopo` separa le chiavi: un segreto cifrato per uno scopo non si decifra con un altro.

const segreto = () => {
  const s = process.env.CLERK_SECRET_KEY
  if (!s) throw new Error('CLERK_SECRET_KEY mancante')
  return s
}
const chiave = (scopo: string) => Buffer.from(hkdfSync('sha256', segreto(), 'the-cap', `cifra:${scopo}`, 32))

export function cifra(testo: string, scopo: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', chiave(scopo), iv)
  const dati = Buffer.concat([c.update(testo, 'utf8'), c.final()])
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), dati.toString('base64')].join(':')
}

export function decifra(cifrato: string, scopo: string) {
  const [v, iv, tag, dati] = cifrato.split(':')
  if (v !== 'v1') throw new Error('Formato non valido')
  const d = createDecipheriv('aes-256-gcm', chiave(scopo), Buffer.from(iv, 'base64'))
  d.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(dati, 'base64')), d.final()]).toString('utf8')
}

// Un messaggio firmato (es. lo "state" di un collegamento OAuth): dati in chiaro + firma, con scadenza.
export function firma(dati: Record<string, unknown>, scopo: string, minuti = 20) {
  const corpo = Buffer.from(JSON.stringify({ ...dati, scade: Date.now() + minuti * 60_000 })).toString('base64url')
  const f = createHmac('sha256', chiave(`firma:${scopo}`)).update(corpo).digest('base64url')
  return `${corpo}.${f}`
}

export function leggiFirmato<T>(testo: string | null, scopo: string): T | null {
  if (!testo) return null
  const [corpo, f] = testo.split('.')
  if (!corpo || !f) return null
  const atteso = Buffer.from(createHmac('sha256', chiave(`firma:${scopo}`)).update(corpo).digest('base64url'))
  const dato = Buffer.from(f)
  if (atteso.length !== dato.length || !timingSafeEqual(atteso, dato)) return null
  try {
    const d = JSON.parse(Buffer.from(corpo, 'base64url').toString()) as T & { scade: number }
    return d.scade > Date.now() ? d : null
  } catch {
    return null
  }
}
