import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const base=process.env.TEST_BASE_URL ?? "http://127.0.0.1:3008";
const saved=JSON.parse(await readFile(new URL("../../.env.seed-actors.json",import.meta.url),"utf8"));
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,`https://${saved.project}.supabase.co`);
const clients=[];
try {
  for (const role of ["operator","tourist"]) {
    const actor=saved.actors.find(a=>a.role===role);
    const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    clients.push(db);
    assert.equal((await db.auth.signInWithPassword({email:actor.email,password:actor.password})).error,null,"Fixture login failed");
  }
  const [op,tourist]=clients;
  const absent=await fetch(`${base}/api/salidas?id=${randomUUID()}`);
  assert.equal(absent.status,404,"Apply T10 migration before this test");
  const {data:tours,error:tourError}=await op.from("tours").select("id,name_es");
  const {data:boats,error:boatError}=await op.from("boats").select("id,name");
  assert.equal(tourError,null); assert.equal(boatError,null);
  const actor=saved.actors.find(a=>a.role==="operator");
  const tour=tours.find(t=>t.name_es===`T08 fixture ${actor.name}`);
  const boat=boats.find(b=>b.name===`T06 fixture ${actor.name}`);
  assert.ok(tour && boat,"T08 fixtures required");
  const created=await op.rpc("create_departure",{p_tour:tour.id,p_boat:boat.id,p_starts:new Date(Date.now()+7*86400000).toISOString(),p_capacity:1,p_published:true,
    p_charges:[{kind:"included",label_es:"Prueba T10",label_en:"T10 test",amount_cents:1500}]});
  assert.equal(created.error,null,"Approved T07 permit required");
  const id=created.data.id;
  const available=async () => {
    const response=await fetch(`${base}/api/salidas?id=${id}`);
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control"),/no-store/);
    const {availability}=await response.json();
    assert.deepEqual(Object.keys(availability).sort(),["available_seats","capacity","checked_at","departure_id"]);
    assert.equal(availability.departure_id,id);
    assert.equal(availability.capacity,1);
    assert.ok(Number.isFinite(Date.parse(availability.checked_at)));
    return availability.available_seats;
  };
  assert.equal(await available(),1);
  const input={p_departure:id,p_passengers:1,p_key:randomUUID()};
  const booking=await tourist.rpc("reserve_departure",input);
  assert.equal(booking.error,null);
  assert.equal(await available(),0);
  const repeated=await tourist.rpc("reserve_departure",input);
  assert.equal(repeated.error,null);
  assert.equal(repeated.data.id,booking.data.id);
  assert.equal(repeated.data.expires_at,booking.data.expires_at);
  assert.equal((await fetch(`${base}/api/salidas?id=invalid`)).status,400);
  console.log("PASS T10 API: public availability 1 -> 0, no private data/cache, repeated key preserves expiry; one demo departure/booking retained. Temporal boundaries are verified separately by expiration.sql.");
} finally {
  for (const db of clients) await db.auth.signOut({scope:"local"});
}
