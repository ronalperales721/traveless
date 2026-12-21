import assert from 'node:assert/strict';
import test from 'node:test';
import jsQR from 'jsqr';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ticketQr} from '../src/lib/ticket-qr.ts';
import {bookingStatus,canReview,readAttempt,journeyGroup,filterJourneys} from '../src/lib/journey.ts';
const code='12345678-1234-1234-1234-123456789012';
test('issued QR independently decodes to the exact UUID, including its quiet zone',()=>{
  const qr=ticketQr(code),scale=8,width=qr.size*scale,data=new Uint8ClampedArray(width*width*4).fill(255);
  for(const match of qr.path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const x=Number(match[1])*scale,y=Number(match[2])*scale;
    for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++)for(let c=0;c<3;c++)data[((y+dy)*width+x+dx)*4+c]=0;
  }
  assert.equal(jsQR(data,width,width)?.data,code);
  assert.throws(()=>ticketQr('<script>'));
});
test('UI eligibility, deadline and saved operation keys do not invent success',()=>{
  const now=Date.parse('2030-01-01T00:00:00Z');
  assert.equal(bookingStatus('pending',new Date(now).toISOString(),now),'expired');
  assert.equal(bookingStatus('confirmed',new Date(now-1).toISOString(),now),'confirmed');
  const trip={status:'confirmed',completed_at:'2030',boarded_at:'2030',review:null};
  assert.equal(canReview(trip),true);
  for(const field of ['completed_at','boarded_at'])assert.equal(canReview({...trip,[field]:null}),false);
  assert.equal(canReview({...trip,review:{rating:5}}),false);
  assert.equal(canReview({...trip,status:'pending'}),false);
  const attempt={departure_id:code,passengers:2,operation_key:code};
  const storage={getItem:()=>JSON.stringify(attempt)};
  assert.deepEqual(readAttempt(storage,'key'),attempt);assert.deepEqual(readAttempt(storage,'key'),attempt);
  assert.throws(()=>readAttempt({getItem:()=>'{broken'},'key'));
});

const require=createRequire(import.meta.url);
const fileUrl=path=>pathToFileURL(require.resolve(path)).href;
const moduleUrl=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
async function jsx(path,replacements) {
  let source=await readFile(new URL(path,import.meta.url),'utf8');
  for(const [from,to] of replacements)source=source.replaceAll(`'${from}'`,JSON.stringify(to));
  source=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  return moduleUrl(`import React from ${JSON.stringify(fileUrl('react'))};\n${source}`);
}
test('review text is escaped by the actual React renderer and tickets expose no personal data',async()=>{
  const common=[['react',fileUrl('react')],['next/link',fileUrl('next/link')],['@/lib/journey',new URL('../src/lib/journey.ts',import.meta.url).href]];
  const parts=await jsx('../src/app/viajes/journey-parts.tsx',common);
  const {ReviewText,Ticket,Booking,BookingList}=await import(await jsx('../src/app/mis-viajes/bookings.tsx',[
    ...common,['../viajes/journey-parts',parts],['@/lib/ticket-qr',new URL('../src/lib/ticket-qr.ts',import.meta.url).href],
  ]));
  const markup=renderToStaticMarkup(React.createElement(ReviewText,{rating:5,comment:'<img src=x onerror=alert(1)>'}));
  assert.doesNotMatch(markup,/<img/);assert.match(markup,/&lt;img/);
  const ticket=renderToStaticMarkup(React.createElement(Ticket,{code,lang:'en'}));
  assert.match(ticket,/Boarding ticket/);assert.match(ticket,/role="img"/);assert.match(ticket,new RegExp(code));
  const now=Date.parse('2030-01-01T00:00:00Z');
  const journey={id:code,destination:'Demo',tour:'Tour',status:'pending',expires_at:'2030-01-01T00:15:00Z',starts_at:'2030-01-02T00:00:00Z',passengers:1,total_cents:100,charges:[],review:null};
  const render=(overrides={})=>renderToStaticMarkup(React.createElement(Booking,{journey,lang:'es',identity:code,simulator:true,stripeTest:true,now,onUpdate:async()=>{},...overrides}));
  assert.match(render(),/Pagar con tarjeta/);
  assert.equal((render().match(/Cancelar reserva/g)||[]).length,1);
  assert.doesNotMatch(render(),/Confirmar pago/);
  assert.match(render({stripeTest:false}),/Confirmar pago/);
  assert.equal((render({stripeTest:false}).match(/Cancelar reserva/g)||[]).length,1);
  assert.doesNotMatch(render({simulator:false}),/Cancelar reserva/);
  assert.match(render({lang:'en'}),/Cancel booking/);
  for(const status of ['confirmed','expired','rejected'])assert.doesNotMatch(render({journey:{...journey,status}}),/Cancelar reserva/);
  assert.doesNotMatch(render({now:Date.parse(journey.expires_at)}),/Cancelar reserva/);
  assert.match(render(),/aria-expanded="true"/);
  const paid={...journey,status:'confirmed',ticket_code:code};
  assert.match(render({journey:paid}),/aria-expanded="false"/);
  assert.doesNotMatch(render({journey:paid}),/<svg/);
  assert.match(render({journey:{...paid,boarded_at:'2030',completed_at:'2030'}}),/aria-expanded="true"/);
  const list=(journeys)=>renderToStaticMarkup(React.createElement(BookingList,{journeys,lang:'es',identity:code,simulator:true,stripeTest:true,now,onUpdate:async()=>{}}));
  assert.match(list([]),/Todavía no tienes reservas/);
  const many=Array.from({length:25},(_,i)=>({...paid,id:`fixture-${i}`,ends_at:'2030-01-03T00:00:00Z'}));
  assert.equal((list(many).match(/<article/g)||[]).length,20);
  assert.match(list(many),/Todas \(25\)/);assert.match(list(many),/Ver más/);


});


test('history groups and filters use effective expiry, end time and stable departure order',()=>{
  const now=Date.parse('2030-01-02T00:00:00Z');
  const trip={id:'a',status:'confirmed',starts_at:'2030-01-01T00:00:00Z',ends_at:'2030-01-02T00:00:00Z',expires_at:'2029-01-01T00:00:00Z'};
  const future={...trip,id:'b',starts_at:'2030-01-03T00:00:00Z',ends_at:'2030-01-04T00:00:00Z'};
  const pending={...future,id:'c',status:'pending',expires_at:'2030-01-02T00:15:00Z'};
  const expired={...pending,id:'d',expires_at:new Date(now).toISOString()};
  const rejected={...future,id:'e',status:'rejected'};
  const input=[rejected,expired,pending,future,trip];
  assert.equal(journeyGroup(trip,now),'past');
  assert.equal(journeyGroup({...trip,ends_at:new Date(now+1).toISOString()},now),'upcoming');
  assert.equal(journeyGroup(expired,now),'inactive');assert.equal(journeyGroup(rejected,now),'inactive');
  assert.deepEqual(filterJourneys(input,'all',now).map(j=>j.id),['a','b','c','d','e']);
  assert.deepEqual(filterJourneys(input,'upcoming',now).map(j=>j.id),['b','c']);
  assert.deepEqual(filterJourneys(input,'pending',now).map(j=>j.id),['c']);
  assert.deepEqual(filterJourneys(input,'past',now).map(j=>j.id),['a']);
  assert.equal(input[0].id,'e');
});
