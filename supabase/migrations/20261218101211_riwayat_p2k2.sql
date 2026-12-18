alter table public.p2k2 add column dihapus boolean not null default false;
create unique index p2k2_aktif_unik on public.p2k2(kelompok_id,tanggal,materi) where not dihapus;
alter table public.p2k2 drop constraint p2k2_kelompok_id_tanggal_materi_key;
grant update(dihapus) on public.p2k2 to authenticated;
