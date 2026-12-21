import { catalogOperator, catalogReply, catalogError } from "@/lib/catalog-http";

export async function GET(request: Request) {
  const id=new URL(request.url).searchParams.get("departure_id");
  if (!id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return catalogReply({error:"Invalid departure"},400);
  try {
    const actor=await catalogOperator(); if (actor.response) return actor.response;
    const result=await actor.db.rpc("boarding_manifest",{p_departure:id});
    return result.error ? catalogError(result.error.code) : catalogReply({manifest:result.data});
  } catch { return catalogReply({error:"Service unavailable"},503); }
}
