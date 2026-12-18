grant update(nama,desa,bantuan) on public.kpm to authenticated;
create policy kpm_edit on public.kpm for update to authenticated using (
 exists(select 1 from public.kelompok g join public.pendamping p on p.id=g.pendamping_id
 where g.id=kpm.kelompok_id and p.aktif and p.akun=(select auth.uid())));

create table public.p2k2 (
 id uuid primary key default gen_random_uuid(),
 kelompok_id uuid not null references public.kelompok(id),
 tanggal date not null,
 materi text not null check(length(trim(materi)) between 1 and 160),
 tempat text not null check(length(trim(tempat)) between 1 and 160),
 status text not null check(status in ('Terjadwal','Terlaksana','Dibatalkan')),
 presensi jsonb not null default '{}',
 versi int not null default 1,
 unique(kelompok_id,tanggal,materi)
);
alter table public.p2k2 enable row level security;
revoke all on public.p2k2 from public,anon,authenticated;
grant select, insert(kelompok_id,tanggal,materi,tempat,status,presensi),
 update(tanggal,materi,tempat,status,presensi) on public.p2k2 to authenticated;
create policy p2k2_pemilik on public.p2k2 for all to authenticated using (
 exists(select 1 from public.kelompok g join public.pendamping p on p.id=g.pendamping_id
 where g.id=p2k2.kelompok_id and p.aktif and p.akun=(select auth.uid())));

create function pkh_private.cek_presensi() returns trigger language plpgsql
set search_path='' as $$
begin
 if tg_op='UPDATE' then
   new.versi := old.versi+1;
   if old.status='Terlaksana' and new.status <> old.status then
     raise exception 'Arsip tidak boleh dibatalkan';
   end if;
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
revoke all on function pkh_private.cek_presensi() from public,anon,authenticated;
create trigger cek_presensi before insert or update on public.p2k2
 for each row execute function pkh_private.cek_presensi();
