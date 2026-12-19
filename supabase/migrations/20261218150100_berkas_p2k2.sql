create table pkh_private.berkas_p2k2(
 berkas text primary key, mime text not null check(mime in ('image/jpeg','image/png','image/webp')),
 isi bytea not null check(octet_length(isi) between 1 and 10485760),
 sidik text not null check(sidik=encode(sha256(isi),'hex'))
);
alter table pkh_private.berkas_p2k2 enable row level security;
revoke all on pkh_private.berkas_p2k2 from public,anon,authenticated;
create function pkh_private.dokumen_p2k2(kegiatan uuid) returns jsonb
language sql stable security definer set search_path='' as $$
select coalesce(jsonb_object_agg(b.berkas,jsonb_build_object('mime',b.mime,'base64',replace(encode(b.isi,'base64'),chr(10),''),'sidik',b.sidik)),'{}')
from pkh_private.arsip_p2k2 a join pkh_private.berkas_p2k2 b using(berkas)
 join public.p2k2 e on e.id=a.kegiatan
 join public.kelompok g on g.id=e.kelompok_id
 join public.pendamping p on p.id=g.pendamping_id
 where a.kegiatan=$1 and not e.dihapus and p.aktif and p.akun=auth.uid()
$$;
create function public.dokumen_p2k2(kegiatan uuid) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.dokumen_p2k2(kegiatan)$$;
revoke all on function public.dokumen_p2k2(uuid),pkh_private.dokumen_p2k2(uuid) from public,anon;
grant execute on function public.dokumen_p2k2(uuid),pkh_private.dokumen_p2k2(uuid) to authenticated;
