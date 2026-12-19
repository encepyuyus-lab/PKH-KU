create function pkh_private.foto_profil_kpm(daftar uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(k.id,r.foto),'{}'::jsonb)
 from public.kpm k join public.kelompok g on k.kelompok_id=g.id
 join public.pendamping p on p.id=g.pendamping_id
 join pkh_private.rincian r on k.id=r.kid
 where cardinality(daftar)<=12 and k.id=any(daftar)
 and p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
 and not k.diarsipkan and r.foto is not null
$$;
create function public.foto_profil_kpm(daftar uuid[]) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.foto_profil_kpm(daftar)$$;
revoke all on function public.foto_profil_kpm(uuid[]),pkh_private.foto_profil_kpm(uuid[]) from public,anon;
grant execute on function public.foto_profil_kpm(uuid[]),pkh_private.foto_profil_kpm(uuid[]) to authenticated;
