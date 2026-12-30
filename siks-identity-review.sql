-- Identity review: no automatic modification of recorded or master identities.
create table pkh_private.siks_konfirmasi_berbeda (
 pid uuid not null,
 nik_pengurus text not null,
 nama_siks text not null,
 calon jsonb not null,
 alasan text not null,
 waktu timestamptz not null default now(),
 primary key(pid,nik_pengurus),
 foreign key(pid,nik_pengurus) references pkh_private.siks_draf_kpm(pid,nik_pengurus) on delete cascade
);
alter table pkh_private.siks_konfirmasi_berbeda enable row level security;
revoke all on pkh_private.siks_konfirmasi_berbeda from public,anon,authenticated;

create or replace function pkh_private.siks_snapshot(pidku uuid)
returns jsonb language sql stable set search_path='' as $$
 with anggota as (
  select a.nik_pengurus,a.nik_anggota,a.nama_norm,a.tipe_norm,
   min(a.nama_anggota) as nama,min(a.tipe) as tipe,
   min(a.mask) as mask,bool_or(a.konflik) as konflik
  from pkh_private.siks_draf_anggota a where a.pid=pidku
  group by a.nik_pengurus,a.nik_anggota,a.nama_norm,a.tipe_norm,case when a.nik_anggota is null then a.mask end
 ), ganda as (
  select nik_anggota from anggota where nik_anggota is not null group by nik_anggota having count(*)>1
 ), local as (
  select m.id,m.nama,m.bantuan,m.diarsipkan,m.desa,g.nama grup,g.id grup_id,r.info->>'nik' nik
  from public.kpm m join public.kelompok g on g.id=m.kelompok_id
  left join pkh_private.rincian r on r.kid=m.id where g.pendamping_id=pidku
 ), families as (
  select k.nik_pengurus,k.nama_siks,k.daftar_dilihat,k.terakhir,
   q.n,q.archived_matches,q.local_name,q.group_name,q.group_id,q.kpm_id,q.aid,
   coalesce(x.members,'[]'::jsonb) members,x.n_members,x.complete_members,x.conflict_members,
   d.grup assigned_id,t.nama assigned_name,d.ditugaskan,
   coalesce(q.n=1 and c.nama_siks=k.nama_siks and c.nama_lokal=q.local_name,false) name_verified,
   coalesce(s.same_names,'[]'::jsonb) same_names,
   coalesce(b.nama_siks=k.nama_siks and b.calon=coalesce(s.same_names,'[]'::jsonb),false) distinct_confirmed
  from pkh_private.siks_draf_kpm k
  left join pkh_private.siks_distribusi d on d.pid=k.pid and d.nik_pengurus=k.nik_pengurus
  left join public.kelompok t on t.id=d.grup and t.pendamping_id=pidku
  left join pkh_private.siks_konfirmasi_nama c on c.pid=k.pid and c.nik_pengurus=k.nik_pengurus
  left join pkh_private.siks_konfirmasi_berbeda b on b.pid=k.pid and b.nik_pengurus=k.nik_pengurus
  cross join lateral (
   select count(*) filter(where not l.diarsipkan) n,count(*) filter(where l.diarsipkan) archived_matches,
    min(l.nama) filter(where not l.diarsipkan) local_name,min(l.grup) filter(where not l.diarsipkan) group_name,
    min(l.grup_id::text) filter(where not l.diarsipkan) group_id,min(l.id::text) filter(where not l.diarsipkan) kpm_id,
    min(l.bantuan) filter(where not l.diarsipkan) aid
   from local l where l.nik=k.nik_pengurus
  ) q
  cross join lateral (select count(*) n_members,
   count(*) filter(where a.nik_anggota is not null and not a.konflik and g.nik_anggota is null) complete_members,
   count(*) filter(where a.konflik or g.nik_anggota is not null) conflict_members,
   jsonb_agg(jsonb_build_object('nik',a.nik_anggota,'name',a.nama,'component',a.tipe,
     'status',case when a.konflik or g.nik_anggota is not null then 'KONFLIK' when a.nik_anggota is null then 'BELUM LENGKAP' else 'LENGKAP' end,
     'mask',case when a.nik_anggota is null then a.mask end) order by a.nama,a.tipe,a.nik_anggota) members
   from anggota a left join ganda g on g.nik_anggota=a.nik_anggota where a.nik_pengurus=k.nik_pengurus
  ) x
  cross join lateral (select jsonb_agg(jsonb_build_object('name',l.nama,'groupName',l.grup,'nikTail',right(l.nik,4),'archived',l.diarsipkan,'kpmId',l.id,'groupId',l.grup_id,'nik',l.nik,'desa',l.desa,'alsoRecorded',exists(select 1 from pkh_private.siks_draf_kpm z where z.pid=pidku and z.nik_pengurus=l.nik)) order by l.grup,l.nama,l.id) same_names
   from local l where l.nik is distinct from k.nik_pengurus and lower(regexp_replace(trim(l.nama),'[[:space:]]+',' ','g'))=lower(regexp_replace(trim(k.nama_siks),'[[:space:]]+',' ','g'))
  ) s
  where k.pid=pidku
 )
 select jsonb_build_object('families',coalesce(jsonb_agg(jsonb_build_object(
  'nik',nik_pengurus,'name',nama_siks,'opened',daftar_dilihat,
  'match',case when n=1 then 'matched' when n>1 then 'duplicate' when archived_matches>0 then 'archived' else 'unmatched' end,
  'nameMatch',n=1 and lower(regexp_replace(trim(local_name),'[[:space:]]+',' ','g'))=lower(regexp_replace(trim(nama_siks),'[[:space:]]+',' ','g')),
  'nameVerified',name_verified,'localName',case when n=1 then local_name end,'groupName',case when n=1 then group_name end,
  'groupId',case when n=1 then group_id end,'kpmId',case when n=1 then kpm_id end,'aid',case when n=1 then aid end,
  'members',members,'memberCount',n_members,'completeMembers',complete_members,'conflicts',conflict_members,
  'assignedGroupId',assigned_id,'assignedGroupName',assigned_name,'assignedAt',ditugaskan,
  'sameNames',same_names,'distinctConfirmed',distinct_confirmed,'lastSeen',terakhir
 ) order by nama_siks,nik_pengurus),'[]'::jsonb),
 'groups',(select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.nama,'desa',g.desa,'kampung',g.kampung) order by g.nama),'[]'::jsonb)
   from public.kelompok g where g.pendamping_id=pidku and g.ketua_nonaktif is null),
 'generatedAt',now()) from families
