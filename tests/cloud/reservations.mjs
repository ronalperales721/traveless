import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServerClient } from "@supabase/ssr";

const base=process.env.TEST_BASE_URL ?? "http://127.0.0.1:3007";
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
  const preflight=await a.call("reservas");
  assert.equal(preflight.status,200,"Apply T09 migration first");
  const tour=(await (await op.call("tours")).json()).tours.find(t=>t.name_es===`T08 fixture ${op.actor.name}`);
  const boat=(await (await op.call("embarcaciones")).json()).boats.find(t=>t.name===`T06 fixture ${op.actor.name}`);
  assert.ok(tour && boat,"Run T08 API seed first");
  const create=async () => {
    const response=await op.call("salidas",{tour_id:tour.id,boat_id:boat.id,starts_at:new Date(Date.now()+7*86400000).toISOString(),capacity:1,published:true,
      charges:[{kind:"included",label_es:"Prueba T09",label_en:"T09 test",amount_cents:1500},{kind:"external",label_es:"Balsa",label_en:"Raft",amount_cents:900}]});
    assert.equal(response.status,201);
    return (await response.json()).departure.id;
  };
  const departure_id=await create();
  const inputs=[a,b].map(()=>({departure_id,passengers:1,operation_key:randomUUID()}));
  const race=await Promise.all([a,b].map((actor,i)=>actor.call("reservas",inputs[i])));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409],"Only one tourist may obtain the last seat");
  const winner=race.findIndex(r=>r.status===200);
  const reservation=(await race[winner].json()).reservation;
  assert.equal(reservation.total_cents,1500);
  assert.equal(reservation.unit_price_cents,1500);
  assert.equal(reservation.charges.length,2);
  assert.equal(Date.parse(reservation.expires_at)-Date.parse(reservation.created_at),900000);
  assert.equal((await (await [a,b][winner].call("reservas",inputs[winner])).json()).reservation.id,reservation.id);
  assert.equal((await [a,b][winner].call("reservas",{...inputs[winner],passengers:2})).status,409);
  const loser=[a,b][1-winner];
  assert.ok(!(await (await loser.call("reservas")).json()).reservations.some(r=>r.id===reservation.id));
  assert.deepEqual((await loser.db.from("reservations").select("id").eq("id",reservation.id)).data,[]);
  assert.equal((await a.db.from("reservations").update({total_cents:1}).eq("id",reservation.id)).error?.code,"42501");
  const second=await create();
  const repeated={departure_id:second,passengers:1,operation_key:randomUUID()};
  const duplicates=await Promise.all([a.call("reservas",repeated),a.call("reservas",repeated)]);
  assert.ok(duplicates.every(r=>r.status===200));
  const records=await Promise.all(duplicates.map(async r=>(await r.json()).reservation));
  assert.equal(records[0].id,records[1].id);
  assert.equal((await a.call("reservas",{...repeated,departure_id})).status,409);
  assert.equal((await a.call("reservas",{...repeated,total_cents:1})).status,400);
  assert.equal((await a.call("reservas",repeated,"https://other.example")).status,403);
  assert.equal((await op.call("reservas",{...repeated,operation_key:randomUUID()})).status,403);
  assert.equal((await fetch(`${base}/api/reservas`)).status,401);
  console.log("PASS T09: last-seat race has one winner, concurrent duplicate returns one reservation, immutable server price, own-only reads, role/CSRF/input guards; two demo departures and pending bookings retained.");
} finally {
  for (const {db} of sessions) await db.auth.signOut({scope:"local"});
}
