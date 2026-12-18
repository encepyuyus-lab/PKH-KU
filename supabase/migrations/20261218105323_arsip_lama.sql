alter table public.kelompok add column ref_lama text unique;
alter table public.kpm add column ref_lama text unique;
alter table public.p2k2 add column ref_lama text unique, add column peserta_lama jsonb,
 add column gabungan uuid[], add column grup_lama text;
create or replace function pkh_private.cek_presensi() returns trigger language plpgsql
set search_path='' as $$
begin
 if tg_op='UPDATE' then
   new.versi := old.versi+1;
   if old.status='Terlaksana' and new.status <> old.status then
     raise exception 'Arsip tidak boleh dibatalkan';
   end if;
 end if;
 if new.peserta_lama is not null then
   if new.status <> 'Terlaksana' or new.tanggal > (now() at time zone 'Asia/Jakarta')::date
    or exists(select 1 from jsonb_each(new.presensi) a where a.value not in ('"Hadir"','"Izin"','"Sakit"','"Alpa"'))
    or (select array_agg(key order by key) from jsonb_object_keys(new.presensi) as t(key))
      is distinct from (select array_agg(m->>'id' order by m->>'id') from jsonb_array_elements(new.peserta_lama) m)
   then raise exception 'Presensi tidak sesuai arsip'; end if;
   return new;
 end if;
 if new.status='Terlaksana' then
   if new.tanggal > (now() at time zone 'Asia/Jakarta')::date or new.presensi='{}'
     or exists(select 1 from jsonb_each(new.presensi) a
       where a.value not in ('"Hadir"','"Izin"','"Sakit"','"Alpa"')
       or not exists(select 1 from public.kpm k where k.kelompok_id=new.kelompok_id and k.id::text=a.key))
     or (tg_op='UPDATE' and old.status='Terlaksana' and
       (select array_agg(key order by key) from jsonb_object_keys(new.presensi) as t(key))
       is distinct from (select array_agg(key order by key) from jsonb_object_keys(old.presensi) as t(key)))
     or ((tg_op='INSERT' or old.status<>'Terlaksana') and exists(
       select 1 from public.kpm k where k.kelompok_id=new.kelompok_id and not new.presensi ? k.id::text))
   then raise exception 'Periksa tanggal dan daftar hadir'; end if;
 elsif new.presensi <> '{}' then raise exception 'Kegiatan belum terlaksana';
 end if;
 return new;
end $$;
