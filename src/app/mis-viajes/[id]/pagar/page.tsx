import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { simulatorEnabled } from "@/lib/payment-input";
import { stripeTestConfig } from "@/lib/stripe-test";
import { PaymentReviewClient } from "./payment-review";

export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export default async function PaymentReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();

  const lang = (await searchParams).lang === "en" ? "en" : "es";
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
    <PaymentReviewClient
      reservationId={id}
      lang={lang}
      identity={user.id}
      simulator={simulatorEnabled()}
      stripeTest={!!stripeTestConfig()}
    />
  );
}
