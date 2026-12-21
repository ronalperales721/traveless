import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { TripDetailClient } from "./detail-client";

export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export default async function DepartureDetailPage({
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
  const user = db ? (await db.auth.getUser()).data.user : null;
  const role =
    db && user
      ? (await db.from("profiles").select("role").eq("id", user.id).single()).data?.role ?? null
      : null;

  return <TripDetailClient departureId={id} lang={lang} identity={user?.id ?? null} role={role} />;
}
