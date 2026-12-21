import assert from 'node:assert/strict';
import test from 'node:test';
import {stripeTestConfig,stripeClient,stripeReservation,paidTestSession} from '../src/lib/stripe-test.ts';

const env={NODE_ENV:'test',ENABLE_STRIPE_TEST:'true',STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',
  STRIPE_TEST_PROJECT_REF:'fixture',NEXT_PUBLIC_SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SECRET_KEY:'fixture',STRIPE_RETURN_ORIGIN:'http://127.0.0.1:3009'};
const id='12345678-1234-1234-1234-123456789012';
test('Stripe test config denies production, live keys, wrong project and unsafe return URLs',()=>{
  assert.ok(stripeTestConfig(env));
  for(const patch of [{NODE_ENV:'production'},{VERCEL_ENV:'production'},{ENABLE_STRIPE_TEST:'false'},
    {STRIPE_SECRET_KEY:'sk_live_fixture'},{STRIPE_TEST_PROJECT_REF:'other'},{SUPABASE_SECRET_KEY:''},
    {STRIPE_RETURN_ORIGIN:'http://foreign.example'},{STRIPE_RETURN_ORIGIN:'https://user:pass@example.test'},
    {STRIPE_RETURN_ORIGIN:'https://example.test/path'}])assert.equal(stripeTestConfig({...env,...patch}),null);
  assert.equal(stripeReservation({reservation_id:id}),id);
  assert.equal(stripeReservation({reservation_id:id,amount:1}),null);
  assert.equal(stripeReservation({reservation_id:'invalid'}),null);
});
test('paid Stripe session requires test mode, exact currency, completed payment and persisted attempt',()=>{
  const session={id:'cs_test_fixture',livemode:false,mode:'payment',status:'complete',payment_status:'paid',currency:'pen',amount_total:1000,payment_intent:'pi_fixture',metadata:{attempt_id:id}};
  assert.equal(paidTestSession(session),true);
  for(const patch of [{livemode:true},{id:'cs_live_fixture'},{currency:'usd'},{payment_status:'unpaid'},{status:'open'},
    {amount_total:1.2},{metadata:{}},{payment_intent:null}])assert.equal(paidTestSession({...session,...patch}),false);
});
test('official Stripe verifier rejects altered body, wrong key and old signature',()=>{
  const stripe=stripeClient(env.STRIPE_SECRET_KEY);
  const payload=JSON.stringify({id:'evt_fixture',object:'event',type:'checkout.session.completed',livemode:false,data:{object:{id:'cs_test_fixture'}}});
  const header=stripe.webhooks.generateTestHeaderString({payload,secret:env.STRIPE_WEBHOOK_SECRET});
  assert.equal(stripe.webhooks.constructEvent(payload,header,env.STRIPE_WEBHOOK_SECRET,300).id,'evt_fixture');
  assert.throws(()=>stripe.webhooks.constructEvent(payload+' ',header,env.STRIPE_WEBHOOK_SECRET,300));
  assert.throws(()=>stripe.webhooks.constructEvent(payload,header,'whsec_other',300));
  const expired=stripe.webhooks.generateTestHeaderString({payload,secret:env.STRIPE_WEBHOOK_SECRET,timestamp:1});
  assert.throws(()=>stripe.webhooks.constructEvent(payload,expired,env.STRIPE_WEBHOOK_SECRET,300));
});
