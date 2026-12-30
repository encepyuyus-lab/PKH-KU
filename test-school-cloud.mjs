import assert from 'node:assert/strict';
import {schoolCloudRequest,sanitizeSchoolIndex} from './school-cloud-provider.js';
const d=Date.parse('2026-12-30T01:00:00Z');
const s={uid:'00000000-0000-0000-0000-000000000001',id:'folder-test-123456',label:'Kabupaten A',start:'2026-10',end:'2026-12',kind:'folder',coverage:'quarter',enabled:true};
const old={id:'pdf-test-123456',path:'A / Sekolah A.pdf',name:'Sekolah A.pdf',listedName:'Sekolah A.pdf',marker:'2026-12-25T01:00:00Z',periods:['2026-10','2026-11','2026-12'],hash:'a'.repeat(64),npsn:'20234567',size:100,state:'verified',schoolLabel:'Sekolah A'};
const entry={id:old.id,path:old.path,name:old.name,listedName:old.listedName,marker:old.marker,periods:old.periods,state:'pending'};
const index={files:[{...old,studentNik:'private',pdfBytes:'private'}],checkedAt:d,updatedAt:d,status:'complete',listed:true};
const sanitized=sanitizeSchoolIndex(index);
assert.equal(sanitized.files[0].npsn,old.npsn);assert(!('studentNik' in sanitized.files[0]));assert(!('pdfBytes' in sanitized.files[0]));
// A small mock of the PostgREST query contract, with two devices and CAS.
let table=[];
const db={from(name){assert.equal(name,'eviden_sekolah_sumber');let filters=[],mode='select',payload,columns;const op={
 select(v){columns=v;return op;},order(){return op;},limit(){return op;},
 eq(k,v){filters.push([k,v]);return op;},insert(v){mode='insert';payload=v;return op;},update(v){mode='update';payload=v;return op;},
 single(){return op.maybeSingle();},
 maybeSingle(){return Promise.resolve(run(true));},
 then(resolve,reject){return Promise.resolve(run(false)).then(resolve,reject);}
 };function run(single){
  let rows=table.filter(r=>filters.every(([k,v])=>r[k]===v));
  if(mode==='insert'){if(table.some(x=>x.source_uid===payload.source_uid))return {error:{code:'23505'}};const row={...payload,deleted:false};table.push(row);rows=[row];}
  if(mode==='update')rows.forEach(r=>Object.assign(r,payload));
  const copy=rows.map(r=>Object.fromEntries(columns.split(',').map(c=>[c,structuredClone(r[c])])));
  return {data:single?copy[0]||null:copy,error:null};
 }return op;}};
const req={op:'put',uid:s.uid,expected:0,source:s,index};
const first=await schoolCloudRequest(db,req);assert.deepEqual(first,{ok:true,revision:1});
const laptopB=await schoolCloudRequest(db,{op:'list'});assert.equal(laptopB.rows[0].source.id,s.id);
const restored=await schoolCloudRequest(db,{op:'read',uid:s.uid});assert.equal(restored.row.index_data.files[0].npsn,old.npsn);
assert.equal((await schoolCloudRequest(db,{...req,expected:1})).revision,2);
assert.equal((await schoolCloudRequest(db,{...req,expected:1})).code,'conflict');
assert.equal((await schoolCloudRequest(db,{op:'delete',uid:s.uid,expected:2})).revision,3);
assert.equal((await schoolCloudRequest(db,{...req,expected:2})).code,'conflict');
assert.equal((await schoolCloudRequest(db,{op:'list'})).rows[0].deleted,true);
console.log('PASS school metadata whitelist, cross-device restoration, revision conflict & tombstone.');
