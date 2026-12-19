create table public.dukungan_aplikasi (
 utama boolean primary key default true check (utama),
 bsi text not null check(bsi ~ '^[0-9]{8,20}$'),
 wa text not null check(wa ~ '^62[0-9]{8,13}$'),
 lokal text not null check(lokal ~ '^0[0-9]{8,13}$' and wa='62'||substr(lokal,2))
);
alter table public.dukungan_aplikasi enable row level security;
revoke all on public.dukungan_aplikasi from public,anon,authenticated;
grant select on public.dukungan_aplikasi to authenticated;
create policy informasi_pengguna on public.dukungan_aplikasi for select to authenticated using (
 exists(select 1 from public.pendamping where akun=auth.uid() and aktif)
 or exists(select 1 from public.kelompok where ketua=auth.uid())
 or exists(select 1 from public.admin_pusat where akun=auth.uid())
);
