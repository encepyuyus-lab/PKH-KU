import assert from 'node:assert/strict';
import {createFormLookup,mountFormProvider} from './asisten-form.js';
import {evidencePolicy,evidencePreview} from './asisten-active.js';
const nik='1111222233334444',person='Anggota Uji',period='2026-11';
let directory=[{nik,kpmId:'unit-1',name:'Pengurus Uji',groupName:'Uji'}];
const photo='data:image/png;base64,YWJj';
const row={kpmId:'unit-1',period,component:'Lansia Suami',personName:person,result:'Memenuhi',status:'Menunggu',notes:'Catatan asli.',src:photo};
let rows=[row],time=10,seq=0,delay=null,rosterSnapshot=null;
const call=async(name,...args)=>{if(name==='getKpmDirectory')return directory;if(name==='getSiksReconciliation')return rosterSnapshot;if(name==='evidenceMonth'){assert.equal(args[0],'unit-1');assert.equal(args[1],period);return delay?await delay:rows;}throw Error('Unexpected call');};
const provider=createFormLookup(call,{uuid:()=>String(++seq),clock:()=>time});
assert.equal((await provider.lookup('1111')).ok,false);
let select=await provider.lookup(nik);assert.equal(select.ok,true);assert.equal(select.name,'Pengurus Uji');
let request={selectionId:select.selectionId,period,personName:person,componentType:'LANSIA'};
let r=await provider.prepare(request);
assert.equal(r.match,'exact');assert.equal(r.note,'Catatan asli.');assert.equal(r.photo,photo);
assert.equal((await provider.prepare({...request,personName:'Orang lain'})).ok,false);
assert.equal((await provider.prepare({...request,componentType:'AUD'})).ok,false);
assert.equal((await provider.prepare({...request,period:'2026-99'})).ok,false);
rows=[{...row,period:'2026-12'}];assert.equal((await provider.prepare(request)).code,'scope');
rows=[{...row,personName:''}];assert.equal((await provider.prepare(request)).match,'confirm');
rows=[{...row,personName:''},{...row,personName:'Orang lain'}];assert.equal((await provider.prepare(request)).ok,false);
rows=[row,row];assert.equal((await provider.prepare(request)).ok,false);
rows=[{...row,result:'Tidak Memenuhi'}];assert.equal((await provider.prepare(request)).ok,false);
rows=[{...row,status:'Koreksi'}];assert.equal((await provider.prepare(request)).ok,false);
rows=[{...row,notes:'',src:'https://example.invalid'}];assert.equal((await provider.prepare(request)).ok,false);
rows=[{...row,notes:'a'.repeat(251)}];r=await provider.prepare(request);assert.equal(r.note,'');assert.equal(r.noteTooLong,true);
// Real legacy case: multiple unnamed reports with distinct archived photos.
const photo2='data:image/jpeg;base64,ZGVm';
const choiceRequest={...request,allowChoices:true};
rows=[{...row,personName:'',notes:'',src:photo},{...row,personName:'',notes:'',src:photo2}];
r=await provider.prepare(choiceRequest);assert.equal(r.match,'choose');assert.equal(r.choices.length,2);assert.deepEqual(r.choices.map(c=>c.photo),[photo,photo2]);assert(r.choices.every(c=>c.note===''));
assert.equal((await provider.prepare(request)).ok,false);
rows=[...rows,{...row,personName:'Anggota berbeda',src:'data:image/png;base64,AAAA'}];r=await provider.prepare(choiceRequest);assert.equal(r.choices.length,2);
rows=[{...row,personName:'',notes:'',src:photo2}];r=await provider.prepare(choiceRequest);assert.equal(r.match,'confirm');assert.equal(r.note,'');
rows=[row,{...row,notes:'Catatan kedua',src:photo2}];r=await provider.prepare(choiceRequest);assert.equal(r.match,'choose');assert.equal(r.choices.length,2);
rows=[{...row,personName:'',notes:'',src:photo,status:'Koreksi'},{...row,personName:'',notes:'',src:photo2}];r=await provider.prepare(choiceRequest);assert.equal(r.match,'confirm');assert.equal(r.photo,photo2);
// Current report wins only for the exact same named member and slot.
const old={...row,reportId:'legacy',sourceKind:'legacy',src:photo2};
const current={...row,reportId:'current',sourceKind:'current',reportVersion:2};
rows=[old,current];r=await provider.prepare(choiceRequest);assert.equal(r.match,'exact');assert.equal(r.photo,photo);assert.deepEqual(evidencePolicy(rows).archive,[old]);
rows=[old,{...current,result:'Tidak Memenuhi'}];assert.equal((await provider.prepare(choiceRequest)).code,'result','never fallback to superseded approved photo');
rows=[old,{...current,personName:''}];assert.equal(evidencePolicy(rows).archive.length,0,'unnamed new record does not retire a named legacy record');
rows=[{...current,reportVersion:1,src:photo2},current];r=await provider.prepare(choiceRequest);assert.equal(r.match,'exact');assert.equal(r.photo,photo,'revision of same report ID');
rows=[{...old,personName:''},{...current,personName:''}];assert.equal(evidencePolicy(rows).archive.length,0);r=await provider.prepare(choiceRequest);assert.equal(r.match,'choose','unnamed photos never auto-assigned');
rows=[old,{...current,component:'Lansia Istri'}];assert.equal(evidencePolicy(rows).archive.length,0);assert.equal((await provider.prepare(choiceRequest)).match,'choose','distinct slots not collapsed');
// Reproduce the observed legacy family: seven 'Tidak Memenuhi' rows must
// not trigger the six-choice cap or send material to SIKS-NG.
const rejected=Array.from({length:7},(_,i)=>({...row,reportId:'bad-'+i,sourceKind:'legacy',personName:'',result:'Tidak Memenuhi',src:'',hasPhoto:true}));
rows=rejected;r=await provider.prepare(choiceRequest);assert.equal(r.code,'result');assert.match(r.message,/7 laporan/);
assert.equal(r.photo,undefined);
assert.equal(evidencePolicy(rows).blocked.length,7);assert.equal(evidencePolicy(rows).candidates.length,0);
rows=[...rejected,{...row,reportId:'valid',sourceKind:'legacy',personName:'',src:photo2}];
r=await provider.prepare(choiceRequest);assert.equal(r.match,'confirm');assert.equal(r.photo,photo2);
assert.equal(evidencePreview(evidencePolicy(rows)).length,1);
// Identical cached photo+metadata and original time: latest displayed even
// when not eligible; nothing is sent to SIKS. Same file is never a member match.
const repeated=rejected.map((v,i)=>({...v,component:'Lansia',src:photo,duplicateKey:'a'.repeat(64),createdAt:'13/11/2026 13:44:'+String(20+5*i)}));
rows=repeated.slice().reverse();
let policy=evidencePolicy(rows);
assert.equal(policy.retained[0].reportId,'bad-6');
assert.equal(policy.repeatArchive.length,6);
assert.equal(policy.repeatCounts.get(policy.retained[0]),7);
assert.equal(evidencePreview(policy)[0].src,photo);
r=await provider.prepare(choiceRequest);assert.equal(r.code,'result');assert.equal(r.photo,undefined);
// Status-aware extension uses the last identical photo; old client must stay blocked.
const statusRequest={...choiceRequest,sourceStatusAware:true};
rosterSnapshot={families:[{nik,kpmId:'unit-1',match:'matched',opened:true,memberCount:1,completeMembers:1,conflicts:0,members:[{nik:'1111222233335555',name:person,component:'LANSIA',status:'LENGKAP'}]}]};
r=await provider.prepare(statusRequest);assert.equal(r.match,'exact');assert.equal(r.personName,person);
assert.equal(r.photo,photo);assert.equal(r.sourceResult,'Tidak Memenuhi');
assert.equal((await provider.prepare(choiceRequest)).code,'result','old extension cannot misstate a negative report');
rosterSnapshot.families[0].members[0].name='Other';
assert.equal((await provider.prepare(statusRequest)).match,'confirm','no automatic identity guess');
rosterSnapshot.families[0].members[0].name=person;
rosterSnapshot.families[0].conflicts=1;
assert.equal((await provider.prepare(statusRequest)).match,'confirm','conflicted roster does not auto-assign');
rosterSnapshot.families[0].conflicts=0;
rosterSnapshot.families[0].members.push({nik:'1111222233336666',name:'Other',component:'LANSIA',status:'LENGKAP'});
rosterSnapshot.families[0].memberCount=2;rosterSnapshot.families[0].completeMembers=2;
assert.equal((await provider.prepare(statusRequest)).match,'confirm','two elderly members require an explicit photo match');
rosterSnapshot=null;
rows=[{...row,result:'Tidak Memenuhi',status:'Koreksi'}];assert.equal((await provider.prepare(statusRequest)).ok,false);
rows=[{...row,result:'Tidak Memenuhi'}];r=await provider.prepare(statusRequest);assert.equal(r.match,'exact');assert.equal(r.sourceResult,'Tidak Memenuhi');
rows=repeated.map(v=>({...v,result:'Memenuhi'}));
r=await provider.prepare(choiceRequest);assert.equal(r.match,'confirm');assert.equal(r.photo,photo);
assert.equal(evidencePolicy(rows).retained[0].reportId,'bad-6');
// No collapsing if different photos, different identity/slot, or dates uncertain.
rows=[repeated[0],{...repeated[1],duplicateKey:'b'.repeat(64),src:photo2}];
assert.equal(evidencePolicy(rows).retained.length,2);
assert.equal(evidencePreview(evidencePolicy(rows)).length,0);
rows=[repeated[0],{...repeated[1],personName:'Anggota berbeda'}];
assert.equal(evidencePolicy(rows).retained.length,2);
rows=[repeated[0],{...repeated[1],component:'Lansia Istri'}];
assert.equal(evidencePolicy(rows).retained.length,2);
rows=[repeated[0],{...repeated[1],createdAt:'13/11/2026 13:44'}];
assert.equal(evidencePolicy(rows).retained.length,2);
rows=[repeated[0],{...repeated[1],result:'Memenuhi'}];
assert.equal(evidencePolicy(rows).retained.length,2);
// A named rejected present record must not fall back to another unnamed photo.
rows=[{...current,result:'Tidak Memenuhi'},{...row,personName:'',src:photo2}];assert.equal((await provider.prepare(choiceRequest)).code,'result');
// Deferred legacy choices are not automatically active or previewed.
rows=Array.from({length:7},(_,i)=>({...row,reportId:'review-'+i,sourceKind:'legacy',personName:'',src:'',hasPhoto:true,photoDeferred:true}));
assert.equal(evidencePreview(evidencePolicy(rows)).length,0);assert.equal((await provider.prepare(choiceRequest)).code,'ambiguous');
rows=[{...row,src:'',notes:'Ada catatan tetapi tanpa foto'}];assert.equal((await provider.prepare(choiceRequest)).code,'empty');
// Even when another person is present, exact matching selects their individual photo only.
rows=[current,{...row,reportId:'other-person',component:'Lansia Istri',personName:'Anggota Lain',src:photo2,sourceKind:'current'}];
assert.equal(evidencePreview(evidencePolicy(rows)).length,2);r=await provider.prepare(choiceRequest);assert.equal(r.match,'exact');assert.equal(r.photo,photo);
rows=[];assert.equal((await provider.prepare(choiceRequest)).code,'not-found');
rows=[row];let resolve;delay=new Promise(r=>resolve=r);const pending=provider.prepare(request);await provider.lookup(nik);resolve(rows);assert.equal((await pending).code,'stale');delay=null;
directory=[directory[0],directory[0]];assert.equal((await provider.lookup(nik)).code,'duplicate');
directory=[directory[0]];select=await provider.lookup(nik);time+=31*60*1000;assert.equal((await provider.prepare({...request,selectionId:select.selectionId})).code,'expired');
provider.dispose();assert.equal((await provider.lookup(nik)).ok,false);
console.log('Asisten form: identitas, komponen, periode, ambiguitas, bukti asli, kedaluwarsa dan perubahan pilihan lulus.');





