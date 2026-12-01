import 'server-only'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { sql } from './db/supabase'
import { sanity } from './sanity'
import { eta, registraConsenso, type Tesserato } from './tesserati'

// Inviti personali dei tesserati (/invito-tesserato/<codice>):
// - "genitore": dall'import Excel del centro. Chi lo apre diventa il genitore del tesserato (o, se maggiorenne,
//   il tesserato stesso): da lì risponde alle convocazioni, paga, carica il certificato.
// - "figlio": il genitore invita il figlio a collegare il suo account (calendario, presenze); i pagamenti
//   restano al genitore. Sotto i 14 anni lo può fare solo il genitore: generare il link è il suo consenso,
//   salvato con la data.
// Il link si ricava da un valore casuale salvato (nonce) firmato con il segreto del server: il centro lo può
// rimandare nei solleciti, e nell'archivio c'è solo l'impronta del link (token_hash).

export type TipoInvito = 'genitore' | 'figlio'

const segreto = () => process.env.INVITI_SEGRETO || process.env.CLERK_SECRET_KEY || ''
const tokenDa = (nonce: string) => createHmac('sha256', segreto()).update(`invito-tesserato:${nonce}`).digest('base64url').slice(0, 32)
const impronta = (token: string) => createHash('sha256').update(token).digest('hex')

export async function creaInvito(tesserato: string, tipo: TipoInvito, creatoDa: string) {
  if (!segreto()) throw new Error('Segreto del server mancante')
  // uno solo ancora valido per tesserato e tipo: si riusa
  const [gia] = await sql()<{ nonce: string | null }[]>`
    select nonce from inviti_tesserati where tesserato = ${tesserato} and tipo = ${tipo} and accettato_il is null and nonce is not null order by il desc limit 1`
  if (gia?.nonce) return tokenDa(gia.nonce)
  const nonce = randomBytes(18).toString('base64url')
  const token = tokenDa(nonce)
  await sql()`insert into inviti_tesserati (token_hash, tesserato, tipo, creato_da, nonce) values (${impronta(token)}, ${tesserato}, ${tipo}, ${creatoDa}, ${nonce})`
  return token
}

export type InvitoCentro = { tesserato: string; nome: string; email: string | null; telefono: string | null; token: string | null; accettato: boolean; sollecitato: string | null; il: string }

// Gli inviti "genitore" del centro (l'ultimo per tesserato), con il link da rimandare.
export async function invitiDelCentro(centro: string): Promise<InvitoCentro[]> {
  const righe = await sql()<{ tesserato: string; nome: string; cognome: string; email: string | null; telefono: string | null; nonce: string | null; accettato_il: Date | null; sollecitato_il: Date | null; il: Date }[]>`
    select distinct on (i.tesserato) i.tesserato, t.nome, t.cognome, t.email, t.telefono, i.nonce, i.accettato_il, i.sollecitato_il, i.il
    from inviti_tesserati i join tesserati t on t.id = i.tesserato and t.eliminato is null
    where t.centro = ${centro} and i.tipo = 'genitore'
    order by i.tesserato, i.il desc`
  return righe.map((r) => ({
    tesserato: r.tesserato,
    nome: `${r.nome} ${r.cognome}`,
    email: r.email,
    telefono: r.telefono,
    token: r.nonce && !r.accettato_il ? tokenDa(r.nonce) : null,
    accettato: !!r.accettato_il,
    sollecitato: r.sollecitato_il ? new Date(r.sollecitato_il).toISOString() : null,
    il: new Date(r.il).toISOString(),
  }))
}

export async function segnaSollecitoInvito(centro: string, tesserato: string) {
  await sql()`update inviti_tesserati set sollecitato_il = now()
    where tesserato = ${tesserato} and tipo = 'genitore' and accettato_il is null
      and tesserato in (select id from tesserati where centro = ${centro})`
}

export async function leggiInvito(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null
  const [r] = await sql()<{ tesserato: string; tipo: TipoInvito; accettato_il: Date | null; creato_da: string }[]>`
    select tesserato, tipo, accettato_il, creato_da from inviti_tesserati where token_hash = ${impronta(token)}`
  return r ? { tesserato: r.tesserato, tipo: r.tipo, accettato: !!r.accettato_il, creatoDa: r.creato_da } : null
}

// Le schede del tesserato nei suoi gruppi.
const schedeDi = (tesserato: string) => sanity.fetch<{ _id: string; clerkUserId?: string }[]>(`*[_type == "player" && tesserato == $t]{_id, clerkUserId}`, { t: tesserato })

// Accetta l'invito: `come` = genitore (diventa il tutore), io (è il tesserato maggiorenne), figlio (collega il suo account).
export async function accettaInvito(token: string, t: Tesserato, utente: string, come: 'genitore' | 'io' | 'figlio') {
  const s = sql()
  const fatto = await s`update inviti_tesserati set accettato_il = now(), accettato_da = ${utente} where token_hash = ${impronta(token)} and accettato_il is null`
  if (!fatto.count) throw new Error('Invito già usato')
  const schede = await schedeDi(t.id)
  if (come === 'genitore') {
    await s`update tesserati set tutore = ${utente}, aggiornato = now() where id = ${t.id}`
    await registraConsenso(t.id, 'privacy', utente)
    if (schede.length) {
      const tx = sanity.transaction()
      // le schede del figlio: gestite dal genitore, senza i suoi contatti (non si collegano a lui come giocatore)
      for (const x of schede) if (!x.clerkUserId) tx.patch(x._id, (p) => p.set({ tutore: utente }).unset(['email', 'telefono']))
      await tx.commit()
    }
    return
  }
  // io (adulto) o figlio: l'account è suo; per il figlio il genitore resta tutore (pagamenti, certificato)
  await s`update tesserati set account = ${utente}, aggiornato = now() where id = ${t.id}`
  if (schede.length) {
    const tx = sanity.transaction()
    for (const x of schede) if (!x.clerkUserId || x.clerkUserId === utente) tx.patch(x._id, (p) => p.set({ clerkUserId: utente }))
    await tx.commit()
  }
}

// Il genitore invita il figlio a collegare il suo account. Sotto i 14 anni il link vale come consenso del genitore.
export async function invitoFiglio(t: Tesserato, genitore: string) {
  const anni = eta(t.dataNascita)
  if (anni != null && anni < 14) await registraConsenso(t.id, 'account_figlio', genitore)
  return creaInvito(t.id, 'figlio', genitore)
}
