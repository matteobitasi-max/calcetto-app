import 'server-only'
import { sanity } from './sanity'
import type { Campo } from './campo'

// "I miei centri": i posti preferiti di un utente (per tutte le sue leghe). Compaiono per primi quando si
// sceglie il campo di una partita e tra i centri proposti per prenotare. Un documento per utente.
export type CentroPreferito = { luogo: string; campo?: Campo }
const idDi = (utente: string) => `preferiti-${utente.replace(/[^\w-]/g, '')}`

export async function mieiCentri(utente: string): Promise<CentroPreferito[]> {
  const d = await sanity.fetch<{ centri?: CentroPreferito[] } | null>(`*[_id == $id][0]{centri}`, { id: idDi(utente) })
  return d?.centri ?? []
}

const stesso = (a: CentroPreferito, b: CentroPreferito) =>
  a.campo?.placeId && b.campo?.placeId ? a.campo.placeId === b.campo.placeId : a.luogo.trim().toLowerCase() === b.luogo.trim().toLowerCase()

// Aggiunge o toglie un posto dai preferiti; ritorna se ora è tra i preferiti.
export async function cambiaPreferito(utente: string, posto: CentroPreferito) {
  const attuali = await mieiCentri(utente)
  const c = attuali.some((x) => stesso(x, posto))
  const centri = c ? attuali.filter((x) => !stesso(x, posto)) : [{ luogo: posto.luogo, ...(posto.campo && { campo: posto.campo }) }, ...attuali].slice(0, 20)
  await sanity.createIfNotExists({ _id: idDi(utente), _type: 'preferitiUtente', clerkUserId: utente } as never)
  await sanity.patch(idDi(utente)).set({ centri: centri.map((x, i) => ({ _key: `c${i}`, ...x })) }).commit()
  return !c
}
