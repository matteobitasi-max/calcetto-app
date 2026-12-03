'use server'

import { redirect } from 'next/navigation'
import { getUtente, membroDi } from '@/lib/player'
import { getMatch } from '@/lib/matches'
import { avviaPagamentoCampo } from '@/lib/campo-online'
import { baseUrl } from '@/lib/url'

// Pagare dall'app la mia quota del campo (o, per chi organizza, tutto quello che manca): apre la pagina di Stripe.
// Un genitore che risponde per il figlio paga la quota del figlio.
export async function pagaCampo(matchId: string, tutto: boolean) {
  const utente = await getUtente()
  if (!utente) redirect(`/sign-in?redirect_url=/partite/${matchId}`)
  const match = await getMatch(matchId)
  const me = match ? await membroDi(match.legaId) : null
  if (!match || !me || me.ospite) redirect(`/partite/${matchId}`)
  const esito = await avviaPagamentoCampo(matchId, { giocatoreId: me._id, organizzatore: !!me.isAdmin, utente: utente.id, email: utente.emails[0] }, await baseUrl(), tutto)
  if ('errore' in esito) redirect(`/partite/${matchId}?campo=errore&perche=${encodeURIComponent(esito.errore)}`)
  redirect(esito.url)
}
