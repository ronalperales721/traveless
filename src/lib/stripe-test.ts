import Stripe from 'stripe';

export function stripeTestConfig(env:NodeJS.ProcessEnv=process.env) {
  // Rule 8: this integration cannot accept live keys or run in production.
  if (!['development','test'].includes(env.NODE_ENV??'') || env.VERCEL_ENV==='production' ||
    env.ENABLE_STRIPE_TEST!=='true' || !env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ||
    !env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') || !env.STRIPE_TEST_PROJECT_REF ||
    env.NEXT_PUBLIC_SUPABASE_URL!==`https://${env.STRIPE_TEST_PROJECT_REF}.supabase.co` || !env.SUPABASE_SECRET_KEY) return null;
  try {
    const url=new URL(env.STRIPE_RETURN_ORIGIN??'');
    if (url.username || url.password || url.search || url.hash || url.pathname!=='/' ||
      (url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) return null;
    return {key:env.STRIPE_SECRET_KEY,webhook:env.STRIPE_WEBHOOK_SECRET,origin:url.origin};
  } catch {return null;}
}
export function stripeClient(key:string) {
  return new Stripe(key,{apiVersion:'2026-09-30.endive',maxNetworkRetries:1,timeout:10000});
}
export function stripeReservation(value:unknown) {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==1 || !('reservation_id' in value)) return null;
  return typeof value.reservation_id==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value.reservation_id) ? value.reservation_id : null;
}
export function paidTestSession(session:Stripe.Checkout.Session) {
  const attempt=session.metadata?.attempt_id;
  return !session.livemode && session.id.startsWith('cs_test_') && session.mode==='payment' &&
    session.status==='complete' && session.payment_status==='paid' && session.currency==='pen' &&
    Number.isSafeInteger(session.amount_total) && (session.amount_total??0)>0 &&
    typeof session.payment_intent==='string' && session.payment_intent.startsWith('pi_') &&
    !!attempt && stripeReservation({reservation_id:attempt})!==null;
}
