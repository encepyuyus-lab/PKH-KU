import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {rosterWorkbook,summarizeRoster} from './siks-export.js';
import {evidencePolicy,evidencePreview,evidenceSelection} from './asisten-active.js';
const fixture={generatedAt:'2026-12-28T00:00:00Z',groups:[{id:'g',name:'Kelompok Uji'}],families:[
 {nik:'0000000000000001',name:'Nama Uji & <A>',match:'matched',nameMatch:true,opened:true,memberCount:1,completeMembers:1,conflicts:0,groupId:'g',groupName:'Kelompok Uji',members:[{nik:'0000000000000002',name:'=NOTFORMULA()',component:'SEKOLAH',status:'LENGKAP'}]},
 {nik:'0000000000000003',name:'Keluarga Uji 2',match:'unmatched',opened:true,memberCount:1,completeMembers:1,conflicts:0,assignedGroupId:'g',assignedGroupName:'Kelompok Uji',members:[{nik:'0000000000000004',name:'Anggota 2',component:'LANSIA',status:'LENGKAP'}]},
 {nik:'0000000000000005',name:'Nama Berbeda',localName:'Nama Lama',match:'matched',nameMatch:false,nameVerified:true,opened:true,memberCount:1,completeMembers:1,conflicts:0,groupId:'g',members:[{nik:'0000000000000006',name:'Anggota 3',component:'LANSIA',status:'LENGKAP'}]}
]};
const summary=summarizeRoster(fixture);
assert.deepEqual(summary,{families:3,matched:2,unmatched:1,nameDifferences:1,members:3,completeMembers:3,conflicts:0,assigned:1,review:2});
const bytes=rosterWorkbook(fixture),v=new DataView(bytes.buffer),decode=new TextDecoder(),files=new Map();
let i=0;
while(v.getUint32(i,true)===0x04034b50){
 const n=v.getUint16(i+26,true),size=v.getUint32(i+18,true),name=decode.decode(bytes.slice(i+30,i+30+n));
 files.set(name,decode.decode(bytes.slice(i+30+n,i+30+n+size)));i+=30+n+size;
}
assert.equal(v.getUint32(i,true),0x02014b50);
assert.equal(files.size,11);
assert.match(files.get('xl/workbook.xml'),/Perlu Pemeriksaan/);
assert.match(files.get('xl/workbook.xml'),/Pemeriksaan Identitas/);
assert.match(files.get('xl/worksheets/sheet6.xml'),/Nama Lama/);
assert.match(files.get('xl/worksheets/sheet3.xml'),/t="inlineStr"><is><t xml:space="preserve">0000000000000002/);
assert.match(files.get('xl/worksheets/sheet3.xml'),/=NOTFORMULA\(\)/);
assert(!files.get('xl/worksheets/sheet3.xml').includes('<f>'));
assert.match(files.get('xl/worksheets/sheet2.xml'),/Nama Uji &amp; &lt;A&gt;/);
assert.match(files.get('xl/worksheets/sheet2.xml'),/NAMA BERBEDA - PERLU KOREKSI/);
if(process.env.TEST_XLSX_PATH)writeFileSync(process.env.TEST_XLSX_PATH,bytes);
const src=readFileSync(new URL('./produksi.js',import.meta.url),'utf8');
const calls=[],db={rpc:async(name,params)=>{calls.push({name,params});return {data:params.aksi==='snapshot'?fixture:params.aksi==='ketua'?[]:{ok:true}};}};
const session={owner:true,members:[],groups:[{groupId:'g',active:true}],profile:{role:'PENDAMPING'}};
const make=preview=>new Function('db','window','mockContext','evidencePolicy','evidenceSelection','evidencePreview',src.slice(src.indexOf('export async function read')).replaceAll('export ','').replace('import.meta.env.VITE_PREVIEW_READONLY === "1"',String(preview))+'\nctx=mockContext;return (fn,...a)=>action(fn,"session",...a)')(db,{},session,evidencePolicy,evidenceSelection,evidencePreview);
const call=make(false);
assert.deepEqual(await call('getSiksReconciliation',{}),fixture);
const d={nik:fixture.families[1].nik,groupId:'g',confirmed:true};
await assert.rejects(call('assignSiksDistribution',{...d,groupId:'other'}));
await assert.rejects(call('assignSiksDistribution',{...d,confirmed:false}));
await call('assignSiksDistribution',d);
assert.equal(calls.at(-1).params.aksi,'assign');
await call('confirmSiksName',{nik:fixture.families[2].nik,confirmed:true});
assert.equal(calls.at(-1).params.aksi,'confirm_name');
const correction={nik:d.nik,kpmId:'old-kpm',localName:'Old',localNik:'0000000000000007',sourceName:'New',confirmed:true};
await call('correctSiksIdentity',correction);
assert.equal(calls.at(-1).params.aksi,'correct_identity');
await call('confirmSiksDistinct',{nik:d.nik,confirmed:true,candidates:[],reason:'Different family'});
assert.equal(calls.at(-1).params.aksi,'confirm_distinct');
await assert.rejects(make(true)('correctSiksIdentity',correction));
await assert.rejects(call('correctSiksIdentity',{...correction,confirmed:false}));
await assert.rejects(call('getSiksAssigned',{}));
await assert.rejects(make(true)('assignSiksDistribution',d));
session.owner=false;
await assert.rejects(call('getSiksReconciliation',{}));await assert.rejects(call('assignSiksDistribution',d));await assert.rejects(call('confirmSiksName',{nik:d.nik,confirmed:true}));
assert.deepEqual(await call('getSiksAssigned',{}),[]);
await assert.rejects(call('correctSiksIdentity',correction));
await assert.rejects(call('confirmSiksDistinct',{nik:d.nik,confirmed:true}));
const index=readFileSync(new URL('./index.html',import.meta.url),'utf8');
assert.match(index,/Distribusi KPM dari SIKS-NG/);assert.match(index,/Penugasan KPM dari Pendamping/);assert.match(index,/assignedNik:assignedKpmNik/);
assert.match(src,/aksi:"register"/);
assert.match(index,/Perbaiki KPM ini/);
assert.match(index,/localStorage.setItem\('kpmToken',token\)/);
assert.match(index,/localStorage.getItem\('kpmToken'\)/);
assert.match(index,/Sesi tetap tersimpan/);
const authSetup=src.slice(src.indexOf('const authKey ='),src.indexOf('export async function read')).replace('import.meta.env.VITE_SUPABASE_URL','"https://example.supabase.co"').replace('import.meta.env.VITE_SUPABASE_URL','"https://example.supabase.co"').replace('import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY','"test"');
const storage=entries=>{const m=new Map(entries);return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const key='sb-example-auth-token',local=storage([]),old=storage([[key,'old-auth'],['username','tester'],['kpmToken','session']]);
const setup=new Function('localStorage','sessionStorage','createClient',authSetup);
setup(local,old,(_,__,opts)=>{assert.equal(opts.auth.storage,local);assert.equal(opts.auth.persistSession,true);assert.equal(opts.auth.autoRefreshToken,true);return {}});
assert.equal(local.getItem(key),'old-auth');assert.equal(local.getItem('kpmToken'),'session');assert.equal(old.getItem(key),null);
local.removeItem(key);local.removeItem('kpmToken');old.setItem(key,'stale');old.setItem('kpmToken','session');
setup(local,old,()=>({}));assert.equal(local.getItem(key),null);assert.equal(local.getItem('kpmToken'),null);

console.log('OK · Snapshot unik, ekspor XLSX (NIK teks, formula aman), penugasan, konfirmasi nama, peran dan mode uji.');

