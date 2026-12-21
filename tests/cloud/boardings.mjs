import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServerClient } from "@supabase/ssr";

const base=process.env.TEST_BASE_URL ?? "http://127.0.0.1:3009";
const saved=JSON.parse(await readFile(new URL("../../.env.seed-actors.json",import.meta.url),"utf8"));
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,`https://${saved.project}.supabase.co`);
const sessions=[];
try {
  for (const actor of saved.actors) {
    const jar=new Map();
    const db=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{
      cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))},
    });
    sessions.push({actor,db});
    assert.equal((await db.auth.signInWithPassword({email:actor.email,password:actor.password})).error,null,"Fixture login failed");
    sessions.at(-1).call=(path,body,origin=base)=>fetch(`${base}/api/${path}`,{
      method:body===undefined?"GET":"POST",headers:{origin,"content-type":"application/json",cookie:[...jar].map(([k,v])=>`${k}=${v}`).join("; ")},
      body:body===undefined?undefined:JSON.stringify(body),
    });
  }
  const a=sessions.find(s=>s.actor.role==="tourist");
  const op=sessions.find(s=>s.actor.role==="operator");
  const other=sessions.find(s=>s.actor.role==='operator' && s!==op);
  assert.ok(other,'Two demo operators required');
  const tour=(await (await op.call('tours')).json()).tours.find(t=>t.name_es===`T08 fixture ${op.actor.name}`);
  const boat=(await (await op.call('embarcaciones')).json()).boats.find(t=>t.name===`T06 fixture ${op.actor.name}`);
  assert.ok(tour && boat,'T08 fixtures with approved permit required');
  const created=await op.call('salidas',{tour_id:tour.id,boat_id:boat.id,starts_at:new Date(Date.now()+7*86400000).toISOString(),capacity:3,published:true,
    charges:[{kind:'included',label_es:'Prueba T12',label_en:'T12 test',amount_cents:1501}]});
  assert.equal(created.status,201);
  const departure_id=(await created.json()).departure.id;
  const tickets=[];
  for(let i=0;i<2;i++) {
    const booked=await a.call('reservas',{departure_id,passengers:1,operation_key:randomUUID()});
    assert.equal(booked.status,200);
    const reservation_id=(await booked.json()).reservation.id;
    const paid=await a.call('pagos/simular',{reservation_id,event_id:randomUUID(),decision:'approved'});
    assert.equal(paid.status,200,'Use dev server with T11 simulator enabled');
    tickets.push((await paid.json()).ticket);
  }
  const pending=await a.call('reservas',{departure_id,passengers:1,operation_key:randomUUID()});
  assert.equal(pending.status,200);
  const path=`manifiesto?departure_id=${departure_id}`;
  const response=await op.call(path); assert.equal(response.status,200,'Apply T12 migration first');
  assert.match(response.headers.get('cache-control'),/no-store/);
  const manifest=(await response.json()).manifest;
  assert.equal(manifest.schema_version,1); assert.equal(manifest.tickets.length,2);
  for(const ticket of manifest.tickets) {
    assert.deepEqual(Object.keys(ticket).sort(),['boarded_at','label','passengers','ticket_code']);
    assert.equal(ticket.boarded_at,null);
  }
  assert.equal((await other.call(path)).status,404);
  assert.equal((await a.call(path)).status,403);
  assert.equal((await fetch(`${base}/api/${path}`)).status,401);
  const event={event_id:randomUUID(),ticket_code:tickets[0].code};
  const batch={departure_id,events:[event]};
  assert.equal((await other.call('embarques',batch)).status,404);
  assert.equal((await a.call('embarques',batch)).status,403);
  assert.equal((await op.call('embarques',batch,'https://other.example')).status,403);
  assert.equal((await op.call('embarques',{...batch,operator_id:randomUUID()})).status,400);
  assert.equal((await op.call('embarques',{...batch,events:Array(101).fill(event)})).status,400);
  const concurrent=await Promise.all([op.call('embarques',batch),op.call('embarques',batch),
    op.call('embarques',{...batch,events:[{...event,event_id:randomUUID()}]})]);
  assert.ok(concurrent.every(r=>r.status===200));
  const results=await Promise.all(concurrent.map(r=>r.json()));
  assert.deepEqual(results[0],results[1]);
  assert.equal(results[0].results[0].boarded_at,results[2].results[0].boarded_at);
  assert.equal((await op.call('embarques',{...batch,events:[{...event,ticket_code:tickets[1].code}]})).status,409);
  const second={event_id:randomUUID(),ticket_code:tickets[1].code};
  assert.equal((await op.call('embarques',{...batch,events:[second,{event_id:randomUUID(),ticket_code:randomUUID()}]})).status,404);
  const unchanged=(await (await op.call(path)).json()).manifest;
  assert.equal(unchanged.tickets.find(t=>t.ticket_code===second.ticket_code).boarded_at,null,'Invalid batch must roll back');
  const finalBatch={departure_id,events:[event,second,event]};
  const first=await op.call('embarques',finalBatch); assert.equal(first.status,200);
  const again=await op.call('embarques',finalBatch); assert.equal(again.status,200);
  assert.deepEqual(await first.json(),await again.json());
  assert.ok((await op.db.from('boardings').select('*')).error,'Direct private table access denied');
  assert.equal((await other.db.rpc('boarding_manifest',{p_departure:departure_id})).error?.code,'P0002');
  assert.equal((await other.db.rpc('sync_boardings',{p_departure:departure_id,p_events:[event]})).error?.code,'P0002');
  console.log('PASS T12: minimal private manifest, owner-only API/RPC, concurrent events return one boarding, conflict and atomic rollback, repeated batch stable, role/CSRF/input guards; demo departure and fictitious records retained.');
} finally {
  for(const {db} of sessions) await db.auth.signOut({scope:'local'});
}
