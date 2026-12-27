import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {mountEvidence} from './asisten-eviden.js';
const src=readFileSync(new URL('./produksi.js',import.meta.url),'utf8');
const db={rpc:async(name,params)=>{
 const data={
  direktori:{a:{nik:'0012'}},
  layanan:{rows:[{kid:'a',id:'one',bagian:'Lansia Suami',data:{nama_anggota:'Demo'}},{kid:'b',id:'two',bagian:'Balita',data:{}},{kid:'a',id:'three',bagian:'SD',data:{}}],anggota:{a:{detail:'{"Lansia":2,"Balita":2}',nama_komponen:{'Lansia Suami':'Demo','Lansia Istri':'Demi','Balita ke-1':'Ayu','Balita ke-2':'Rani'}}}},
  info_bukti:{one:{k:true}},bukti_laporan:{one:{komitmen:'data:image/png;base64,AA=='}}
 };
 if(name==='bukti_laporan')assert.deepEqual(params.daftar,['one']);
 assert.ok(Object.hasOwn(data,name));
 return {data:name==='layanan'&&params.aksi==='anggota'?data.layanan.anggota:data[name]};
}};
const session={owner:true,members:[{kpmId:'a',groupId:'g',name:'Test',groupName:'Group'}],groups:[{groupId:'g'}]};
const call=new Function('db','window',src.slice(src.indexOf('export async function read')).replaceAll('export ','').replace('import.meta.env.VITE_PREVIEW_READONLY === "1"','false')+'\nctx=arguments[2];return (fn,...a)=>action(fn,"session",...a)')(db,{},session);
const edited=await call('getKpmForEdit','a');
assert.deepEqual(edited.componentNames,{'Lansia Suami':'Demo','Lansia Istri':'Demi','Balita ke-1':'Ayu','Balita ke-2':'Rani'});
const reports=await call('evidenceMonth','a','2026-11');
assert.equal(reports.length,1);assert.equal(reports[0].personName,'Demo');
assert.ok(reports[0].src);
await assert.rejects(call('evidenceMonth','b','2026-11'));
await assert.rejects(call('evidenceMonth','a','2026-14'));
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
 if(fn==='getKpmDirectory')return [...await call(fn,{}),{kpmId:'b',name:'Other'}];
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
assert.equal(find(els.cards,'a')[0].download,'eviden_202610_lansia_suami_demo.png');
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
console.log('OK');
