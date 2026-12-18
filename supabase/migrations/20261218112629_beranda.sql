create table pkh_private.profil (akun uuid primary key references auth.users, data jsonb not null, foto text);
alter table pkh_private.profil enable row level security;
revoke all on pkh_private.profil from public,anon,authenticated;
create function pkh_private.beranda(bulan text, perubahan jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); pem uuid; ket uuid; lama jsonb; tahap text; ringkas jsonb; profil jsonb; gambar text;
begin
select id into pem from public.pendamping where akun=u and aktif;
if pem is null then select g.id,g.pendamping_id into ket,pem from public.kelompok g join public.pendamping p on p.id=g.pendamping_id where g.ketua=u and p.aktif;end if;
if pem is null or u is null then raise exception 'Akses ditolak';end if;
if perubahan is not null then
 if coalesce(trim(perubahan->>'nama'),'')='' or length(perubahan->>'nama')>120 then raise exception 'Nama tidak valid';end if;
 gambar:=perubahan->>'foto';
 if gambar is not null and (length(gambar)>450000 or gambar !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$') then raise exception 'Foto tidak valid';end if;
 insert into pkh_private.profil as f values(u,perubahan-'foto',gambar) on conflict(akun) do update set data=excluded.data,foto=coalesce(excluded.foto,f.foto);
 if ket is null then update public.pendamping set nama=trim(perubahan->>'nama') where id=pem; end if;
end if;
select data||jsonb_build_object('foto',foto) into profil from pkh_private.profil where akun=u;
select p.tahap->>left($1,4) into tahap from pkh_private.periode p where p.pid=pem;
with data_grup as (
 select g.id,g.nama,count(distinct m.id) total,count(distinct m.id) filter(where l.jenis='K') komit,count(distinct m.id) filter(where l.jenis='R' and (tahap is null or l.bagian=tahap)) cair,
 count(l.id) filter(where l.status='Koreksi') koreksi
 from public.kelompok g left join public.kpm m on m.kelompok_id=g.id and not m.diarsipkan
 left join pkh_private.laporan l on l.grup=g.id and l.kid=m.id and l.bulan=$1
 where g.pendamping_id=pem and (ket is null or g.id=ket) group by g.id,g.nama)
select jsonb_agg(to_jsonb(d) order by d.nama) into ringkas from data_grup d;
return jsonb_build_object('profil',profil,'grup',coalesce(ringkas,'[]'::jsonb),'tahap',tahap,'aktif',(select p.bulan from pkh_private.periode p where p.pid=pem),
'jadwal',coalesce((select jsonb_agg(jsonb_build_object('grup',g.id,'nama',coalesce(e.grup_lama,g.nama),'tanggal',e.tanggal,'materi',e.materi,'status',e.status,'tempat',e.tempat) order by e.tanggal) from public.p2k2 e join public.kelompok g on e.kelompok_id=g.id where g.pendamping_id=pem and (ket is null or g.id=ket or ket=any(e.gabungan)) and not e.dihapus and to_char(e.tanggal,'YYYY-MM')=$1),'[]'::jsonb),
'duplikat',case when ket is null then (select jsonb_agg(nama) from (select string_agg(m.nama||' · '||g.nama,', ') nama from pkh_private.rincian r join public.kpm m on m.id=r.kid join public.kelompok g on g.id=m.kelompok_id where g.pendamping_id=pem and not m.diarsipkan and r.info->>'nik' ~ '^[0-9]{16}$' group by r.info->>'nik' having count(*)>1) t) end);
end $$;
create function public.beranda(bulan text,perubahan jsonb default null) returns jsonb language sql security invoker set search_path='' as $$select pkh_private.beranda(bulan,perubahan)$$;
revoke all on function public.beranda(text,jsonb),pkh_private.beranda(text,jsonb) from public,anon;
grant execute on function public.beranda(text,jsonb),pkh_private.beranda(text,jsonb) to authenticated;
alter table public.p2k2 add column mulai time,add column selesai time,add column kecamatan text,add constraint jam_valid check(mulai is null or selesai is null or selesai>mulai);
grant insert(gabungan,mulai,selesai,kecamatan),update(mulai,selesai,kecamatan) on public.p2k2 to authenticated;
create function pkh_private.atur_gabungan() returns trigger language plpgsql set search_path='' as $$
declare pid uuid;
begin
 if new.gabungan is null then return new;end if;
 if tg_op='UPDATE' and (old.peserta_lama is not null or old.status='Terlaksana') then return new;end if;
 select pendamping_id into pid from public.kelompok where id=new.kelompok_id;
 if cardinality(new.gabungan)<1 or not (new.kelompok_id=any(new.gabungan)) or cardinality(new.gabungan)<>(select count(*) from public.kelompok where id=any(new.gabungan) and pendamping_id=pid) then raise exception 'Kelompok tidak sesuai';end if;
 new.grup_lama:=(select string_agg(nama,', ' order by nama) from public.kelompok where id=any(new.gabungan));
 if new.status='Terlaksana' then
 new.peserta_lama:=(select jsonb_agg(jsonb_build_object('id',id,'nama',nama,'desa',desa) order by nama) from public.kpm where kelompok_id=any(new.gabungan) and not diarsipkan);
 if new.peserta_lama is null then raise exception 'Daftar peserta kosong';end if;
 end if;
 return new;
end $$;
revoke all on function pkh_private.atur_gabungan() from public,anon,authenticated;
create trigger atur_gabungan before insert or update on public.p2k2 for each row execute function pkh_private.atur_gabungan();
