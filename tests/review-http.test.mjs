import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
const moduleUrl=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const databaseUrl=moduleUrl('export let db;export function setDb(value){db=value}export async function supabaseServer(){return db}');
const {setDb}=await import(databaseUrl);
async function load(path,replacements) {
  let source=await readFile(new URL(path,import.meta.url),'utf8');
  for(const [from,to] of replacements)for(const quote of ['"',"'"])source=source.replaceAll(`${quote}${from}${quote}`,JSON.stringify(to));
  return moduleUrl(stripTypeScriptTypes(source));
}
const helper=await load('../src/lib/catalog-http.ts',[
  ['@/lib/request-origin',new URL('../src/lib/request-origin.ts',import.meta.url).href],
  ['@/lib/supabase',databaseUrl],['@/lib/permit-input',new URL('../src/lib/permit-input.ts',import.meta.url).href],
]);
const replacements=[['@/lib/catalog-http',helper],['@/lib/supabase',databaseUrl],['@/lib/review-input',new URL('../src/lib/review-input.ts',import.meta.url).href]];
const {POST:complete}=await import(await load('../src/app/api/salidas/completar/route.ts',replacements));
const {POST:review,GET:list}=await import(await load('../src/app/api/resenas/route.ts',replacements));
const {GET:journeys}=await import(await load('../src/app/api/mis-viajes/route.ts',replacements));
const id='12345678-1234-1234-1234-123456789012';
const payload={reservation_id:id,rating:5,comment:'<script>alert(1)</script>'};
const request=(body,origin='http://localhost')=>new Request('http://localhost/api/test',{method:'POST',
  headers:{host:'localhost',origin,'content-type':'application/json'},body:JSON.stringify(body)});
const postComplete=()=>complete(request({departure_id:id}));
const postReview=()=>review(request(payload));
function database(rpc) {
  return {auth:{getUser:async()=>({data:{user:{id}},error:null})},rpc,
    from:table=>({select:()=>table==='profiles'?{eq:()=>({single:async()=>({data:{role:'operator'},error:null})})}:
      {order:()=>({limit:async()=>({data:[payload],error:null})})}})};
}
test('T14 HTTP preserves contracts, JSON comments, CSRF guards and SQL/Cloud error mapping',async()=>{
  const calls=[];setDb(database(async(name,args)=>{calls.push([name,args]);return {data:payload,error:null};}));
  assert.equal((await postComplete()).status,200);
  const created=await postReview();assert.equal(created.status,201);
  assert.match(created.headers.get('content-type'),/application\/json/);
  assert.match(created.headers.get('cache-control'),/no-store/);
  assert.equal((await created.json()).review.comment,payload.comment);
  assert.deepEqual(calls,[['complete_departure',{p_departure:id}],['create_review',{p_reservation:id,p_rating:5,p_comment:payload.comment}]]);
  assert.deepEqual(await (await list()).json(),{reviews:[payload]});
  for(const fn of [complete,review]) {
    assert.equal((await fn(request({},'https://foreign.example'))).status,403);
    assert.equal((await fn(request({}))).status,400);
  }
  for(const [code,status] of [['P0002',404],['42501',403],['PT409',409],['22023',400],['PGRST002',503]]) {
    setDb(database(async()=>({error:{code,message:'private diagnostic'}})));
    for(const fn of [postComplete,postReview]) {
      const response=await fn();assert.equal(response.status,status);
      assert.doesNotMatch(await response.text(),/private diagnostic/);
    }
  }
  const db=database(async()=>{throw new Error('private diagnostic');});setDb(db);
  assert.equal((await postReview()).status,503);assert.equal((await postComplete()).status,503);
  db.auth.getUser=async()=>({data:{user:null},error:{status:401}});
  for(const fn of [postComplete,postReview,list])assert.equal((await fn()).status,401);
  db.auth.getUser=async()=>({data:{user:null},error:{status:503}});
  for(const fn of [postComplete,postReview,list])assert.equal((await fn()).status,503);
});
test('T15 history validates language, uses the current session RPC and fails closed',async()=>{
  const get=(lang='es')=>journeys(new Request(`http://localhost/api/mis-viajes?lang=${lang}`));
  const calls=[];setDb(database(async(name,args)=>{calls.push([name,args]);return {data:[],error:null};}));
  const response=await get('en');assert.equal(response.status,200);assert.deepEqual(await response.json(),{journeys:[]});
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual(calls,[['tourist_journeys',{p_lang:'en'}]]);
  assert.equal((await get('fr')).status,400);
  setDb(database(async()=>({error:{code:'42501'}})));assert.equal((await get()).status,403);
  setDb(database(async()=>{throw new Error('Cloud');}));assert.equal((await get()).status,503);
  const db=database(async()=>assert.fail('RPC must not run without auth'));
  db.auth.getUser=async()=>({data:{user:null},error:{status:401}});setDb(db);
  assert.equal((await get()).status,401);
});
