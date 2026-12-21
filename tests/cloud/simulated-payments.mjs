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
  const [a,b]=sessions.filter(s=>s.actor.role==="tourist");
  const op=sessions.find(s=>s.actor.role==="operator");
  assert.equal((await a.call("pagos/simular",{})).status,400,"Use a development server with simulator explicitly enabled");
  assert.equal((await a.call("tickets")).status,200,"Apply T11 migration first");
  const tour=(await (await op.call("tours")).json()).tours.find(t=>t.name_es===`T08 fixture ${op.actor.name}`);
  const boat=(await (await op.call("embarcaciones")).json()).boats.find(t=>t.name===`T06 fixture ${op.actor.name}`);
  assert.ok(tour && boat,"T08 fixtures required");
  const created=await op.call("salidas",{tour_id:tour.id,boat_id:boat.id,starts_at:new Date(Date.now()+7*86400000).toISOString(),capacity:3,published:true,
    charges:[{kind:"included",label_es:"Prueba T11",label_en:"T11 test",amount_cents:1501}]});
  assert.equal(created.status,201);
  const departure_id=(await created.json()).departure.id;
  const bookings=[];
  for(let i=0;i<3;i++) {
    const response=await a.call("reservas",{departure_id,passengers:1,operation_key:randomUUID()});
    assert.equal(response.status,200);
    bookings.push((await response.json()).reservation);
  }
  const input={reservation_id:bookings[0].id,event_id:randomUUID(),decision:"approved"};
  assert.equal((await b.call("pagos/simular",input)).status,404);
  assert.equal((await a.call("pagos/simular",input,"https://other.example")).status,403);
  assert.equal((await a.db.rpc("simulate_payment",{p_tourist:bookings[0].tourist_id,p_reservation:input.reservation_id,p_event:input.event_id,p_decision:"approved"})).error?.code,"42501");
  const duplicates=await Promise.all([a.call("pagos/simular",input),a.call("pagos/simular",input)]);
  assert.ok(duplicates.every(r=>r.status===200),"Enable simulator in SQL and configure server secret");
  const paid=await Promise.all(duplicates.map(r=>r.json()));
  assert.equal(paid[0].ticket.code,paid[1].ticket.code);
  assert.equal(paid[0].payment.family_cents,300);
  assert.equal(paid[0].payment.operator_cents,1201);
  assert.equal(paid[0].payment.simulated,true);
  assert.match(paid[0].ticket.code,/^[0-9a-f-]{36}$/);
  assert.equal((await a.call("pagos/simular",{...input,decision:"rejected"})).status,409);
  assert.equal((await a.call("pagos/simular",{...input,event_id:randomUUID(),decision:"rejected"})).status,409);
  assert.equal((await a.call("pagos/simular",{...input,reservation_id:bookings[1].id})).status,409);
  const distinct=await Promise.all([a.call("pagos/simular",{...input,reservation_id:bookings[1].id,event_id:randomUUID()}),a.call("pagos/simular",{...input,reservation_id:bookings[1].id,event_id:randomUUID()})]);
  assert.ok(distinct.every(r=>r.status===200));
  const next=await Promise.all(distinct.map(r=>r.json()));
  assert.equal(next[0].ticket.code,next[1].ticket.code);
  const rejected=await a.call("pagos/simular",{reservation_id:bookings[2].id,event_id:randomUUID(),decision:"rejected"});
  assert.equal(rejected.status,200);
  assert.equal((await rejected.json()).ticket,null);
  const available=await fetch(`${base}/api/salidas?id=${departure_id}`);
  assert.equal((await available.json()).availability.available_seats,1);
  const tickets=(await (await a.call("tickets")).json()).tickets.filter(t=>bookings.some(r=>r.id===t.reservation_id));
  assert.equal(tickets.length,2);
  const payments=await a.db.from("simulated_payments").select("reservation_id").in("reservation_id",bookings.map(r=>r.id));
  assert.equal(payments.error,null); assert.equal(payments.data.length,3);
  assert.ok(!(await (await b.call("tickets")).json()).tickets.some(t=>bookings.some(r=>r.id===t.reservation_id)));
  console.log("PASS T11: concurrent same/different events yield one payment and ticket per approved booking, exact demo split, conflicting events denied, rejected booking releases seats, cross access and direct RPC denied; fictitious records retained.");
} finally {
  for(const {db} of sessions) await db.auth.signOut({scope:"local"});
}
