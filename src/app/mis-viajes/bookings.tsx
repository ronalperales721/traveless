"use client";
import Link from 'next/link';
import {useEffect,useMemo,useRef,useState} from 'react';
import {type Journey,type Lang,type JourneyFilter,journeyGroup,filterJourneys,requestJSON,errorMessage,money,tripDate,bookingStatus,canReview,ApiError,formatCountdown,bookingCode} from '@/lib/journey';
import {ticketQr} from '@/lib/ticket-qr';
import {JourneyNav,Fare} from '../viajes/journey-parts';

export function Ticket({code,lang}:{code:string;lang:Lang}) {
  const qr=useMemo(()=>ticketQr(code),[code]);
  return <div className="ticket-stub"><div><h3>{lang==='es'?'Ticket de embarque':'Boarding ticket'}</h3>
    <p>{lang==='es'?'Presenta este QR para embarcar a todo tu grupo. No contiene datos personales.':'Present this QR to board your entire group. It contains no personal data.'}</p>
    <code>{code}</code><p className="small-print">{lang==='es'?'El operador también puede introducir el código manualmente.':'The operator can also enter this code manually.'}</p></div>
    <svg role="img" aria-label={lang==='es'?'QR del ticket':'Ticket QR'} viewBox={`0 0 ${qr.size} ${qr.size}`} width="232" height="232" shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="white"/><path d={qr.path} fill="black"/></svg>
  </div>;
}
export function ReviewText({rating,comment}:{rating:number;comment:string}) {return <div className="saved-review"><strong>{rating} / 5</strong><p>{comment}</p></div>;}
export function Booking({journey,lang,identity,simulator,stripeTest,now,onUpdate}:{journey:Journey;lang:Lang;identity:string;simulator:boolean;stripeTest:boolean;now:number;onUpdate:()=>Promise<void>}) {
  const t=(es:string,en:string)=>lang==='es'?es:en,lock=useRef(false);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failed,setFailed]=useState(false);
  const [rating,setRating]=useState(5),[comment,setComment]=useState('');
  const [action,setAction]=useState<'payment'|'review'>('payment');
  const status=bookingStatus(journey.status,journey.expires_at,now);
  const [open,setOpen]=useState(()=>(status==='pending'&&(simulator||stripeTest))||canReview(journey));
  const labels:Record<string,string>={pending:t('Pendiente de pago','Awaiting payment'),confirmed:t('Confirmada','Confirmed'),rejected:t('Rechazada','Rejected'),expired:t('Vencida','Expired')};
  async function pay(decision:'approved'|'rejected') {
    setAction('payment');
    if(lock.current)return;lock.current=true;setBusy(true);setNotice('');setFailed(false);
    const key=`traveless-payment:${identity}:${journey.id}`;
    try {
      const raw=sessionStorage.getItem(key);
      const event=raw?JSON.parse(raw):{reservation_id:journey.id,event_id:crypto.randomUUID(),decision};
      if(event.decision!==decision){setFailed(true);setNotice(t('Reintenta primero la decisión anterior: el resultado aún no está confirmado.','Retry the previous decision first: its result is not confirmed yet.'));return;}
      sessionStorage.setItem(key,JSON.stringify(event));
      const result=await requestJSON<{payment:{decision:string};ticket:{code:string}|null}>('/api/pagos/simular',event);
      if(!result.payment||(decision==='approved'&&!result.ticket?.code))throw new Error('Incomplete result');
      sessionStorage.removeItem(key);
      setNotice(decision==='approved'?t('Pago confirmado. Actualizando ticket…','Payment confirmed. Updating ticket…'):t('Pago cancelado. Cupos liberados.','Payment cancelled. Seats released.'));
      await onUpdate();
    }catch(e){if(e instanceof ApiError&&e.status>=400&&e.status<500)sessionStorage.removeItem(key);setFailed(true);setNotice(errorMessage(e,lang));}
    finally{lock.current=false;setBusy(false);}
  }
  async function checkout() {
    if(lock.current)return;lock.current=true;setBusy(true);setAction('payment');setNotice('');setFailed(false);
    try {
      const result=await requestJSON<{url:string}>('/api/checkout/stripe',{reservation_id:journey.id});
      const url=new URL(result.url);
      if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw new Error('Invalid checkout');
      window.location.assign(url.href);
    }catch(e){setFailed(true);setNotice(errorMessage(e,lang));}
    finally{lock.current=false;setBusy(false);}
  }
  async function review() {
    setAction('review');
    if(lock.current)return;lock.current=true;setBusy(true);setNotice('');setFailed(false);
    try {
      await requestJSON('/api/resenas',{reservation_id:journey.id,rating,comment});
      setNotice(t('Reseña guardada.','Review saved.'));await onUpdate();
    }catch(e){setFailed(true);setNotice(errorMessage(e,lang));}
    finally{lock.current=false;setBusy(false);}
  }
  return <article id={journey.id} className="reservation-leaf" aria-labelledby={`title-${journey.id}`}>
    <h3 className="reservation-title"><button className="reservation-toggle" aria-expanded={open} aria-controls={`detail-${journey.id}`} onClick={()=>setOpen(!open)}>
      <span className="reservation-heading"><span id={`title-${journey.id}`} className="reservation-destination">{journey.destination}</span><span className="status-mark">{labels[status]??status}</span></span>
      <span className="reservation-meta"><span>{tripDate(journey.starts_at,lang)} · {t('hora de Perú','Peru time')}</span><span>{journey.passengers} {t('pasajeros','passengers')}</span><strong>{t('Total','Total')} {money(journey.total_cents,lang)}</strong></span>
      <span className="reservation-disclosure">{open?t('Ocultar detalle','Hide details'):t('Ver detalle','View details')}</span>
    </button></h3>
    <div id={`detail-${journey.id}`} hidden={!open} className="reservation-detail">
    <p>{journey.tour} · <code>{bookingCode(journey.id)}</code></p>
    <h4>{t('Desglose y gastos no incluidos','Breakdown and excluded expenses')}</h4><Fare lang={lang} charges={journey.charges} passengers={journey.passengers}/><p className="small-print">{t('Los cargos externos y opcionales son referencias por persona; no se cobran aquí.','External and optional charges are per-person references; they are not collected here.')}</p><p><code>{journey.id}</code></p>
    {status==='pending'&&<div className="payment-panel"><p>{t('Tiempo restante:','Time left:')} <strong>{formatCountdown(journey.expires_at,now).text}</strong> · {t('Vence el','Expires at')} {tripDate(journey.expires_at,lang)}. {t('Reloj orientativo; el servidor decide la vigencia.','Indicative clock; the server determines validity.')}</p>
      <p><Link className="button button-secondary" href={`/mis-viajes/${journey.id}/pagar?lang=${lang}`}>{t('Abrir pantalla de revisión de pago','Open payment review screen')}</Link></p>
      {stripeTest?<><p>{t('Pago en línea con tarjeta. La reserva vence a los 15 minutos; un pago tardío se reembolsa sin emitir ticket. Al volver, actualiza tus reservas para consultar la confirmación del servidor.','Online card payment. Bookings expire after 15 minutes; late payments are refunded without a ticket. On return, refresh bookings to check server confirmation.')}</p><button disabled={busy} onClick={()=>void checkout()}>{busy?t('Abriendo…','Opening…'):t('Pagar con tarjeta','Pay with card')}</button></>:simulator?<><p>{t('Confirma tu pago dentro de los 15 minutos para emitir tu ticket QR colectivo.','Confirm your payment within 15 minutes to issue your collective QR ticket.')}</p><div className="action-row"><button disabled={busy} onClick={()=>void pay('approved')}>{busy?t('Procesando…','Processing…'):t('Confirmar pago','Confirm payment')}</button></div></>:<p>{t('El pago en línea no está disponible en este momento.','Online payment is currently unavailable.')}</p>}
      {simulator&&<div className="action-row"><button disabled={busy} className="button-secondary" onClick={()=>void pay('rejected')}>{t('Cancelar reserva','Cancel booking')}</button></div>}
    </div>}
    {action==='payment'&&<p role={failed?'alert':'status'} aria-live="polite">{notice}</p>}
    {open&&status==='confirmed'&&journey.ticket_code&&<Ticket code={journey.ticket_code} lang={lang}/>}
    {status==='confirmed'&&<section className="review-section" aria-label={t('Reseña del viaje','Trip review')}>
      <h3>{t('Tu experiencia en el lago','Your experience on the lake')}</h3>
      {journey.review?<ReviewText {...journey.review}/>:canReview(journey)?<form onSubmit={e=>{e.preventDefault();void review();}}>
        <label htmlFor={`rating-${journey.id}`}>{t('Calificación','Rating')}</label><select id={`rating-${journey.id}`} value={rating} disabled={busy} onChange={e=>setRating(Number(e.target.value))}>{[5,4,3,2,1].map(n=><option value={n} key={n}>{n} / 5</option>)}</select>
        <label htmlFor={`comment-${journey.id}`}>{t('Comentario (opcional, hasta 2000 caracteres)','Comment (optional, up to 2000 characters)')}</label><textarea id={`comment-${journey.id}`} value={comment} disabled={busy} onChange={e=>setComment(e.target.value)} rows={4} aria-describedby={`count-${journey.id}`}/><p id={`count-${journey.id}`} className="small-print">{[...comment].length} / 2000</p>
        <button disabled={busy||[...comment].length>2000}>{busy?t('Guardando…','Saving…'):t('Guardar reseña','Save review')}</button>
      </form>:<p>{t('Podrás reseñar cuando tu embarque esté sincronizado y el operador haya completado el viaje.','You can review once boarding is synced and the operator has completed the trip.')}</p>}
      {action==='review'&&<p role={failed?'alert':'status'} aria-live="polite">{notice}</p>}
    </section>}
    </div>
  </article>;
}
export function BookingList({journeys,lang,identity,simulator,stripeTest,now,onUpdate}:{journeys:Journey[];lang:Lang;identity:string;simulator:boolean;stripeTest:boolean;now:number;onUpdate:()=>Promise<void>}) {
  const t=(es:string,en:string)=>lang==='es'?es:en;
  const [filter,setFilter]=useState<JourneyFilter>('all'),[limit,setLimit]=useState(20);
  const moreFocus=useRef<HTMLHeadingElement>(null);
  const filtered=filterJourneys(journeys,filter,now),visible=filtered.slice(0,limit);
  const filters: [JourneyFilter,string][]=[['all',t('Todas','All')],['upcoming',t('Próximas','Upcoming')],['pending',t('Por pagar','Awaiting payment')],['past',t('Pasadas','Past')]];
  const groups=[['upcoming',t('Por pagar o próximas','Awaiting payment or upcoming')],['past',t('Pasadas','Past')],['inactive',t('Vencidas/rechazadas','Expired/rejected')]] as const;
  return <>
    <div className="booking-filters" role="group" aria-label={t('Filtrar reservas','Filter bookings')}>
      {filters.map(([value,label])=><button key={value} className="button-secondary" aria-pressed={filter===value} onClick={()=>{setFilter(value);setLimit(20);}}>{label} ({filterJourneys(journeys,value,now).length})</button>)}
    </div>
    <p role="status">{t('Mostrando','Showing')} {visible.length} {t('de','of')} {filtered.length}</p>
    {!filtered.length&&<p className="notice">{journeys.length?t('No hay reservas en este filtro. Elige Todas para ver tu historial.','No bookings match this filter. Choose All to see your history.'):t('Todavía no tienes reservas.','You have no bookings yet.')} {!journeys.length&&<Link href={`/viajes?lang=${lang}`}>{t('Explorar salidas','Explore departures')}</Link>}</p>}
    {groups.map(([group,label])=>{
      const items=visible.filter(j=>journeyGroup(j,now)===group);
      return items.length>0&&<section key={group} aria-labelledby={`group-${group}`} className="booking-group"><h2 id={`group-${group}`}>{label}</h2>
        {items.map(j=><Booking key={j.id} journey={j} lang={lang} identity={identity} simulator={simulator} stripeTest={stripeTest} now={now} onUpdate={onUpdate}/>)}
      </section>;
    })}
    {filtered.length>20&&<div className="booking-more"><h2 className="small-print" tabIndex={-1} ref={moreFocus}>{t('Reservas visibles','Visible bookings')}: {visible.length} / {filtered.length}</h2>
      {visible.length<filtered.length&&<button className="button-secondary" onClick={()=>{setLimit(limit+20);moreFocus.current?.focus();}}>{t('Ver más','Show more')}</button>}
    </div>}
  </>;
}
export function Bookings({lang,identity,simulator,stripeTest=false}:{lang:Lang;identity:string;simulator:boolean;stripeTest?:boolean}) {
  const t=(es:string,en:string)=>lang==='es'?es:en;
  const [journeys,setJourneys]=useState<Journey[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[now,setNow]=useState(0);
  async function refresh() {
    try{const data=await requestJSON<{journeys:Journey[]}>(`/api/mis-viajes?lang=${lang}`);setJourneys(data.journeys);setNow(Date.now());setError('');}
    catch(e){if(e instanceof ApiError&&(e.status===401||e.status===403))setJourneys([]);setError(errorMessage(e,lang));throw e;}
    finally{setLoading(false);}
  }
  useEffect(()=>{
    let live=true;const controller=new AbortController();
    requestJSON<{journeys:Journey[]}>(`/api/mis-viajes?lang=${lang}`,undefined,controller.signal)
      .then(data=>{if(live){setJourneys(data.journeys);setNow(Date.now());setError('');}})
      .catch(e=>{if(live){setJourneys([]);setError(errorMessage(e,lang));}}).finally(()=>{if(live)setLoading(false);});
    const timer=setInterval(()=>setNow(Date.now()),1000);
    const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('traveless-boarding'):null;
    if(channel)channel.onmessage=()=>{setJourneys([]);setError(lang==='es'?'Los datos locales se borraron. Actualiza para verificar tu sesión.':'Local data was cleared. Refresh to verify your session.');};
    const revisit=()=>{if(!document.hidden)void refresh().catch(()=>{});};
    document.addEventListener('visibilitychange',revisit);window.addEventListener('pageshow',revisit);
    return()=>{live=false;controller.abort();clearInterval(timer);channel?.close();document.removeEventListener('visibilitychange',revisit);window.removeEventListener('pageshow',revisit);};
  // refresh uses this language and revalidates identity through the API.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[lang,identity]);
  return <main id="contenido" className="page-wrap journey-page" lang={lang}><JourneyNav lang={lang} current="mis-viajes"/>
    <div className="journey-heading"><h1>{t('Tus reservas, a mano.','Your bookings, at hand.')}</h1><p>{t('Consulta el estado de tus viajes, presenta tu ticket QR en el muelle y califica tu experiencia.','Check your trip status, show your QR ticket at the pier and rate your experience.')}</p></div>
    <button className="button-secondary" disabled={loading} onClick={()=>void refresh().catch(()=>{})}>{t('Actualizar mis reservas','Refresh my bookings')}</button>
    {loading&&<p role="status">{t('Consultando reservas…','Loading bookings…')}</p>}{error&&<p role="alert">{error} <Link href="/acceso">{t('Ir al acceso','Sign in')}</Link></p>}
    {!loading&&<BookingList journeys={journeys} lang={lang} identity={identity} simulator={simulator} stripeTest={stripeTest} now={now} onUpdate={refresh}/>}
  </main>;
}
