import { catalogBody, catalogOperator, catalogReply, catalogError } from "@/lib/catalog-http";
import { boardingInput } from "@/lib/boarding-input";

export async function POST(request: Request) {
  const body=await catalogBody(request); if (body.response) return body.response;
  const input=boardingInput(body.value);
  if (!input) return catalogReply({error:"Invalid boarding events"},400);
  try {
    const actor=await catalogOperator(); if (actor.response) return actor.response;
    const result=await actor.db.rpc("sync_boardings",{p_departure:input.departure_id,p_events:input.events});
    if (result.error?.code==="PT409") return catalogReply({error:"Boarding event conflict"},409);
    return result.error ? catalogError(result.error.code) : catalogReply({results:result.data});
  } catch { return catalogReply({error:"Service unavailable"},503); }
}
