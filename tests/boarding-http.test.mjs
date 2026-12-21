import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

const moduleUrl=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const databaseUrl=moduleUrl('export let db; export function setDb(value){db=value} export async function supabaseServer(){return db}');
const {setDb}=await import(databaseUrl);
async function load(path,replacements) {
  let source=await readFile(new URL(path,import.meta.url),'utf8');
  for(const [from,to] of replacements) source=source.replaceAll(`"${from}"`,JSON.stringify(to));
  return moduleUrl(stripTypeScriptTypes(source));
}
// Execute the actual routes/helper with only the Cloud client replaced; no network or secrets.
const helper=await load('../src/lib/catalog-http.ts',[
  ['@/lib/request-origin',new URL('../src/lib/request-origin.ts',import.meta.url).href],
  ['@/lib/supabase',databaseUrl],['@/lib/permit-input',new URL('../src/lib/permit-input.ts',import.meta.url).href],
]);
const {GET}=await import(await load('../src/app/api/manifiesto/route.ts',[['@/lib/catalog-http',helper]]));
const {GET:session}=await import(await load('../src/app/api/embarque-sesion/route.ts',[['@/lib/catalog-http',helper]]));
const {POST}=await import(await load('../src/app/api/embarques/route.ts',[
  ['@/lib/catalog-http',helper],['@/lib/boarding-input',new URL('../src/lib/boarding-input.ts',import.meta.url).href],
]));
const id='12345678-1234-1234-1234-123456789012';
const events=[{event_id:id,ticket_code:id}];
const get=()=>GET(new Request(`http://localhost/api/manifiesto?departure_id=${id}`));
const post=()=>POST(new Request('http://localhost/api/embarques',{method:'POST',
  headers:{host:'localhost',origin:'http://localhost','content-type':'application/json'},body:JSON.stringify({departure_id:id,events})}));
function database(rpc) {
  return {auth:{getUser:async()=>({data:{user:{id}},error:null})},
    from:()=>({select:()=>({eq:()=>({single:async()=>({data:{role:'operator'},error:null})})})}),rpc};
}
test('T12 routes preserve RPC contracts and map SQL/Cloud failures without disclosing errors',async()=>{
  const calls=[];
  setDb(database(async(name,args)=>{calls.push([name,args]);return {data:[],error:null};}));
  assert.equal((await get()).status,200); assert.equal((await post()).status,200);
  assert.deepEqual(calls,[['boarding_manifest',{p_departure:id}],['sync_boardings',{p_departure:id,p_events:events}]]);
  for(const [code,status] of [['P0002',404],['42501',403],['PT409',409],['22023',400],['PGRST002',503],['',503]]) {
    setDb(database(async()=>({error:{code,message:'private diagnostic'}})));
    for(const request of [get,post]) {
      const response=await request(); assert.equal(response.status,status,code);
      assert.match(response.headers.get('cache-control'),/no-store/);
      assert.doesNotMatch(await response.text(),/private diagnostic/);
    }
  }
  setDb(database(async()=>{throw new TypeError('Cloud unavailable');}));
  assert.equal((await get()).status,503); assert.equal((await post()).status,503);
  const db=database(async()=>assert.fail('RPC must not run when auth fails'));
  db.auth.getUser=async()=>({data:{user:null},error:{status:503}}); setDb(db);
  assert.equal((await get()).status,503); assert.equal((await post()).status,503);
  db.auth.getUser=async()=>({data:{user:null},error:{status:401}});
  assert.equal((await get()).status,401); assert.equal((await post()).status,401);
});

test('T13 session reveals only current operator identity and handles unavailable authentication',async()=>{
  const db=database(async()=>assert.fail('Session must not call RPC'));setDb(db);
  const response=await session();assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{operator_id:id});
  assert.match(response.headers.get('cache-control'),/no-store/);
  db.from=()=>({select:()=>({eq:()=>({single:async()=>({data:{role:'tourist'},error:null})})})});
  assert.equal((await session()).status,403);
  db.auth.getUser=async()=>({data:{user:null},error:{status:401}});
  assert.equal((await session()).status,401);
  db.auth.getUser=async()=>{throw new TypeError('private diagnostic');};
  const unavailable=await session();assert.equal(unavailable.status,503);
  assert.doesNotMatch(await unavailable.text(),/private diagnostic/);
});