// P2K2 capture does not select Verkom or change its current evidence context.
const providerMessages=[],locCalls=[],eventListeners=new Map();
const oldWindow=globalThis.window;
globalThis.window={location:{origin:'https://pkh-ku.example.invalid'},postMessage(m){providerMessages.push(m)},addEventListener(t,fn){eventListeners.set(t,fn)},removeEventListener(t){eventListeners.delete(t)}};
const stopProvider=mountFormProvider(async(fn,data)=>{locCalls.push({fn,data});return {ok:true,status:'recorded'};});
const providerToken=providerMessages.at(-1).token;
const sendLocation=async(data)=>eventListeners.get('message')({source:globalThis.window,origin:globalThis.window.location.origin,data:{channel:'PKH-FORM-EVIDENCE-2',type:'form-request',token:providerToken,id:'test-p2k2-capture-01',action:'p2k2-candidate',...data}});
await sendLocation({nik:'0000000000000009',draftName:'Uji Calon',kampung:'Segleng'});
assert.deepEqual(locCalls.at(-1),{fn:'recordSiksCandidateLocation',data:{nik:'0000000000000009',name:'Uji Calon',kampung:'Segleng'}});
assert.equal(providerMessages.at(-1).result.status,'recorded');
await sendLocation({nik:'0000000000000009',draftName:'Uji Calon',kampung:''});
assert.equal(providerMessages.at(-1).result.code,'invalid');
assert.equal(locCalls.length,1);
stopProvider();globalThis.window=oldWindow;
console.log('P2K2 provider: isolated location recording, validated payload, no Verkom selection.');
