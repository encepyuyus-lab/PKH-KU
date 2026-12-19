create table pkh_private.drive (
 pid uuid primary key references public.pendamping,
 perangkat uuid unique, root text, dok text, pairing bytea, batas timestamptz, kunci bytea unique,
 ping timestamptz, gagal boolean default false, sandi boolean default false
);
create table pkh_private.kiriman (
 id uuid primary key default gen_random_uuid(), pid uuid not null references public.pendamping,
 target uuid not null, jenis text not null, folder text, jalur text[], isi text, berkas text,
 dibuat timestamptz default clock_timestamp(), selesai timestamptz
);
create index kiriman_pending on pkh_private.kiriman(pid,dibuat) where selesai is null;
revoke all on pkh_private.drive,pkh_private.kiriman from public,anon,authenticated;
create function pkh_private.antre() returns trigger language plpgsql security definer set search_path='' as $$
declare
 n jsonb:=to_jsonb(new); o jsonb:=coalesce(to_jsonb(old),'{}'); p uuid; g uuid; t uuid; f text;
 j text[]; a jsonb; b jsonb; r record; nama text;
begin
 t:=coalesce(n->>'id',n->>'kid',n->>'akun')::uuid;
 a:=jsonb_build_object('foto',n->'foto'); b:=jsonb_build_object('foto',o->'foto');
 case tg_table_name
 when 'rincian' then
  select kelompok_id into g from public.kpm where id=t; j:=array['KPM'];
 when 'laporan' then
  g:=new.grup;
  if new.jenis='K' then j:=array['PERIODE KOMITMEN',new.bulan];
  else j:=array['BUKTI REKONSILIASI PENCAIRAN'];
   a:=a||jsonb_build_object('bpnt',n->'foto_bpnt'); b:=b||jsonb_build_object('bpnt',o->'foto_bpnt');
  end if;
 when 'p2k2' then
  g:=new.kelompok_id; j:=array['DOKUMENTASI P2K2'];
  a:=coalesce(n#>'{bukti,paraf}','{}')||jsonb_build_object('kegiatan',n#>'{bukti,foto}');
  b:=coalesce(o#>'{bukti,paraf}','{}')||jsonb_build_object('kegiatan',o#>'{bukti,foto}');
 else
  select id into p from public.pendamping where akun=t;
  if p is null then select pendamping_id into p from public.kelompok where ketua=t and ketua_nonaktif is null limit 1; j:=array['PROFIL KETUA'];
  else j:=array['PROFIL PENDAMPING']; end if;
  if tg_table_name='identitas_p2k2' then
   a:=n->'isi'; b:=o->'isi'; j:=array['DOKUMENTASI P2K2'];
  end if;
 end case;
 if g is not null then
  select k.pendamping_id,k.nama,s.isi->>4 into p,nama,f from public.kelompok k
   left join pkh_private.sumber s on s.tab='GROUPS' and s.isi->>0=k.ref_lama where k.id=g;
  if tg_table_name='p2k2' then f:=null;
  elsif nullif(f,'') is null then j:=array[nama||' - '||g]||j; end if;
 end if;
 if p is null or not exists(select 1 from pkh_private.drive where pid=p and kunci is not null) then return new; end if;
 for r in select * from jsonb_each_text(a) loop
  if r.value like 'data:image/%;base64,%' and r.value is distinct from b->>r.key
     and not (r.key='bpnt' and r.value=a->>'foto') then
   insert into pkh_private.kiriman(pid,target,jenis,folder,jalur,isi)
    values(p,t,tg_table_name||'-'||r.key,f,j,r.value);
  end if;
 end loop;
 return new;
end $$;
revoke all on function pkh_private.antre() from public,anon,authenticated;
create trigger antre after insert or update of foto on pkh_private.rincian for each row execute function pkh_private.antre();
create trigger antre after insert or update of foto,foto_bpnt on pkh_private.laporan for each row execute function pkh_private.antre();
create trigger antre after insert or update of foto on pkh_private.profil for each row execute function pkh_private.antre();
create trigger antre after insert or update of isi on pkh_private.identitas_p2k2 for each row execute function pkh_private.antre();
create trigger antre after insert or update of bukti on public.p2k2 for each row execute function pkh_private.antre();

create function pkh_private.drive_ui(aksi text,kode text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p uuid; pemilik boolean; d pkh_private.drive; hasil jsonb;
begin
 if aksi='admin' and exists(select 1 from public.admin_pusat where akun=u) then
  return (select jsonb_object_agg(pid,case when kunci is null then 'Belum terhubung' when gagal or ping<now()-interval '5 minutes' then 'Periksa koneksi' else 'Terhubung' end) from pkh_private.drive);
 end if;
 select id into p from public.pendamping where akun=u and aktif;
 pemilik:=p is not null;
 if not pemilik then
  select k.pendamping_id into p from public.kelompok k join public.pendamping x on x.id=k.pendamping_id
   where k.ketua=u and k.ketua_nonaktif is null and x.aktif limit 1;
 end if;
 if p is null or (not pemilik and aksi is distinct from 'status') then raise exception 'Akses ditolak'; end if;
 if aksi='pasang' and length(kode)=72 then
  insert into pkh_private.drive(pid,pairing,batas) values(p,sha256(convert_to(kode,'UTF8')),now()+interval '15 minutes')
  on conflict(pid) do update set pairing=excluded.pairing,batas=excluded.batas;
 elsif aksi='putus' then update pkh_private.drive set perangkat=null,kunci=null,pairing=null,ping=null where pid=p;
 elsif aksi='sandi' then insert into pkh_private.drive(pid,sandi) values(p,true) on conflict(pid) do update set sandi=true;
 end if;
 select * into d from pkh_private.drive where pid=p;
 hasil:=jsonb_build_object('lama',d.dok is not null,'aktif',d.kunci is not null,
 'sehat',d.kunci is not null and not d.gagal and d.ping>now()-interval '5 minutes',
 'sandi',d.sandi,'profil',exists(select 1 from pkh_private.profil where akun=u and length(trim(data->>'nama'))>0),
 'antre',(select count(*) from pkh_private.kiriman where pid=p and selesai is null),
 'selesai',(select max(selesai) from pkh_private.kiriman where pid=p));
 if pemilik then hasil:=hasil||jsonb_build_object('root',d.root,'dok',d.dok); end if;
 return hasil;
end $$;
create function public.drive_ui(aksi text,kode text default '') returns jsonb language sql security invoker set search_path='' as $$select pkh_private.drive_ui(aksi,kode)$$;
revoke all on function public.drive_ui(text,text),pkh_private.drive_ui(text,text) from public,anon;
grant execute on function public.drive_ui(text,text),pkh_private.drive_ui(text,text) to authenticated;
-- Only the paired installation may fetch the oldest pending file for its owner.
create function public.drive_sinkron(kunci text,opsi jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid; h bytea:=sha256(convert_to(kunci,'UTF8')); r pkh_private.kiriman; folder text:=opsi->>'root';
begin
 if auth.uid() is null or not exists(select 1 from auth.users x where x.id=auth.uid() and to_jsonb(x)#>>'{raw_app_meta_data,drive}'='true') then raise exception 'Perangkat tidak terdaftar'; end if;
 if length(kunci) is distinct from 72 or folder is null or folder !~ '^[a-zA-Z0-9_-]{10,150}$' then raise exception 'Izin tidak valid'; end if;
 if opsi ? 'pasang' then
  update pkh_private.drive d set perangkat=auth.uid(),root=folder,kunci=h,pairing=null,batas=null,ping=now(),gagal=false
   from public.pendamping a where a.id=d.pid and a.aktif and a.akun::text=(select to_jsonb(x)#>>'{raw_app_meta_data,pemilik}' from auth.users x where x.id=auth.uid()) and d.batas>now()
   and d.pairing=sha256(convert_to(opsi->>'pasang','UTF8')) and (d.root is null or d.root=folder)
   and (d.dok is null or d.dok=opsi->>'dok') returning d.pid into p;
  if p is null then raise exception 'Kode kedaluwarsa atau folder tidak cocok'; end if;
  return '{"ok":true}';
 end if;
 update pkh_private.drive d set ping=now(),gagal=opsi ? 'gagal' from public.pendamping a
  where a.id=d.pid and a.aktif and d.perangkat=auth.uid() and d.kunci=h and d.root=folder returning d.pid into p;
 if p is null then raise exception 'Koneksi tidak aktif'; end if;
 if opsi ? 'gagal' then return '{}'; end if;
 if opsi ? 'id' then
  update pkh_private.kiriman set berkas=opsi->>'file',selesai=now(),isi=null where id=(opsi->>'id')::uuid
   and pid=p and selesai is null and (opsi->>'file') ~ '^[a-zA-Z0-9_-]{10,150}$'
   and encode(sha256(decode(split_part(isi,',',2),'base64')),'hex')=opsi->>'sha';
  if not found then raise exception 'Bukti belum terverifikasi'; end if;
  return '{"ok":true}';
 end if;
 select * into r from pkh_private.kiriman where pid=p and selesai is null order by dibuat,id limit 1;
 if not found then return '{}'; end if;
 return jsonb_build_object('id',r.id,'jenis',split_part(r.jenis,'-',1),'folder',r.folder,'jalur',r.jalur,'isi',r.isi);
end $$;
revoke all on function public.drive_sinkron(text,jsonb) from public,anon;
grant execute on function public.drive_sinkron(text,jsonb) to authenticated;
