// Isolated local UI fixture: no Supabase, secrets or real users. Stop with Ctrl+C.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const id='12345678-1234-1234-1234-123456789012';
const code='22222222-2222-2222-2222-222222222222';
const boardings=new Map();
const files={'/embarque.html':'text/html','/embarque.js':'text/javascript','/boarding-store.js':'text/javascript','/embarque-sw.js':'text/javascript','/embarque.css':'text/css','/fonts/BarlowCondensed-SemiBold.ttf':'font/ttf'};
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type',files[url.pathname]??'application/json');
  if(files[url.pathname]) {res.end(await readFile(new URL(`../../public${url.pathname}`,import.meta.url)));return;}
  if(url.pathname==='/api/embarque-sesion') {res.end(JSON.stringify({operator_id:id}));return;}
  if(url.pathname==='/api/manifiesto') {
    res.end(JSON.stringify({manifest:{departure_id:id,schema_version:1,downloaded_at:new Date().toISOString(),starts_at:new Date().toISOString(),ends_at:new Date(Date.now()+3600000).toISOString(),tickets:[{ticket_code:code,passengers:2,label:'Grupo de prueba',boarded_at:boardings.get(code)??null}]}}));return;
  }
  if(url.pathname==='/api/embarques') {
    let raw='';for await(const chunk of req)raw+=chunk;
    const {events}=JSON.parse(raw);
    const results=events.map(e=>{if(!boardings.has(e.ticket_code))boardings.set(e.ticket_code,new Date().toISOString());return {...e,boarded_at:boardings.get(e.ticket_code)};});
    res.end(JSON.stringify({results}));return;
  }
  res.statusCode=404;res.end('{}');
}).listen(3013,'127.0.0.1',()=>console.log(`Local fixture http://127.0.0.1:3013/embarque.html departure ${id} ticket ${code}`));
