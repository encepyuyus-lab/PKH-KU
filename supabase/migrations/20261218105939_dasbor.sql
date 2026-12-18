create function public.dasbor_saya() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'admin',exists(select 1 from public.admin_pusat where akun=auth.uid()),
 'profil',(select jsonb_build_object('id',id,'nama',nama) from public.pendamping where akun=auth.uid() and aktif),
 'ketua',(select id from public.kelompok where ketua=auth.uid()),
 'kegiatan',(select count(*) from public.p2k2 where status='Terlaksana' and not dihapus)
 ) where auth.uid() is not null
$$;
revoke all on function public.dasbor_saya() from public,anon;
grant execute on function public.dasbor_saya() to authenticated;

create function pkh_private.arsip_grup(grup uuid, jenis text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
 'nama',coalesce(k.nama,'KPM pindah'),
 'periode',s.isi->>3,
 'uraian',case when jenis='KOMITMEN' then s.isi->>4 else 'PKH · '||coalesce(nullif(s.isi->>8,''),'—') end,
 'hasil',case when jenis='KOMITMEN' then s.isi->>5 else 'BPNT · '||coalesce(nullif(s.isi->>9,''),'—') end,
 'status',case when jenis='KOMITMEN' then s.isi->>10 else s.isi->>14 end
 ) order by s.baris desc),'[]'::jsonb)
 from public.kelompok g join public.pendamping p on p.id=g.pendamping_id
 join pkh_private.sumber s on s.isi->>2=g.ref_lama
 left join public.kpm k on k.ref_lama=s.isi->>1 and exists(select 1 from public.kelompok x where x.id=k.kelompok_id and x.pendamping_id=p.id)
 where p.akun=auth.uid() and p.aktif and g.id=grup and s.tab=jenis and s.baris>1 and jenis in ('KOMITMEN','REKONSILIASI_PENCAIRAN')
$$;
create function public.arsip_grup(grup uuid,jenis text) returns jsonb language sql stable security invoker set search_path='' as $$
 select pkh_private.arsip_grup(grup,jenis)
$$;
revoke all on function public.arsip_grup(uuid,text),pkh_private.arsip_grup(uuid,text) from public,anon;
grant execute on function public.arsip_grup(uuid,text),pkh_private.arsip_grup(uuid,text) to authenticated;
