import {supabaseServer} from '@/lib/supabase';
import {Catalog} from './catalog';
export const dynamic='force-dynamic';
export default async function Trips({searchParams}:{searchParams:Promise<{lang?:string}>}) {
  const lang=(await searchParams).lang==='en'?'en':'es';
  let identity:string|null=null,role:string|null=null;
  try {
    const db=await supabaseServer();
    if(db){const {data:{user}}=await db.auth.getUser();if(user){identity=user.id;const profile=await db.from('profiles').select('role').eq('id',user.id).single();role=profile.data?.role??null;}}
  }catch{/* Catalog remains public when identity cannot be verified. */}
  return <Catalog key={`${lang}:${identity}`} lang={lang} identity={identity} role={role}/>;
}
