import {catalogBody,catalogOperator,catalogReply,catalogError} from '@/lib/catalog-http';
import {completionInput} from '@/lib/review-input';

export async function POST(request: Request) {
  const body=await catalogBody(request); if(body.response)return body.response;
  const input=completionInput(body.value); if(!input)return catalogReply({error:'Invalid departure'},400);
  try {
    const actor=await catalogOperator(); if(actor.response)return actor.response;
    const result=await actor.db.rpc('complete_departure',{p_departure:input.departure_id});
    return result.error?catalogError(result.error.code):catalogReply({departure:result.data});
  } catch {return catalogReply({error:'Service unavailable'},503);}
}
