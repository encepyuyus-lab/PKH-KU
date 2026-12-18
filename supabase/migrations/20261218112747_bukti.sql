alter table public.p2k2 add column bukti jsonb not null default '{}'::jsonb check(jsonb_typeof(bukti)='object' and octet_length(bukti::text)<=2400000);
grant insert(bukti),update(bukti) on public.p2k2 to authenticated;
