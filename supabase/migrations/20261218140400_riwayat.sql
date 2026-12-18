alter table public.pendamping add column wilayah text not null default '';
grant select(wilayah) on public.pendamping to authenticated;
update public.kelompok g set pengguna_ketua=i.pengguna from auth.users u join pkh_private.identitas i on i.alias_email=to_jsonb(u)->>'email' where g.ketua=u.id and g.pengguna_ketua='';
create function public.buat_pendamping_produksi(pemilik uuid,ketua_baru uuid,data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare hasil uuid;
begin
 perform 1 from public.admin_pusat where akun=pemilik for update;
 if not found or ketua_baru is null or ketua_baru=pemilik then raise exception 'Akses ditolak';end if;
 insert into pkh_private.identitas(pengguna,garam,alias_email,rahasia)
 values(lower(trim(data->>'username')),data->>'garam',data->>'alias',data->>'rahasia');
 insert into public.pendamping(akun,nama,wilayah) values(ketua_baru,trim(data->>'nama'),trim(data->>'wilayah')) returning id into hasil;
 return hasil;
end $$;
revoke all on function public.buat_pendamping_produksi(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.buat_pendamping_produksi(uuid,uuid,jsonb) to service_role;

create function public.koreksi_p2k2(kegiatan uuid,revisi int,aksi text,isi jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.p2k2; b jsonb; k text; alasan_baru text:=trim(isi->>'alasan');
begin
 select * into r from public.p2k2 where id=kegiatan and versi=revisi and status='Terlaksana' and dihapus=(aksi='pulihkan') for update;
 if not found then raise exception 'Data berubah atau tidak tersedia. Muat ulang riwayat.'; end if;
 if coalesce(length(alasan_baru),0) not between 1 and 300 then raise exception 'Isi alasan perubahan.'; end if;
 if aksi='edit' then
  b:=coalesce(r.bukti,'{}');
  if not (isi?'presensi') or (select array_agg(key order by key) from jsonb_object_keys(r.presensi) key) is distinct from
   (select array_agg(key order by key) from jsonb_object_keys(isi->'presensi') key) then raise exception 'Peserta berubah';end if;
  for k in select jsonb_object_keys(r.presensi) loop
   if isi->'presensi'->>k='Hadir' and r.presensi->>k<>'Hadir' then
    if coalesce(isi->'paraf'->>k,'') !~ '^data:image/png;base64,[a-zA-Z0-9+/=]+$' then raise exception 'Lengkapi paraf peserta yang diubah menjadi hadir.';end if;
    b:=jsonb_set(b,'{paraf}',coalesce(b->'paraf','{}')||jsonb_build_object(k,isi->'paraf'->>k));
   end if;
  end loop;
  update public.p2k2 set tanggal=(isi->>'tanggal')::date,mulai=nullif(isi->>'mulai','')::time,selesai=nullif(isi->>'selesai','')::time,
   tempat=trim(isi->>'tempat'),kecamatan=trim(isi->>'kecamatan'),materi=trim(isi->>'materi'),presensi=isi->'presensi',
   bukti=jsonb_set(b,'{catatan}',coalesce(isi->'catatan','{}')),alasan=alasan_baru where id=kegiatan;
 elsif aksi in ('hapus','pulihkan') then
  update public.p2k2 set dihapus=(aksi='hapus'),alasan=alasan_baru where id=kegiatan;
 else raise exception 'Aksi tidak dikenal';end if;
 return found;
end $$;
revoke all on function public.koreksi_p2k2(uuid,int,text,jsonb) from public,anon;
grant execute on function public.koreksi_p2k2(uuid,int,text,jsonb) to authenticated;
