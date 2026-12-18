create function pkh_private.komitmen_produksi(grup uuid,kid uuid,periode text,items jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>8 then raise exception 'Periksa komponen';end if;
 if jsonb_array_length(items)=0 then
 if not exists(select 1 from public.kpm m join public.kelompok g on m.kelompok_id=g.id
 join public.pendamping p on p.id=g.pendamping_id join pkh_private.periode t on t.pid=p.id
 where m.id=$2 and g.id=$1 and m.bantuan='BPNT' and not m.diarsipkan and g.ketua=auth.uid() and p.aktif and t.kalender->>$3='true')
 then raise exception 'Periksa akses dan periode';end if;
 insert into pkh_private.laporan(grup,kid,bulan,jenis,bagian,data,status)
 values($1,$2,$3,'K','Non-Komponen','{}','SUDAH KOMITMEN');
 else
 for item in select value from jsonb_array_elements(items) loop
 perform pkh_private.layanan(grup,'kirim',jsonb_build_object('bulan',periode,'jenis','K','kid',kid,'bagian',item->>'bagian','foto',item->>'foto','data',item-'foto'-'bagian'));
 end loop;
 end if;
 return true;
end $$;
create function public.komitmen_produksi(grup uuid,kid uuid,periode text,items jsonb) returns boolean language sql security invoker set search_path='' as $$ select pkh_private.komitmen_produksi(grup,kid,periode,items) $$;
revoke all on function public.komitmen_produksi(uuid,uuid,text,jsonb),pkh_private.komitmen_produksi(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.komitmen_produksi(uuid,uuid,text,jsonb),pkh_private.komitmen_produksi(uuid,uuid,text,jsonb) to authenticated;
