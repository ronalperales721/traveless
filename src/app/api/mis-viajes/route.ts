import {supabaseServer} from '@/lib/supabase';
import {catalogReply,catalogError} from '@/lib/catalog-http';
export async function GET(request:Request) {
  const lang=new URL(request.url).searchParams.get('lang')??'es';
  if(lang!=='es'&&lang!=='en')return catalogReply({error:'Invalid language'},400);
  try {
    const db=await supabaseServer(true);if(!db)return catalogReply({error:'Service unavailable'},503);
    const {data:{user},error}=await db.auth.getUser();
    if(error&&(!error.status||error.status>=500||error.status===429))return catalogReply({error:'Service unavailable'},503);
    if(error||!user)return catalogReply({error:'Authentication required'},401);
    const result=await db.rpc('tourist_journeys',{p_lang:lang});
    return result.error?catalogError(result.error.code):catalogReply({journeys:result.data});
  }catch{return catalogReply({error:'Service unavailable'},503);}
}
