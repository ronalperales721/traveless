"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

export async function assignRole(form: FormData) {
  const target = form.get("target");
  const role = form.get("role");
  if (typeof target !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(target) ||
      typeof role !== "string" || !["tourist", "operator", "administrator"].includes(role)) {
    redirect("/cuenta?status=role-invalid");
  }
  const supabase = await supabaseServer(true);
  if (!supabase) redirect("/acceso?status=unavailable");
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/acceso");
  // SQL checks the current stored role on every call, including a direct RPC call.
  const { error } = await supabase.rpc("set_profile_role", { target_id: target, new_role: role });
  redirect(error ? "/cuenta?status=role-denied" : "/cuenta?status=role-updated");
}
