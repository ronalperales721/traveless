import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { OperatorPanel } from "./panel";

export const dynamic = "force-dynamic";

export default async function OperatorPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const lang = (await searchParams).lang === "en" ? "en" : "es";
  const db = await supabaseServer();
  if (!db) redirect("/acceso?status=unavailable");
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) redirect(`/acceso?lang=${lang}`);
  const profile = await db.from("profiles").select("role").eq("id", user.id).single();
  if (profile.error || profile.data?.role !== "operator") redirect(`/cuenta?lang=${lang}`);
  return <OperatorPanel key={`${lang}:${user.id}`} identity={user.id} lang={lang} />;
}
