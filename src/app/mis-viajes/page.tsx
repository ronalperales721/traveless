import {redirect} from 'next/navigation';
import {supabaseServer} from '@/lib/supabase';
import {simulatorEnabled} from '@/lib/payment-input';
import {stripeTestConfig} from '@/lib/stripe-test';
import {Bookings} from './bookings';
export const dynamic='force-dynamic';
export default async function MyTrips({searchParams}:{searchParams:Promise<{lang?:string}>}) {
  const lang=(await searchParams).lang==='en'?'en':'es';
  const db=await supabaseServer();if(!db)redirect('/acceso?status=unavailable');
  const {data:{user},error}=await db.auth.getUser();if(error||!user)redirect('/acceso');
  const profile=await db.from('profiles').select('role').eq('id',user.id).single();
  if(profile.error||profile.data?.role!=='tourist')redirect('/cuenta');
  return <Bookings key={`${lang}:${user.id}`} lang={lang} identity={user.id} simulator={simulatorEnabled()} stripeTest={!!stripeTestConfig()}/>;
}
