-- Add a scoped duplicate token for cached legacy commitment images.
-- The existing authorization, dates and photo access remain unchanged.
-- The token is returned only to the owning active Pendamping, and only for
-- identical metadata and a verified cached file fingerprint in this slot.
create or replace function pkh_private.info_bukti(grup uuid, periode text, tipe text)
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
 select coalesce(jsonb_object_agg(l.id,jsonb_build_object(
 'k',l.jenis='K' and (l.foto is not null or a.komitmen is not null),
 'p',l.jenis='R' and l.data->>'pkh' ~ '[1-9]' and (l.foto is not null or coalesce(a.pkh,a.gabungan) is not null),
 'b',l.jenis='R' and l.data->>'bpnt' ~ '[1-9]' and (l.foto_bpnt is not null or coalesce(a.bpnt,a.gabungan) is not null),
 'waktu',coalesce(a.waktu,to_char(l.diubah at time zone 'Asia/Jakarta','DD/MM/YYYY HH24:MI')),
 'duplikatK',case when p.akun=auth.uid() and l.jenis='K' and l.foto is null and a.waktu is not null and m.sidik is not null and m.sidik<>'' and m.isi is not null
 then encode(sha256(convert_to(jsonb_build_array(l.kid,l.bulan,l.bagian,l.data,l.status,l.pesan,m.sidik)::text,'UTF8')),'hex') end
 )),'{}'::jsonb)
 from pkh_private.laporan l join public.kelompok g on l.grup=g.id join public.pendamping p on g.pendamping_id=p.id
 left join pkh_private.asal_bukti a on a.id=l.id
 left join pkh_private.media_migrasi m on l.jenis='K' and l.foto is null and p.akun=auth.uid() and m.berkas=encode(sha256(convert_to(a.komitmen,'UTF8')),'hex')
 where g.id=$1 and l.bulan=$2 and l.jenis=$3 and p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
$function$;
