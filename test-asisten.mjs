import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mountEvidence} from './asisten-eviden.js';
import {evidencePolicy,evidenceSelection,evidencePreview} from './asisten-active.js';
const src=readFileSync(new URL('./produksi.js',import.meta.url),'utf8');
// Layout contract: the native modal must remain closed until showModal(),
// and its focusable body (not the fixed header) owns vertical scrolling.
const panelSource=readFileSync(new URL('./asisten-eviden.js',import.meta.url),'utf8');
assert.match(panelSource,/dialog\[open\]\{display:flex;flex-direction:column\}/);
assert.match(panelSource,/#evidenceBody\{flex:1 1 auto;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden/);
assert.match(panelSource,/<main id="evidenceBody" tabindex="0" autofocus/);
assert.match(panelSource,/@media\(max-width:820px\)\{#cards\{grid-template-columns:minmax\(0,1fr\)/);

const groupRows={
 g:[
  {kid:'a',id:'one',bagian:'Lansia Suami',data:{nama_anggota:'Budi',hasil:'Memenuhi'},status:'Menunggu',foto:true},
  {kid:'a',id:'two',bagian:'Lansia Istri',data:{nama_anggota:'Sari',hasil:'Memenuhi'},status:'Menunggu',foto:true},
  {kid:'a',id:'three',bagian:'Balita ke-1',data:{nama_anggota:'Ayu',hasil:'Memenuhi'},status:'Menunggu',foto:true},
  {kid:'a',id:'four',bagian:'Balita ke-2',data:{nama_anggota:'Rani',hasil:'Memenuhi'},status:'Menunggu',foto:true},
 ],
 h:[
  {kid:'b',id:'five',bagian:'Balita ke-1',data:{nama_anggota:'Ayu',hasil:'Memenuhi'},status:'Menunggu',foto:true},
  {kid:'b',id:'six',bagian:'Balita ke-2',data:{nama_anggota:'Rani',hasil:'Memenuhi'},status:'Menunggu',foto:true},
 ],
};
const groupMembers={
 g:{a:{detail:'{"Lansia":2,"Balita":2}',nama_komponen:{'Lansia Suami':'Budi','Lansia Istri':'Sari','Balita ke-1':'Ayu','Balita ke-2':'Rani'}}},
 h:{b:{detail:'{"Balita":2}',nama_komponen:{'Balita ke-1':'Ayu','Balita ke-2':'Rani'}}},
};
const meta={
 a:{nik:'0000000000000012',komponen:'Lansia, Balita',komit:false},
 b:{nik:'0000000000000034',komponen:'Balita',komit:false},
};
const rpcCalls=[];
const legacyPhotoMeta={};
let savedCommitment;
const observationsByKpm=new Map();
let observationFailure=false;
const db={rpc:async(name,params)=>{
 rpcCalls.push({name,params});
 if(name==='direktori')return {data:meta};
 if(name==='layanan'){
  if(params.aksi==='anggota')return {data:groupMembers[params.grup_id]||{}};
  if(params.aksi==='daftar')return {data:{rows:groupRows[params.grup_id]||[]}};
  if(params.aksi==='kalender')return {data:{'2026-11':true}};
  return {data:{}};
 }
 if(name==='info_bukti')return {data:legacyPhotoMeta};
 if(name==='bukti_laporan')return {data:Object.fromEntries(params.daftar.map(id=>[id,{komitmen:'data:image/png;base64,AA=='}]))};
 if(name==='komponen_siks'){
  if(observationFailure)throw Error('observation unavailable');
  const a=observationsByKpm.get(params.kid)||[];
  if(params.aksi==='rekam'&&!a.some(x=>x.period===params.periode&&x.component===params.tipe&&x.name===params.anggota)){
    a.push({period:params.periode,component:params.tipe,name:params.anggota});observationsByKpm.set(params.kid,a);
  }
  const g=params.kid==='a'?'g':'h';
  return {data:{kpmId:params.kid,complete:false,componentDetails:JSON.parse(groupMembers[g][params.kid].detail),componentNames:groupMembers[g][params.kid].nama_komponen,observations:a.slice()}};
 }
 if(name==='komitmen_produksi'){savedCommitment=params;return {data:true};}
 throw Error('RPC tidak dikenal: '+name);
}};
const session={
 owner:true,
 members:[
  {kpmId:'a',groupId:'g',name:'Test A',groupName:'Group A'},
  {kpmId:'b',groupId:'h',name:'Test B',groupName:'Group B'},
 ],
 groups:[{groupId:'g',groupName:'Group A'},{groupId:'h',groupName:'Group B'}],
};
const window={pkh:async(fn)=>{
 if(fn==='getCommitmentPeriods')return {periods:[{value:'2026-11'}],currentPeriod:'2026-11'};
 throw Error('window.pkh tidak dikenal: '+fn);
}};
const call=new Function('db','window','mockContext','evidencePolicy','evidenceSelection','evidencePreview',src.slice(src.indexOf('export async function read')).replaceAll('export ','').replace('import.meta.env.VITE_PREVIEW_READONLY === "1"','false')+'\nctx=mockContext;return (fn,...a)=>action(fn,"session",...a)')(db,window,session,evidencePolicy,evidenceSelection,evidencePreview);
const edited=await call('getKpmForEdit','a');
assert.deepEqual(edited.componentNames,{'Lansia Suami':'Budi','Lansia Istri':'Sari','Balita ke-1':'Ayu','Balita ke-2':'Rani'});
const editedB=await call('getKpmForEdit','b');
assert.deepEqual(editedB.componentNames,{'Balita ke-1':'Ayu','Balita ke-2':'Rani'});
const reports=await call('evidenceMonth','a','2026-11');
assert.equal(reports.length,4);
assert.deepEqual(reports.map(r=>r.personName),['Budi','Sari','Ayu','Rani']);
assert.deepEqual(reports.map(r=>r.component),['Lansia Suami','Lansia Istri','Balita ke-1','Balita ke-2']);
assert(reports.every(r=>r.src));
const reportsB=await call('evidenceMonth','b','2026-11');
assert.equal(reportsB.length,2);
assert.deepEqual(reportsB.map(r=>r.personName),['Ayu','Rani']);
assert(reportsB.every(r=>r.src));
// Read-only regression: identical imports display the latest only, regardless of eligibility.
const normalRows=groupRows.g.slice();
const imported=(id,hasil,name='')=>({kid:'a',id,bagian:'Lansia',data:{nama_anggota:name,hasil},status:'SUDAH KOMITMEN',versi:1,foto:false});
const bad=Array.from({length:7},(_,i)=>imported('old-bad-'+i,'Tidak Memenuhi'));
for(const [i,r] of bad.entries())legacyPhotoMeta[r.id]={k:true,duplikatK:"a".repeat(64),waktu:"13/11/2026 13:44:"+String(20+i*5)};
groupRows.g=bad.slice();
const fetched=()=>rpcCalls.filter(x=>x.name==='bukti_laporan').flatMap(x=>x.params.daftar);
let before=fetched().length;
let incident=await call('evidenceMonth','a','2026-11',{mode:'prepare',componentType:'LANSIA',personName:'Anggota Uji'});
assert.equal(incident.length,7);assert.equal(evidencePolicy(incident).blocked.length,1);assert.equal(evidencePolicy(incident).repeatArchive.length,6);
assert.deepEqual(fetched().slice(before),['old-bad-6'],'latest blocked photo is displayed locally only');
assert.equal(evidencePolicy(incident).candidates.length,0);
const validLegacy=imported('old-valid','Memenuhi');
legacyPhotoMeta[validLegacy.id]={k:true};
groupRows.g.push(validLegacy);before=fetched().length;
incident=await call('evidenceMonth','a','2026-11');
assert.deepEqual(fetched().slice(before),['old-valid','old-bad-6'],'eligible and latest blocked photos are distinct; blocked remains view-only');
assert.equal(evidencePolicy(incident).candidates.length,1);
// Several valid unnamed imported photos: metadata only until actual review.
const secondLegacy=imported('old-valid-2','Memenuhi');
legacyPhotoMeta[secondLegacy.id]={k:true};
groupRows.g.push(secondLegacy);before=fetched().length;
incident=await call('evidenceMonth','a','2026-11');
assert.deepEqual(fetched().slice(before),['old-bad-6'],'ambiguous eligible photos remain deferred; latest blocked image remains visible');
assert.equal(incident.filter(v=>v.photoDeferred).length,2);
assert.equal(evidencePreview(evidencePolicy(incident)).length,1);
before=fetched().length;
incident=await call('evidenceMonth','a','2026-11',{mode:'review',reportId:'old-valid'});
assert.deepEqual(fetched().slice(before),['old-valid']);
before=fetched().length;
incident=await call('evidenceMonth','a','2026-11',{mode:'review',reportId:'old-bad-0'});
assert.equal(fetched().length,before,'manual review cannot read blocked photo through assistant');
// Explicitly identified current same-member slot supersedes old archive.
const legacyNamed={...imported('legacy-named','Memenuhi','Budi'),bagian:'Lansia Suami'};
legacyPhotoMeta[legacyNamed.id]={k:true};
groupRows.g=[legacyNamed,normalRows[0]];
before=fetched().length;
incident=await call('evidenceMonth','a','2026-11');
assert.deepEqual(fetched().slice(before),['one']);assert.equal(evidencePolicy(incident).archive.length,1);
groupRows.g=[legacyNamed,{...normalRows[0],data:{nama_anggota:'Budi',hasil:'Tidak Memenuhi'}}];
before=fetched().length;incident=await call('evidenceMonth','a','2026-11');
assert.deepEqual(fetched().slice(before),['one'],'current blocked photo is visible; older eligible never substituted');
groupRows.g=normalRows;

await assert.rejects(call('evidenceMonth','unknown','2026-11'));
await assert.rejects(call('getSiksObservation',{kpmId:'unknown',nik:'0000000000000012'}));
const previewCall=new Function('db','window','mockContext','evidencePolicy','evidenceSelection','evidencePreview',src.slice(src.indexOf('export async function read')).replaceAll('export ','').replace('import.meta.env.VITE_PREVIEW_READONLY === "1"','true')+'\nctx=mockContext;return (fn,...a)=>action(fn,"session",...a)')(db,{...window},session,evidencePolicy,evidenceSelection,evidencePreview);
await assert.rejects(previewCall('recordSiksObservation',{kpmId:'a',nik:'0000000000000012',period:'2026-12',componentType:'LANSIA',personName:'Budi'}),/Mode uji aman/);

await assert.rejects(call('recordSiksObservation',{kpmId:'a',nik:'0000000000000012',period:'2026-99',componentType:'LANSIA',personName:'Budi'}));
session.owner=false;await assert.rejects(call('getSiksObservation',{kpmId:'a',nik:'0000000000000012'}));session.owner=true;
await assert.rejects(call('evidenceMonth','a','2026-14'));
const overview=await call('getKetuaCommitmentPageData','2026-11');
assert.equal(overview.overview.rows.length,2);
const rowA=overview.overview.rows.find(x=>x.kpmId==='a');
const rowB=overview.overview.rows.find(x=>x.kpmId==='b');
assert.deepEqual(rowA.components,['Lansia Suami','Lansia Istri','Balita ke-1','Balita ke-2']);
assert.deepEqual(rowB.components,['Balita ke-1','Balita ke-2']);
assert.deepEqual(rowA.componentNames,groupMembers.g.a.nama_komponen);
assert.deepEqual(rowB.componentNames,groupMembers.h.b.nama_komponen);
assert.equal(rowA.submittedCount,4);
assert.equal(rowB.submittedCount,2);
await call('saveCommitment',{kpmId:'a',period:'2026-11',items:[
 {component:'Lansia Suami',personName:'Budi',result:'Memenuhi',notes:'',photo:{mime:'image/png',base64:'AA=='}},
 {component:'Lansia Istri',personName:'Sari',result:'Memenuhi',notes:'',photo:{mime:'image/png',base64:'AA=='}},
 {component:'Balita ke-1',personName:'Ayu',result:'Memenuhi',notes:'',photo:{mime:'image/png',base64:'AA=='}},
 {component:'Balita ke-2',personName:'Rani',result:'Memenuhi',notes:'',photo:{mime:'image/png',base64:'AA=='}},
]});
assert.equal(savedCommitment.grup,'g');
assert.equal(savedCommitment.kid,'a');
assert.deepEqual(savedCommitment.items.map(x=>x.bagian),['Lansia Suami','Lansia Istri','Balita ke-1','Balita ke-2']);
assert.deepEqual(savedCommitment.items.map(x=>x.nama_anggota),['Budi','Sari','Ayu','Rani']);
await call('saveCommitment',{kpmId:'b',period:'2026-11',items:[
 {component:'Balita ke-1',personName:'Ayu',result:'Memenuhi',notes:'',photo:{mime:'image/png',base64:'AA=='}},
 {component:'Balita ke-2',personName:'Rani',result:'Memenuhi',notes:'',photo:{mime:'image/png',base64:'AA=='}},
]});
assert.equal(savedCommitment.grup,'h');
assert.equal(savedCommitment.kid,'b');
assert.deepEqual(savedCommitment.items.map(x=>x.bagian),['Balita ke-1','Balita ke-2']);
assert(rpcCalls.some(x=>x.name==='layanan'&&x.params.aksi==='anggota'&&x.params.grup_id==='h'));
session.owner=false;await assert.rejects(call('evidenceMonth','a','2026-10'));session.owner=true;
const els={},documentNodes={},hostNodes=[];
class El {
 constructor(tag){this.tag=tag;this.children=[];this.value=''}
 set id(value){this._id=value;documentNodes[value]=this}
 get id(){return this._id}
 before(x){hostNodes.push(x);els.host=x}
 after(x){this.afterNode=x}
 attachShadow(){return this}
 getElementById(id){return els[id]??=new El(id)}
 querySelector(id){return this.getElementById(id)}
 append(x){this.children=this.children.filter(y=>y!==x);this.children.push(x)}
 setAttribute(){}
 set src(v){this._src=v;this.onload()}
 get src(){return this._src}
 replaceChildren(){this.children=[]}
 remove(){this.removed=true;if(this._id&&documentNodes[this._id]===this)delete documentNodes[this._id]}
 showModal(){this.open=true;}
 close(){this.open=false;this.onclose?.()}
}
global.document={
 getElementById(id){
  if(id==='dashboardCommitProgress')return documentNodes[id]??=new El(id);
  return documentNodes[id]??null;
 },
 createElement:t=>new El(t)
};
// Browser bridge mock. A message is accepted only by an open, ready dialog.
const bridgePosts=[],bridgeListeners=new Set();
globalThis.window={location:{origin:'https://pkh-ku.pkhkuok.workers.dev'},postMessage(m,origin){bridgePosts.push({m,origin});},addEventListener(type,h){if(type==='message')bridgeListeners.add(h);},removeEventListener(type,h){bridgeListeners.delete(h);}};
if(!globalThis.crypto?.randomUUID)Object.defineProperty(globalThis,'crypto',{configurable:true,value:{randomUUID}});
function bridgeSend(m,origin=globalThis.window.location.origin,source=globalThis.window){for(const h of bridgeListeners)h({source,origin,data:{channel:'PKH-SIKS-BRIDGE-1',...m}});}
mountEvidence(false,call,'2026-12-27');assert.ok(!els.host);
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const disposeFirst=mountEvidence(true,async()=>[], '2026-12-27');
const firstHost=hostNodes.at(-1);
let directoryOverride=null,requested=[];
const dispose=mountEvidence(true,async(fn,k,p,rp)=>{
 if(fn==='getKpmDirectory')return directoryOverride??call(fn,{});
 if(fn==='getSiksObservation'||fn==='recordSiksObservation')return call(fn,k);
 requested.push({fn,k,p});
 if(k==='a'){await wait(35);return call(fn,k,p,rp)}
 if(p==='2026-11')throw Error();
 return [];
},'2026-12-27');
els.period.value=els.period.children[0].value;
els.launch.onclick();await wait(5);
const find=(e,t)=>[...(e.tag===t?[e]:[]),...(e.children||[]).flatMap(c=>find(c,t))];
els.list.children[0].onclick();await wait(2);els.list.children[1].onclick();await wait(60);
assert.equal(find(els.cards,'article').length,0);
assert.match(els.cards.children[1].children[1].textContent,/Gagal/);
assert.match(els.cards.children[0].children[1].textContent,/Belum/);
els.q.value='0012';els.q.oninput();assert.equal(els.list.children.length,1);
els.list.children[0].onclick();await wait(60);
assert.equal(find(els.cards,'article').length,12);
assert.equal(find(els.cards,'a').length,0);
let check=find(els.cards,'input')[0];check.checked=true;check.onchange();
assert.equal(find(els.cards,'a')[0].download,'eviden_202610_lansia_suami_budi.png');
const firstMonthCards=find(els.cards,'article').slice(0,4);
const expectedFiles=[
 'eviden_202610_lansia_suami_budi.png',
 'eviden_202610_lansia_istri_sari.png',
 'eviden_202610_balita_ke_1_ayu.png',
 'eviden_202610_balita_ke_2_rani.png',
];
for(let i=1;i<firstMonthCards.length;i++){
 const memberCheck=find(firstMonthCards[i],'input')[0];
 memberCheck.checked=true;memberCheck.onchange();
 assert.equal(find(firstMonthCards[i],'a')[0].download,expectedFiles[i]);
}
const pick=find(els.cards,'select')[0];
assert.equal(pick.children.length,4);
pick.value=pick.children[1].value;pick.onchange();
assert.equal(check.checked,false);
assert.equal(find(firstMonthCards[0],'a').length,0);
assert.equal(find(els.cards,'a').length,3);
check.checked=true;check.onchange();
assert.equal(find(els.cards,'button')[0].textContent,'Salin catatan');
els.period.value='2027-0';els.period.onchange();await wait(60);
assert.equal(els.cards.children[0].children[0].textContent,'Januari 2027');
// SIKS-NG lookup uses synthetic NIKs; no network request to SIKS-NG.
let clipValue='0000000000000012',clipReads=0;
const clip={readText:async()=>{clipReads++;return clipValue;}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:clip}});
assert.equal(clipReads,0,'clipboard must not be read on launch');
els.period.value='2026-9';requested=[];
await els.callSiks.onclick();await wait(60);
assert.equal(clipReads,1);
assert.match(els.info.textContent,/Test A/);
assert.equal(els.q.value,'','do not expose the full copied NIK in search');
assert.equal(els.list.children.length,1);
assert.equal(find(els.cards,'article').length,12);
assert.equal(requested.length,3);
assert(requested.every(x=>x.k==='a'));
assert.match(els.siksStatus.textContent,/KPM ditemukan/);
assert.equal(find(els.cards,'a').length,0,'member and month confirmation still required');
// A second exact match must replace the previous cards, never mix families.
clipValue='0000000000000034';requested=[];
await els.callSiks.onclick();await wait(60);
assert.match(els.info.textContent,/Test B/);
assert.equal(requested.length,3);
assert(requested.every(x=>x.k==='b'));
assert.equal(find(els.cards,'article').length,0);
// Masked, short, arbitrary text and unmatched NIK must never trigger requests.
for(const invalid of ['0000000000******','0012','NIK: 0000000000000012','0000000000009999']){
 clipValue=invalid;requested=[];
 await els.callSiks.onclick();await wait(2);
 assert.equal(els.cards.children.length,0);
 assert.equal(requested.length,0);
 assert.match(els.siksStatus.textContent,/16 digit|tidak ditemukan/);
}
// Browser permission denial and normal manual paste fallback.
clip.readText=async()=>{throw Error('NotAllowedError');};
await els.callSiks.onclick();
assert.match(els.siksStatus.textContent,/Tempel NIK/);
assert.equal(els.cards.children.length,0);
requested=[];els.q.value='0000000000000012';els.q.oninput();await wait(60);
assert.match(els.info.textContent,/Test A/);
assert(requested.every(x=>x.k==='a'));
assert.equal(find(els.cards,'article').length,12);
// A late clipboard response must not replace a newer manual search.
let releaseClipboard;
clip.readText=()=>new Promise(resolve=>{releaseClipboard=resolve});
let pending=els.callSiks.onclick();
els.q.value='0000000000000034';els.q.oninput();
releaseClipboard('0000000000000012');await pending;await wait(60);
assert.match(els.info.textContent,/Test B/);
// One-click extension forwarding: ready token, correct origin, exact match and newest order.
const currentBridge=bridgePosts.filter(x=>x.m.type==='pkh-ready').at(-1).m.token;
bridgeSend({type:'extension-ready',token:currentBridge});
assert.match(els.bridgeStatus.textContent,/satu klik siap/);
const order=Date.now()*1000+30;
requested=[];
bridgeSend({type:'extension-nik',token:'wrong',nik:'0000000000000012',order});
bridgeSend({type:'extension-nik',token:currentBridge,nik:'0000000000000012',order},'https://unrelated.example');
assert.equal(requested.length,0);
bridgeSend({type:'extension-nik',token:currentBridge,nik:'0000000000000012',order});
await wait(60);
assert.match(els.info.textContent,/Test A/);
assert.equal(requested.length,3);
assert(requested.every(x=>x.k==='a'));
requested=[];
bridgeSend({type:'extension-nik',token:currentBridge,nik:'0000000000000034',order:order+1});
bridgeSend({type:'extension-nik',token:currentBridge,nik:'0000000000000012',order});
await wait(60);assert.match(els.info.textContent,/Test B/);
assert(requested.every(x=>x.k==='b'));
// Duplicate exact NIKs are blocked, including clicking either result.
directoryOverride=[...(await call('getKpmDirectory',{})),{kpmId:'duplicate',name:'Duplicate',groupName:'Group D',nik:'0000000000000012'}];
await els.reload.onclick();await wait(5);
clip.readText=async()=> '0000000000000012';requested=[];
await els.callSiks.onclick();
assert.match(els.siksStatus.textContent,/lebih dari satu/);
assert.equal(els.list.children.length,2);
assert(els.list.children.every(x=>x.disabled));
els.list.children[0].onclick();
assert.equal(requested.length,0);
assert.equal(els.cards.children.length,0);
// Late reads on dialog close cannot reactivate the lookup.
clip.readText=()=>new Promise(resolve=>{releaseClipboard=resolve});
pending=els.callSiks.onclick();els.close.onclick();
releaseClipboard('0000000000000012');await pending;
assert.equal(els.cards.children.length,0);
assert.equal(els.list.children.length,0);
assert.equal(els.siksStatus.textContent,'');
const closedToken=bridgePosts.filter(x=>x.m.type==='pkh-ready').at(-1).m.token;
requested=[];bridgeSend({type:'extension-nik',token:closedToken,nik:'0000000000000012',order:Date.now()*1000});
assert.equal(requested.length,0);assert.equal(els.cards.children.length,0);
// V2.1 form provider stays online even when the comparison dialog is closed.
directoryOverride=null;
const providerToken=bridgePosts.filter(x=>x.m.type==='provider-online').at(-1).m.token;
const formSend=async(action,args={},id=randomUUID())=>{
 for(const h of bridgeListeners)h({source:globalThis.window,origin:globalThis.window.location.origin,data:{channel:'PKH-FORM-EVIDENCE-2',type:'form-request',token:providerToken,id,action,...args}});
 for(let i=0;i<100;i++){
   const hit=bridgePosts.find(x=>x.m.type==='form-response'&&x.m.id===id);
   if(hit)return hit.m.result;
   await wait(5);
 }
 throw Error('No form response');
};
const closedSelection=await formSend('lookup',{nik:'0000000000000012'});
assert.equal(closedSelection.ok,true);assert.match(els.host.innerHTML,/id="launch"[^>]*>Verifikasi Lansia &amp; Balita/,'launcher remains a stable work name');assert.equal(els.dialog.open,false);
let draft=await formSend('prepare',{selectionId:closedSelection.selectionId,personName:'Budi',period:'2026-11',componentType:'LANSIA',allowChoices:true});
assert.equal(draft.match,'exact');assert.equal(draft.photo,'data:image/png;base64,AA==');assert.equal(els.dialog.open,false,'background preparation must not open the modal');
assert.deepEqual(observationsByKpm.get('a'),[{period:'2026-11',component:'LANSIA',name:'Budi'}],'member seen in SIKS is saved while dialog closed');
assert.equal(draft.observations,undefined,'no local observation data sent to SIKS');
els.evidenceBody??=new El('main');els.evidenceBody.scrollTop=350;
els.launch.onclick();await wait(75);
assert.equal(els.evidenceBody.scrollTop,0,'reopening resets the scrollable body');
assert.match(els.info.textContent,/Test A/);assert.equal(find(els.cards,'article').length,12);
assert.equal(els.manual.open,false);
assert.equal(els.observedPanel.hidden,false);
assert.match(els.observedStatus.textContent,/Budi|pengamatan tersimpan/);
// Copying a new NIK into the V2 provider changes the open panel directly.
els.evidenceBody.scrollTop=350;
await formSend('lookup',{nik:'0000000000000034'});await wait(10);
assert.equal(els.evidenceBody.scrollTop,0,'a new matching family resets the scrollable body');
assert.match(els.info.textContent,/Test B/);assert.equal(find(els.cards,'article').length,0);
assert(!els.observedStatus.textContent.includes('Budi'),'previous family observation cleared');
const newSelection=await formSend('lookup',{nik:'0000000000000012'});await wait(70);
assert.match(els.info.textContent,/Test A/);assert.equal(find(els.cards,'article').length,12);
draft=await formSend('prepare',{selectionId:newSelection.selectionId,personName:'Budi',period:'2026-11',componentType:'LANSIA',allowChoices:true});
await wait(70);
assert.equal(draft.match,'exact');
const focused=find(els.cards.children[1],'article').find(a=>a.className==='focus');
assert.equal(find(focused,'img')[0].src,draft.photo,'same photo in form provider and preview');
assert.match(els.siksStatus.textContent,/Formulir November 2026/);
assert.match(els.observedStatus.textContent,/tercatat: Budi/);
assert.equal(observationsByKpm.get('a').length,1,'repeated form request does not duplicate observation');
observationFailure=true;
draft=await formSend('prepare',{selectionId:newSelection.selectionId,personName:'Budi',period:'2026-11',componentType:'LANSIA',allowChoices:true});
await wait(60);assert.equal(draft.match,'exact','observation failure must not block evidence');
assert.match(els.observedStatus.textContent,/belum tersimpan/);
observationFailure=false;
await formSend('lookup',{nik:'0000000000009999'});await wait(5);
assert.equal(els.cards.children.length,0);assert.match(els.siksStatus.textContent,/tidak ditemukan/);
// Actual rendered panel contract: 1 latest photo, 6 identical archives; no upload material.
groupRows.g=bad.slice();
const incidentBefore=fetched().length;
const incidentSelection=await formSend('lookup',{nik:'0000000000000012'});await wait(85);
assert.equal(incidentSelection.ok,true);
assert.equal(find(els.cards.children[1],'img').length,1);
assert.deepEqual(fetched().slice(incidentBefore),['old-bad-6','old-bad-6','old-bad-6']); // mock ledger serves same fixture in all months
assert.match(els.cards.children[1].children[1].textContent,/1 laporan terakhir.*status asli belum memenuhi/);
assert(find(els.cards.children[1],'summary').some(e=>e.textContent==='Arsip versi sebelumnya (6)'));
assert(!find(els.cards.children[1],'summary').some(e=>e.textContent==='Unduh / salin manual'));
const incidentDraft=await formSend('prepare',{selectionId:incidentSelection.selectionId,personName:'Anggota Uji',period:'2026-11',componentType:'LANSIA',allowChoices:true});await wait(85);
assert.equal(incidentDraft.code,'result');assert.equal(incidentDraft.photo,undefined);
assert.equal(find(els.cards.children[1],'img').length,1);
assert(fetched().slice(incidentBefore).every(x=>x==='old-bad-6'));
// Ambiguous eligible imports show only a collapsed review list; a user's
// explicit inspection loads that one eligible image, not all the others.
groupRows.g=[validLegacy,secondLegacy];
await formSend('lookup',{nik:'0000000000000012'});await wait(85);
const month=els.cards.children[1];
assert.equal(find(month,'img').length,0);
assert(find(month,'summary').some(e=>e.textContent==='Perlu pemeriksaan (2)'));
const reviewButton=find(month,'button').find(e=>e.textContent==='Lihat foto untuk pemeriksaan');
assert(reviewButton);
const reviewBefore=fetched().length;
await reviewButton.onclick();await wait(5);
assert.deepEqual(fetched().slice(reviewBefore),['old-valid']);assert.equal(find(month,'img').length,1);
groupRows.g=normalRows;
els.close.onclick();
// Separate work entry: recording can stay active without opening the photo view.
requested=[];
els.draftLaunch.onclick();await wait(5);
assert.equal(els.dialogTitle.textContent,'Rekam Komponen Keluarga');
assert.equal(els.evidenceView.hidden,true);assert.equal(els.draftPanel.hidden,false);
assert(!requested.some(x=>x.fn==='evidenceMonth'));
els.draftToggle.onclick();
assert.match(els.recordingStatus.textContent,/sedang aktif/);
els.close.onclick();
assert.match(els.recordingStatus.textContent,/sedang aktif/);
els.draftLaunch.onclick();els.draftToggle.onclick();assert.equal(els.recordingStatus.textContent,'');
els.close.onclick();els.launch.onclick();await wait(10);
assert.equal(els.evidenceView.hidden,false);assert.equal(els.draftPanel.hidden,true);
els.close.onclick();
const secondHost=hostNodes.at(-1);
assert.notEqual(firstHost,secondHost);
assert.ok(firstHost.removed,'the previous launcher host must be removed');
assert.equal(hostNodes.filter(x=>!x.removed).length,1,'only one Asisten Eviden launcher may remain');
dispose();assert.ok(secondHost.removed);assert.equal(els.list.children.length,0);
disposeFirst();assert.equal(hostNodes.filter(x=>!x.removed).length,0);
assert.equal(bridgeListeners.size,0);
console.log('OK • Asisten, panggil SIKS-NG, pencocokan NIK, duplikasi, clipboard, mode satu klik, origin, token, urutan dan penutupan');



