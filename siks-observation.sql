-- Data terlihat pada formulir SIKS-NG, NOT a complete or authoritative roster.
-- No changes to the existing KPM, rincian, laporan, photo or Drive data.
create table pkh_private.siks_observasi_komponen (
  pid uuid not null references public.pendamping(id) on delete cascade,
  kid uuid not null references public.kpm(id) on delete cascade,
  nik_fingerprint text not null check (nik_fingerprint ~ '^[0-9a-f]{32}$'),
  periode text not null check (periode ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  tipe text not null check (tipe in ('LANSIA','AUD')),
  nama_norm text not null check (length(nama_norm) between 1 and 120),
  nama_anggota text not null check (length(nama_anggota) between 1 and 120),
  terlihat_pada timestamptz not null default now(),
  constraint siks_observasi_unique primary key(pid,kid,nik_fingerprint,periode,tipe,nama_norm)
);
create index siks_observasi_kid_idx on pkh_private.siks_observasi_komponen(kid);
alter table pkh_private.siks_observasi_komponen enable row level security;
revoke all on pkh_private.siks_observasi_komponen from public, anon, authenticated;

-- Only an active Pendamping of the active KPM can access this limited interface.
-- The exact current NIK is rechecked on the server at each read/write, including
-- tenant-local duplicates. The observation table never stores another raw NIK.
create function pkh_private.komponen_siks(aksi text, kid uuid, nik text, periode text default null, tipe text default null, anggota text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uidku uuid := auth.uid();
  pidku uuid;
  info_kpm jsonb;
  detail_kpm jsonb;
  nama_kpm jsonb;
  nama_bersih text;
  fingerprint text;
  daftar jsonb;
begin
  if uidku is null or aksi is null or aksi not in ('lihat','rekam') or nik is null or nik !~ '^[0-9]{16}$' or kid is null then
    raise exception 'Akses atau NIK tidak valid' using errcode='42501';
  end if;
  select p.id,r.info into pidku,info_kpm
  from public.kpm m join public.kelompok g on g.id=m.kelompok_id
  join public.pendamping p on p.id=g.pendamping_id
  join pkh_private.rincian r on r.kid=m.id
  where m.id=komponen_siks.kid and not m.diarsipkan and p.aktif and p.akun=uidku and r.info->>'nik'=komponen_siks.nik
  for share of m,g,p,r;
  if not found then raise exception 'KPM atau NIK tidak sesuai akses Pendamping' using errcode='42501'; end if;
  if exists(
    select 1 from pkh_private.rincian rr join public.kpm mm on mm.id=rr.kid
    join public.kelompok gg on gg.id=mm.kelompok_id
    where gg.pendamping_id=pidku and not mm.diarsipkan and mm.id<>komponen_siks.kid and rr.info->>'nik'=komponen_siks.nik
  ) then raise exception 'NIK ganda; periksa data KPM' using errcode='42501'; end if;
  fingerprint := pg_catalog.md5(nik);
  if aksi='rekam' then
    nama_bersih:=btrim(regexp_replace(coalesce(anggota,''),'[[:space:]]+',' ','g'));
    if periode is null or periode !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' or tipe is null or tipe not in ('LANSIA','AUD')
      or length(nama_bersih) not between 1 and 120 or nama_bersih !~ '[[:alpha:]]' or nama_bersih ~ '[[:cntrl:]]'
    then raise exception 'Nama, komponen atau periode tidak valid' using errcode='22023'; end if;
    insert into pkh_private.siks_observasi_komponen(pid,kid,nik_fingerprint,periode,tipe,nama_norm,nama_anggota)
      values(pidku,komponen_siks.kid,fingerprint,komponen_siks.periode,komponen_siks.tipe,lower(nama_bersih),nama_bersih)
      on conflict on constraint siks_observasi_unique do nothing;
  end if;
  begin
    detail_kpm:=case when jsonb_typeof(info_kpm->'detail')='object' then info_kpm->'detail'
      when jsonb_typeof(info_kpm->'detail')='string' then (info_kpm->>'detail')::jsonb else '{}'::jsonb end;
  exception when invalid_text_representation then detail_kpm:='{}'::jsonb; end;
  if jsonb_typeof(detail_kpm) is distinct from 'object' then detail_kpm:='{}'::jsonb; end if;
  detail_kpm:=jsonb_build_object('Lansia',coalesce(detail_kpm->'Lansia','0'::jsonb),'Balita',coalesce(detail_kpm->'Balita','0'::jsonb));
  nama_kpm:=case when jsonb_typeof(info_kpm->'nama_komponen')='object' then info_kpm->'nama_komponen' else '{}'::jsonb end;
  select coalesce(jsonb_object_agg(x.key,x.value),'{}'::jsonb) into nama_kpm
    from jsonb_each(nama_kpm) x where x.key in ('Lansia','Lansia Suami','Lansia Istri','Balita','Balita ke-1','Balita ke-2');
  select coalesce(jsonb_agg(to_jsonb(x) order by x.period desc,x.component,x.name),'[]'::jsonb) into daftar
   from (select o.periode as period,o.tipe as component,o.nama_anggota as name from pkh_private.siks_observasi_komponen o
    where o.pid=pidku and o.kid=komponen_siks.kid and o.nik_fingerprint=fingerprint
    order by o.periode desc,o.tipe,o.nama_norm limit 120) x;
  return jsonb_build_object('kpmId',kid,'componentDetails',detail_kpm,'componentNames',nama_kpm,'observations',daftar,'complete',false);
end;
$$;
create function public.komponen_siks(aksi text, kid uuid, nik text, periode text default null, tipe text default null, anggota text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select pkh_private.komponen_siks(aksi,kid,nik,periode,tipe,anggota);
$$;
revoke all on function pkh_private.komponen_siks(text,uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.komponen_siks(text,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function pkh_private.komponen_siks(text,uuid,text,text,text,text) to authenticated;
grant execute on function public.komponen_siks(text,uuid,text,text,text,text) to authenticated;
