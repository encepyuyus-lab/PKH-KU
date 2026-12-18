import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role service_role; create role anon; create role authenticated; create schema auth;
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
assert.equal((await dashboard()).profil.id, id(1));
await assert.rejects(register(), { code: "42501" });
await assert.rejects(db.query("insert into admin_pusat values(auth.uid())"), {
  code: "42501",
});
assert.equal((await assign(2)).rows.length, 0);
assert.equal((await assign(1)).rows.length, 1);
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
