import {createClient} from '@supabase/supabase-js';
import {catalogBody,catalogError,catalogReply} from '@/lib/catalog-http';
import {supabaseServer,cloudConfig} from '@/lib/supabase';
import {stripeTestConfig,stripeClient,stripeReservation} from '@/lib/stripe-test';
export const runtime='nodejs';
export async function POST(request:Request) {
  const config=stripeTestConfig();if(!config)return catalogReply({error:'Stripe test disabled'},404);
  const body=await catalogBody(request);if(body.response)return body.response;
  const reservation=stripeReservation(body.value);if(!reservation)return catalogReply({error:'Invalid reservation'},400);
  try {
    const db=await supabaseServer(true);if(!db)return catalogReply({error:'Service unavailable'},503);
    const {data:{user},error}=await db.auth.getUser();
    if(error&&(!error.status||error.status>=500||error.status===429))return catalogReply({error:'Service unavailable'},503);
    if(error||!user)return catalogReply({error:'Authentication required'},401);
    const cloud=cloudConfig();if(!cloud)return catalogReply({error:'Service unavailable'},503);
    const server=createClient(cloud.url,process.env.SUPABASE_SECRET_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
    // Rule 4: persisted by reservation, so retries reuse the original key and price.
    const result=await server.rpc('stripe_test_prepare',{p_tourist:user.id,p_reservation:reservation,p_key:crypto.randomUUID()});
    if(result.error)return catalogError(result.error.code);
    const attempt=result.data;
    if(attempt.status!=='pending')return catalogReply({error:'Payment already processed; refresh bookings'},409);
    const stripe=stripeClient(config.key);
    const session=await stripe.checkout.sessions.create({mode:'payment',allowed_payment_method_types:['card'],
      adaptive_pricing:{enabled:false},
      line_items:[{price_data:{currency:'pen',unit_amount:attempt.amount_cents,product_data:{name:'Traveless — TEST reservation'}},quantity:1}],
      metadata:{attempt_id:attempt.id},client_reference_id:attempt.id,
      success_url:`${config.origin}/mis-viajes/${reservation}/resultado?source=stripe&state=success`,
      cancel_url:`${config.origin}/mis-viajes/${reservation}/resultado?source=stripe&state=cancelled`,
      // Checkout's minimum is 30 min; the DB still enforces the booking's 15 min.
      expires_at:Math.floor(Date.parse(attempt.created_at)/1000)+23*60*60,
    },{idempotencyKey:attempt.id});
    if(session.livemode || !session.id.startsWith('cs_test_') || !session.url || new URL(session.url).hostname!=='checkout.stripe.com')throw new Error('Invalid test session');
    return catalogReply({url:session.url});
  }catch{return catalogReply({error:'Payment service unavailable; retry the same booking'},503);}
}
