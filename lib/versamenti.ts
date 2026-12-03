import 'server-only'
import { sql } from './db/supabase'
import { stripe, stripeConfigurato, stripeDelCentro } from './pagamenti-tesserati'

// I versamenti di Stripe sul conto del centro, per spuntare l'estratto conto. Stripe non accredita ogni quota da
// sola: raccoglie i pagamenti e ogni pochi giorni fa un bonifico unico (payout), al netto delle commissioni.
// Qui ogni versamento si apre nelle quote che contiene (tesserato, voce, lordo, commissione, netto).
//
// Come si collegano: la famiglia paga The Cap; Stripe gira la parte del centro con un trasferimento, che sul conto
// del centro diventa un pagamento "py_…" (destination_payment). Quell'id lo salviamo sul pagamento
// (stripe_destinazione) la prima volta che serve.

export type RigaVersamento = { pagamento: string | null; addebito: string | null; nome: string; voce: string; lordo: number; commissione: number; netto: number; il: string | null }
export type Versamento = {
  id: string
  arrivo: string // data dell'accredito in banca (prevista se non ancora arrivato)
  stato: 'pagato' | 'in_viaggio' | 'in_attesa' | 'fallito' | 'annullato'
  importo: number // netto: la cifra sull'estratto conto
  righe: RigaVersamento[]
  altro: { descrizione: string; importo: number }[] // rimborsi, contestazioni, correzioni
}

const STATO: Record<string, Versamento['stato']> = { paid: 'pagato', in_transit: 'in_viaggio', pending: 'in_attesa', failed: 'fallito', canceled: 'annullato' }
const giorno = (s: number) => new Date(s * 1000).toISOString().slice(0, 10)

// Per i pagamenti in app che non l'hanno ancora: l'id del pagamento sul conto del centro.
async function completaDestinazioni(centro: string) {
  const mancano = await sql()<{ id: string; stripe_pagamento: string }[]>`
    select id, stripe_pagamento from pagamenti
    where centro = ${centro} and metodo = 'stripe' and stato = 'riuscito' and stripe_pagamento is not null and stripe_destinazione is null
    order by il desc limit 60`
  await Promise.all(
    mancano.map(async (p) => {
      try {
        const pi = await stripe().paymentIntents.retrieve(p.stripe_pagamento, { expand: ['latest_charge.transfer'] })
        const charge = typeof pi.latest_charge === 'object' ? pi.latest_charge : null
        const transfer = charge && typeof charge.transfer === 'object' ? charge.transfer : null
        const py = transfer?.destination_payment
        const id = typeof py === 'string' ? py : py?.id
        if (id) await sql()`update pagamenti set stripe_destinazione = ${id} where id = ${p.id}`
      } catch {
        // si riprova la prossima volta
      }
    }),
  )
}

type Riga = { id: string; addebito: string; importo: number; commissione: number; il: Date; stripe_destinazione: string; descrizione: string; nome: string | null; cognome: string | null }

