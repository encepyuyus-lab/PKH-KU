-- Functions only. Roll back together on schema drift. Never rewrite old reports.
create function pkh_private.bagian_wajib(info jsonb, terkirim text[]) returns text[]
language sql immutable set search_path='' as $fn$
 with data as (select coalesce(terkirim,'{}') sent,case when (info->>'detail') is json object then (info->>'detail')::jsonb else '{}'::jsonb end counts)
 select array(select part from data,
 unnest(string_to_array(info->>'komponen',',')) with ordinality src(raw,pos)
 cross join lateral (select trim(raw) c) t
 cross join lateral unnest(case
  when c='Lansia' and not (c=any(sent)) and (counts->>c='2' or sent && array['Lansia Suami','Lansia Istri']) then array['Lansia Suami','Lansia Istri']
  when c='Balita' and not (c=any(sent)) and (counts->>c='2' or sent && array['Balita ke-1','Balita ke-2']) then array['Balita ke-1','Balita ke-2']
  else array[c] end) with ordinality u(part,num)
 where lower(c) not in ('','non-komponen') order by pos,num)
$fn$;
revoke all on function pkh_private.bagian_wajib(jsonb,text[]) from public,anon,authenticated;
do $patch$ declare s text:=pg_get_functiondef('pkh_private.direktori(text,text)'::regprocedure); begin
if strpos(s,$old$jsonb_build_object('nik'$old$)=0 then raise exception 'Source changed: pkh_private.direktori'; end if;
s:=replace(s,$old$jsonb_build_object('nik'$old$,$new$jsonb_build_object('bagian_wajib',req.parts,'sebagian',coalesce(req.parts && l.k,false),'nik'$new$);
if strpos(s,$old$select array(select trim(c) from regexp_split_to_table(i.info->>'komponen',',') c
 where lower(trim(c)) not in ('','non-komponen')) parts$old$)=0 then raise exception 'Source changed: pkh_private.direktori'; end if;
s:=replace(s,$old$select array(select trim(c) from regexp_split_to_table(i.info->>'komponen',',') c
 where lower(trim(c)) not in ('','non-komponen')) parts$old$,$new$select pkh_private.bagian_wajib(i.info,l.k) parts$new$);
execute s; end $patch$;
do $patch$ declare s text:=pg_get_functiondef('pkh_private.komitmen_produksi(uuid,uuid,text,jsonb)'::regprocedure); begin
if strpos(s,$old$jsonb_array_length(items)>8$old$)=0 then raise exception 'Source changed: pkh_private.komitmen_produksi'; end if;
s:=replace(s,$old$jsonb_array_length(items)>8$old$,$new$jsonb_array_length(items)>9$new$);
execute s; end $patch$;
do $patch$ declare s text:=pg_get_functiondef('pkh_private.layanan(uuid,text,jsonb)'::regprocedure); begin
if strpos(s,$old$ if not exists(select 1 from pkh_private.rincian where kid=k and bagian_input=any(regexp_split_to_array(info->>'komponen',', *'))) and bagian_input<>'Non-Komponen' then raise exception 'Komponen tidak sesuai'; end if;$old$)=0 then raise exception 'Source changed: pkh_private.layanan'; end if;
s:=replace(s,$old$ if not exists(select 1 from pkh_private.rincian where kid=k and bagian_input=any(regexp_split_to_array(info->>'komponen',', *'))) and bagian_input<>'Non-Komponen' then raise exception 'Komponen tidak sesuai'; end if;$old$,$new$ if bagian_input in ('Lansia','Balita','Lansia Suami','Lansia Istri','Balita ke-1','Balita ke-2') then
  perform 1 from public.kpm where id=k and kelompok_id=grup_id for update;
  if not found then raise exception 'KPM berubah'; end if;
  -- Legacy clients may finish an unsplit period until a named entry exists.
  if bagian_input in ('Lansia','Balita') and not exists(select 1 from pkh_private.laporan z where z.kid=k and z.jenis='K' and z.bulan=bulan_input and z.bagian like bagian_input||' %') then
   if not exists(select 1 from pkh_private.rincian d where d.kid=k and bagian_input=any(regexp_split_to_array(d.info->>'komponen',', *'))) then raise exception 'Komponen tidak sesuai'; end if;
  elsif not exists(select 1 from pkh_private.rincian d where d.kid=k and bagian_input=any(pkh_private.bagian_wajib(d.info,
    array(select x.bagian from pkh_private.laporan x where x.kid=k and x.jenis='K' and x.bulan=bulan_input)))) then
   raise exception 'Komponen berubah. Muat ulang daftar KPM.'; end if;
  if bagian_input not in ('Lansia','Balita') then
   if rid is not null then data_input:=data_input||jsonb_build_object('nama_anggota',lap.data->>'nama_anggota'); end if;
   if coalesce(data_input->>'nama_anggota','') !~ '^[A-Za-z .’''-]{1,80}$' or data_input->>'nama_anggota' !~ '[A-Za-z]' then raise exception 'Periksa nama anggota'; end if;
   if exists(select 1 from pkh_private.laporan x where x.kid=k and x.jenis='K' and x.bulan=bulan_input and x.bagian<>bagian_input
    and split_part(x.bagian,' ',1)=split_part(bagian_input,' ',1) and x.foto=foto_input) then raise exception 'Gunakan foto berbeda untuk setiap orang'; end if;
  end if;
 elsif not exists(select 1 from pkh_private.rincian where kid=k and bagian_input=any(regexp_split_to_array(info->>'komponen',', *'))) and bagian_input<>'Non-Komponen' then raise exception 'Komponen tidak sesuai'; end if;$new$);
execute s; end $patch$;
do $patch$ declare s text:=pg_get_functiondef('public.drive_sinkron(text,jsonb)'::regprocedure); begin
if strpos(s,$old$left(regexp_replace(btrim(l.bagian), '[^[:alnum:]_]+', '_', 'g'),50)$old$)=0 then raise exception 'Source changed: public.drive_sinkron'; end if;
s:=replace(s,$old$left(regexp_replace(btrim(l.bagian), '[^[:alnum:]_]+', '_', 'g'),50)$old$,$new$case when l.bagian in ('Lansia Suami','Lansia Istri','Balita ke-1','Balita ke-2') and l.data->>'nama_anggota' ~ '^[A-Za-z .’''-]{1,80}$'
   then 'PKH2_'||replace(split_part(l.bagian,' ',2),'-','')||'_'||regexp_replace(trim(l.data->>'nama_anggota'),'[^A-Za-z]+','_','g')||'_'||split_part(l.bagian,' ',1)
   else left(regexp_replace(btrim(l.bagian), '[^[:alnum:]_]+', '_', 'g'),50) end$new$);
execute s; end $patch$;

do $test$
declare d jsonb:='{"komponen":"Lansia, Balita, SD", "detail":{"Lansia":2,"Balita":2,"SD":1}}'; a text[];
begin
 a:=pkh_private.bagian_wajib(d,null);
 if a is distinct from array['Lansia Suami','Lansia Istri','Balita ke-1','Balita ke-2','SD'] or a <@ array['Lansia Suami','Balita ke-1','SD'] then raise exception 'pair test'; end if;
 if pkh_private.bagian_wajib(d,array['Balita','Lansia']) is distinct from array['Lansia','Balita','SD'] then raise exception 'legacy test'; end if;
 if pkh_private.bagian_wajib('{"komponen":"Non-Komponen"}',null)<>'{}' or pkh_private.bagian_wajib('{"komponen":"Lansia, Balita","detail":{"Lansia":1,"Balita":3}}',null)<>array['Lansia','Balita'] then raise exception 'single test'; end if;
end $test$;
