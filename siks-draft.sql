-- Private, append-only reconciliation draft. No changes to the authoritative KPM,
-- membership, commitment, or photo data. Each active Pendamping owns their draft.
create table pkh_private.siks_draf_kpm (
  pid uuid not null references public.pendamping(id) on delete cascade,
  nik_pengurus text not null check (nik_pengurus ~ '^[0-9]{16}$'),
  nama_siks text not null check (length(nama_siks) between 1 and 160),
  dibuat timestamptz not null default now(),
  terakhir timestamptz not null default now(),
  daftar_dilihat boolean not null default false,
  primary key(pid,nik_pengurus)
);
create table pkh_private.siks_draf_anggota (
  pid uuid not null,
  nik_pengurus text not null,
  nama_norm text not null,
  tipe_norm text not null,
  nama_anggota text not null check (length(nama_anggota) between 1 and 120),
  tipe text not null check (length(tipe) between 1 and 80),
  mask text not null check (mask ~ '^[0-9]{6,15}[*]{1,10}$' or mask ~ '^[0-9]{16}$'),
  nik_anggota text check (nik_anggota ~ '^[0-9]{16}$'),
  konflik boolean not null default false,
  terakhir timestamptz not null default now(),
  primary key(pid,nik_pengurus,nama_norm,tipe_norm,mask),
  foreign key(pid,nik_pengurus) references pkh_private.siks_draf_kpm(pid,nik_pengurus) on delete cascade
);
alter table pkh_private.siks_draf_kpm enable row level security;
alter table pkh_private.siks_draf_anggota enable row level security;
revoke all on pkh_private.siks_draf_kpm,pkh_private.siks_draf_anggota from public,anon,authenticated;

