-- PKH-KU database maintenance: safe, idempotent performance fixes.
-- Existing audit records are retained; every old row receives a generated UUID.

DO $migration$
DECLARE
  v text;
  n integer;
BEGIN
  v := pg_get_functiondef('pkh_private.layanan(uuid,text,jsonb)'::regprocedure);
  SELECT count(*) INTO n
  FROM regexp_matches(v,'insert[[:space:]]+into[[:space:]]+pkh_private[.]jejak[[:space:]]+values','gi');
  IF n > 0 THEN
    v := regexp_replace(v,
      'insert[[:space:]]+into[[:space:]]+pkh_private[.]jejak[[:space:]]+values',
      'insert into pkh_private.jejak (waktu, akun, aksi, target, info) values','gi');
    EXECUTE v;
  END IF;
END
$migration$;

ALTER TABLE pkh_private.jejak ADD COLUMN IF NOT EXISTS id uuid;
UPDATE pkh_private.jejak SET id=gen_random_uuid() WHERE id IS NULL;
ALTER TABLE pkh_private.jejak ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE pkh_private.jejak ALTER COLUMN id SET NOT NULL;

DO $pk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='pkh_private.jejak'::regclass AND contype='p'
  ) THEN
    ALTER TABLE pkh_private.jejak ADD CONSTRAINT jejak_pkey PRIMARY KEY(id);
  END IF;
END
$pk$;

CREATE INDEX IF NOT EXISTS arsip_p2k2_kegiatan_idx
ON pkh_private.arsip_p2k2 USING btree(kegiatan);

ALTER POLICY informasi_pengguna ON public.dukungan_aplikasi
USING (
  EXISTS (SELECT 1 FROM public.pendamping
          WHERE pendamping.akun=(SELECT auth.uid()) AND pendamping.aktif)
  OR EXISTS (SELECT 1 FROM public.kelompok
             WHERE kelompok.ketua=(SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.admin_pusat
             WHERE admin_pusat.akun=(SELECT auth.uid()))
);

ANALYZE pkh_private.arsip_p2k2;
