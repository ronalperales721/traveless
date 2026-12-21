import { createClient } from "@supabase/supabase-js";
import { cloudConfig, supabaseServer } from "@/lib/supabase";
import { catalogBody, catalogError, catalogReply } from "@/lib/catalog-http";
import { paymentInput, simulatorEnabled } from "@/lib/payment-input";

export async function POST(request: Request) {
  if (!simulatorEnabled()) return catalogReply({error:"Simulator disabled"},404);
  const body=await catalogBody(request); if (body.response) return body.response;
  const input=paymentInput(body.value); if (!input) return catalogReply({error:"Invalid simulation"},400);
  const db=await supabaseServer(true);
  if (!db) return catalogReply({error:"Service unavailable"},503);
  const {data:{user},error}=await db.auth.getUser();
  if (error || !user) return catalogReply({error:"Authentication required"},401);
  const config=cloudConfig();
  const secret=process.env.SUPABASE_SECRET_KEY;
  if (!config || !secret) return catalogReply({error:"Simulator unavailable"},503);
  const server=createClient(config.url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const result=await server.rpc("simulate_payment",{p_tourist:user.id,p_reservation:input.reservation_id,p_event:input.event_id,p_decision:input.decision});
  if (result.error?.code === "PT409") return catalogReply({error:"Simulation conflict or reservation unavailable"},409);
  return result.error ? catalogError(result.error.code) : catalogReply(result.data);
}
