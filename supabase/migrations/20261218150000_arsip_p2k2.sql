-- Hanya arsip dari snapshot produksi. Berkas asli tidak ditulis ulang.
insert into storage.buckets(id,name,public,allowed_mime_types,file_size_limit)
values ('arsip-p2k2','arsip-p2k2',false,array['image/png','image/jpeg','image/webp'],10485760);
create table pkh_private.arsip_p2k2(
 berkas text not null, kegiatan uuid not null references public.p2k2(id),
 primary key(berkas,kegiatan)
);
alter table pkh_private.arsip_p2k2 enable row level security;
revoke all on pkh_private.arsip_p2k2 from public,anon,authenticated;
insert into pkh_private.arsip_p2k2
select distinct encode(sha256(convert_to(x,'UTF8')),'hex'),e.id
from public.p2k2 e join pkh_private.sumber s on e.ref_lama=s.isi->>0
cross join lateral unnest(case when s.tab='P2K2_KEGIATAN' then array[s.isi->>11,s.isi->>17,s.isi->>20] else array[s.isi->>6] end) x
where s.baris>1 and s.tab in ('P2K2_KEGIATAN','P2K2_PRESENSI')
and e.status='Terlaksana' and x ~ '^[a-zA-Z0-9_-]{15,}$';
create function pkh_private.baca_arsip_p2k2(berkas_input text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from pkh_private.arsip_p2k2 a
 join public.p2k2 e on e.id=a.kegiatan
 join public.kelompok g on g.id=e.kelompok_id
 join public.pendamping p on p.id=g.pendamping_id
 where a.berkas=berkas_input and not e.dihapus and p.aktif and p.akun=auth.uid())
$$;
revoke all on function pkh_private.baca_arsip_p2k2(text) from public,anon;
grant execute on function pkh_private.baca_arsip_p2k2(text) to authenticated;
create policy "Pendamping membaca arsip P2K2 sendiri" on storage.objects
for select to authenticated using(bucket_id='arsip-p2k2' and pkh_private.baca_arsip_p2k2(name));
