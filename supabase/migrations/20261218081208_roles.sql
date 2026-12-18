create table public.admin_pusat (
 akun uuid primary key references auth.users(id) on delete cascade
);
alter table public.admin_pusat enable row level security;
revoke all on public.admin_pusat from public,anon,authenticated;
grant select on public.admin_pusat to authenticated;
create policy admin_sendiri on public.admin_pusat for select to authenticated
 using (akun=(select auth.uid()));

grant insert (nama,akun), update (aktif) on public.pendamping to authenticated;
alter policy profil on public.pendamping using (
 (akun=(select auth.uid()) and aktif) or exists (select 1 from public.admin_pusat where akun=(select auth.uid()))
);
create policy daftar_pendamping on public.pendamping for insert to authenticated
 with check (akun<>(select auth.uid()) and length(trim(nama)) between 1 and 120
 and exists (select 1 from public.admin_pusat where akun=(select auth.uid())));
create policy status_pendamping on public.pendamping for update to authenticated
 using (exists (select 1 from public.admin_pusat where akun=(select auth.uid())))
 with check (exists (select 1 from public.admin_pusat where akun=(select auth.uid())));

alter table public.kelompok add column ketua uuid unique references auth.users(id) on delete set null;
grant update (ketua) on public.kelompok to authenticated;
create policy atur_ketua on public.kelompok for update to authenticated
 using (exists (select 1 from public.pendamping p where p.id=kelompok.pendamping_id and p.aktif and p.akun=(select auth.uid())))
 with check (ketua is distinct from (select auth.uid()) and exists (
 select 1 from public.pendamping p where p.id=kelompok.pendamping_id and p.aktif and p.akun=(select auth.uid())));

-- Only return the caller's own assignment while its supervisor is active.
create schema if not exists pkh_private;
revoke all on schema pkh_private from public,anon,authenticated;
grant usage on schema pkh_private to authenticated;
create function pkh_private.kelompok_saya() returns uuid
language sql stable security definer set search_path='' as $$
 select g.id from public.kelompok g join public.pendamping p on p.id=g.pendamping_id
 where g.ketua=auth.uid() and p.aktif
$$;
revoke all on function pkh_private.kelompok_saya() from public,anon,authenticated;
grant execute on function pkh_private.kelompok_saya() to authenticated;
alter policy kelompok_baca on public.kelompok using (
 id=(select pkh_private.kelompok_saya()) or exists (
 select 1 from public.pendamping p where p.id=kelompok.pendamping_id and p.akun=(select auth.uid()) and p.aktif));
alter policy kpm_baca on public.kpm using (
 kelompok_id=(select pkh_private.kelompok_saya()) or exists (
 select 1 from public.kelompok g join public.pendamping p on p.id=g.pendamping_id
 where g.id=kpm.kelompok_id and p.akun=(select auth.uid()) and p.aktif));
