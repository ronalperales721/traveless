import {createClient} from '@supabase/supabase-js';
import {boundedBody} from '@/lib/permit-input';
import {catalogReply} from '@/lib/catalog-http';
import {cloudConfig} from '@/lib/supabase';
import {stripeClient,stripeTestConfig,paidTestSession} from '@/lib/stripe-test';
export const runtime='nodejs';
export async function POST(request:Request) {
  const config=stripeTestConfig();if(!config)return catalogReply({error:'Stripe test disabled'},404);
  const signature=request.headers.get('stripe-signature');if(!signature)return catalogReply({error:'Invalid signature'},400);
  const stripe=stripeClient(config.key);
  let event;
  try {
    // Rules 3, 5, 9, 10: bounded raw bytes, official signature and 300-second tolerance.
    const raw=await boundedBody(request,256*1024);if(!raw)return catalogReply({error:'Body too large'},413);
    event=stripe.webhooks.constructEvent(Buffer.from(raw),signature,config.webhook,300);
  }catch{return catalogReply({error:'Invalid webhook'},400);}
  if(event.livemode)return catalogReply({error:'Live events forbidden'},400);
  if(event.type!=='checkout.session.completed')return catalogReply({received:true});
  try {
    // Re-fetch through the test account instead of trusting a browser callback.
    const session=await stripe.checkout.sessions.retrieve(event.data.object.id);
    if(!paidTestSession(session))return catalogReply({error:'Invalid paid test session'},400);
    const cloud=cloudConfig();if(!cloud)throw new Error('Cloud unavailable');
    const server=createClient(cloud.url,process.env.SUPABASE_SECRET_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
    // Rule 9: event dedup and ticket creation are committed in the same SQL transaction.
    const result=await server.rpc('stripe_test_complete',{p_event:event.id,p_attempt:session.metadata!.attempt_id,
      p_session:session.id,p_payment:session.payment_intent as string,p_amount:session.amount_total!,p_currency:'PEN'});
    if(result.error)throw new Error('Confirmation unavailable');
    if(result.data.status==='refund_required') {
      const payment=session.payment_intent as string;
      // Durable SQL status + Stripe idempotency cover retries after a lost refund response.
      const previous=await stripe.refunds.list({payment_intent:payment,limit:100});
      const refund=previous.data.find(r=>r.metadata?.attempt_id===session.metadata!.attempt_id)??
        await stripe.refunds.create({payment_intent:payment,metadata:{attempt_id:session.metadata!.attempt_id}},
          {idempotencyKey:`refund-${session.metadata!.attempt_id}`});
      if(refund.status!=='succeeded')throw new Error('Refund pending');
      const saved=await server.rpc('stripe_test_refunded',{p_attempt:session.metadata!.attempt_id,p_payment:payment,p_refund:refund.id});
      if(saved.error)throw new Error('Refund record unavailable');
    }
    return catalogReply({received:true});
  }catch{return catalogReply({error:'Processing unavailable; retry webhook'},503);}
}
