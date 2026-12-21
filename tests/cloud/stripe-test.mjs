// Creates/reuses a TEST Checkout Session; never submits card data or confirms payment.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServerClient} from '@supabase/ssr';
const saved=JSON.parse(await readFile(new URL('../../.env.seed-actors.json',import.meta.url),'utf8'));
const reservation=process.env.STRIPE_TEST_RESERVATION_ID;
assert.match(reservation??'',/^[0-9a-f-]{36}$/i,'Set STRIPE_TEST_RESERVATION_ID to a pending, eligible tourist-a booking');
assert.equal(process.env.ENABLE_STRIPE_TEST,'true');
assert.match(process.env.STRIPE_SECRET_KEY??'',/^sk_test_/);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,`https://${saved.project}.supabase.co`);
const base=process.env.TEST_BASE_URL??'http://127.0.0.1:3009';
const sessions=[];
async function actor(name){
  const account=saved.actors.find(a=>a.name===name);assert.ok(account);
  const jar=new Map();const db=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{
    cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))},
  });sessions.push(db);
  assert.equal((await db.auth.signInWithPassword({email:account.email,password:account.password})).error,null);
  return {db,cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')};
}
const send=(cookie,body={reservation_id:reservation},origin=base)=>fetch(`${base}/api/checkout/stripe`,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)});
try{
  const tourist=await actor('tourist-a');
  const results=await Promise.all([send(tourist.cookie),send(tourist.cookie)]);
  for(const r of results){assert.equal(r.status,200,'Check migration, configuration, pending booking and test Stripe account');assert.match(r.headers.get('cache-control'),/no-store/);}
  const urls=await Promise.all(results.map(async r=>(await r.json()).url));assert.equal(urls[0],urls[1]);
  const rows=await tourist.db.from('stripe_test_attempts').select('id,status').eq('reservation_id',reservation);
  assert.equal(rows.error,null);assert.equal(rows.data.length,1);assert.equal(rows.data[0].status,'pending');
  const other=await actor('tourist-b');assert.equal((await send(other.cookie)).status,404);
  assert.equal((await send(tourist.cookie,undefined,'https://foreign.example')).status,403);
  assert.equal((await send(tourist.cookie,{reservation_id:reservation,amount:1})).status,400);
  assert.equal((await send('')).status,401);
  const bad=await fetch(`${base}/api/webhook/stripe`,{method:'POST',headers:{'stripe-signature':'invalid','content-type':'application/json'},body:'{}'});assert.equal(bad.status,400);
  console.log('PASS Stripe TEST checkout API: concurrent retries share one session/attempt, own-only, CSRF/input/auth guards, forged webhook denied; no payment submitted. Complete paid webhook separately.');
}finally{for(const db of sessions)await db.auth.signOut({scope:'local'});}
