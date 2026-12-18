alter table pkh_private.periode add column kalender jsonb not null default '{}';
update pkh_private.periode p set kalender=coalesce((select jsonb_object_agg(s.isi->>0,coalesce(s.isi->>0=p.bulan,false)) from pkh_private.sumber s where s.tab='PERIODE_KOMITMEN' and s.baris>1 and s.isi->>0 ~ '^[0-9]{4}-[0-9]{2}$' and exists(select 1 from public.kelompok g where g.pendamping_id=p.pid and g.ref_lama is not null)),'{}')||case when p.bulan is null then '{}'::jsonb else jsonb_build_object(p.bulan,true) end;
alter table public.kelompok add column alamat text not null default '',add column nama_ketua text not null default '';
update public.kelompok g set alamat=coalesce(s.isi->>2,''),nama_ketua=coalesce(s.isi->>3,'') from pkh_private.sumber s where s.tab='GROUPS' and s.baris>1 and g.ref_lama=s.isi->>0;
grant update(nama,alamat,nama_ketua),insert(alamat,nama_ketua) on public.kelompok to authenticated;
alter table public.p2k2 add column catatan text not null default '',add column alasan text not null default '',add column riwayat jsonb not null default '[]';
grant insert(catatan),update(catatan,alasan) on public.p2k2 to authenticated;
update public.p2k2 p set catatan=coalesce(s.isi->>13,''),riwayat=coalesce((select jsonb_agg(jsonb_build_object('waktu',h.isi->>13,'sebelum',concat_ws(' ',h.isi->>3,h.isi->>4,h.isi->>6),'sesudah',concat_ws(' ',h.isi->>7,h.isi->>8,h.isi->>10),'alasan',h.isi->>11) order by h.baris desc) from pkh_private.sumber h where h.tab='P2K2_JADWAL_RIWAYAT' and h.isi->>1=p.ref_lama),'[]')
from pkh_private.sumber s where s.tab='P2K2_JADWAL' and s.baris>1 and s.isi->>0=p.ref_lama;
create function pkh_private.jejak_jadwal() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status<>'Terlaksana' and (old.tanggal,old.tempat,old.mulai,old.selesai,old.catatan,old.status,old.materi) is distinct from (new.tanggal,new.tempat,new.mulai,new.selesai,new.catatan,new.status,new.materi) then
 new.riwayat:=jsonb_build_array(jsonb_build_object('waktu',to_char(now() at time zone 'Asia/Jakarta','DD/MM/YYYY HH24:MI'),'sebelum',concat_ws(' ',old.tanggal,old.mulai,old.selesai,old.tempat,old.status,old.catatan),'sesudah',concat_ws(' ',new.tanggal,new.mulai,new.selesai,new.tempat,new.status,new.catatan),'alasan',new.alasan))||old.riwayat;
 end if;
 return new;
end $$;
revoke all on function pkh_private.jejak_jadwal() from public,anon,authenticated;
create trigger jejak_jadwal before update on public.p2k2 for each row execute function pkh_private.jejak_jadwal();

create function pkh_private.direktori(komit text,rekon text) returns jsonb language sql stable security definer set search_path='' as $$
 with lingkup as (
 select g.id,g.pendamping_id,p.akun=auth.uid() as petugas from public.kelompok g join public.pendamping p on g.pendamping_id=p.id where p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid())
 ), laporan as (
 select l.kid,bool_or(l.jenis='K') as k,bool_or(l.jenis='R') as r,bool_or(l.status='Koreksi') as koreksi
 from pkh_private.laporan l join lingkup x on x.id=l.grup
 where (l.jenis='K' and l.bulan=komit) or (l.jenis='R' and l.bulan=rekon) group by l.kid
 )
 select coalesce(jsonb_object_agg(m.id,jsonb_build_object('nik',i.info->>'nik','komponen',i.info->>'komponen','kohor',i.info->>'kohor','kampung',i.info->>'kampung','rt',i.info->>'rt','rw',i.info->>'rw','komit',l.k,'rekon',l.r,'koreksi',l.koreksi)),'{}')
 from public.kpm m join lingkup x on m.kelompok_id=x.id left join pkh_private.rincian i on i.kid=m.id left join laporan l on l.kid=m.id where not m.diarsipkan
