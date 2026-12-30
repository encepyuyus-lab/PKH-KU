-- Separate from KPM, commitment, and recording data.
create table public.eviden_sekolah_sumber (
 account_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 source_uid uuid not null,
 source jsonb not null,
 index_data jsonb,
 revision integer not null default 1 check (revision > 0),
 deleted boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(account_id, source_uid),
 check (jsonb_typeof(source) = 'object' and source->>'uid' = source_uid::text and octet_length(source::text) <= 4096),
 check (index_data is null or (jsonb_typeof(index_data) = 'object' and octet_length(index_data::text) <= 10000000))
);
create unique index eviden_sekolah_source_unique on public.eviden_sekolah_sumber
 (account_id, (source->>'id'), (source->>'start'), (source->>'end')) where not deleted;
alter table public.eviden_sekolah_sumber enable row level security;
revoke all on public.eviden_sekolah_sumber from public, anon, authenticated;
grant select on public.eviden_sekolah_sumber to authenticated;
grant insert(source_uid,source,index_data,revision) on public.eviden_sekolah_sumber to authenticated;
grant update(source,index_data,revision,deleted,updated_at) on public.eviden_sekolah_sumber to authenticated;
create policy school_sources_read on public.eviden_sekolah_sumber for select to authenticated
using (account_id=(select auth.uid()) and exists(select 1 from public.pendamping p where p.akun=(select auth.uid()) and p.aktif));
create policy school_sources_insert on public.eviden_sekolah_sumber for insert to authenticated
with check (account_id=(select auth.uid()) and exists(select 1 from public.pendamping p where p.akun=(select auth.uid()) and p.aktif));
create policy school_sources_update on public.eviden_sekolah_sumber for update to authenticated
using (account_id=(select auth.uid()) and exists(select 1 from public.pendamping p where p.akun=(select auth.uid()) and p.aktif))
with check (account_id=(select auth.uid()) and exists(select 1 from public.pendamping p where p.akun=(select auth.uid()) and p.aktif));
