import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {parseEnv} from "node:util";
import {createServerClient} from "@supabase/ssr";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3004";
const saved = JSON.parse(await readFile(new URL("../../.env.seed-actors.json",import.meta.url),"utf8"));
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,`https://${saved.project}.supabase.co`);
const owner = parseEnv(await readFile(new URL("../../.env.test.local",import.meta.url),"utf8"));
const actors = [...saved.actors,{role:"administrator",email:owner.TEST_EMAIL,password:owner.TEST_PASSWORD}];
const sessions = [];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=","base64");
try {
  for (const actor of actors) {
    const jar = new Map();
    const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{
      cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))},
    });
    const login = await db.auth.signInWithPassword({email:actor.email,password:actor.password});
    assert.equal(login.error,null,"Fixture login failed");
    const call = (path="",method="GET",body,mime="application/json") => fetch(`${base}/api/permisos${path}`,{
      method,body,headers:{origin:base,"content-type":mime,cookie:[...jar].map(([k,v])=>`${k}=${v}`).join("; ")},
    });
    sessions.push({actor,db,call,id:login.data.user.id});
    const list = await call();
    assert.equal(list.status,actor.role === "tourist" ? 403 : 200,"Apply T07 migration first");
  }
  const [a,b] = sessions.filter(s=>s.actor.role === "operator");
  const admin = sessions.find(s=>s.actor.role === "administrator");
  const boats = await a.db.from("boats").select("id").like("name","T06 fixture %");
  assert.equal(boats.error,null);
  assert.ok(boats.data.length,"Run T06 API fixtures first");
  const path = `?boat_id=${boats.data[0].id}&expires_on=2099-12-31`;
  assert.equal((await b.call(path,"POST",png,"image/png")).status,404);
  assert.equal((await a.call(path,"POST","fake","image/png")).status,400);
  assert.equal((await a.call(path,"POST","<html>","text/html")).status,415);
  const large = Buffer.alloc(5242881); png.copy(large);
  assert.equal((await a.call(path,"POST",large,"image/png")).status,413);
  const uploaded = await a.call(path,"POST",png,"image/png");
  assert.equal(uploaded.status,201,"Upload failed");
  const permit = (await uploaded.json()).permit;
  assert.equal(permit.status,"pending");
  assert.equal((await b.call(`?id=${permit.id}`)).status,404);
  assert.ok((await b.db.storage.from("boat-permits").createSignedUrl(permit.object_path,60)).error);
  const publicUrl = a.db.storage.from("boat-permits").getPublicUrl(permit.object_path).data.publicUrl;
  assert.notEqual((await fetch(publicUrl)).status,200,"Private file exposed via public URL");
  assert.equal((await a.call(`?id=${permit.id}`,"PATCH",JSON.stringify({status:"approved"}))).status,403);
  assert.equal((await a.db.rpc("review_boat_permit",{permit_id:permit.id,decision:"approved"})).error?.code,"42501");
  const reviewed = await admin.call(`?id=${permit.id}`,"PATCH",JSON.stringify({status:"approved"}));
  assert.equal(reviewed.status,200,"Admin approval failed");
  for (const caller of [a,admin]) {
    const download = await caller.call(`?id=${permit.id}`);
    assert.equal(download.status,200);
    const data = await download.json();
    assert.equal(data.permit.status,"approved");
    assert.equal(data.expiresIn,60);
    assert.ok(data.permit.reviewed_by && data.permit.reviewed_at);
    const bytes = await fetch(data.url);
    assert.equal(bytes.status,200);
    assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),png);
  }
  assert.ok((await a.db.storage.from("boat-permits").upload(permit.object_path,png,{contentType:"image/png",upsert:true})).error,"Approved bytes replaced");
  const expired = await a.call(`?boat_id=${boats.data[0].id}&expires_on=2000-01-01`,"POST",png,"image/png");
  assert.equal(expired.status,201);
  const expiredId = (await expired.json()).permit.id;
  assert.equal((await admin.call(`?id=${expiredId}`,"PATCH",JSON.stringify({status:"approved"}))).status,409);
  assert.equal((await admin.call(`?id=${expiredId}`,"PATCH",JSON.stringify({status:"rejected"}))).status,200);
  assert.equal((await fetch(`${base}/api/permisos`)).status,401);
  console.log("PASS T07: real private upload/download, owner/admin access, cross/public access denied, immutable approved bytes, admin-only review, expiration/type/size checked.");
} finally {
  for (const {db} of sessions) await db.auth.signOut({scope:"local"});
}