$$;
revoke all on function pkh_private.siks_snapshot(uuid) from public,anon,authenticated;

create or replace function pkh_private.rekonsiliasi_siks(aksi text, data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uidku uuid:=auth.uid(); pidku uuid; gid uuid; n int; nik text:=data->>'nik'; target uuid;
 snap jsonb; fam jsonb; isi jsonb; hasil jsonb; assigned uuid; detail jsonb; component text; required_count int; entered_count int;
 old_name text; old_nik text; old_group uuid; old_archived boolean; candidate jsonb; reason text;
begin
 if uidku is null then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if aksi in ('snapshot','assign','confirm_name','correct_identity','confirm_distinct') then
  select count(*) into n from public.pendamping where aktif and akun=uidku;
  if n<>1 then raise exception 'Hanya Pendamping aktif' using errcode='42501'; end if;
  select id into pidku from public.pendamping where aktif and akun=uidku;
  if aksi='snapshot' then return pkh_private.siks_snapshot(pidku); end if;
  if nik is null or nik !~ '^[0-9]{16}$' or data->>'confirmed' is distinct from 'true' then raise exception 'Konfirmasi keluarga diperlukan'; end if;
  -- Existing master edits lock the KPM before acquiring the tenant lock.
  if aksi='correct_identity' then
   target:=(data->>'kpmId')::uuid;
   select m.nama,m.kelompok_id,m.diarsipkan into old_name,old_group,old_archived
    from public.kpm m join public.kelompok g on g.id=m.kelompok_id
    where m.id=target and g.pendamping_id=pidku for update of m;
   if not found or old_archived then raise exception 'KPM lama tidak ditemukan atau dalam arsip'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext(pidku::text));
  -- Lock the recorded family: roster writes also lock this row.
  perform 1 from pkh_private.siks_draf_kpm k where k.pid=pidku and k.nik_pengurus=nik for update;
  if not found then raise exception 'Draf tidak ditemukan'; end if;
  snap:=pkh_private.siks_snapshot(pidku);
  select value into fam from jsonb_array_elements(snap->'families') where value->>'nik'=nik;
  if aksi='correct_identity' then
   select info->>'nik' into old_nik from pkh_private.rincian where kid=target for update;
   if data->>'sourceName' is distinct from fam->>'name' or data->>'localName' is distinct from old_name or data->>'localNik' is distinct from old_nik then
    raise exception 'Identitas berubah. Muat ulang dan periksa kembali.';
   end if;
   if coalesce(trim(fam->>'name'),'')='' then raise exception 'Nama hasil rekaman kosong'; end if;
   if fam->>'match'='matched' then
    if fam->>'kpmId' is distinct from target::text or fam->>'nameMatch'='true' or old_nik is distinct from nik then
     raise exception 'KPM lama tidak dapat dikoreksi melalui hasil ini';
    end if;
   elsif fam->>'match'='unmatched' then
    select value into candidate from jsonb_array_elements(fam->'sameNames') where value->>'kpmId'=target::text;
    if candidate is null or candidate->>'archived'='true' or candidate->>'alsoRecorded'='true' then
     raise exception 'Calon tidak valid, diarsipkan, atau NIK lama juga tercatat di SIKS-NG. Periksa manual.';
    end if;
   else raise exception 'NIK hasil rekaman ganda atau diarsipkan. Periksa manual.';
   end if;
   if exists(select 1 from public.kpm m join public.kelompok g on g.id=m.kelompok_id join pkh_private.rincian r on r.kid=m.id
    where g.pendamping_id=pidku and m.id<>target and r.info->>'nik'=nik) then
    raise exception 'NIK sudah digunakan KPM lain, termasuk arsip.';
   end if;
   -- Preserve the original KPM id, group, assistance, existing reports and photo.
   update public.kpm set nama=trim(fam->>'name') where id=target;
   insert into pkh_private.rincian(kid,info) values(target,jsonb_build_object('nik',nik))
     on conflict(kid) do update set info=pkh_private.rincian.info||excluded.info;
   select grup into assigned from pkh_private.siks_distribusi where pid=pidku and nik_pengurus=nik;
   delete from pkh_private.siks_distribusi where pid=pidku and nik_pengurus=nik;
   insert into pkh_private.jejak(waktu,akun,aksi,target,info) values(now(),uidku,'koreksi_identitas_siks',target,
     jsonb_build_object('nama_lama',old_name,'nama_baru',fam->>'name','nik_lama_akhir',right(old_nik,4),'nik_baru_akhir',right(nik,4),'kelompok',old_group,'penugasan_lama',assigned));
   return jsonb_build_object('ok',true,'message','Identitas KPM lama diperbaiki. Kelompok, foto, dan riwayat tetap utuh. Tidak ada KPM baru.');
  elsif aksi='confirm_distinct' then
   reason:=trim(coalesce(data->>'reason',''));
   if fam->>'match'<>'unmatched' or jsonb_array_length(fam->'sameNames')=0 or data->>'sourceName' is distinct from fam->>'name'
    or data->'candidates' is distinct from fam->'sameNames' or length(reason)<5 or length(reason)>500 then
    raise exception 'Periksa semua calon dan isi alasan bahwa keluarga benar-benar berbeda.';
   end if;
   insert into pkh_private.siks_konfirmasi_berbeda(pid,nik_pengurus,nama_siks,calon,alasan) values(pidku,nik,fam->>'name',fam->'sameNames',reason)
    on conflict(pid,nik_pengurus) do update set nama_siks=excluded.nama_siks,calon=excluded.calon,alasan=excluded.alasan,waktu=now();
   insert into pkh_private.jejak(waktu,akun,aksi,target,info) values(now(),uidku,'konfirmasi_kpm_berbeda_siks',pidku,jsonb_build_object('nik_tail',right(nik,4),'alasan',reason));
   return jsonb_build_object('ok',true,'message','Keluarga dikonfirmasi berbeda. Distribusi dapat dilanjutkan jika komponen lengkap.');
  end if;
  if aksi='confirm_name' then
   if fam->>'match'<>'matched' or fam->>'nameMatch'='true' or data->>'sourceName' is distinct from fam->>'name' or data->>'localName' is distinct from fam->>'localName' then
    raise exception 'Nama atau status pencocokan telah berubah. Muat ulang.';
   end if;
   insert into pkh_private.siks_konfirmasi_nama(pid,nik_pengurus,nama_siks,nama_lokal) values(pidku,nik,fam->>'name',fam->>'localName')
    on conflict(pid,nik_pengurus) do update set nama_siks=excluded.nama_siks,nama_lokal=excluded.nama_lokal,waktu=now();
   insert into pkh_private.jejak(waktu,akun,aksi,target,info) values(now(),uidku,'konfirmasi_nama_siks',(fam->>'kpmId')::uuid,jsonb_build_object('nik_tail',right(nik,4)));
   return jsonb_build_object('ok',true,'message','Identitas dikonfirmasi; kedua nama asli tetap tersimpan.');
  end if;
  target:=(data->>'groupId')::uuid;
  if not exists(select 1 from public.kelompok g where g.id=target and g.pendamping_id=pidku and g.ketua_nonaktif is null) then raise exception 'Kelompok tujuan tidak valid'; end if;
  if fam->>'match'<>'unmatched' or fam->>'opened'<>'true'  or (fam->>'memberCount')::int<1 or fam->>'completeMembers'<>fam->>'memberCount' or (fam->>'conflicts')::int<>0 then
   raise exception 'KPM sudah terdaftar atau komponen perlu diperiksa';
  end if;
  if jsonb_array_length(fam->'sameNames')>0 and fam->>'distinctConfirmed' is distinct from 'true' then raise exception 'Nama sama dengan KPM lama. Perbaiki identitas atau konfirmasi keluarga berbeda dahulu.'; end if;
  select d.grup into assigned from pkh_private.siks_distribusi d where d.pid=pidku and d.nik_pengurus=nik;
  if assigned=target then return jsonb_build_object('ok',true,'message','KPM sudah didistribusikan.'); end if;
  insert into pkh_private.siks_distribusi(pid,nik_pengurus,grup) values(pidku,nik,target)
   on conflict(pid,nik_pengurus) do update set grup=excluded.grup,ditugaskan=now();
  insert into pkh_private.jejak(waktu,akun,aksi,target,info) values(now(),uidku,'distribusi_siks',target,jsonb_build_object('nik_tail',right(nik,4),'asal',assigned,'tujuan',target));
  return jsonb_build_object('ok',true,'message','KPM didistribusikan. Ketua Kelompok akan melengkapi data dan foto identitas.');
 elsif aksi in ('ketua','register') then
  select count(*) into n from public.kelompok g join public.pendamping p on p.id=g.pendamping_id where g.ketua=uidku and g.ketua_nonaktif is null and p.aktif;
  if n<>1 then raise exception 'Akun Ketua Kelompok tidak unik atau tidak aktif' using errcode='42501'; end if;
  select g.id,g.pendamping_id into gid,pidku from public.kelompok g join public.pendamping p on p.id=g.pendamping_id where g.ketua=uidku and g.ketua_nonaktif is null and p.aktif;
  if aksi='ketua' then
   snap:=pkh_private.siks_snapshot(pidku);
   -- Return only this group's allocated, complete and still-unregistered
   -- families. Do not return other families, master names, or groups.
   select coalesce(jsonb_agg(jsonb_build_object('nik',value->>'nik','name',value->>'name','members',value->'members') order by value->>'name'),'[]'::jsonb) into hasil
   from jsonb_array_elements(snap->'families') where value->>'assignedGroupId'=gid::text and value->>'match'='unmatched'
    and (jsonb_array_length(value->'sameNames')=0 or value->>'distinctConfirmed'='true')
    and value->>'opened'='true' and value->>'memberCount'=value->>'completeMembers' and (value->>'memberCount')::int>0 and (value->>'conflicts')::int=0;
   return hasil;
  end if;
  if nik is null or nik !~ '^[0-9]{16}$' then raise exception 'NIK tidak valid'; end if;
  perform pg_advisory_xact_lock(hashtext(pidku::text));
  perform 1 from pkh_private.siks_draf_kpm k where k.pid=pidku and k.nik_pengurus=nik for update;
  if not found then raise exception 'Draf tidak ditemukan'; end if;
  if not exists(select 1 from pkh_private.siks_distribusi d where d.pid=pidku and d.nik_pengurus=nik and d.grup=gid) then raise exception 'Penugasan bukan untuk kelompok ini' using errcode='42501'; end if;
  snap:=pkh_private.siks_snapshot(pidku);
  select value into fam from jsonb_array_elements(snap->'families') where value->>'nik'=nik;
  if fam->>'match'<>'unmatched' or fam->>'opened'<>'true' or (fam->>'memberCount')::int<1 or fam->>'completeMembers'<>fam->>'memberCount' or (fam->>'conflicts')::int<>0 then raise exception 'Periksa ulang status KPM'; end if;
  if jsonb_array_length(fam->'sameNames')>0 and fam->>'distinctConfirmed' is distinct from 'true' then raise exception 'Nama sama dengan KPM lama. Perbaiki identitas atau konfirmasi keluarga berbeda dahulu.'; end if;
  isi:=data->'registration';
  if isi is null or isi->'data'->>'nik' is distinct from nik or trim(isi->'data'->>'nama') is distinct from fam->>'name' or isi->'data'->>'bantuan' not in ('PKH','PKH + BPNT') then
   raise exception 'Identitas KPM harus sesuai hasil rekaman dan jenis bantuan diperiksa';
  end if;
  if coalesce(trim(isi->'data'->>'desa'),'')='' or coalesce(trim(isi->'data'->>'kampung'),'')='' or coalesce(trim(isi->'data'->>'rt'),'')='' or coalesce(trim(isi->'data'->>'rw'),'')='' or coalesce(trim(isi->'data'->>'kohor'),'')='' then raise exception 'Lengkapi alamat dan kohor KPM'; end if;
  detail:=(isi->'data'->>'detail')::jsonb;
  if jsonb_typeof(detail) is distinct from 'object' or exists(select 1 from jsonb_each_text(detail) v where v.key not in ('Lansia','Disabilitas','Bumil','Balita','SD','SMP','SMA') or v.value !~ '^[1-9][0-9]?$') then raise exception 'Komponen tidak valid'; end if;
  for component,required_count in select upper(value->>'component'),count(*)::int from jsonb_array_elements(fam->'members') group by upper(value->>'component') loop
   entered_count:=case component when 'SEKOLAH' then coalesce((detail->>'SD')::int,0)+coalesce((detail->>'SMP')::int,0)+coalesce((detail->>'SMA')::int,0)
     when 'LANSIA' then coalesce((detail->>'Lansia')::int,0) when 'ANAK USIA DINI' then coalesce((detail->>'Balita')::int,0)
     when 'BALITA' then coalesce((detail->>'Balita')::int,0) when 'DISABILITAS' then coalesce((detail->>'Disabilitas')::int,0)
     when 'BUMIL' then coalesce((detail->>'Bumil')::int,0) else -1 end;
   if entered_count<>required_count then raise exception 'Jumlah komponen % tidak sesuai rekaman',component; end if;
  end loop;
  if (select coalesce(sum(v.value::int),0) from jsonb_each_text(detail) v)<>(fam->>'memberCount')::int then raise exception 'Jumlah anggota tidak sesuai rekaman'; end if;
  -- Reuse the existing master save, including real identity photo, tenant
  -- duplicate checks, and the existing transaction. Never overwrite a KPM.
  hasil:=pkh_private.layanan(gid,'kpm',jsonb_build_object('foto',isi->>'foto','data',isi->'data'));
  return jsonb_build_object('ok',true,'message','KPM terdaftar pada kelompok.');
 end if;
 raise exception 'Tindakan tidak dikenal';
end;
$$;
