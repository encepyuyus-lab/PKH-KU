create table pkh_private.identitas_p2k2 (
 akun uuid primary key references auth.users(id) on delete cascade,
 isi jsonb not null check(jsonb_typeof(isi)='object' and octet_length(isi::text)<=650000)
);
alter table pkh_private.identitas_p2k2 enable row level security;
revoke all on pkh_private.identitas_p2k2 from public,anon,authenticated;

create function pkh_private.identitas_kegiatan(perubahan jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); hasil jsonb;
begin
 if not exists(select 1 from public.pendamping where akun=u and aktif) then
   raise exception 'Akses ditolak';
 end if;
 if perubahan is not null then
   if coalesce(trim(perubahan->>'nama'),'')='' or coalesce(trim(perubahan->>'nip'),'')=''
      or coalesce(trim(perubahan->>'kecamatan'),'')=''
      or coalesce(perubahan->>'ttd','') !~ '^data:image/png;base64,.+' then
     raise exception 'Identitas belum lengkap';
   end if;
   insert into pkh_private.identitas_p2k2 values(u,perubahan)
   on conflict(akun) do update set isi=excluded.isi;
 end if;
 select isi into hasil from pkh_private.identitas_p2k2 where akun=u;
 return coalesce(hasil,(select jsonb_build_object('nama',p.nama,'nip',f.data->>'nip','kecamatan',f.data->>'kecamatan')
 from public.pendamping p left join pkh_private.profil f on f.akun=p.akun where p.akun=u and p.aktif limit 1));
end $$;
create function public.identitas_kegiatan(perubahan jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$select pkh_private.identitas_kegiatan(perubahan)$$;
revoke all on function public.identitas_kegiatan(jsonb),pkh_private.identitas_kegiatan(jsonb) from public,anon;
grant execute on function public.identitas_kegiatan(jsonb),pkh_private.identitas_kegiatan(jsonb) to authenticated;
create or replace function pkh_private.atur_gabungan() returns trigger language plpgsql set search_path='' as $$
declare pid uuid;
begin
 if new.gabungan is null then return new;end if;
 if tg_op='UPDATE' and (old.peserta_lama is not null or old.status='Terlaksana') then return new;end if;
 select pendamping_id into pid from public.kelompok where id=new.kelompok_id;
 if cardinality(new.gabungan)<1 or not (new.kelompok_id=any(new.gabungan)) or cardinality(new.gabungan)<>(select count(*) from public.kelompok where id=any(new.gabungan) and pendamping_id=pid) then raise exception 'Kelompok tidak sesuai';end if;
 new.grup_lama:=(select string_agg(nama,', ' order by nama) from public.kelompok where id=any(new.gabungan));
 if new.status='Terlaksana' then
 new.peserta_lama:=(select jsonb_agg(jsonb_build_object('id',id,'nama',nama,'desa',desa) order by nama) from public.kpm where kelompok_id=any(new.gabungan) and not diarsipkan and (new.bukti->>'asal' is distinct from 'produksi' or bantuan in ('PKH','PKH + BPNT')));
 if new.peserta_lama is null then raise exception 'Daftar peserta kosong';end if;
 end if;
 return new;
end $$;

create function pkh_private.jadwal_produksi(bulan text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'kelompok_id',g.id,'grup_lama',coalesce(s.grup_lama,g.nama),
 'desa',(select min(desa) from public.kpm where kelompok_id=g.id and not diarsipkan),
 'tanggal',s.tanggal,'mulai',s.mulai,'selesai',s.selesai,'tempat',s.tempat,'catatan',s.catatan,'alasan',s.alasan,'riwayat',s.riwayat,
 'status',s.status,'done',s.bukti->>'konfirmasi'='true' or exists(
 select 1 from public.p2k2 m join public.kelompok gm on gm.id=m.kelompok_id where gm.pendamping_id=p.id and m.tanggal=s.tanggal and not m.dihapus and m.status='Terlaksana' and (m.kelompok_id=g.id or g.id=any(m.gabungan))
 )) order by s.tanggal,s.mulai),'[]'::jsonb)
 from public.p2k2 s join public.kelompok g on g.id=s.kelompok_id join public.pendamping p on p.id=g.pendamping_id
 where p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid()) and not s.dihapus and s.status<>'Terlaksana' and to_char(s.tanggal,'YYYY-MM')=bulan
$$;
create function public.jadwal_produksi(bulan text) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.jadwal_produksi(bulan)$$;
revoke all on function public.jadwal_produksi(text),pkh_private.jadwal_produksi(text) from public,anon;
grant execute on function public.jadwal_produksi(text),pkh_private.jadwal_produksi(text) to authenticated;
