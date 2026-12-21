"use client";
import {useState} from "react";
import {logout} from "@/app/acceso/actions";
import {SubmitButton} from "@/app/submit-button";
import {clearBoarding} from "../../../public/boarding-store.js";

export function LogoutButton() {
  const [error,setError]=useState("");
  return <form action={async()=>{
    setError("");
    try { await clearBoarding(); }
    catch {setError("No se pudieron borrar los datos de embarque. Reintenta antes de cerrar sesión.");return;}
    await logout();
  }}>
    <p className="small-print">Al cerrar sesión se borran el manifiesto y los embarques locales pendientes. Sincronízalos primero.</p>
    {error && <p role="alert">{error}</p>}
    <SubmitButton className="button-secondary">Cerrar sesión</SubmitButton>
  </form>;
}
