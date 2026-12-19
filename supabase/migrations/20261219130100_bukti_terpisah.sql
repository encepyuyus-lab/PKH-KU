-- Referensi lama dipadankan pada laporan, kelompok dan KPM sekaligus.
create view pkh_private.asal_bukti with (security_invoker=true) as
select l.id,case when l.jenis='K' then nullif(s.isi->>7,'') end komitmen,
 case when l.jenis='R' then nullif(s.isi->>17,'') end pkh,
 case when l.jenis='R' then nullif(s.isi->>19,'') end bpnt,
 case when l.jenis='R' then nullif(s.isi->>10,'') end gabungan,
 case when l.jenis='K' then s.isi->>3 else s.isi->>12 end waktu
from pkh_private.laporan l join public.kelompok g on g.id=l.grup
join public.kpm k on k.id=l.kid
join pkh_private.sumber s on s.tab=split_part(l.sumber,':',1) and s.isi->>0=split_part(l.sumber,':',2)
 and s.isi->>1=k.ref_lama and s.isi->>2=g.ref_lama
 where (s.tab='KOMITMEN' and l.jenis='K') or (s.tab='REKONSILIASI_PENCAIRAN' and l.jenis='R');
revoke all on pkh_private.asal_bukti from public,anon,authenticated;
create function pkh_private.pratinjau_lama(file_id text) returns text language sql stable security invoker set search_path='' as $$
 select 'data:image/jpeg;base64,'||replace(encode(isi,'base64'),chr(10),'')
 from pkh_private.media_migrasi where berkas=encode(sha256(convert_to(file_id,'UTF8')),'hex')
$$;
revoke all on function pkh_private.pratinjau_lama(text) from public,anon,authenticated;

create or replace function pkh_private.bukti_laporan(daftar uuid[]) returns jsonb language sql stable security definer set search_path='' as $$
 with akses as materialized (
 select l.id,l.jenis,l.data,l.foto,l.foto_bpnt,a.komitmen,a.pkh,a.bpnt,a.gabungan
 from pkh_private.laporan l join public.kelompok g on l.grup=g.id
 join public.pendamping p on g.pendamping_id=p.id
 left join pkh_private.asal_bukti a on a.id=l.id
 where cardinality(daftar)<=12 and l.id=any(daftar) and p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
 )
 select coalesce(jsonb_object_agg(id,jsonb_strip_nulls(jsonb_build_object(
 'komitmen',case when jenis='K' then coalesce(foto,pkh_private.pratinjau_lama(komitmen)) end,
 'pkh',case when jenis='R' and data->>'pkh' ~ '[1-9]' then coalesce(foto,pkh_private.pratinjau_lama(coalesce(pkh,gabungan))) end,
 'bpnt',case when jenis='R' and data->>'bpnt' ~ '[1-9]' then coalesce(foto_bpnt,pkh_private.pratinjau_lama(coalesce(bpnt,gabungan))) end,
 'sumberK',case when foto is null then komitmen end,
 'sumberP',case when foto is null and data->>'pkh' ~ '[1-9]' then coalesce(pkh,gabungan) end,
 'sumberB',case when foto_bpnt is null and data->>'bpnt' ~ '[1-9]' then coalesce(bpnt,gabungan) end,
 'bersama',gabungan is not null and pkh is null and bpnt is null and foto is null and foto_bpnt is null
 ))),'{}'::jsonb) from akses
$$;
create function pkh_private.info_bukti(grup uuid,periode text,tipe text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(l.id,jsonb_build_object(
 'k',l.jenis='K' and (l.foto is not null or a.komitmen is not null),
 'p',l.jenis='R' and l.data->>'pkh' ~ '[1-9]' and (l.foto is not null or coalesce(a.pkh,a.gabungan) is not null),
 'b',l.jenis='R' and l.data->>'bpnt' ~ '[1-9]' and (l.foto_bpnt is not null or coalesce(a.bpnt,a.gabungan) is not null),
 'waktu',coalesce(a.waktu,to_char(l.diubah at time zone 'Asia/Jakarta','DD/MM/YYYY HH24:MI'))
 )),'{}'::jsonb)
 from pkh_private.laporan l join public.kelompok g on l.grup=g.id join public.pendamping p on g.pendamping_id=p.id
 left join pkh_private.asal_bukti a on a.id=l.id
 where g.id=$1 and l.bulan=$2 and l.jenis=$3 and p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
$$;
create function public.info_bukti(grup uuid,periode text,tipe text) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.info_bukti(grup,periode,tipe)$$;
revoke all on function public.info_bukti(uuid,text,text),pkh_private.info_bukti(uuid,text,text) from public,anon;
grant execute on function public.info_bukti(uuid,text,text),pkh_private.info_bukti(uuid,text,text) to authenticated;
