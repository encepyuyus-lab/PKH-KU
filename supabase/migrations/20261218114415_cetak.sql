create function pkh_private.cetak_p2k2(kegiatan uuid) returns jsonb language sql stable security definer set search_path='' as $$
with acara as (
 select e.id,e.ref_lama,e.presensi,p.id pid,p.akun,p.nama
 from public.p2k2 e join public.kelompok g on g.id=e.kelompok_id join public.pendamping p on p.id=g.pendamping_id
 where e.id=kegiatan and p.aktif and p.akun=auth.uid() and e.status='Terlaksana' and not e.dihapus
)
select jsonb_build_object('nama',coalesce(s.isi->>9,a.nama),'nip',coalesce(s.isi->>10,pf.data->>'nip'),
 'desa',s.isi->>4,'kecamatan',coalesce(s.isi->>5,pf.data->>'kecamatan'),'mulai',s.isi->>7,'selesai',s.isi->>8,
 'kop',s.isi->>15,'alamat',s.isi->>16,'foto',s.isi->>11,'logo',s.isi->>17,'ttd',s.isi->>20,
 'peserta',(select jsonb_object_agg(k.id,jsonb_build_object('nik',coalesce(h.isi->>3,r.info->>'nik'),'kampung',coalesce(h.isi->>8,r.info->>'kampung'),'rt',coalesce(h.isi->>9,r.info->>'rt'),'rw',coalesce(h.isi->>10,r.info->>'rw'),'catatan',h.isi->>5,'paraf',h.isi->>6))
 from public.kpm k join public.kelompok kg on kg.id=k.kelompok_id and kg.pendamping_id=a.pid
 left join pkh_private.rincian r on r.kid=k.id left join pkh_private.sumber h on h.tab='P2K2_PRESENSI' and h.isi->>0=a.ref_lama and h.isi->>1=k.ref_lama
 where a.presensi ? k.id::text))
 from acara a left join pkh_private.sumber s on s.tab='P2K2_KEGIATAN' and s.isi->>0=a.ref_lama
 left join pkh_private.profil pf on pf.akun=a.akun
$$;
create function public.cetak_p2k2(kegiatan uuid) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.cetak_p2k2(kegiatan)$$;
revoke all on function public.cetak_p2k2(uuid),pkh_private.cetak_p2k2(uuid) from public,anon;
grant execute on function public.cetak_p2k2(uuid),pkh_private.cetak_p2k2(uuid) to authenticated;
create function pkh_private.bukti_lama(grup uuid) returns jsonb language sql stable security definer set search_path='' as $$
with akses as (select g.id from public.kelompok g join public.pendamping p on p.id=g.pendamping_id where g.id=grup and p.aktif and (g.ketua=auth.uid() or p.akun=auth.uid()))
select coalesce(jsonb_object_agg(key,files),'{}') from (
 select k.id as key,jsonb_build_array(s.isi->>10) as files from public.kpm k join akses a on a.id=k.kelompok_id join pkh_private.sumber s on s.tab='DATA_KPM' and s.isi->>0=k.ref_lama where not k.diarsipkan
 union all
 select l.id,case when l.jenis='K' then jsonb_build_array(s.isi->>7) else jsonb_build_array(s.isi->>10,s.isi->>17,s.isi->>19) end
 from pkh_private.laporan l join akses a on a.id=l.grup join pkh_private.sumber s on s.tab=split_part(l.sumber,':',1) and s.isi->>0=split_part(l.sumber,':',2) where s.tab in ('KOMITMEN','REKONSILIASI_PENCAIRAN')
) t
$$;
create function public.bukti_lama(grup uuid) returns jsonb language sql stable security invoker set search_path='' as $$select pkh_private.bukti_lama(grup)$$;
revoke all on function public.bukti_lama(uuid),pkh_private.bukti_lama(uuid) from public,anon;
grant execute on function public.bukti_lama(uuid),pkh_private.bukti_lama(uuid) to authenticated;
