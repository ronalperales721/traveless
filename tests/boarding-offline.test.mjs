import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {queueTicket,applyResults,expired} from '../public/boarding-store.js';
const code='12345678-1234-1234-1234-123456789012';
const fixture=()=>({manifest:{ends_at:'2030-01-01T12:00:00Z',tickets:[{ticket_code:code,passengers:2,boarded_at:null}]},queue:[],error:''});
test('offline group is queued once, expiry is exact, acknowledgements preserve pending on invalid response',()=>{
  let state=fixture();
  assert.equal(expired(state,Date.parse('2030-01-02T11:59:59Z')),false);
  assert.equal(expired(state,Date.parse('2030-01-02T12:00:00Z')),true);
  assert.throws(()=>queueTicket(state,code,Date.parse('2030-01-02T12:00:00Z')));
  assert.throws(()=>queueTicket(state,'unknown',0));
  state=queueTicket(state,code,0); assert.equal(state.queue.length,1);
  assert.throws(()=>queueTicket(state,code,0));
  const saved=structuredClone(state);
  assert.throws(()=>applyResults(state,[{...state.queue[0],boarded_at:'invalid'}]));
  assert.deepEqual(state,saved);
  applyResults(state,[{...state.queue[0],boarded_at:'2030-01-01T10:00:00Z'}]);
  assert.equal(state.queue.length,0); assert.throws(()=>queueTicket(state,code,0));
});
test('service worker never intercepts private routes, API responses or POST requests',async()=>{
  const listeners={};
  vm.runInNewContext(await readFile(new URL('../public/embarque-sw.js',import.meta.url),'utf8'),{
    URL,self:{location:{origin:'http://localhost'},addEventListener:(name,fn)=>listeners[name]=fn},
  });
  for(const path of ['/api/manifiesto','/api/embarques','/cuenta','/acceso','/embarque.html?secret=x']) {
    listeners.fetch({request:{url:`http://localhost${path}`,method:'GET'},respondWith:()=>assert.fail('Private URL intercepted')});
  }
  listeners.fetch({request:{url:'http://localhost/embarque.html',method:'POST'},respondWith:()=>assert.fail('POST intercepted')});
});
