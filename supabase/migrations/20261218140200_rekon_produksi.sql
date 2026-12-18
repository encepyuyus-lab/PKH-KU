alter table pkh_private.laporan add column foto_bpnt text;
create function pkh_private.rekon_produksi(grup uuid, isi jsonb, bukti text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare foto2 text:=isi->>'bpnt'; foto1 text:=isi->>'foto'; hasil jsonb; rid uuid:=(isi->>'id')::uuid;
begin
 if bukti is not null then
 if rid is null or isi->>'jenis' is distinct from 'R' then raise exception 'Laporan tidak sesuai';end if;
 hasil:=pkh_private.layanan(grup,'foto',isi);
 if bukti='BPNT' then
 return coalesce((select to_jsonb(foto_bpnt) from pkh_private.laporan where id=rid and jenis='R' and laporan.grup=$1),hasil);
 end if;
 return hasil;
 end if;
 if foto2 is not null and (length(foto2)>450000 or foto2 !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$') then raise exception 'Foto BPNT tidak valid'; end if;
 if rid is null and (((isi->'data'->>'pkh')::bigint>0 and foto1 is null) or ((isi->'data'->>'bpnt')::bigint>0 and foto2 is null)) then raise exception 'Lengkapi bukti pencairan'; end if;
 hasil:=pkh_private.layanan(grup,'kirim',(isi-'bpnt')||jsonb_build_object('jenis','R','foto',coalesce(foto1,case when rid is null then foto2 end)));
 if foto2 is not null then
 update pkh_private.laporan l set foto_bpnt=foto2 where l.grup=$1 and l.jenis='R' and l.kid=(isi->>'kid')::uuid and l.bulan=isi->>'bulan' and l.bagian=isi->>'bagian' and (l.id=rid or (rid is null and l.sumber is null));
 end if;
 return hasil;
end $$;
create function public.rekon_produksi(grup uuid,isi jsonb,bukti text default null) returns jsonb language sql security invoker set search_path='' as $$select pkh_private.rekon_produksi(grup,isi,bukti)$$;
revoke all on function public.rekon_produksi(uuid,jsonb,text),pkh_private.rekon_produksi(uuid,jsonb,text) from public,anon;
grant execute on function public.rekon_produksi(uuid,jsonb,text) to authenticated;
create function pkh_private.ringkas_rekon(periode text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(rows)),'[]') from (
 select distinct on (m.id) m.id kid,g.id grup,l.data->>'pkh' pkh,l.data->>'bpnt' bpnt
 from public.pendamping p join public.kelompok g on p.id=g.pendamping_id join public.kpm m on g.id=m.kelompok_id
 join pkh_private.periode t on t.pid=p.id join pkh_private.laporan l on l.grup=g.id and l.kid=m.id
 where p.aktif and (p.akun=auth.uid() or g.ketua=auth.uid()) and not m.diarsipkan and l.jenis='R' and l.bulan=periode and l.bagian=t.tahap->>left(periode,4)
 order by m.id,l.diubah desc,l.id) rows
$$;
create function public.ringkas_rekon(periode text) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.ringkas_rekon(periode)$$;
revoke all on function public.ringkas_rekon(text),pkh_private.ringkas_rekon(text) from public,anon;
grant execute on function public.ringkas_rekon(text) to authenticated;
grant execute on function pkh_private.rekon_produksi(uuid,jsonb,text),pkh_private.ringkas_rekon(text) to authenticated;
