import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createServerClient} from '@supabase/ssr';
const base=process.env.TEST_BASE_URL??'http://127.0.0.1:3009';
const saved=JSON.parse(await readFile(new URL('../../.env.seed-actors.json',import.meta.url),'utf8'));
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,`https://${saved.project}.supabase.co`);
const sessions=[];
try {
  for(const actor of saved.actors.filter(a=>['operator-a','operator-b','tourist-a','tourist-b'].includes(a.name))) {
    const jar=new Map();
    const db=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{
      cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))},
    });
    const session={actor,db};sessions.push(session);
    assert.equal((await db.auth.signInWithPassword({email:actor.email,password:actor.password})).error,null,'Demo login failed');
    session.call=(path,body,origin=base)=>fetch(`${base}/api/${path}`,{
      method:body===undefined?'GET':'POST',headers:{origin,'content-type':'application/json',cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')},
      body:body===undefined?undefined:JSON.stringify(body),
    });
  }
  const op=sessions.find(s=>s.actor.name==='operator-a');
  const other=sessions.find(s=>s.actor.name==='operator-b');
  const a=sessions.find(s=>s.actor.name==='tourist-a');
  const b=sessions.find(s=>s.actor.name==='tourist-b');
  assert.ok(op&&other&&a&&b,'Four T04 accounts required');
  const trips=await op.db.from('departures').select('id,ends_at,completed_at,tours!inner(name_es)').eq('tours.name_es','T14 API fixture').order('ends_at',{ascending:false});
  assert.equal(trips.error,null,'Apply T14 migration and reviews-api-fixture.sql first');
  const past=trips.data.find(d=>Date.parse(d.ends_at)<Date.now()&&!d.completed_at);
  const future=trips.data.find(d=>Date.parse(d.ends_at)>Date.now());
  assert.ok(past&&future,'Create fresh T14 API fixtures; completed fixtures cannot be reused');
  const booking=await a.db.from('reservations').select('id').eq('departure_id',past.id).single();
  assert.equal(booking.error,null);
  const payload={reservation_id:booking.data.id,rating:5,comment:'<script>alert(1)</script> — comentario ficticio'};
  assert.equal((await a.call('resenas',payload)).status,409,'Completion and boarding required');
  assert.equal((await other.call('salidas/completar',{departure_id:past.id})).status,404);
  assert.equal((await a.call('salidas/completar',{departure_id:past.id})).status,403);
  assert.equal((await op.call('salidas/completar',{departure_id:future.id})).status,409);
  const completes=await Promise.all([op.call('salidas/completar',{departure_id:past.id}),op.call('salidas/completar',{departure_id:past.id})]);
  assert.ok(completes.every(r=>r.status===200));
  const completed=await Promise.all(completes.map(r=>r.json()));
  assert.ok(completed[0].departure.completed_at);
  assert.equal(completed[0].departure.completed_at,completed[1].departure.completed_at);
  assert.equal((await a.call('resenas',payload)).status,409,'Boarding still required');
  const manifestResponse=await op.call(`manifiesto?departure_id=${past.id}`);assert.equal(manifestResponse.status,200);
  const manifest=(await manifestResponse.json()).manifest;
  assert.equal(manifest.tickets.length,1);
  assert.equal((await op.call('embarques',{departure_id:past.id,events:[{event_id:randomUUID(),ticket_code:manifest.tickets[0].ticket_code}]})).status,200);
  assert.equal((await b.call('resenas',payload)).status,404);
  assert.equal((await op.call('resenas',payload)).status,403);
  assert.equal((await a.call('resenas',payload,'https://other.example')).status,403);
  assert.equal((await a.call('resenas',{...payload,rating:6})).status,400);
  assert.equal((await a.call('resenas',{...payload,comment:'x'.repeat(2001)})).status,400);
  assert.equal((await a.call('resenas',{...payload,tourist_id:randomUUID()})).status,400);
  const reviews=await Promise.all([a.call('resenas',payload),a.call('resenas',payload)]);
  assert.deepEqual(reviews.map(r=>r.status).sort(),[201,409]);
  assert.equal((await reviews.find(r=>r.status===201).json()).review.comment,payload.comment);
  const own=await a.call('resenas');assert.equal(own.status,200);assert.match(own.headers.get('cache-control'),/no-store/);
  assert.equal((await own.json()).reviews.filter(r=>r.reservation_id===payload.reservation_id).length,1);
  const foreign=await b.db.from('reviews').select('reservation_id').eq('reservation_id',payload.reservation_id);
  assert.equal(foreign.error,null);assert.deepEqual(foreign.data,[]);
  assert.ok((await a.db.from('reviews').update({rating:1}).eq('reservation_id',payload.reservation_id)).error);
  assert.equal((await fetch(`${base}/api/resenas`)).status,401);
  console.log('PASS T14: owner-only completion after end, concurrent replay stable, boarding required, concurrent reviews have one winner, own-only reads, role/CSRF/input guards; fictitious fixtures retained.');
} finally {
  for(const {db} of sessions)await db.auth.signOut({scope:'local'});
}