$$;
create function public.direktori(komit text,rekon text) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.direktori(komit,rekon)$$;
revoke all on function public.direktori(text,text),pkh_private.direktori(text,text) from public,anon;
grant execute on function public.direktori(text,text),pkh_private.direktori(text,text) to authenticated;
create index jejak_laporan on pkh_private.jejak(target,waktu);
create or replace function pkh_private.layanan(grup_id uuid, aksi text, isi jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 pengguna uuid:=auth.uid(); pidku uuid; pemilik boolean; ketua boolean;
 k uuid:=(isi->>'kid')::uuid; rid uuid:=(isi->>'id')::uuid;
 bulan_input text:=isi->>'bulan'; tipe text:=isi->>'jenis'; bagian_input text:=btrim(isi->>'bagian');
 foto_input text:=nullif(isi->>'foto',''); data_input jsonb:=isi->'data';
 peng pkh_private.periode; lap pkh_private.laporan; tujuan uuid;
begin
 select p.id,p.akun=pengguna,coalesce(g.ketua=pengguna,false) into pidku,pemilik,ketua
 from public.kelompok g join public.pendamping p on p.id=g.pendamping_id
 where g.id=grup_id and p.aktif and (p.akun=pengguna or g.ketua=pengguna);
 if not found or pengguna is null then raise exception 'Akses ditolak'; end if;
 if aksi='anggota' then
 return coalesce((select jsonb_object_agg(r.kid,r.info||jsonb_build_object('adaFoto',r.foto is not null)) from pkh_private.rincian r join public.kpm m on m.id=r.kid where m.kelompok_id=grup_id),'{}');
 end if;
 if aksi='jadwal' then
 return coalesce((select jsonb_agg(jsonb_build_object('tanggal',tanggal,'materi',materi,'tempat',tempat,'status',status) order by tanggal desc)
 from public.p2k2 where (kelompok_id=grup_id or grup_id=any(gabungan)) and not dihapus and to_char(tanggal,'YYYY-MM')=bulan_input),'[]');
 end if;
 if foto_input is not null and (length(foto_input)>450000 or foto_input !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$') then raise exception 'Foto tidak valid'; end if;
 if aksi in ('kpm','foto_kpm','mutasi','hapus_kpm','pulihkan') then
 if k is not null then
 perform 1 from public.kpm where id=k and kelompok_id=grup_id for update;
 if not found then raise exception 'KPM tidak sesuai kelompok'; end if;
 end if;
 if aksi='foto_kpm' then return (select to_jsonb(foto) from pkh_private.rincian where kid=k); end if;
 if aksi='mutasi' and pemilik and k is not null and length(trim(coalesce(isi->>'alasan','')))>=3 then
 tujuan:=(isi->>'tujuan')::uuid;
 if tujuan=grup_id or not exists(select 1 from public.kelompok where id=tujuan and pendamping_id=pidku) then raise exception 'Tujuan tidak valid'; end if;
 update public.p2k2 p set peserta_lama=(select jsonb_agg(jsonb_build_object('id',m.id,'nama',m.nama,'desa',m.desa)) from public.kpm m where p.presensi ? m.id::text) where p.kelompok_id=grup_id and p.peserta_lama is null and p.presensi ? k::text;
 update public.kpm set kelompok_id=tujuan where id=k;
 insert into pkh_private.jejak values(now(),pengguna,aksi,k,isi||jsonb_build_object('asal',grup_id));
 return 'true';
 end if;
 if aksi='hapus_kpm' and k is not null then
 if exists(select 1 from pkh_private.laporan where kid=k) or exists(select 1 from public.p2k2 where presensi ? k::text) or exists(select 1 from public.kpm where id=k and ref_lama is not null) then raise exception 'KPM memiliki arsip'; end if;
 update public.kpm set diarsipkan=true where id=k;
 insert into pkh_private.jejak values(now(),pengguna,aksi,k,'{}');
 return 'true';
 end if;
 if aksi='pulihkan' and k is not null then
 update public.kpm set diarsipkan=false where id=k;
 return 'true';
 end if;
 if aksi<>'kpm' or coalesce(data_input->>'nik','') !~ '^[0-9]{16}$' or coalesce(trim(data_input->>'nama'),'')='' or coalesce(data_input->>'bantuan','') not in ('PKH','BPNT','PKH + BPNT') then raise exception 'Periksa data KPM'; end if;
 perform pg_advisory_xact_lock(hashtext(pidku::text));
 if exists(select 1 from pkh_private.rincian r join public.kpm m on m.id=r.kid join public.kelompok g on g.id=m.kelompok_id where g.pendamping_id=pidku and m.id is distinct from k and r.info->>'nik'=data_input->>'nik') then raise exception 'NIK sudah terdaftar'; end if;
 if k is null then
 if foto_input is null then raise exception 'Foto diperlukan'; end if;
 insert into public.kpm(kelompok_id,nama,desa,bantuan) values(grup_id,trim(data_input->>'nama'),data_input->>'desa',data_input->>'bantuan') returning id into k;
 else
 update public.kpm set nama=trim(data_input->>'nama'),desa=data_input->>'desa',bantuan=data_input->>'bantuan' where id=k;
 end if;
 insert into pkh_private.rincian as r values(k,data_input-'nama'-'desa'-'bantuan',foto_input) on conflict(kid) do update set info=excluded.info,foto=coalesce(excluded.foto,r.foto);
 return 'true';
 end if;

 if bulan_input is null or bulan_input !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' or tipe is null or tipe not in ('K','R') then raise exception 'Periode salah'; end if;
 if aksi='periode' and pemilik then
 if tipe='R' and coalesce(isi->>'tahap','') not in ('','1','2','3','4') then raise exception 'Tahap tidak valid'; end if;
 insert into pkh_private.periode(pid) values(pidku) on conflict do nothing;
 if tipe='K' then
 update pkh_private.periode set kalender=kalender||jsonb_build_object(bulan_input,coalesce(isi->>'buka'='true',false)) where pid=pidku;
 update pkh_private.periode set bulan=(select max(key) from jsonb_each_text(kalender) where value='true') where pid=pidku;
 else update pkh_private.periode set tahap=tahap||jsonb_build_object(left(bulan_input,4),isi->>'tahap') where pid=pidku; end if;
 insert into pkh_private.jejak values(now(),pengguna,aksi,pidku,isi);
 return 'true';
 end if;
 select * into peng from pkh_private.periode where pid=pidku for share;
 if aksi='kalender' then return coalesce(peng.kalender,'{}'); end if;
 if aksi='daftar' then
 return jsonb_build_object('kalender',coalesce(peng.kalender,'{}'),'aktif',peng.bulan,'tahap',peng.tahap->>left(bulan_input,4),'rows',coalesce((
 select jsonb_agg(jsonb_build_object('id',l.id,'kid',l.kid,'data',l.data,'bagian',l.bagian,'status',l.status,'pesan',l.pesan,'versi',l.versi,'foto',l.foto is not null) order by l.diubah desc)
 from pkh_private.laporan l where l.grup=grup_id and l.jenis=tipe and l.bulan=bulan_input),'[]'::jsonb));
 end if;
 if rid is not null then
 select * into lap from pkh_private.laporan where id=rid and grup=grup_id and jenis=tipe and bulan=bulan_input for update;
 if not found then raise exception 'Laporan tidak ditemukan'; end if;
 if aksi='pesan' then
 return coalesce((select jsonb_agg(jsonb_build_object('waktu',w,'pesan',m)) from (
 select s.isi->>8 w,s.isi->>7 m from pkh_private.sumber s where s.tab='PESAN_KOREKSI_LAPORAN' and s.baris>1 and s.isi->>2=split_part(lap.sumber,':',2) and exists(select 1 from public.kelompok g where g.id=grup_id and g.ref_lama=s.isi->>4)
 union all select to_char(j.waktu at time zone 'Asia/Jakarta','DD/MM/YYYY HH24:MI'),j.info->>'pesan' from pkh_private.jejak j where j.target=rid and j.aksi='tinjau' and nullif(j.info->>'pesan','') is not null) a),'[]');
 end if;
 if aksi='foto' then return to_jsonb(lap.foto); end if;
 if lap.versi is distinct from (isi->>'versi')::int then raise exception 'Data berubah'; end if;
 if aksi='tinjau' and pemilik then
 if isi->>'status'='Koreksi' and coalesce(trim(isi->>'pesan'),'')='' then raise exception 'Tulis alasan koreksi'; end if;
 update pkh_private.laporan set status=case when isi->>'status'='Disetujui' then 'Disetujui' else 'Koreksi' end,pesan=coalesce(isi->>'pesan',''),versi=versi+1,diubah=now() where id=rid;
 insert into pkh_private.jejak values(now(),pengguna,aksi,rid,isi-'foto');
 return 'true';
 end if;
 end if;
 if aksi is distinct from 'kirim' or not ketua or not exists(select 1 from public.kpm where id=k and kelompok_id=grup_id and not diarsipkan) then raise exception 'Akses ditolak'; end if;
 if coalesce(bagian_input,'')='' or data_input is null then raise exception 'Lengkapi laporan'; end if;
 if tipe='K' then
 if (peng.kalender->>bulan_input) is distinct from 'true' or coalesce(data_input->>'hasil','') not in ('Memenuhi','Tidak Memenuhi','Perlu Verifikasi Lanjutan') then raise exception 'Periksa periode dan hasil'; end if;
 if not exists(select 1 from pkh_private.rincian where kid=k and bagian_input=any(regexp_split_to_array(info->>'komponen',', *'))) and bagian_input<>'Non-Komponen' then raise exception 'Komponen tidak sesuai'; end if;
 else
 if bagian_input is distinct from (peng.tahap->>left(bulan_input,4)) or bagian_input not in ('1','2','3','4') then raise exception 'Tahap ditutup'; end if;
 if coalesce(data_input->>'pkh','') !~ '^[0-9]{1,10}$' or coalesce(data_input->>'bpnt','') !~ '^[0-9]{1,10}$' or (data_input->>'pkh')::bigint+(data_input->>'bpnt')::bigint=0 then raise exception 'Periksa nominal'; end if;
 end if;
 if rid is null then
 if foto_input is null or exists(select 1 from pkh_private.laporan where kid=k and jenis=tipe and bulan=bulan_input and bagian=bagian_input) then raise exception 'Foto wajib atau laporan sudah ada'; end if;
 insert into pkh_private.laporan(grup,kid,bulan,jenis,bagian,data,foto,status) values(grup_id,k,bulan_input,tipe,bagian_input,data_input,foto_input,'Menunggu') returning id into rid;
 else
 if lap.kid<>k or lap.bagian<>bagian_input or lap.status in ('Disetujui','SUDAH KOMITMEN') then raise exception 'Laporan terkunci'; end if;
 update pkh_private.laporan set data=data_input,foto=coalesce(foto_input,foto),status='Menunggu',versi=versi+1,diubah=now() where id=rid;
 end if;
 insert into pkh_private.jejak values(now(),pengguna,aksi,rid,isi-'foto');
 return 'true';
end $$;
