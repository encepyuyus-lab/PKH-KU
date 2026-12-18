alter table public.kpm add column diarsipkan boolean not null default false;
create table pkh_private.periode (
 pid uuid references public.pendamping primary key,
 bulan text, tahap jsonb not null default '{}'
);
create table pkh_private.rincian (
 kid uuid primary key references public.kpm, info jsonb not null, foto text
);
create table pkh_private.laporan (
 id uuid primary key default gen_random_uuid(), grup uuid not null references public.kelompok,
 kid uuid not null references public.kpm, bulan text not null, jenis text not null, bagian text not null,
 data jsonb not null, foto text, status text not null, pesan text not null default '',
 versi int not null default 1, sumber text unique, diubah timestamptz not null default now()
);
create index laporan_bulan on pkh_private.laporan(grup,jenis,bulan);
create unique index laporan_baru on pkh_private.laporan(kid,jenis,bulan,bagian) where sumber is null;
create table pkh_private.jejak (
 waktu timestamptz default now(), akun uuid not null, aksi text, target uuid, info jsonb
);
revoke all on pkh_private.periode,pkh_private.rincian,pkh_private.laporan,pkh_private.jejak from public,anon,authenticated;
alter table pkh_private.periode enable row level security;
alter table pkh_private.rincian enable row level security;
alter table pkh_private.laporan enable row level security;
alter table pkh_private.jejak enable row level security;

create function pkh_private.layanan(grup_id uuid, aksi text, isi jsonb) returns jsonb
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
 if tipe='K' then update pkh_private.periode set bulan=case when isi->>'buka'='true' then bulan_input end where pid=pidku;
 else update pkh_private.periode set tahap=tahap||jsonb_build_object(left(bulan_input,4),isi->>'tahap') where pid=pidku; end if;
 insert into pkh_private.jejak values(now(),pengguna,aksi,pidku,isi);
 return 'true';
 end if;
 select * into peng from pkh_private.periode where pid=pidku for share;
 if aksi='daftar' then
 return jsonb_build_object('aktif',peng.bulan,'tahap',peng.tahap->>left(bulan_input,4),'rows',coalesce((
 select jsonb_agg(jsonb_build_object('id',l.id,'kid',l.kid,'data',l.data,'bagian',l.bagian,'status',l.status,'pesan',l.pesan,'versi',l.versi,'foto',l.foto is not null) order by l.diubah desc)
 from pkh_private.laporan l where l.grup=grup_id and l.jenis=tipe and l.bulan=bulan_input),'[]'::jsonb));
 end if;
 if rid is not null then
 select * into lap from pkh_private.laporan where id=rid and grup=grup_id and jenis=tipe and bulan=bulan_input for update;
 if not found then raise exception 'Laporan tidak ditemukan'; end if;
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
 if bulan_input is distinct from peng.bulan or coalesce(data_input->>'hasil','') not in ('Memenuhi','Tidak Memenuhi','Perlu Verifikasi Lanjutan') then raise exception 'Periksa periode dan hasil'; end if;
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
create function public.layanan(grup_id uuid,aksi text,isi jsonb) returns jsonb language sql security invoker set search_path='' as $$select pkh_private.layanan(grup_id,aksi,isi)$$;
revoke all on function public.layanan(uuid,text,jsonb),pkh_private.layanan(uuid,text,jsonb) from public,anon;
grant execute on function public.layanan(uuid,text,jsonb),pkh_private.layanan(uuid,text,jsonb) to authenticated;
create or replace function pkh_private.cek_presensi() returns trigger language plpgsql
set search_path='' as $$
begin
 if tg_op='UPDATE' then
   new.versi := old.versi+1;
   if old.status='Terlaksana' and new.status <> old.status then
     raise exception 'Arsip tidak boleh dibatalkan';
   end if;
 end if;
 if new.peserta_lama is not null then
   if new.status <> 'Terlaksana' or new.tanggal > (now() at time zone 'Asia/Jakarta')::date
    or exists(select 1 from jsonb_each(new.presensi) a where a.value not in ('"Hadir"','"Izin"','"Sakit"','"Alpa"'))
    or (select array_agg(key order by key) from jsonb_object_keys(new.presensi) as t(key))
      is distinct from (select array_agg(m->>'id' order by m->>'id') from jsonb_array_elements(new.peserta_lama) m)
   then raise exception 'Presensi tidak sesuai arsip'; end if;
   return new;
 end if;
 if new.status='Terlaksana' then
   if new.tanggal > (now() at time zone 'Asia/Jakarta')::date or new.presensi='{}'
     or exists(select 1 from jsonb_each(new.presensi) a
       where a.value not in ('"Hadir"','"Izin"','"Sakit"','"Alpa"')
       or not exists(select 1 from public.kpm k where not k.diarsipkan and k.kelompok_id=new.kelompok_id and k.id::text=a.key))
     or (tg_op='UPDATE' and old.status='Terlaksana' and
       (select array_agg(key order by key) from jsonb_object_keys(new.presensi) as t(key))
       is distinct from (select array_agg(key order by key) from jsonb_object_keys(old.presensi) as t(key)))
     or ((tg_op='INSERT' or old.status<>'Terlaksana') and exists(
       select 1 from public.kpm k where not k.diarsipkan and k.kelompok_id=new.kelompok_id and not new.presensi ? k.id::text))
   then raise exception 'Periksa tanggal dan daftar hadir'; end if;
 elsif new.presensi <> '{}' then raise exception 'Kegiatan belum terlaksana';
 end if;
 return new;
end $$;
