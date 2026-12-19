create function pkh_private.kpm_tanpa_foto() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(k.id),'[]'::jsonb)
 from public.kpm k join public.kelompok g on k.kelompok_id=g.id
 join public.pendamping p on p.id=g.pendamping_id
 left join pkh_private.rincian r on k.id=r.kid
 where p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
 and not k.diarsipkan and nullif(r.foto,'') is null
$$;
create function public.kpm_tanpa_foto() returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.kpm_tanpa_foto()$$;
revoke all on function public.kpm_tanpa_foto(),pkh_private.kpm_tanpa_foto() from public,anon;
grant execute on function public.kpm_tanpa_foto(),pkh_private.kpm_tanpa_foto() to authenticated;
