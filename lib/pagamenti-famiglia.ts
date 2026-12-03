import 'server-only'
import { getUtente, type Membro } from './player'
import { getPlayers } from './matches'
import { mieiTesserati } from './tesserati'
import { addebitiDi } from './pagamenti-tesserati'

// I tesserati di questo gruppo per cui pago io (genitore, o io stesso se non ho un genitore).
export async function mieiPaganti(me: Membro) {
  const utente = await getUtente()
  if (!utente || !me.lega.centro || me.ospite) return []
  const [miei, giocatori] = await Promise.all([mieiTesserati(utente.id), getPlayers(me.lega._id)])
  const nelGruppo = new Set(giocatori.filter((p) => p.attivo !== false && p.tesserato).map((p) => p.tesserato!))
  return miei.filter((t) => nelGruppo.has(t.id) && (t.tutore ? t.tutore === utente.id : t.account === utente.id))
}

// Per il pulsante "Pagamenti" accanto a Rosa: se pago per qualcuno di questo gruppo, e quante voci ho da saldare.
export async function daSaldareNelGruppo(me: Membro): Promise<number | null> {
  const miei = await mieiPaganti(me)
  if (!miei.length) return null
  const addebiti = await addebitiDi(miei.map((t) => t.id))
  return addebiti.filter((a) => a.centro === me.lega.centro && a.stato === 'da_pagare').length
}
