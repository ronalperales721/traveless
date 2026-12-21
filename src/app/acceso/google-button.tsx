"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type GoogleIdentity = {
  initialize(options: {client_id:string; nonce:string; callback:(response:{credential:string}) => void; auto_select:boolean; ux_mode:"popup"}): void;
  renderButton(element:HTMLElement, options:{type:"standard"; theme:"outline"; size:"large"; text:"continue_with"; locale:"es"}): void;
};
declare global { interface Window { google?: {accounts:{id:GoogleIdentity}} } }

export function GoogleButton({clientId}:{clientId:string}) {
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const [ready,setReady] = useState(false);
  const [status,setStatus] = useState("Cargando acceso con Google…");
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const controller = new AbortController();
    const fail = () => { if (active) { setStatus("No se pudo acceder con Google. Recarga la página para reintentar o utiliza tu correo y contraseña."); setFailed(true); } };
    const post = (body:object) => fetch("/api/auth/google",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])});
    void (async () => {
      try {
        const response = await post({});
        if (!response.ok) throw new Error("Google unavailable");
        const {nonce} = await response.json();
        const identity = window.google?.accounts.id;
        if (!active || !container.current) return;
        if (!identity) throw new Error("Google unavailable");
        identity.initialize({client_id:clientId,nonce,auto_select:false,ux_mode:"popup",callback:({credential}) => {
          if (!active) return;
          container.current?.replaceChildren();
          setStatus("Comprobando tu cuenta…");
          void post({credential}).then(result => {
            if (!result.ok) throw new Error("Google rejected");
            if (active) { router.replace("/cuenta"); router.refresh(); }
          }).catch(fail);
        }});
        identity.renderButton(container.current,{type:"standard",theme:"outline",size:"large",text:"continue_with",locale:"es"});
        setStatus("");
      } catch { fail(); }
    })();
    return () => { active = false; controller.abort(); };
  },[ready,clientId,router]);
  return <div>
    <Script src="https://accounts.google.com/gsi/client?hl=es" onReady={() => setReady(true)} onError={() => {setFailed(true);setStatus("Google no está disponible. Puedes utilizar tu correo y contraseña.");}} />
    {!failed && <div ref={container} />}
    <p role="status" aria-live="polite">{status}</p>
    {failed && <a href="/acceso">Reintentar acceso</a>}
    <p className="small-print">Google sirve para crear tu cuenta o iniciar sesión. También puedes usar tu correo y contraseña.</p>
  </div>;
}
