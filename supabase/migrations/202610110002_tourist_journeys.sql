begin;
  -- A private projection supplies historic itinerary and eligibility without widening table RLS.
  create function public.tourist_journeys(p_lang text default 'es') returns jsonb
  language plpgsql stable security definer set search_path='' as $$
  begin
    if p_lang is null or p_lang not in ('es','en') then raise exception 'Invalid language' using errcode='22023'; end if;
    if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='tourist') then
      raise exception 'Tourist required' using errcode='42501'; end if;
    return coalesce((select jsonb_agg(j.value order by j.created_at desc,j.id) from (
      select r.id,r.created_at,jsonb_build_object('id',r.id,'departure_id',r.departure_id,'passengers',r.passengers,
        'status',case when r.status='pending' and r.expires_at<=statement_timestamp() then 'expired' else r.status end,
        'expires_at',r.expires_at,'total_cents',r.total_cents,'unit_price_cents',r.unit_price_cents,'charges',r.charges,
        'tour',case when p_lang='es' then t.name_es else t.name_en end,
        'destination',case when p_lang='es' then dest.name_es else dest.name_en end,
        'starts_at',d.starts_at,'ends_at',d.ends_at,'completed_at',d.completed_at,'boarded_at',b.boarded_at,
        'ticket_code',case when r.status='confirmed' then tk.code else null end,
        'review',case when rv.reservation_id is null then null else jsonb_build_object('rating',rv.rating,'comment',rv.comment) end) as value
      from public.reservations r join public.departures d on d.id=r.departure_id
        join public.tours t on t.id=d.tour_id join public.destinations dest on dest.slug=t.destination_slug
        left join public.tickets tk on tk.reservation_id=r.id left join public.boardings b on b.reservation_id=r.id
        left join public.reviews rv on rv.reservation_id=r.id
      where r.tourist_id=auth.uid() order by r.created_at desc,r.id limit 100
    ) j),'[]'::jsonb);
  end $$;
  revoke all on function public.tourist_journeys(text) from public,anon;
  grant execute on function public.tourist_journeys(text) to authenticated;
  commit;
