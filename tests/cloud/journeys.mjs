// Read-only business data: authentication creates temporary test sessions, revoked on exit.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServerClient} from '@supabase/ssr';
const saved=JSON.parse(await readFile(new URL('../../.env.seed-actors.json',import.meta.url),'utf8'));
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,`https://${saved.project}.supabase.co`);
const actors=['tourist-a','tourist-b','operator-a'].map(name=>{
  const actor=saved.actors.find(a=>a.name===name);assert.ok(actor,`Missing fixture account: ${name}`);return actor;
});
const base=process.env.TEST_BASE_URL??'http://127.0.0.1:3009',sessions=[];
try {
  for(const actor of actors) {
    const jar=new Map(),db=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{
      cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))},
    });sessions.push(db);
    assert.equal((await db.auth.signInWithPassword({email:actor.email,password:actor.password})).error,null);
    const headers={cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')};
    const response=await fetch(`${base}/api/mis-viajes?lang=es`,{headers});
    assert.match(response.headers.get('cache-control'),/no-store/);
    if(actor.role==='operator'){assert.equal(response.status,403);continue;}
    assert.equal(response.status,200,'Apply T15 migration first');
    const {journeys}=await response.json();
    const own=await db.from('reservations').select('id,status').order('created_at',{ascending:false}).limit(1000);assert.equal(own.error,null);
    assert.ok(journeys.every(j=>own.data.some(r=>r.id===j.id)),'History must be own-only');
    if(actor.name==='tourist-a')assert.ok(journeys.length,'Run prior booking fixtures first; avoid vacuous acceptance');
    for(const j of journeys){assert.equal('tourist_id' in j,false);assert.equal('owner_id' in j,false);if(j.ticket_code)assert.equal(j.status,'confirmed');}
    const english=await fetch(`${base}/api/mis-viajes?lang=en`,{headers});assert.equal(english.status,200);
    assert.deepEqual((await english.json()).journeys.map(j=>j.id),journeys.map(j=>j.id));
  }
  assert.equal((await fetch(`${base}/api/mis-viajes`)).status,401);
  assert.equal((await fetch(`${base}/api/mis-viajes?lang=fr`)).status,400);
  console.log('PASS T15 API: own bilingual history, confirmed tickets only, role/anonymous denied, private no-store; business data unchanged. Browser journey remains a separate acceptance.');
}finally{for(const db of sessions)await db.auth.signOut({scope:'local'});}
