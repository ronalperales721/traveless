import { supabaseServer } from "@/lib/supabase";
import { catalogBody, catalogReply, catalogError } from "@/lib/catalog-http";
import { reservationInput } from "@/lib/reservation-input";

export async function GET() {
  const db=await supabaseServer(true);
  if (!db) return catalogReply({error:"Service unavailable"},503);
  const {data:{user},error}=await db.auth.getUser();
  if (error || !user) return catalogReply({error:"Authentication required"},401);
  // shortcut: latest 100 own bookings; add cursor pagination when users exceed this limit.
  const result=await db.from("reservations").select("*").order("created_at",{ascending:false}).limit(100);
  return result.error ? catalogError(result.error.code) : catalogReply({reservations:result.data});
}

export async function POST(request: Request) {
  const body=await catalogBody(request); if (body.response) return body.response;
  const input=reservationInput(body.value);
  if (!input) return catalogReply({error:"Invalid reservation"},400);
  const db=await supabaseServer(true);
  if (!db) return catalogReply({error:"Service unavailable"},503);
  const {data:{user},error}=await db.auth.getUser();
  if (error || !user) return catalogReply({error:"Authentication required"},401);
  const result=await db.rpc("reserve_departure",{p_departure:input.departure_id,p_passengers:input.passengers,p_key:input.operation_key});
  if (result.error?.code === "PT409") return catalogReply({error:"Reservation conflict or departure unavailable"},409);
  return result.error ? catalogError(result.error.code) : catalogReply({reservation:result.data});
}
