import { eventoStripe, stripe, stripeConfigurato } from '@/lib/pagamenti-tesserati'

// Gli avvisi di Stripe (webhook dei conti collegati dei centri, e dell'account The Cap): pagamenti delle quote completati, in attesa (SEPA,
// bonifico), riusciti più tardi, falliti o scaduti. Si accetta solo con la firma giusta (STRIPE_WEBHOOK_SECRET).
// Eventi da attivare nel pannello Stripe: checkout.session.completed, checkout.session.async_payment_succeeded,
// checkout.session.async_payment_failed, checkout.session.expired, charge.refunded, charge.dispute.created,
// charge.dispute.closed (rimborsi e contestazioni).
export async function POST(request: Request) {
  // due destinazioni su Stripe con lo stesso indirizzo: gli eventi dei conti dei centri (i pagamenti sono loro)
  // e quelli dell'account The Cap; ognuna ha il suo segreto
  const segreti = [process.env.STRIPE_WEBHOOK_SECRET_CONNECT, process.env.STRIPE_WEBHOOK_SECRET].filter((x): x is string => !!x)
  if (!stripeConfigurato() || !segreti.length) return new Response('Non configurato', { status: 503 })
  const firma = request.headers.get('stripe-signature') ?? ''
  const corpo = await request.text()
  let evento
  for (const segreto of segreti) {
    try {
      evento = await stripe().webhooks.constructEventAsync(corpo, firma, segreto)
      break
    } catch {
      // prova l'altro segreto
    }
  }
  if (!evento) return new Response('Firma non valida', { status: 400 })
  try {
    await eventoStripe(evento)
  } catch (e) {
    console.error('stripe webhook', evento.type, e)
    // Stripe riprova da solo più tardi
    return new Response('Errore', { status: 500 })
  }
  return Response.json({ ricevuto: true })
}
