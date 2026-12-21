import {catalogOperator,catalogReply} from "@/lib/catalog-http";
export async function GET() {
  try {
    const actor=await catalogOperator(); if(actor.response) return actor.response;
    return catalogReply({operator_id:actor.user.id});
  } catch {return catalogReply({error:"Service unavailable"},503);}
}
