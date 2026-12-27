import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync('index.html','utf8'),js=readFileSync('produksi.js','utf8');
for(const m of html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g))new vm.Script(m[1]);
const parts=['Lansia Suami','Lansia Istri','Balita ke-1','Balita ke-2','SD'],period='2026-10',records=[],nodes={};
const ui={window:{},token:'t',commitSelectedPeriod:period,esc:String,key:c=>c.replace(/[^a-z0-9]/gi,'_'),$:x=>nodes[x]??={value:'',dataset:{},classList:{remove(){},toggle(){},add(){}},selectedOptions:[{dataset:{open:'1'}}],querySelectorAll:()=>[],scrollIntoView(){}},loadKpmPhoto(){},queueCommitmentPhoto(){},status:(id,m)=>ui.message=m,refreshStats(){},loadKpmDirectory(){},loadCommitOverview(){},
rpc:async(fn,x)=>{
 if(fn==='direktori')return {k:{komponen:'Lansia, Balita, SD',bagian_wajib:parts,komit:records.length===5}};
 if(fn==='layanan')return {kalender:{[period]:true},daftar:{rows:records},anggota:{k:{detail:'{"Lansia":2,"Balita":2,"SD":1}'}}}[x.aksi];
 if(fn==='komitmen_produksi'){for(const i of x.items)records.push({kid:'k',id:records.length+1,bagian:i.bagian,data:i,foto:true});return true}
 if(fn==='info_bukti')return {};
 throw Error(fn)
}};
const source=js.slice(js.indexOf('const now ='))
 .replaceAll('export function','function')
 .replace('import.meta.env.VITE_PREVIEW_READONLY === "1"','false');
vm.runInNewContext('let drive;'+source+";ctx={members:[{kpmId:'k'}],groups:[{groupId:'g'}]};",ui);
ui.callServer=ui.window.pkh;
vm.runInNewContext(html.slice(html.indexOf('const pairRoles='),html.indexOf('async function migrateGroupFoldersUi')),ui);
async function load(){
 ui.commitOverviewRows=(await ui.callServer('getKetuaCommitmentPageData','t',period)).overview.rows;
 await ui.chooseKpm('k');return ui.commitOverviewRows[0];
}
assert.equal((await load()).expectedCount,5);
const form=nodes.commitItems.innerHTML;
assert.equal((form.match(/class="pair-grid"/g)||[]).length,2);
assert.equal((form.match(/id="name_/g)||[]).length,4);
for(const [i,c] of parts.entries()){
 const id=ui.key(c);
 for(const prefix of ['result','photo','prev','notes'])assert(form.includes('id="'+prefix+'_'+id+'"'));
 ui.$('result_'+id).value='Memenuhi';
 ui.$('photo_'+id).dataset.compressed=JSON.stringify({mime:'image/jpeg',base64:String(i)});
 if(i===0){await ui.saveCommitUi();assert.match(ui.message,/nama lengkap/)}
 if(i<4)ui.$('name_'+id).value=['Agus','Sri','Dani','Rina'][i];
 if(i===1){
 const p=ui.$('photo_'+id).dataset,original=p.compressed;
 p.compressed=nodes.photo_Lansia_Suami.dataset.compressed;await ui.saveCommitUi();
 assert.match(ui.message,/berbeda/);p.compressed=original;
 }
}
await ui.saveCommitUi();assert.equal(records.length,5,ui.message);
assert.equal(records[3].data.nama_anggota,'Rina');assert.equal(records[4].data.nama_anggota,undefined);
assert.equal((await load()).status,'SUDAH');assert(nodes.commitItems.innerHTML.includes('Rina'));
records.splice(1);assert.equal((await load()).status,'BELUM LENGKAP');assert(!nodes.commitItems.innerHTML.includes('id="photo_Lansia_Suami"'));assert(nodes.commitItems.innerHTML.includes('id="photo_Lansia_Istri"'));
console.log('OK • input, nama, foto, laporan, status per KPM');
