-- Pratinjau hanya bisa dibaca lewat laporan atau profil yang berhak.
create table pkh_private.media_migrasi(
 berkas text primary key check(length(berkas)=64),
 sidik text not null,
 isi bytea not null check(octet_length(isi) between 1 and 330000),
 check(encode(sha256(isi),'hex')=sidik)
);
alter table pkh_private.media_migrasi enable row level security;
revoke all on pkh_private.media_migrasi from public,anon,authenticated;
create function pkh_private.foto_ketua_saya() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(g.id,f.foto),'{}'::jsonb)
 from public.pendamping p join public.kelompok g on g.pendamping_id=p.id
 join pkh_private.profil f on f.akun=g.ketua
 where p.akun=auth.uid() and p.aktif and f.foto is not null
$$;
create function public.foto_ketua_saya() returns jsonb language sql stable security invoker set search_path='' as $$ select pkh_private.foto_ketua_saya() $$;
revoke all on function public.foto_ketua_saya(),pkh_private.foto_ketua_saya() from public,anon;
grant execute on function public.foto_ketua_saya(),pkh_private.foto_ketua_saya() to authenticated;
create function pkh_private.bukti_laporan(daftar uuid[]) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(l.id,jsonb_strip_nulls(jsonb_build_object(
 'komitmen',case when l.jenis='K' then l.foto end,
 'pkh',case when l.jenis='R' and coalesce(nullif(l.data->>'pkh',''),'0')::numeric>0 then l.foto end,
 'bpnt',case when l.jenis='R' and coalesce(nullif(l.data->>'bpnt',''),'0')::numeric>0 then l.foto_bpnt end
 ))),'{}'::jsonb)
 from pkh_private.laporan l join public.kelompok g on l.grup=g.id
 join public.pendamping p on g.pendamping_id=p.id
 where cardinality(daftar)<=12 and l.id=any(daftar) and p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
$$;
create function public.bukti_laporan(daftar uuid[]) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.bukti_laporan(daftar)$$;
revoke all on function public.bukti_laporan(uuid[]),pkh_private.bukti_laporan(uuid[]) from public,anon;
grant execute on function public.bukti_laporan(uuid[]),pkh_private.bukti_laporan(uuid[]) to authenticated;
