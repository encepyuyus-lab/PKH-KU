-- Separate P2K2 candidate location observations. Do not store a KPM already
-- present in the tenant master (including archives); preserve original roster.
create table pkh_private.siks_lokasi_p2k2 (
 pid uuid not null,
 nik_pengurus text not null,
 nama_p2k2 text not null,
 kampung text not null,
 konflik boolean not null default false,
 nama_terakhir text,
 kampung_terakhir text,
 pertama timestamptz not null default now(),
 terakhir timestamptz not null default now(),
 primary key(pid,nik_pengurus),
 foreign key(pid,nik_pengurus) references pkh_private.siks_draf_kpm(pid,nik_pengurus) on delete cascade
);
alter table pkh_private.siks_lokasi_p2k2 enable row level security;
revoke all on pkh_private.siks_lokasi_p2k2 from public,anon,authenticated;

create function pkh_private.calon_kpm_p2k2(data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
<<capture>>
declare
 uidku uuid:=auth.uid(); pidku uuid; jumlah int; nik text:=data->>'nik';
 nama text; kp text; old_name text; old_kampung text; conflict_before boolean;
 inserted_draft boolean; state text; review boolean; already_open boolean;
begin
 if uidku is null then raise exception 'Hanya Pendamping aktif' using errcode='42501'; end if;
 select count(*) into jumlah from public.pendamping where aktif and akun=uidku;
 if jumlah<>1 then raise exception 'Hanya Pendamping aktif' using errcode='42501'; end if;
 select id into pidku from public.pendamping where aktif and akun=uidku;
 nama:=btrim(regexp_replace(coalesce(data->>'name',''),'[[:space:]]+',' ','g'));
 kp:=btrim(regexp_replace(coalesce(data->>'kampung',''),'[[:space:]]+',' ','g'));
 if nik is null or nik !~ '^[0-9]{16}$' or length(nama) not between 1 and 160 or nama !~ '[[:alpha:]]' or nama ~ '[[:cntrl:]]'
    or length(kp) not between 1 and 100 or kp !~ '[[:alpha:]]' or kp ~ '[[:cntrl:]]' or kp ~ '[.…]{2,}' then
   raise exception 'NIK, nama, atau kampung belum terbaca lengkap' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtext(pidku::text));
 -- Do not even insert a location/draft if the NIK exists in the owner's
 -- active or archived master. No full master identity is returned.
 if exists(select 1 from public.kpm m join public.kelompok g on g.id=m.kelompok_id
   join pkh_private.rincian r on r.kid=m.id where g.pendamping_id=pidku and r.info->>'nik'=nik) then
   return jsonb_build_object('ok',true,'status','skip','message','NIK sudah ada di data induk PKH-KU (termasuk arsip). Dilewati.');
 end if;
 -- Only create an incomplete draft if the NIK never appeared in Verkom.
 -- Existing name, member rows and completion state are not modified.
 insert into pkh_private.siks_draf_kpm(pid,nik_pengurus,nama_siks)
 values(pidku,nik,nama) on conflict(pid,nik_pengurus) do nothing;
 inserted_draft:=found;
 select k.daftar_dilihat into already_open from pkh_private.siks_draf_kpm k where k.pid=pidku and k.nik_pengurus=nik;
 select l.nama_p2k2,l.kampung,l.konflik into old_name,old_kampung,conflict_before
 from pkh_private.siks_lokasi_p2k2 l where l.pid=pidku and l.nik_pengurus=nik for update;
 if not found then
  insert into pkh_private.siks_lokasi_p2k2(pid,nik_pengurus,nama_p2k2,kampung) values(pidku,nik,nama,kp);
  state:='recorded';
 elsif lower(old_name)=lower(nama) and lower(old_kampung)=lower(kp) then
  state:=case when conflict_before then 'conflict' else 'duplicate' end;
 else
  update pkh_private.siks_lokasi_p2k2 l set konflik=true,nama_terakhir=nama,kampung_terakhir=kp,terakhir=now()
     where l.pid=pidku and l.nik_pengurus=nik;
  state:='conflict';
 end if;
 select exists(select 1 from public.kpm m join public.kelompok g on g.id=m.kelompok_id where g.pendamping_id=pidku
   and lower(regexp_replace(trim(m.nama),'[[:space:]]+',' ','g'))=lower(capture.nama)) into review;
 return jsonb_build_object('ok',true,'status',state,'identityReview',review,'newDraft',inserted_draft,'opened',already_open,
   'message',case when state='conflict' then 'Data lokasi berbeda. Periksa kedua hasil sebelum memilih kelompok.'
      when state='duplicate' then 'Lokasi sudah direkam; tidak ditambahkan ulang.'
      when review then 'Tercatat; nama sama dengan KPM lama. Masuk pemeriksaan identitas.'
      else 'Calon KPM dan kampung tercatat. Periksa Distribusi KPM di PKH-KU.' end);
end;
$$;
create function public.calon_kpm_p2k2(data jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select pkh_private.calon_kpm_p2k2(data); $$;
revoke all on function pkh_private.calon_kpm_p2k2(jsonb),public.calon_kpm_p2k2(jsonb) from public,anon,authenticated;
grant execute on function pkh_private.calon_kpm_p2k2(jsonb),public.calon_kpm_p2k2(jsonb) to authenticated;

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
   p2.kampung kampung_siks,p2.nama_p2k2 nama_p2k2,coalesce(p2.konflik,false) lokasi_konflik,p2.nama_terakhir,p2.kampung_terakhir,
   coalesce(b.nama_siks=k.nama_siks and b.calon=coalesce(s.same_names,'[]'::jsonb),false) distinct_confirmed
  from pkh_private.siks_draf_kpm k
  left join pkh_private.siks_distribusi d on d.pid=k.pid and d.nik_pengurus=k.nik_pengurus
  left join public.kelompok t on t.id=d.grup and t.pendamping_id=pidku
  left join pkh_private.siks_konfirmasi_nama c on c.pid=k.pid and c.nik_pengurus=k.nik_pengurus
  left join pkh_private.siks_konfirmasi_berbeda b on b.pid=k.pid and b.nik_pengurus=k.nik_pengurus
  left join pkh_private.siks_lokasi_p2k2 p2 on p2.pid=k.pid and p2.nik_pengurus=k.nik_pengurus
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
   from local l where l.nik is distinct from k.nik_pengurus and lower(regexp_replace(trim(l.nama),'[[:space:]]+',' ','g')) in (lower(regexp_replace(trim(k.nama_siks),'[[:space:]]+',' ','g')), lower(regexp_replace(trim(p2.nama_p2k2),'[[:space:]]+',' ','g')), lower(regexp_replace(trim(p2.nama_terakhir),'[[:space:]]+',' ','g')))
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
  'sameNames',same_names,'kampungSiks',kampung_siks,'nameP2K2',nama_p2k2,'locationConflict',lokasi_konflik,'lastLocationName',nama_terakhir,'lastLocationKampung',kampung_terakhir,'distinctConfirmed',distinct_confirmed,'lastSeen',terakhir
 ) order by nama_siks,nik_pengurus),'[]'::jsonb),
 'groups',(select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.nama,'desa',g.desa,'kampung',g.kampung) order by g.nama),'[]'::jsonb)
   from public.kelompok g where g.pendamping_id=pidku and g.ketua_nonaktif is null),
 'generatedAt',now()) from families
$$;
revoke all on function pkh_private.siks_snapshot(uuid) from public,anon,authenticated;

