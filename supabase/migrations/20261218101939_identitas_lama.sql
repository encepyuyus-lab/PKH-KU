create table pkh_private.identitas (
 pengguna text primary key,
 garam text not null,
 alias_email text unique not null default (gen_random_uuid()::text||'@login.pkhku.invalid'),
 rahasia text not null default gen_random_uuid()::text,
 jendela timestamptz not null default now(),
 jumlah integer not null default 0
);
create table pkh_private.sumber (
 tab text not null, baris integer not null, isi jsonb not null,
 primary key(tab,baris)
);
revoke all on pkh_private.identitas,pkh_private.sumber from public,anon,authenticated;
alter table pkh_private.identitas enable row level security;
alter table pkh_private.sumber enable row level security;
create function public.identitas_lama(nama_login text) returns table(garam text,alias_email text,rahasia text)
language sql security definer set search_path='' as $$
 update pkh_private.identitas i set
 jumlah=case when i.jendela<now()-interval '5 minutes' then 1 else i.jumlah+1 end,
 jendela=case when i.jendela<now()-interval '5 minutes' then now() else i.jendela end
 where i.pengguna=lower(trim(nama_login)) and (i.jumlah<12 or i.jendela<now()-interval '5 minutes')
 returning i.garam,i.alias_email,i.rahasia
$$;
revoke all on function public.identitas_lama(text) from public,anon,authenticated;
grant execute on function public.identitas_lama(text) to service_role;
