"use server";

import { redirect } from "next/navigation";
import { credentials, confirmation, recoveryEmail } from "@/lib/auth-input";
import { supabaseServer } from "@/lib/supabase";

function langFrom(form: FormData): "es" | "en" {
  return form.get("lang") === "en" ? "en" : "es";
}

function suffix(lang: "es" | "en", status?: string): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (lang === "en") params.set("lang", "en");
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export async function login(form: FormData) {
  const lang = langFrom(form);
  const input = credentials(form);
  if (!input) redirect(`/acceso${suffix(lang, "invalid")}`);
  const supabase = await supabaseServer(true);
  if (!supabase) redirect(`/acceso${suffix(lang, "unavailable")}`);
  const { error } = await supabase.auth.signInWithPassword(input);
  if (error) redirect(`/acceso${suffix(lang, "failed")}`);
  redirect(`/cuenta${suffix(lang)}`);
}

export async function signup(form: FormData) {
  const lang = langFrom(form);
  const input = credentials(form);
  if (!input) redirect(`/acceso${suffix(lang, "invalid")}`);
  const supabase = await supabaseServer(true);
  if (!supabase) redirect(`/acceso${suffix(lang, "unavailable")}`);
  const { error } = await supabase.auth.signUp(input);
  if (error) redirect(`/acceso${suffix(lang, "failed")}`);
  // Same response for existing accounts; never disclose whether an email is registered.
  redirect(`/acceso${suffix(lang, "sent")}`);
}

export async function confirmEmail(form: FormData) {
  const lang = langFrom(form);
  const input = confirmation(form);
  if (!input) redirect(`/acceso${suffix(lang, "invalid")}`);
  const supabase = await supabaseServer(true);
  if (!supabase) redirect(`/acceso${suffix(lang, "unavailable")}`);
  const { error } = await supabase.auth.verifyOtp({ ...input, type: "email" });
  if (error) redirect(`/acceso${suffix(lang, "failed")}`);
  redirect(`/cuenta${suffix(lang)}`);
}

export async function resetPassword(form: FormData) {
  const lang = langFrom(form);
  const input = recoveryEmail(form);
  if (!input) redirect(`/acceso${suffix(lang, "invalid")}`);
  const supabase = await supabaseServer(true);
  if (!supabase) redirect(`/acceso${suffix(lang, "unavailable")}`);
  await supabase.auth.resetPasswordForEmail(input.email);
  // Uniform response: never disclose whether an email is registered.
  redirect(`/acceso${suffix(lang, "reset-sent")}`);
}

export async function logout() {
  const supabase = await supabaseServer(true);
  if (!supabase) redirect("/acceso?status=unavailable");
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) redirect("/cuenta?status=failed");
  redirect("/acceso?status=out");
}
