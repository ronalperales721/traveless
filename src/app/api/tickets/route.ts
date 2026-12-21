import { supabaseServer } from "@/lib/supabase";
import { catalogReply, catalogError } from "@/lib/catalog-http";
export async function GET() {
  const db=await supabaseServer(true);
  if (!db) return catalogReply({error:"Service unavailable"},503);
  const {data:{user},error}=await db.auth.getUser();
  if (error || !user) return catalogReply({error:"Authentication required"},401);
  // shortcut: latest 100 own tickets; add cursor pagination if needed.
  const result=await db.from("tickets").select("reservation_id,code,created_at").order("created_at",{ascending:false}).limit(100);
  return result.error ? catalogError(result.error.code) : catalogReply({tickets:result.data});
}
