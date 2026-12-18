alter table public.kelompok add column desa text not null default '',add column kampung text not null default '',
 add column pengguna_ketua text not null default '',add column ketua_nonaktif uuid unique references auth.users(id) on delete set null;
alter table public.kelompok add constraint satu_ketua check (ketua is null or ketua_nonaktif is null);
create function public.buat_kelompok_produksi(pemilik uuid, ketua_baru uuid, data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare pid uuid; hasil uuid;
begin
 select id into pid from public.pendamping where akun=pemilik and aktif for update;
 if pid is null or ketua_baru is null or ketua_baru=pemilik then raise exception 'Akses ditolak'; end if;
 insert into pkh_private.identitas(pengguna,garam,alias_email,rahasia)
 values(lower(trim(data->>'username')),data->>'garam',data->>'alias',data->>'rahasia');
 insert into public.kelompok(pendamping_id,nama,alamat,nama_ketua,ketua,desa,kampung,pengguna_ketua)
 values(pid,trim(data->>'groupName'),concat_ws(', ',data->>'kampung',data->>'desa'),trim(data->>'chairName'),ketua_baru,
 data->>'desa',data->>'kampung',lower(trim(data->>'username'))) returning id into hasil;
 return hasil;
end $$;
revoke all on function public.buat_kelompok_produksi(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.buat_kelompok_produksi(uuid,uuid,jsonb) to service_role;
create function pkh_private.atur_kelompok_produksi(grup uuid, data jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare g public.kelompok;
begin
 select k.* into g from public.kelompok k join public.pendamping p on p.id=k.pendamping_id where k.id=grup and p.akun=auth.uid() and p.aktif for update of k;
 if not found then raise exception 'Akses ditolak';end if;
 if data?'aktif' then
 if data->>'aktif'='false' and g.ketua is not null then
 update public.kelompok set ketua_nonaktif=ketua,ketua=null where id=grup;
 elsif data->>'aktif'='true' and g.ketua_nonaktif is not null then
 update public.kelompok set ketua=ketua_nonaktif,ketua_nonaktif=null where id=grup;
 end if;
 else
 if coalesce(data->>'password','')<>'' or lower(trim(coalesce(data->>'username','')))<>g.pengguna_ketua then raise exception 'Perubahan kredensial belum tersedia';end if;
 update public.kelompok set nama=trim(data->>'groupName'),nama_ketua=trim(data->>'chairName'),kampung=data->>'kampung',desa=data->>'desa',alamat=concat_ws(', ',data->>'kampung',data->>'desa') where id=grup;
 end if;
 return true;
end $$;
create function public.atur_kelompok_produksi(grup uuid,data jsonb) returns boolean language sql security invoker set search_path='' as $$select pkh_private.atur_kelompok_produksi(grup,data)$$;
revoke all on function public.atur_kelompok_produksi(uuid,jsonb),pkh_private.atur_kelompok_produksi(uuid,jsonb) from public,anon;
grant execute on function public.atur_kelompok_produksi(uuid,jsonb),pkh_private.atur_kelompok_produksi(uuid,jsonb) to authenticated;
