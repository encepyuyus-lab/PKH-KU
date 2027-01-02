-- Only apply while no photo is in flight, to avoid duplicating an unacknowledged legacy filename.
lock table pkh_private.kiriman in share row exclusive mode;
do $$ begin if exists(select 1 from pkh_private.kiriman where selesai is null) then raise exception 'Wait for existing Drive queue to finish'; end if; end $$;
CREATE OR REPLACE FUNCTION public.drive_sinkron(kunci text, opsi jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid; h bytea:=sha256(convert_to(kunci,'UTF8')); r pkh_private.kiriman; folder text:=opsi->>'root'; nama_berkas text;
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
 -- Only validated commitment photos in this connector's existing tenant.
 if r.jenis='laporan-foto' then
  select left(regexp_replace(btrim(k.nama), '[^[:alnum:]_+]+', '_', 'g'),100) || '_' || (d.info->>'nik') || '_' || left(regexp_replace(btrim(coalesce(k.bantuan,'')), '[^[:alnum:]_+]+', '_', 'g'),40) || '_' || left(regexp_replace(btrim(l.bagian), '[^[:alnum:]_]+', '_', 'g'),50)
  into nama_berkas
  from pkh_private.laporan l
  join public.kpm k on k.id=l.kid
  join pkh_private.rincian d on d.kid=k.id
  join public.kelompok g on g.id=l.grup and g.pendamping_id=p
  join public.kelompok cg on cg.id=k.kelompok_id and cg.pendamping_id=p
  where l.id=r.target and l.jenis='K' and r.pid=p
    and r.jalur @> array['PERIODE KOMITMEN',l.bulan]::text[]
    and d.info->>'nik' ~ '^[0-9]{16}$'
    and btrim(k.nama)<>'' and btrim(l.bagian)<>''
    and k.nama !~ '[0-9]{16}' and l.bagian !~ '[0-9]{16}' and coalesce(k.bantuan,'') !~ '[0-9]{16}';
 end if;
 -- The installed Apps Script appends '-' + item.id + extension.
 -- With no trustworthy identity, retain the previous opaque naming.
 return jsonb_build_object('id',r.id,'jenis',coalesce(nama_berkas,split_part(r.jenis,'-',1)),'folder',r.folder,'jalur',r.jalur,'isi',r.isi);
end $function$;
