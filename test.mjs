import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role service_role; create role anon; create role authenticated; create schema auth;
create schema storage;create table storage.buckets(id text,name text,public boolean,allowed_mime_types text[],file_size_limit int);create table storage.objects(bucket_id text,name text);
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
grant usage on schema auth to authenticated;`);
for (const file of readdirSync("supabase/migrations").sort())
  await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
const id = (n) => "00000000-0000-4000-8000-00000000000" + n;
for (let n of [1, 2])
  await db.exec(`insert into auth.users values ('${id(n)}');
insert into pendamping values ('${id(n)}','${id(n)}','P${n}',true);
insert into kelompok values ('${id(n)}','${id(n)}','G${n}');
insert into kpm(kelompok_id,nama) values ('${id(n)}','K${n}');`);
await db.exec(`begin;set role authenticated; set test.uid='${id(1)}';select drive_ui('pasang',repeat('a',72));
reset role;alter table auth.users add column raw_app_meta_data jsonb;update auth.users set raw_app_meta_data=jsonb_build_object('drive',true,'pemilik',id);set role anon;`);
const sync=async(opts,key='b')=>(await db.query("select drive_sinkron(repeat($1,72),$2) as v",[key,JSON.stringify({root:'contoh-folder',...opts})])).rows[0].v;
await db.exec("savepoint denied");
await assert.rejects(sync({pasang:'a'.repeat(72)}),{code:'42501'});
await db.exec("rollback to denied;set role authenticated");
// A normal authenticated account must not impersonate a Drive connector by supplying forged client metadata.
await db.exec(`reset role;update auth.users set raw_app_meta_data=jsonb_build_object('drive',false,'pemilik',id) where id='${id(2)}';set role authenticated;savepoint spoofed;set test.uid='${id(2)}'`);
await assert.rejects(sync({pasang:'a'.repeat(72)}),/Perangkat tidak terdaftar/);
await db.exec("rollback to spoofed");
await sync({pasang:'a'.repeat(72)});
await db.exec(`reset role;insert into pkh_private.rincian(kid,info,foto) select id,'{}','data:image/jpeg;base64,/9j/AA==' from public.kpm;set role authenticated;`);
const job=await sync({});
assert.equal(job.isi,'data:image/jpeg;base64,/9j/AA==');
assert.equal((await sync({})).id,job.id);
const ack={id:job.id,file:'contoh-foto',sha:'salah'};
for(const [ops,key] of [[ack,'b'],[{},'c'],[{pasang:'a'.repeat(72)},'d']]){
 await db.exec("savepoint s");
 await assert.rejects(sync(ops,key));
 await db.exec("rollback to s");
}
await sync({...ack,sha:(await import('node:crypto')).createHash('sha256').update(Buffer.from('/9j/AA==','base64')).digest('hex')});
assert.deepEqual(await sync({}),{});
await db.exec("set role authenticated;select drive_ui('putus')");
await assert.rejects(sync({}));
await db.exec('rollback');
console.log('Drive OK');
await db.exec("set role anon");
await assert.rejects(db.query("select * from kpm"), { code: "42501" });
for (let n of [1, 2]) {
  await db.exec(`set role authenticated; set test.uid='${id(n)}'`);
  for (let [t, p] of [
    ["pendamping", "P"],
    ["kelompok", "G"],
    ["kpm", "K"],
  ])
    assert.deepEqual((await db.query("select nama from " + t)).rows, [
      { nama: p + n },
    ]);
  const add = (x) =>
    db.query("insert into kelompok(pendamping_id,nama) values ($1,$2)", [
      id(x),
      "Baru" + n,
    ]);
  await assert.rejects(add(3 - n), { code: "42501" });
  await add(n);
  const member = (x) =>
    db.query("insert into kpm(kelompok_id,nama) values ($1,$2)", [
      id(x),
      "Contoh",
    ]);
  await assert.rejects(member(3 - n), { code: "42501" });
  await member(n);
  assert.equal(
    (await db.query("update pendamping set aktif=true returning id")).rows
      .length,
    0,
  );
}
// roles
await db.exec(`reset role; insert into auth.users values ('${id(3)}'),('${id(4)}'),('${id(5)}');
insert into admin_pusat values ('${id(3)}');`);
await db.exec("begin;set local role service_role");
const provision = (n) =>
  db.query("select public.buat_pendamping_produksi($1,$2,$3)", [
    id(n),
    id(5),
    {
      nama: "Uji",
      wilayah: "A",
      username: "uji.test",
      garam: "uji",
      alias: "uji@example.invalid",
      rahasia: "uji",
    },
  ]);
await provision(3);
await db.exec("rollback;begin;set local role service_role");
await assert.rejects(provision(1), /Akses ditolak/);
await db.exec("rollback");
const login = (n) => db.exec(`set role authenticated; set test.uid='${id(n)}'`);
const count = async (t) => (await db.query("select * from " + t)).rows.length;
const assign = (n) =>
  db.query("update kelompok set ketua=$1 where id=$2 returning id", [
    id(4),
    id(n),
  ]);
const register = () =>
  db.query("insert into pendamping(akun,nama) values ($1,'Uji')", [id(5)]);
const dashboard = async () =>
  (await db.query("select public.dasbor_saya() as result")).rows[0].result;
await login(1);
const identity = async (v = null) =>
  (await db.query("select public.identitas_kegiatan($1) d", [v])).rows[0].d;
await assert.rejects(identity({ nama: "Tes" }));
await identity({
  nama: "Tes",
  nip: "123",
  kecamatan: "Uji",
  ttd: "data:image/png;base64,AA==",
});
assert.equal((await identity()).nip, "123");
await login(2);
assert.ok(!(await identity()).ttd);
await login(4);
await assert.rejects(identity());
await login(1);
assert.equal((await dashboard()).profil.id, id(1));
assert.equal(
  (await db.query("select public.beranda('2026-12') b")).rows[0].b.grup.length,
  2,
);
await assert.rejects(
  db.query(
    "insert into p2k2(kelompok_id,tanggal,materi,tempat,status,gabungan) values ($1,current_date,'Gabungan','Balai','Terjadwal',array[$1,$2]::uuid[])",
    [id(1), id(2)],
  ),
);
await assert.rejects(register(), { code: "42501" });
await assert.rejects(db.query("insert into admin_pusat values(auth.uid())"), {
  code: "42501",
});
assert.equal((await assign(2)).rows.length, 0);
assert.equal((await assign(1)).rows.length, 1);
const kid = (await db.query("select id from kpm limit 1")).rows[0].id;
await db.exec(
  "begin;reset role;insert into pkh_private.rincian(kid,info,foto) select id,'{}','data:image/jpeg;base64,/9j/AA==' from public.kpm",
);
const photos = async () =>
  (await db.query("select public.foto_profil_kpm($1) p", [[kid]])).rows[0].p;
for (const i of [1, 4, 2, 3]) {
  await login(i);
  assert.equal(Object.keys(await photos()).length, [1, 4].includes(i) ? 1 : 0);
}
await db.exec("rollback");
await login(1);
assert(
  (await db.query("select public.kpm_tanpa_foto() p")).rows[0].p.includes(kid),
);
const action = async (aksi, extra = {}, group = 1) =>
  (
    await db.query("select public.layanan($1,$2,$3) v", [
      id(group),
      aksi,
      JSON.stringify({ bulan: "2026-12", jenis: "K", ...extra }),
    ])
  ).rows[0].v;
const access = (n, flag) =>
  db.query("select public.atur_kelompok_produksi($1,$2)", [
    id(n),
    { aktif: flag },
  ]);
await assert.rejects(access(2, false));
await access(1, false);
await login(4);
assert.equal(await count("kelompok"), 0);
await login(1);
await access(1, true);
await action("periode", { buka: true });
await action("periode", { buka: true, bulan: "2027-01" });
assert.equal((await action("kalender"))["2026-12"], true);
await action("periode", { buka: false, bulan: "2027-01" });
assert.equal((await action("kalender"))["2027-01"], false);
await action("periode", { jenis: "R", tahap: "4" });
await login(4);
await assert.rejects(action("daftar", {}, 2));
await assert.rejects(action("periode", { buka: true }));
const foto = "data:image/jpeg;base64,/9j/AA==";
const componentNames = {
  "Lansia Suami": "Budi",
  "Lansia Istri": "Sari",
  "Balita ke-1": "Ayu",
  "Balita ke-2": "Rani",
};
await action("kpm", {
  kid,
  foto,
  data: {
    nama: "K1",
    nik: "3205274100000001",
    bantuan: "PKH",
    desa: "Uji",
    kampung: "Uji",
    rt: "001",
    rw: "001",
    kohor: "2026",
    detail: JSON.stringify({ Lansia: 2, Balita: 2 }),
    nama_komponen: componentNames,
    komponen: "Lansia, Balita",
  },
});
const savedMember = await action("anggota");
assert.equal(
  savedMember[kid].komponen,
  "Lansia Suami, Lansia Istri, Balita ke-1, Balita ke-2",
);
assert.equal(savedMember[kid].komponen_dasar, "Lansia, Balita");
assert.deepEqual(savedMember[kid].nama_komponen, componentNames);
const input = {
  kid,
  foto,
  bagian: "Non-Komponen",
  data: { hasil: "Memenuhi" },
};
await action("kirim", input);
await assert.rejects(action("kirim", input));
await db.query("select public.komitmen_produksi($1,$2,$3,$4::jsonb)", [
  id(1),
  kid,
  "2026-12",
  JSON.stringify([
    { bagian: "Lansia Suami", nama_anggota: "Budi", hasil: "Memenuhi", catatan: "Uji suami", foto },
    { bagian: "Lansia Istri", nama_anggota: "Sari", hasil: "Memenuhi", catatan: "Uji istri", foto },
    { bagian: "Balita ke-1", nama_anggota: "Ayu", hasil: "Memenuhi", catatan: "Uji balita 1", foto },
    { bagian: "Balita ke-2", nama_anggota: "Rani", hasil: "Memenuhi", catatan: "Uji balita 2", foto },
  ]),
]);
const pairedReports = (await action("daftar")).rows.filter((r) =>
  ["Lansia Suami", "Lansia Istri", "Balita ke-1", "Balita ke-2"].includes(r.bagian),
);
assert.equal(pairedReports.length, 4);
assert.deepEqual(
  pairedReports.map((r) => r.data.nama_anggota).sort(),
  ["Ayu", "Budi", "Rani", "Sari"],
);
const pairedDirectory = (
  await db.query("select public.direktori('2026-12','2026-12') d")
).rows[0].d;
assert.equal(pairedDirectory[kid].komit, true);

// Simulasikan baris KPM lama sebelum migrasi: kategori masih berbentuk gabungan.
// Jalankan kembali migrasi agar proses backfill diuji tanpa menyentuh database produksi.
await db.exec("reset role");
await db.query(
  "update pkh_private.rincian set info=info||jsonb_build_object('komponen',$2::text) where kid=$1",
  [kid, "Lansia, Balita"],
);
await db.exec(readFileSync("supabase/migrations/20261227124849_komponen_individu.sql", "utf8"));
await login(4);
const backfilledMember = (await action("anggota"))[kid];
assert.equal(
  backfilledMember.komponen,
  "Lansia Suami, Lansia Istri, Balita ke-1, Balita ke-2",
);
assert.equal(backfilledMember.komponen_dasar, "Lansia, Balita");
assert.deepEqual(backfilledMember.nama_komponen, componentNames);
const retainedReports = (await action("daftar")).rows.filter((r) =>
  ["Lansia Suami", "Lansia Istri", "Balita ke-1", "Balita ke-2"].includes(r.bagian),
);
assert.equal(retainedReports.length, 4);
assert.deepEqual(
  retainedReports.map((r) => r.data.nama_anggota).sort(),
  ["Ayu", "Budi", "Rani", "Sari"],
);

await action("kirim", {
  kid,
  foto,
  jenis: "R",
  bagian: "4",
  data: { pkh: 50000, bpnt: 0 },
});
const proof = (ids) =>
  db.query("select public.bukti_laporan($1) b", [ids]).then((r) => r.rows[0].b);
const metadata = (tipo) =>
  db
    .query("select public.info_bukti($1,'2026-12',$2) b", [id(1), tipo])
    .then((r) => r.rows[0].b);
const kr = Object.keys(await metadata("K"))[0],
  rr = Object.keys(await metadata("R"))[0];
assert.equal((await metadata("K"))[kr].k, true);
for (const u of [1, 2, 3, 4]) {
  await login(u);
  const media = await proof([kr, rr]);
  if ([1, 4].includes(u)) {
    assert.equal(media[kr].komitmen, foto);
    assert.equal(media[rr].pkh, foto);
    assert.equal(media[rr].bpnt, undefined);
  } else assert.deepEqual(media, {});
}
assert.deepEqual(await proof(Array(13).fill(kr)), {});
// Bukti gabungan hanya dipakai ketika sumber lama memang menunjuknya.
await db.exec("begin;reset role");
await db.query("update kelompok set ref_lama='grup-uji' where id=$1", [id(1)]);
await db.query("update kpm set ref_lama='kpm-uji' where id=$1", [kid]);
await db.query(
  "update pkh_private.laporan set foto=null,sumber='REKONSILIASI_PENCAIRAN:uji',data=$2 where id=$1",
  [rr, { pkh: "1,2", bpnt: 200 }],
);
const source = ["uji", "kpm-uji", "grup-uji"];
source[10] = "bersama";
await db.query(
  "insert into pkh_private.sumber values ('REKONSILIASI_PENCAIRAN',2,$1)",
  [JSON.stringify(source)],
);
for (const [key, value] of [
  ["bersama", "AA=="],
  ["pkh", "Ag=="],
  ["bpnt", "AQ=="],
]) {
  await db.query(
    "insert into pkh_private.media_migrasi select encode(sha256(convert_to($1,'UTF8')),'hex'),encode(sha256(decode($2,'base64')),'hex'),decode($2,'base64')",
    [key, value],
  );
}
await db.query("insert into pkh_private.profil values($1,'{}',$2)", [
  id(4),
  foto,
]);
await login(1);
assert.equal(
  (await db.query("select public.foto_ketua_saya() p")).rows[0].p[id(1)],
  foto,
);
assert.equal((await proof([rr]))[rr].bersama, true);
await db.exec("reset role");
source[17] = "pkh";
source[19] = "bpnt";
await db.query(
  "update pkh_private.sumber set isi=$1 where tab='REKONSILIASI_PENCAIRAN' and baris=2",
  [JSON.stringify(source)],
);
await login(4);
const separate = (await proof([rr]))[rr];
assert.equal(separate.pkh, "data:image/jpeg;base64,Ag==");
assert.equal(separate.bpnt, "data:image/jpeg;base64,AQ==");
assert.equal(separate.bersama, false);
await login(2);
assert.deepEqual(
  (await db.query("select public.foto_ketua_saya() p")).rows[0].p,
  {},
);
assert.deepEqual(await proof([rr]), {});
await db.exec("rollback");
const totals = async () =>
  (await db.query("select public.ringkas_rekon('2026-12') t")).rows[0].t;
assert.equal((await totals()).length, 1);
await login(2);
assert.equal((await totals()).length, 0);
await assert.rejects(
  db.query("select public.buat_kelompok_produksi($1,$2,'{}')", [id(1), id(4)]),
  { code: "42501" },
);
await login(4);
let report = (await action("daftar")).rows.find((r) => r.bagian === "Non-Komponen");
assert.equal(await action("foto", { id: report.id }), foto);
const review = { id: report.id, versi: 1, status: "Koreksi", pesan: "Cek" };
await assert.rejects(action("tinjau", review));
await login(1);
await action("tinjau", review);
await login(4);
await action("kirim", { ...input, id: report.id, versi: 2 });
await login(1);
await action("tinjau", { ...review, versi: 3, status: "Disetujui" });
await login(4);
await assert.rejects(action("kirim", { ...input, id: report.id, versi: 4 }));
await login(1);
const record = (group) =>
  db.query(
    "insert into p2k2(kelompok_id,tanggal,materi,tempat,status,presensi) select $1,current_date,'Materi','Balai','Terlaksana',jsonb_object_agg(id,'Hadir') from kpm",
    [id(group)],
  );
await record(1);
assert.equal(await count("p2k2"), 1);
await assert.rejects(db.query("update p2k2 set presensi='{}'"));
await assert.rejects(
  db.query("update p2k2 set status='Dibatalkan',presensi='{}'"),
);
await db.query("update p2k2 set tempat='Desa'");
assert.equal((await db.query("select versi from p2k2")).rows[0].versi, 2);
assert.equal(
  (await db.query("update kpm set desa='Uji' returning id")).rows.length,
  2,
);
await db.query("update p2k2 set dihapus=true where versi=2");
assert.equal(await count("p2k2 where not dihapus"), 0);
await record(1);
await assert.rejects(db.query("update p2k2 set dihapus=false where dihapus"), {
  code: "23505",
});
await db.query("update p2k2 set materi='Baru' where not dihapus");
await db.query("update p2k2 set dihapus=false where versi=3");
assert.equal(await count("p2k2 where not dihapus"), 2);
await db.query(
  "insert into p2k2(kelompok_id,tanggal,materi,tempat,status,gabungan,presensi) select $1,current_date,'Gabungan','Balai','Terlaksana',array(select id from kelompok),jsonb_object_agg(id,'Hadir') from kpm",
  [id(1)],
);
assert.equal(
  (
    await db.query(
      "select jsonb_array_length(peserta_lama) n from p2k2 where materi='Gabungan'",
    )
  ).rows[0].n,
  2,
);
const arsip = (
  await db.query("select id,versi from p2k2 where materi='Gabungan'")
).rows[0];
const koreksi = (aksi, rev) =>
  db.query("select public.koreksi_p2k2($1,$2,$3,$4)", [
    arsip.id,
    rev,
    aksi,
    { alasan: "Uji" },
  ]);
const cekArsip = async () =>
  (await db.query("select public.dokumen_p2k2($1) as dokumen", [arsip.id]))
    .rows[0].dokumen;
await db.exec(`reset role;
insert into pkh_private.arsip_p2k2 values ('contoh','${arsip.id}');
insert into pkh_private.berkas_p2k2 values ('contoh','image/png',decode('AA==','base64'),encode(sha256(decode('AA==','base64')),'hex'));`);
await login(1);
assert.equal((await cekArsip()).contoh.base64, "AA==");
for (const other of [2, 3, 4]) {
  await login(other);
  assert.deepEqual(await cekArsip(), {});
}
await login(2);
await assert.rejects(koreksi("hapus", arsip.versi), /tidak tersedia/);
await login(1);
await koreksi("hapus", arsip.versi);
assert.deepEqual(await cekArsip(), {});
await assert.rejects(koreksi("pulihkan", arsip.versi), /Data berubah/);
await koreksi("pulihkan", arsip.versi + 1);
await action("kpm", {
  foto,
  data: {
    nama: "Tes",
    nik: "0000000000000000",
    komponen: "SD",
    desa: "Uji",
    bantuan: "PKH",
  },
});
const extra = (await db.query("select id from kpm where nama='Tes'")).rows[0]
  .id;
await db.exec("begin");
await db.query("reset role");
await db.query(
  "update pkh_private.rincian set info=info||jsonb_build_object('komponen','SD, SMP, Non-Komponen') where kid=$1",
  [extra],
);
await login(4);
const checkComplete = async () =>
  (
    await db.query(
      "select public.direktori('2026-12','2026-12')->$1::text->>'komit' done,public.beranda('2026-12')->'grup'->0->>'komit' n",
      [extra],
    )
  ).rows[0];
const before = await checkComplete();
await action("kirim", { ...input, kid: extra, bagian: "SD" });
assert.deepEqual(await checkComplete(), { done: "false", n: before.n });
await action("kirim", { ...input, kid: extra, bagian: "SMP" });
assert.deepEqual(await checkComplete(), {
  done: "true",
  n: String(Number(before.n) + 1),
});
await db.exec("rollback");
await action("hapus_kpm", { kid: extra });
await action("pulihkan", { kid: extra });
const dest = (await db.query("select id from kelompok where id<>$1", [id(1)]))
  .rows[0].id;
await action("mutasi", { kid: extra, tujuan: dest, alasan: "Pindah" });
await assert.rejects(action("foto_kpm", { kid: extra }));
await login(2);
assert.equal(
  (await db.query("update p2k2 set dihapus=true returning id")).rows.length,
  0,
);
assert.equal(await count("p2k2"), 0);
await assert.rejects(
  db.query(
    "insert into p2k2(kelompok_id,tanggal,materi,tempat,status) values ($1,current_date,'X','Y','Terjadwal')",
    [id(1)],
  ),
  { code: "42501" },
);
await login(4);
assert.equal(await count("p2k2"), 0);
assert.equal(
  (await db.query("update kpm set nama='X' returning id")).rows.length,
  0,
);
await login(4);
assert.equal((await dashboard()).profil, null);
assert.equal((await dashboard()).ketua, id(1));
assert.equal(await count("kelompok"), 1);
assert.equal(await count("kpm"), 2);
assert.equal(await count("pendamping"), 0);
await assert.rejects(
  db.query("insert into kpm(kelompok_id,nama) values ($1,'Uji')", [id(1)]),
  { code: "42501" },
);
await login(3);
await register();
assert.equal(await count("pendamping"), 3);
assert.equal(await count("kpm"), 0);
await db.query("update pendamping set aktif=false where id=$1", [id(1)]);
await login(4);
assert.equal(await count("kpm"), 0);
assert.equal(await count("kelompok"), 0);
await db.exec(
  "reset role; update pendamping set aktif=false; set role authenticated",
);
for (let t of ["pendamping", "kelompok", "kpm"])
  assert.equal((await db.query("select * from " + t)).rows.length, 0);
await db.close();
console.log("RLS OK");
