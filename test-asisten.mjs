import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {mountEvidence} from './asisten-eviden.js';
const src=readFileSync(new URL('./produksi.js',import.meta.url),'utf8');
const groupRows={
 g:[{kid:'a',id:'one',bagian:'Lansia Suami',data:{nama_anggota:'Budi'},foto:true}],
 h:[{kid:'b',id:'two',bagian:'Balita ke-1',data:{nama_anggota:'Ayu'},foto:true}],
};
const groupMembers={
 g:{a:{detail:'{"Lansia":2}',nama_komponen:{'Lansia Suami':'Budi','Lansia Istri':'Sari'}}},
 h:{b:{detail:'{"Balita":2}',nama_komponen:{'Balita ke-1':'Ayu','Balita ke-2':'Rani'}}},
};
const meta={
 a:{nik:'0012',komponen:'Lansia',komit:false},
 b:{nik:'0034',komponen:'Balita',komit:false},
};
const rpcCalls=[];
let savedCommitment;
const db={rpc:async(name,params)=>{
 rpcCalls.push({name,params});
 if(name==='direktori')return {data:meta};
 if(name==='layanan'){
  if(params.aksi==='anggota')return {data:groupMembers[params.grup_id]||{}};
  if(params.aksi==='daftar')return {data:{rows:groupRows[params.grup_id]||[]}};
  if(params.aksi==='kalender')return {data:{'2026-11':true}};
  return {data:{}};
 }
 if(name==='info_bukti')return {data:{}};
 if(name==='bukti_laporan')return {data:Object.fromEntries(params.daftar.map(id=>[id,{komitmen:'data:image/png;base64,AA=='}]))};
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
const call=new Function('db','window',src.slice(src.indexOf('export async function read')).replaceAll('export ','').replace('import.meta.env.VITE_PREVIEW_READONLY === "1"','false')+'\nctx=arguments[2];return (fn,...a)=>action(fn,"session",...a)')(db,window,session);
const edited=await call('getKpmForEdit','a');
assert.deepEqual(edited.componentNames,{'Lansia Suami':'Budi','Lansia Istri':'Sari'});
const editedB=await call('getKpmForEdit','b');
assert.deepEqual(editedB.componentNames,{'Balita ke-1':'Ayu','Balita ke-2':'Rani'});
const reports=await call('evidenceMonth','a','2026-11');
assert.equal(reports.length,1);assert.equal(reports[0].personName,'Budi');assert.ok(reports[0].src);
const reportsB=await call('evidenceMonth','b','2026-11');
assert.equal(reportsB.length,1);assert.equal(reportsB[0].personName,'Ayu');assert.ok(reportsB[0].src);
await assert.rejects(call('evidenceMonth','unknown','2026-11'));
await assert.rejects(call('evidenceMonth','a','2026-14'));
const overview=await call('getKetuaCommitmentPageData','2026-11');
assert.equal(overview.overview.rows.length,2);
const rowA=overview.overview.rows.find(x=>x.kpmId==='a');
const rowB=overview.overview.rows.find(x=>x.kpmId==='b');
assert.deepEqual(rowA.components,['Lansia Suami','Lansia Istri']);
assert.deepEqual(rowB.components,['Balita ke-1','Balita ke-2']);
assert.deepEqual(rowA.componentNames,groupMembers.g.a.nama_komponen);
assert.deepEqual(rowB.componentNames,groupMembers.h.b.nama_komponen);
assert.equal(rowA.submittedCount,1);
assert.equal(rowB.submittedCount,1);
await call('saveCommitment',{kpmId:'b',period:'2026-11',items:[{component:'Balita ke-1',personName:'Ayu',result:'Memenuhi',notes:'',photo:{mime:'image/png',base64:'AA=='}}]});
assert.equal(savedCommitment.grup,'h');
assert.equal(savedCommitment.kid,'b');
assert.equal(savedCommitment.items[0].bagian,'Balita ke-1');
assert(rpcCalls.some(x=>x.name==='layanan'&&x.params.aksi==='anggota'&&x.params.grup_id==='h'));
session.owner=false;await assert.rejects(call('evidenceMonth','a','2026-10'));session.owner=true;
const els={},documentNodes={},hostNodes=[];
class El {
 constructor(tag){this.tag=tag;this.children=[];this.value=''}
 set id(value){this._id=value;documentNodes[value]=this}
 get id(){return this._id}
 before(x){hostNodes.push(x);els.host=x}
 attachShadow(){return this}
 getElementById(id){return els[id]??=new El(id)}
 querySelector(id){return this.getElementById(id)}
 append(x){this.children=this.children.filter(y=>y!==x);this.children.push(x)}
 setAttribute(){}
 set src(v){this.onload()}
 replaceChildren(){this.children=[]}
 remove(){this.removed=true;if(this._id&&documentNodes[this._id]===this)delete documentNodes[this._id]}
 showModal(){}
 close(){this.onclose?.()}
}
global.document={
 getElementById(id){
  if(id==='dashboardCommitProgress')return documentNodes[id]??=new El(id);
  return documentNodes[id]??null;
 },
 createElement:t=>new El(t)
};
mountEvidence(false,call,'2026-12-27');assert.ok(!els.host);
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const disposeFirst=mountEvidence(true,async()=>[], '2026-12-27');
const firstHost=hostNodes.at(-1);
const dispose=mountEvidence(true,async(fn,k,p)=>{
 if(fn==='getKpmDirectory')return call(fn,{});
 if(k==='a'){await wait(35);return call(fn,k,p)}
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
assert.equal(find(els.cards,'article').length,3);
assert.equal(find(els.cards,'a').length,0);
let check=find(els.cards,'input')[0];check.checked=true;check.onchange();
assert.equal(find(els.cards,'a')[0].download,'eviden_202610_lansia_suami_budi.png');
const pick=find(els.cards,'select')[0];
assert.equal(pick.children.length,4);
pick.value=pick.children[1].value;pick.onchange();
assert.equal(check.checked,false);
assert.equal(find(els.cards,'a').length,0);
check.checked=true;check.onchange();
assert.equal(find(els.cards,'button')[0].textContent,'Salin catatan');
els.period.value='2027-0';els.period.onchange();await wait(60);
assert.equal(els.cards.children[0].children[0].textContent,'Januari 2027');
const secondHost=hostNodes.at(-1);
assert.notEqual(firstHost,secondHost);
assert.ok(firstHost.removed,'the previous launcher host must be removed');
assert.equal(hostNodes.filter(x=>!x.removed).length,1,'only one Asisten Eviden launcher may remain');
dispose();assert.ok(secondHost.removed);assert.equal(els.list.children.length,0);
disposeFirst();assert.equal(hostNodes.filter(x=>!x.removed).length,0);
console.log('OK • Asisten, multi-kelompok, nama anggota, dan unduhan');
