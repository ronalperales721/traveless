import {supabaseServer} from '@/lib/supabase';
import {catalogBody,catalogReply,catalogError} from '@/lib/catalog-http';
import {reviewInput} from '@/lib/review-input';

async function actor() {
  const db=await supabaseServer(true);
  if(!db)return {response:catalogReply({error:'Service unavailable'},503)};
  const {data:{user},error}=await db.auth.getUser();
  if(error && (!error.status || error.status>=500 || error.status===429))return {response:catalogReply({error:'Service unavailable'},503)};
  if(error || !user)return {response:catalogReply({error:'Authentication required'},401)};
  return {db};
}
export async function GET() {
  try {
    const session=await actor();if(session.response)return session.response;
    // shortcut: latest 100 own reviews; paginate when a tourist exceeds this history.
    const result=await session.db.from('reviews').select('reservation_id,rating,comment,created_at').order('created_at',{ascending:false}).limit(100);
    return result.error?catalogError(result.error.code):catalogReply({reviews:result.data});
  } catch {return catalogReply({error:'Service unavailable'},503);}
}
export async function POST(request: Request) {
  const body=await catalogBody(request);if(body.response)return body.response;
  const input=reviewInput(body.value);if(!input)return catalogReply({error:'Invalid review'},400);
  try {
    const session=await actor();if(session.response)return session.response;
    const result=await session.db.rpc('create_review',{p_reservation:input.reservation_id,p_rating:input.rating,p_comment:input.comment});
    return result.error?catalogError(result.error.code):catalogReply({review:result.data},201);
  } catch {return catalogReply({error:'Service unavailable'},503);}
}
