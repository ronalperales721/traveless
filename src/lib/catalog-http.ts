import { sameOrigin } from "@/lib/request-origin";
import {supabaseServer} from "@/lib/supabase";
import {boundedBody} from "@/lib/permit-input";
export function catalogReply(data: unknown,status=200) {
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
export async function catalogOperator() {
  const db=await supabaseServer(true);
  if (!db) return {response:catalogReply({error:"Service unavailable"},503)};
  const {data:{user},error}=await db.auth.getUser();
  if (error && (!error.status || error.status>=500 || error.status===429)) return {response:catalogReply({error:"Service unavailable"},503)};
  if (error || !user) return {response:catalogReply({error:"Authentication required"},401)};
  const profile=await db.from("profiles").select("role").eq("id",user.id).single();
  if (profile.error) return {response:catalogReply({error:"Service unavailable"},503)};
  if (profile.data.role !== "operator") return {response:catalogReply({error:"Operator required"},403)};
  return {db,user};
}
export async function catalogBody(request: Request) {
  if (!sameOrigin(request)) return {response:catalogReply({error:"Invalid origin"},403)};
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return {response:catalogReply({error:"JSON required"},415)};
  try {
    const bytes=await boundedBody(request,32768);
    if (!bytes) return {response:catalogReply({error:"Body too large"},413)};
    return {value:JSON.parse(new TextDecoder().decode(bytes)) as unknown};
  } catch { return {response:catalogReply({error:"Invalid JSON"},400)}; }
}
export function catalogError(code: string) {
  return catalogReply({error:"Catalog operation rejected"},code === "42501" ? 403 : code === "P0002" ? 404 : code === "PT409" ? 409 : code.startsWith("22") || code.startsWith("23") ? 400 : 503);
}
