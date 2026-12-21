import {catalogBody,catalogError,catalogOperator,catalogReply} from "@/lib/catalog-http";
import {tourInput} from "@/lib/catalog-input";
export async function GET() {
  const session=await catalogOperator(); if (session.response) return session.response;
  const {data,error}=await session.db.from("tours").select("id,destination_slug,name_es,name_en,duration_minutes").order("id").limit(100);
  return error ? catalogError(error.code) : catalogReply({tours:data});
}
export async function POST(request: Request) {
  const body=await catalogBody(request); if (body.response) return body.response;
  const session=await catalogOperator(); if (session.response) return session.response;
  const value=tourInput(body.value); if (!value) return catalogReply({error:"Invalid tour"},400);
  const {data,error}=await session.db.from("tours").insert({...value,owner_id:session.user.id}).select("id,destination_slug,name_es,name_en,duration_minutes").single();
  return error ? catalogError(error.code) : catalogReply({tour:data},201);
}