create function pkh_private.draf_siks(aksi text, data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uidku uuid:=auth.uid();
  pidku uuid;
  nik text:=data->>'nik';
  nama text;
  tipe_baru text;
  mask_baru text;
  nik_a text;
  anggota jsonb;
  hasil jsonb;
  jumlah int;
  jumlah_cocok int;
  grup text;
  nama_lokal text;
  daftar boolean;
  n_anggota int;
  n_lengkap int;
  n_konflik int;
begin
  if uidku is null then raise exception 'Akses Pendamping diperlukan' using errcode='42501'; end if;
  select count(*) into jumlah from public.pendamping p where p.aktif and p.akun=uidku;
  if jumlah<>1 then raise exception 'Akun Pendamping tidak unik atau tidak aktif' using errcode='42501'; end if;
  select p.id into pidku from public.pendamping p where p.aktif and p.akun=uidku;
  if aksi='ringkasan' then
    select jsonb_build_object('families',count(*),'opened',count(*) filter(where k.daftar_dilihat),
      'matched',count(*) filter(where v.n=1),'unmatched',count(*) filter(where v.n=0),
      'duplicate',count(*) filter(where v.n>1),
      'members',coalesce(sum(a.n),0),'completeMembers',coalesce(sum(a.ok),0),'conflicts',coalesce(sum(a.bad),0))
    into hasil from pkh_private.siks_draf_kpm k
    cross join lateral (select count(*) n from public.kpm m join public.kelompok g on g.id=m.kelompok_id
      join pkh_private.rincian r on r.kid=m.id where not m.diarsipkan and g.pendamping_id=pidku and r.info->>'nik'=k.nik_pengurus) v
    cross join lateral(select count(*) n,count(*) filter(where x.nik_anggota is not null and not x.konflik) ok,
      count(*) filter(where x.konflik) bad from pkh_private.siks_draf_anggota x where x.pid=k.pid and x.nik_pengurus=k.nik_pengurus) a
    where k.pid=pidku;
    return hasil;
  end if;
  if aksi is null or aksi not in ('kpm','daftar','anggota') or nik is null or nik !~ '^[0-9]{16}$' then
    raise exception 'NIK atau tindakan tidak valid' using errcode='22023'; end if;
  if aksi='kpm' then
    nama:=btrim(regexp_replace(coalesce(data->>'name',''),'[[:space:]]+',' ','g'));
    if length(nama) not between 1 and 160 or nama !~ '[[:alpha:]]' or nama ~ '[[:cntrl:]]' then
      raise exception 'Nama pengurus belum terbaca' using errcode='22023'; end if;
    insert into pkh_private.siks_draf_kpm(pid,nik_pengurus,nama_siks) values(pidku,nik,nama)
    on conflict(pid,nik_pengurus) do update set terakhir=now(),nama_siks=excluded.nama_siks;
  else
    perform 1 from pkh_private.siks_draf_kpm k where k.pid=pidku and k.nik_pengurus=nik for update;
    if not found then raise exception 'Salin NIK pengurus terlebih dahulu' using errcode='22023'; end if;
    if aksi='daftar' then
      if jsonb_typeof(data->'items') is distinct from 'array' or jsonb_array_length(data->'items') not between 1 and 100 then
        raise exception 'Daftar belum terbaca' using errcode='22023'; end if;
      for anggota in select value from jsonb_array_elements(data->'items') loop
        nama:=btrim(regexp_replace(coalesce(anggota->>'name',''),'[[:space:]]+',' ','g'));
        tipe_baru:=btrim(regexp_replace(coalesce(anggota->>'component',''),'[[:space:]]+',' ','g'));
        mask_baru:=anggota->>'mask';
        if length(nama) not between 1 and 120 or nama !~ '[[:alpha:]]' or nama ~ '[[:cntrl:]]' or
          length(tipe_baru) not between 1 and 80 or tipe_baru !~ '[[:alpha:]]' or tipe_baru ~ '[[:cntrl:]]' or
          mask_baru is null or not (mask_baru ~ '^[0-9]{6,15}[*]{1,10}$' or mask_baru ~ '^[0-9]{16}$') then
          raise exception 'Baris komponen tidak lengkap' using errcode='22023'; end if;
        -- A fully visible NIK is still not a confirmed member copy. If a
        -- previous verified copy reveals it, keep the existing observed row.
        if mask_baru ~ '^[0-9]{16}$' and exists(select 1 from pkh_private.siks_draf_anggota a
          where a.pid=pidku and a.nik_pengurus=nik and a.nama_norm=lower(nama) and a.tipe_norm=lower(tipe_baru) and a.nik_anggota=mask_baru) then
          continue;
        end if;
        insert into pkh_private.siks_draf_anggota(pid,nik_pengurus,nama_norm,tipe_norm,nama_anggota,tipe,mask)
          values(pidku,nik,lower(nama),lower(tipe_baru),nama,tipe_baru,mask_baru)
        on conflict on constraint siks_draf_anggota_pkey do update set terakhir=now();
      end loop;
      update pkh_private.siks_draf_kpm k set daftar_dilihat=true,terakhir=now() where k.pid=pidku and k.nik_pengurus=nik;
    else
      nama:=btrim(regexp_replace(coalesce(data->>'name',''),'[[:space:]]+',' ','g'));
      tipe_baru:=btrim(regexp_replace(coalesce(data->>'component',''),'[[:space:]]+',' ','g'));
      mask_baru:=data->>'mask'; nik_a:=data->>'memberNik';
      if nik_a is null or nik_a !~ '^[0-9]{16}$' or mask_baru is null or
        not (mask_baru=nik_a or (mask_baru ~ '^[0-9]{6,15}[*]{1,10}$' and nik_a like replace(mask_baru,'*','%'))) then
        raise exception 'Salinan NIK anggota tidak sesuai baris' using errcode='22023'; end if;
      -- Repeated copies are idempotent; conflicting copies are marked for
      -- review and never overwrite the previous verified NIK.
      update pkh_private.siks_draf_anggota a set
        konflik=a.konflik or (a.nik_anggota is not null and a.nik_anggota<>nik_a),
        nik_anggota=coalesce(a.nik_anggota,nik_a), terakhir=now()
      where a.pid=pidku and a.nik_pengurus=nik and a.nama_norm=lower(nama) and a.tipe_norm=lower(tipe_baru)
        and (a.mask=mask_baru or (mask_baru=nik_a and a.nik_anggota=nik_a));
      if not found then raise exception 'Baris belum tercatat. Buka Daftar Komponen kembali.' using errcode='22023'; end if;
    end if;
  end if;
  select count(*),min(g.nama),min(m.nama) into jumlah_cocok,grup,nama_lokal
   from public.kpm m join public.kelompok g on g.id=m.kelompok_id join pkh_private.rincian r on r.kid=m.id
   where not m.diarsipkan and g.pendamping_id=pidku and r.info->>'nik'=nik;
  select k.daftar_dilihat into daftar from pkh_private.siks_draf_kpm k where k.pid=pidku and k.nik_pengurus=nik;
  select count(*),count(*) filter(where a.nik_anggota is not null and not a.konflik),count(*) filter(where a.konflik)
   into n_anggota,n_lengkap,n_konflik from pkh_private.siks_draf_anggota a where a.pid=pidku and a.nik_pengurus=nik;
  return jsonb_build_object('ok',true,'match',case when jumlah_cocok=1 then 'matched' when jumlah_cocok=0 then 'unmatched' else 'duplicate' end,
    'groupName',case when jumlah_cocok=1 then grup else null end,'localName',case when jumlah_cocok=1 then nama_lokal else null end,
    'opened',daftar,'members',n_anggota,'completeMembers',n_lengkap,'conflicts',n_konflik);
end;
$$;
create function public.draf_siks(aksi text,data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select pkh_private.draf_siks(aksi,data); $$;
revoke all on function pkh_private.draf_siks(text,jsonb),public.draf_siks(text,jsonb) from public,anon,authenticated;
grant execute on function pkh_private.draf_siks(text,jsonb),public.draf_siks(text,jsonb) to authenticated;