// Gli ultimi versamenti (più recenti prima) e quanto c'è ancora da versare. null se Stripe non è collegato.
export async function versamentiDelCentro(centro: string, quanti = 12): Promise<{ versamenti: Versamento[]; daVersare: number } | null> {
  if (!stripeConfigurato()) return null
  const s = await stripeDelCentro(centro)
  if (!s?.pronto) return null
  const conto = { stripeAccount: s.account }
  await completaDestinazioni(centro)

  const [payouts, saldo] = await Promise.all([stripe().payouts.list({ limit: quanti }, conto), stripe().balance.retrieve({}, conto)])
  const movimenti = await Promise.all(
    payouts.data.map(async (po) => {
      const tutti = []
      for await (const bt of stripe().balanceTransactions.list({ payout: po.id, limit: 100 }, conto)) {
        if (bt.type !== 'payout') tutti.push(bt)
        if (tutti.length >= 500) break
      }
      return tutti
    }),
  )

  // i nostri pagamenti dietro ogni movimento
  const ids = [...new Set(movimenti.flat().map((bt) => (typeof bt.source === 'string' ? bt.source : bt.source?.id)).filter((x): x is string => !!x))]
  const nostri = ids.length
    ? await sql()<Riga[]>`
        select p.id, p.addebito, p.importo, p.commissione, p.il, p.stripe_destinazione, a.descrizione, t.nome, t.cognome
        from pagamenti p join addebiti a on a.id = p.addebito left join tesserati t on t.id = a.tesserato
        where p.centro = ${centro} and p.stripe_destinazione in ${sql()(ids)}`
    : []
  const perId = new Map(nostri.map((r) => [r.stripe_destinazione, r]))

  const versamenti = payouts.data.map((po, i): Versamento => {
    const righe: RigaVersamento[] = []
    const altro: Versamento['altro'] = []
    for (const bt of movimenti[i]) {
      const src = typeof bt.source === 'string' ? bt.source : bt.source?.id
      const r = src ? perId.get(src) : undefined
      if (r && bt.amount > 0) {
        righe.push({
          pagamento: r.id,
          addebito: r.addebito,
          nome: [r.nome, r.cognome].filter(Boolean).join(' ') || '—',
          voce: r.descrizione,
          // la quota, l'eventuale commissione di The Cap, quanto arriva al centro
          lordo: r.importo,
          commissione: r.importo - bt.net,
          netto: bt.net,
          il: new Date(r.il).toISOString(),
        })
      } else if (bt.type === 'payment' || bt.type === 'charge') {
        // un incasso che non viene da una quota di The Cap (es. fatto dal pannello Stripe)
        righe.push({ pagamento: null, addebito: null, nome: '—', voce: bt.description || 'Pagamento fuori da The Cap', lordo: bt.amount, commissione: bt.amount - bt.net, netto: bt.net, il: giorno(bt.created) })
      } else {
        altro.push({
          descrizione:
            bt.type === 'refund' || bt.type === 'payment_refund' ? 'Rimborso' : bt.type.startsWith('dispute') || bt.type === 'adjustment' ? 'Contestazione o correzione' : bt.description || bt.type,
          importo: bt.net,
        })
      }
    }
    righe.sort((a, b) => (a.il ?? '').localeCompare(b.il ?? ''))
    return { id: po.id, arrivo: giorno(po.arrival_date), stato: STATO[po.status] ?? 'in_attesa', importo: po.amount, righe, altro }
  })
  const daVersare = [...saldo.pending, ...saldo.available].filter((x) => x.currency === 'eur').reduce((t, x) => t + x.amount, 0)
  return { versamenti, daVersare }
}

// Gli incassi per mese e per metodo (in app, contanti, POS, bonifico): lordo e netto (al netto della commissione),
// (la commissione non conta se l'ha pagata la famiglia con il costo del servizio),
// senza i pagamenti rimborsati del tutto (quelli rimborsati in parte contano per la parte rimasta).
export type IncassoMese = { mese: string; metodo: string; lordo: number; netto: number; quanti: number }
export async function incassiPerMese(centro: string, mesi = 12): Promise<IncassoMese[]> {
  const righe = await sql()<{ mese: string; metodo: string; lordo: string; commissione: string; quanti: string }[]>`
    select to_char(il at time zone 'Europe/Rome', 'YYYY-MM') as mese, metodo, sum(importo - rimborsato) as lordo, sum(case when rimborsato > 0 or supplemento > 0 then 0 else commissione end) as commissione, count(*) as quanti
    from pagamenti
    where centro = ${centro} and stato = 'riuscito' and rimborsato < importo and il >= date_trunc('month', now()) - make_interval(months => ${mesi - 1})
    group by 1, 2 order by 1 desc, 2`
  return righe.map((r) => ({ mese: r.mese, metodo: r.metodo, lordo: Number(r.lordo), netto: Number(r.lordo) - Number(r.commissione), quanti: Number(r.quanti) }))
}
