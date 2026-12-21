"use client";
import {useEffect,useRef,useState} from 'react';
import {homeSlides} from './home-slides';

export function HomeCarousel({lang}:{lang:'es'|'en'}) {
  const [index,setIndex]=useState(0),[ready,setReady]=useState(false),[reduced,setReduced]=useState(true);
  const [paused,setPaused]=useState(false),[hover,setHover]=useState(false),[focus,setFocus]=useState(false);
  const start=useRef<{x:number;y:number}|null>(null),dragged=useRef(false);
  const total=homeSlides.length,t=(es:string,en:string)=>lang==='es'?es:en;
  const move=(delta:number)=>setIndex(i=>(i+delta+total)%total);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync=()=>{setReduced(media.matches);setReady(true);};sync();
    media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync);
  },[]);
  useEffect(()=>{
    if(!ready||reduced||paused||hover||focus)return;
    const timer=setInterval(()=>setIndex(i=>(i+1)%total),5000);
    return()=>clearInterval(timer);
  },[ready,reduced,paused,hover,focus,total]);
  return <div className="cover lake-carousel" role="region" aria-roledescription="carousel" aria-label={t('Descubre el Titicaca','Discover Titicaca')} lang={lang}
    onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
    onFocusCapture={()=>setFocus(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false);}}
    onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setPaused(true);move(e.key==='ArrowLeft'?-1:1);}}}
    onPointerDown={e=>{if(e.button!==0)return;start.current={x:e.clientX,y:e.clientY};dragged.current=false;if(e.pointerType==='touch')setPaused(true);}}
onPointerUp={e=>{if(!start.current)return;const dx=e.clientX-start.current.x,dy=e.clientY-start.current.y;start.current=null;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)){dragged.current=true;setPaused(true);move(dx<0?1:-1);}}}    onPointerCancel={()=>{start.current=null;}} onClickCapture={e=>{if(dragged.current){e.preventDefault();e.stopPropagation();dragged.current=false;}}}>
    {homeSlides.map((slide,i)=><div key={slide.image} className="lake-slide" hidden={index!==i} role="group" aria-roledescription="slide" aria-label={`${i+1} ${t('de','of')} ${total}`}>
      {/* Native image keeps the explicit local derivatives and lazy loading without an optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/images/titicaca/${slide.image}.webp`} width="1600" height="1067" alt={slide[lang].alt} loading={i===0?'eager':'lazy'} fetchPriority={i===0?'high':'auto'} draggable={false}/>
      <div className="lake-copy"><span className="lake-place">{slide.place}</span>
        {i===0?<h1 id="home-title">{slide[lang].title}</h1>:<h2>{slide[lang].title}</h2>}
        <p>{slide[lang].body}</p><a className="button" href={`/viajes?lang=${lang}`}>{t('Explorar salidas','Explore departures')}</a>
      </div>
    </div>)}
    <div className="lake-controls">
      <div className="lake-dots" role="group" aria-label={t('Elegir diapositiva','Choose slide')}>
        {homeSlides.map((slide,i)=><button key={slide.image} disabled={!ready} aria-label={t(`Ir a diapositiva ${i+1} de ${total}`,`Go to slide ${i+1} of ${total}`)} aria-current={index===i?'true':undefined} onClick={()=>{setPaused(true);setIndex(i);}}><span/></button>)}
      </div>
    </div>
  </div>;
}
