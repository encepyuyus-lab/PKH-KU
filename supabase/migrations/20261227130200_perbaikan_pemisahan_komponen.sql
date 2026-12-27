-- Perbaiki pemisahan kategori komponen yang belum terpecah pada migrasi awal.
-- Backfill hanya metadata komponen; foto, NIK, catatan, dan laporan tidak disentuh.
-- Pisahkan slot eviden untuk dua anggota pada komponen Lansia dan Balita.
-- Kategori induk tetap disimpan di komponen_dasar agar informasi asal tidak hilang.

create or replace function pkh_private.slot_komponen_individu(info_input jsonb)
returns text
language plpgsql
immutable
set search_path=''
as $$
declare
 detail jsonb := '{}'::jsonb;
 bagian text;
 hasil text[] := array[]::text[];
begin
 begin
  detail := coalesce(nullif(info_input->>'detail','')::jsonb,'{}'::jsonb);
 exception when others then
  detail := '{}'::jsonb;
 end;

 foreach bagian in array regexp_split_to_array(coalesce(info_input->>'komponen',''), '[[:space:]]*,[[:space:]]*') loop
  if bagian='Lansia' and detail->>'Lansia'='2' then
   hasil:=array_append(hasil,'Lansia Suami');
   hasil:=array_append(hasil,'Lansia Istri');
  elsif bagian='Balita' and detail->>'Balita'='2' then
   hasil:=array_append(hasil,'Balita ke-1');
   hasil:=array_append(hasil,'Balita ke-2');
  elsif btrim(bagian)<>'' then
   hasil:=array_append(hasil,btrim(bagian));
  end if;
 end loop;

 return array_to_string(hasil,', ');
end
$$;

create or replace function pkh_private.normalisasi_slot_komponen()
returns trigger
language plpgsql
set search_path=''
as $$
declare
 dasar text;
begin
 if tg_op='UPDATE'
    and new.info->>'komponen' is not distinct from old.info->>'komponen' then
  dasar:=coalesce(
   nullif(btrim(new.info->>'komponen_dasar'),''),
   nullif(btrim(new.info->>'komponen'),'')
  );
 else
  dasar:=coalesce(
   nullif(btrim(new.info->>'komponen'),''),
   nullif(btrim(new.info->>'komponen_dasar'),'')
  );
 end if;
 if dasar is null then return new; end if;

 -- Simpan kategori induk untuk menjaga data asal dan memudahkan edit KPM.
 new.info:=jsonb_set(new.info,'{komponen_dasar}',to_jsonb(dasar),true);
 new.info:=jsonb_set(new.info,'{komponen}',to_jsonb(dasar),true);
 new.info:=jsonb_set(
  new.info,
  '{komponen}',
  to_jsonb(pkh_private.slot_komponen_individu(new.info)),
  true
 );
 return new;
end
$$;

revoke all on function pkh_private.slot_komponen_individu(jsonb) from public,anon,authenticated;
revoke all on function pkh_private.normalisasi_slot_komponen() from public,anon,authenticated;

drop trigger if exists normalisasi_slot_komponen on pkh_private.rincian;
create trigger normalisasi_slot_komponen
before insert or update of info on pkh_private.rincian
for each row execute function pkh_private.normalisasi_slot_komponen();

-- Backfill aman: hanya kolom metadata komponen yang dinormalisasi.
-- Foto, NIK, catatan, laporan, dan identitas KPM tidak diubah.
update pkh_private.rincian
set info=info
where coalesce(info->>'komponen','')<>'';
