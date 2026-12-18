create or replace function pkh_private.direktori(komit text,rekon text) returns jsonb language sql stable security definer set search_path='' as $$
 with lingkup as (
 select g.id,g.pendamping_id,p.akun=auth.uid() as petugas from public.kelompok g join public.pendamping p on g.pendamping_id=p.id where p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
 ), laporan as (
 select l.kid,array_agg(trim(l.bagian)) filter(where l.jenis='K') as k,bool_or(l.jenis='R') as r,bool_or(l.status='Koreksi') as koreksi
 from pkh_private.laporan l join lingkup x on x.id=l.grup
 where (l.jenis='K' and l.bulan=komit) or (l.jenis='R' and l.bulan=rekon) group by l.kid
 )
 select coalesce(jsonb_object_agg(m.id,jsonb_build_object('nik',i.info->>'nik','komponen',i.info->>'komponen','kohor',i.info->>'kohor','kampung',i.info->>'kampung','rt',i.info->>'rt','rw',i.info->>'rw','komit',coalesce(case when cardinality(req.parts)>0 then req.parts <@ l.k
 else m.bantuan='BPNT' and 'Non-Komponen'=any(l.k) end,false),'rekon',l.r,'koreksi',l.koreksi)),'{}')
 from public.kpm m join lingkup x on m.kelompok_id=x.id left join pkh_private.rincian i on i.kid=m.id left join laporan l on l.kid=m.id
 cross join lateral (select array(select trim(c) from regexp_split_to_table(i.info->>'komponen',',') c
 where lower(trim(c)) not in ('','non-komponen')) parts) req
 where not m.diarsipkan
$$;
create or replace function pkh_private.beranda(bulan text, perubahan jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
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
with status_kpm as materialized (
 select key,value from jsonb_each(pkh_private.direktori($1,$1))
), data_grup as (
 select g.id,g.nama,count(distinct m.id) total,count(distinct m.id) filter(where (s.value->>'komit')::boolean) komit,count(distinct m.id) filter(where l.jenis='R' and (tahap is null or l.bagian=tahap)) cair,
 count(l.id) filter(where l.status='Koreksi') koreksi
 from public.kelompok g left join public.kpm m on m.kelompok_id=g.id and not m.diarsipkan
 left join status_kpm s on s.key=m.id::text
 left join pkh_private.laporan l on l.grup=g.id and l.kid=m.id and l.bulan=$1
 where g.pendamping_id=pem and (ket is null or g.id=ket) group by g.id,g.nama)
select jsonb_agg(to_jsonb(d) order by d.nama) into ringkas from data_grup d;
return jsonb_build_object('profil',profil,'grup',coalesce(ringkas,'[]'::jsonb),'tahap',tahap,'aktif',(select p.bulan from pkh_private.periode p where p.pid=pem),
'jadwal',coalesce((select jsonb_agg(jsonb_build_object('grup',g.id,'nama',coalesce(e.grup_lama,g.nama),'tanggal',e.tanggal,'materi',e.materi,'status',e.status,'tempat',e.tempat) order by e.tanggal) from public.p2k2 e join public.kelompok g on e.kelompok_id=g.id where g.pendamping_id=pem and (ket is null or g.id=ket or ket=any(e.gabungan)) and not e.dihapus and to_char(e.tanggal,'YYYY-MM')=$1),'[]'::jsonb),
'duplikat',case when ket is null then (select jsonb_agg(nama) from (select string_agg(m.nama||' · '||g.nama,', ') nama from pkh_private.rincian r join public.kpm m on m.id=r.kid join public.kelompok g on g.id=m.kelompok_id where g.pendamping_id=pem and not m.diarsipkan and r.info->>'nik' ~ '^[0-9]{16}$' group by r.info->>'nik' having count(*)>1) t) end);
end $$;
