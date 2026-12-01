import { eventoStripe, stripe, stripeConfigurato } from '@/lib/pagamenti-tesserati'

// Gli avvisi di Stripe (webhook dell'account The Cap): pagamenti delle quote completati, in attesa (SEPA,
// bonifico), riusciti più tardi, falliti o scaduti. Si accetta solo con la firma giusta (STRIPE_WEBHOOK_SECRET).
// Eventi da attivare nel pannello Stripe: checkout.session.completed, checkout.session.async_payment_succeeded,
// checkout.session.async_payment_failed, checkout.session.expired.
export async function POST(request: Request) {
  const segreto = process.env.STRIPE_WEBHOOK_SECRET
  if (!stripeConfigurato() || !segreto) return new Response('Non configurato', { status: 503 })
  const firma = request.headers.get('stripe-signature') ?? ''
  const corpo = await request.text()
  let evento
  try {
    evento = await stripe().webhooks.constructEventAsync(corpo, firma, segreto)
  } catch {
    return new Response('Firma non valida', { status: 400 })
  }
  try {
    await eventoStripe(evento)
  } catch (e) {
    console.error('stripe webhook', evento.type, e)
    // Stripe riprova da solo più tardi
    return new Response('Errore', { status: 500 })
  }
  return Response.json({ ricevuto: true })
}
