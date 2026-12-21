const databaseName='traveless-boarding-v1';
export const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function expired(state,now=Date.now()) { return !!state && now>=Date.parse(state.manifest.ends_at)+86400000; }
export function queueTicket(state,code,now=Date.now()) {
  if (!state || expired(state,now)) throw new Error('Prepara un manifiesto vigente antes de embarcar.');
  const ticket=state.manifest.tickets.find(t=>t.ticket_code===code.toLowerCase());
  if (!ticket) throw new Error('Este ticket no pertenece al manifiesto de la salida.');
  if (ticket.boarded_at || state.queue.some(e=>e.ticket_code===ticket.ticket_code)) throw new Error('Este ticket ya fue registrado en este dispositivo.');
  state.queue.push({event_id:crypto.randomUUID(),ticket_code:ticket.ticket_code});
  state.error='';
  return state;
}
export function applyResults(state,results) {
  for(const result of results) {
    const event=state.queue.find(e=>e.event_id===result.event_id && e.ticket_code===result.ticket_code);
    if (!event || !Number.isFinite(Date.parse(result.boarded_at))) throw new Error('Respuesta de sincronización inválida. La cola se conserva.');
  }
  for(const result of results) {
    state.manifest.tickets.find(t=>t.ticket_code===result.ticket_code).boarded_at=result.boarded_at;
    state.queue=state.queue.filter(e=>e.event_id!==result.event_id);
  }
  state.error=''; return state;
}
// One active departure per device. Read-modify-write is atomic across tabs.
export async function changeBoarding(change,expectedEpoch,clear=false) {
  const db=await new Promise((resolve,reject)=>{
    const open=indexedDB.open(databaseName,1);
    open.onupgradeneeded=()=>open.result.createObjectStore('state');
    open.onsuccess=()=>resolve(open.result); open.onerror=()=>reject(open.error);
  });
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('state','readwrite'); const store=tx.objectStore('state');
    let result; let failure;
    const read=store.get('active');
    read.onsuccess=()=>{
      const version=store.get('epoch');
      version.onsuccess=()=>{try {
        const epoch=version.result??0;
        if(expectedEpoch!==undefined && expectedEpoch!==epoch)throw new Error('Los datos se borraron durante la descarga. Prepara de nuevo la salida.');
        const old=read.result;
        result=change(expired(old)?null:old??null,epoch);
        if(clear)store.put(epoch+1,'epoch');
        if (result) store.put(result,'active'); else store.delete('active');
      } catch(error) { failure=error; tx.abort(); }};
    };
    tx.oncomplete=()=>{db.close();resolve(result);};
    tx.onabort=tx.onerror=()=>{db.close();reject(failure??tx.error??new Error('No se pudo guardar en este dispositivo.'));};
  });
}
export async function clearBoarding() {
  await changeBoarding(()=>null,undefined,true);
  if (typeof BroadcastChannel!=='undefined') {
    const channel=new BroadcastChannel('traveless-boarding'); channel.postMessage('clear'); channel.close();
  }
}
