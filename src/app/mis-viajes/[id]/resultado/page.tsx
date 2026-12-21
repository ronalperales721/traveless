import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { PaymentResultClient } from "./payment-result";

export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export default async function PaymentResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string; source?: string; state?: string; decision?: string }>;
}) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();

  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "es";
  const db = await supabaseServer();
  if (!db) redirect("/acceso?status=unavailable");
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) redirect(`/acceso?lang=${lang}`);
  const profile = await db.from("profiles").select("role").eq("id", user.id).single();
  if (profile.error || profile.data?.role !== "tourist") redirect(`/cuenta?lang=${lang}`);

  return (
    <PaymentResultClient
      reservationId={id}
      lang={lang}
      source={sp.source ?? ""}
      returnState={sp.state ?? sp.decision ?? ""}
    />
  );
}
