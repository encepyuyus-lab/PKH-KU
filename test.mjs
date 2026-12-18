import {PGlite} from '@electric-sql/pglite'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
grant usage on schema auth to authenticated;`)
for (const file of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync('supabase/migrations/'+file,'utf8'))
const id=n=>'00000000-0000-4000-8000-00000000000'+n
for(let n of [1,2]) await db.exec(`insert into auth.users values ('${id(n)}');
insert into pendamping values ('${id(n)}','${id(n)}','P${n}',true);
insert into kelompok values ('${id(n)}','${id(n)}','G${n}');
insert into kpm(kelompok_id,nama) values ('${id(n)}','K${n}');`)
await db.exec('set role anon')
await assert.rejects(db.query('select * from kpm'),{code:'42501'})
for(let n of [1,2]){
 await db.exec(`set role authenticated; set test.uid='${id(n)}'`)
 for(let [t,p] of [['pendamping','P'],['kelompok','G'],['kpm','K']])
 assert.deepEqual((await db.query('select nama from '+t)).rows,[{nama:p+n}])
 const add=x=>db.query('insert into kelompok(pendamping_id,nama) values ($1,$2)',[id(x),'Baru'+n])
 await assert.rejects(add(3-n),{code:'42501'})
 await add(n)
 const member=x=>db.query('insert into kpm(kelompok_id,nama) values ($1,$2)',[id(x),'Contoh'])
 await assert.rejects(member(3-n),{code:'42501'})
 await member(n)
 await assert.rejects(db.query('update pendamping set aktif=true'),{code:'42501'})
}
await db.exec('reset role; update pendamping set aktif=false; set role authenticated')
for(let t of ['pendamping','kelompok','kpm']) assert.equal((await db.query('select * from '+t)).rows.length,0)
await db.close()
console.log('RLS OK')
