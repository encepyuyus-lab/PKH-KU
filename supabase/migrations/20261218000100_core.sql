create table public.pendamping (
 id uuid primary key default gen_random_uuid(),
 akun uuid unique not null references auth.users(id),
 nama text not null,
 aktif boolean not null default true
);
create table public.kelompok (
 id uuid primary key default gen_random_uuid(),
 pendamping_id uuid not null references public.pendamping(id),
 nama text not null check (length(trim(nama)) between 1 and 120),
 unique(pendamping_id,nama)
);
create table public.kpm (
 id uuid primary key default gen_random_uuid(),
 kelompok_id uuid not null references public.kelompok(id),
 nama text not null check (length(trim(nama)) between 1 and 150),
 desa text not null default '',
 bantuan text not null default ''
);
create index kpm_kelompok_idx on public.kpm(kelompok_id);
alter table public.pendamping enable row level security;
alter table public.kelompok enable row level security;
alter table public.kpm enable row level security;
revoke all on public.pendamping, public.kelompok, public.kpm from anon, authenticated, public;
grant select on public.pendamping, public.kelompok, public.kpm to authenticated;
grant insert (pendamping_id,nama) on public.kelompok to authenticated;
create policy profil on public.pendamping for select to authenticated
 using (akun=(select auth.uid()) and aktif);
create policy kelompok_baca on public.kelompok for select to authenticated
 using (pendamping_id in (select id from public.pendamping));
create policy kelompok_buat on public.kelompok for insert to authenticated
 with check (pendamping_id in (select id from public.pendamping));
create policy kpm_baca on public.kpm for select to authenticated
 using (kelompok_id in (select id from public.kelompok));
grant insert (kelompok_id,nama,desa,bantuan) on public.kpm to authenticated;
create policy kpm_buat on public.kpm for insert to authenticated
 with check (kelompok_id in (select id from public.kelompok));
