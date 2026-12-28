import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const row={id:'test-parent'},memberRow={id:'test-member'},dlg={id:'test-dialog'},parentNik='0000000000123456',kk='1010101010123456',memberNik='1111222233331234';
const member={name:'Anak Uji',component:'SEKOLAH',mask:'111122223333****',row:memberRow,dialog:dlg,kk};
const source={name:'Pengurus Uji',kk:'1010101010******'};
let roster=null,actionClicked=false,response=[],listeners={},lastStatus='';
const wait=()=>new Promise(r=>setTimeout(r,15));
const api={
 onPage:()=>true,rowOf:e=>e.row,inspectClick:e=>e.hit||{code:'other-column'},
 rowMatches:()=>!actionClicked,isKpmRow:r=>r===row,isAction:e=>e.action===true,
 parentContext:()=>source,actionIdentity:()=>({draft:true,evidence:false}),
 findRoster:()=>roster,sameObservedMember:(a,b)=>a.name===b.name&&a.component===b.component&&a.mask===b.mask,
 matches:(m,n)=>typeof n==='string'&&(m===n||m.includes('*')&&n.startsWith(m.split('*')[0]))
};
const style={};function el(){return {style:{...style},dataset:{},setAttribute(){},remove(){},set textContent(v){lastStatus=v},get textContent(){return lastStatus}}}
const win={addEventListener(t,fn){listeners[t]=fn},postMessage(){}};
const chrome={runtime:{id:'ext',onMessage:{addListener(){}},async sendMessage(m){response.push(m);if(m.action==='lookup')return{ok:true,name:'Pengurus Uji',selectionId:'s',draftId:'d',draftResult:{ok:true,match:'matched',groupName:'Uji',members:0,completeMembers:0}};if(m.action==='draft-roster')return{ok:true,match:'matched',groupName:'Uji',members:1,completeMembers:0,opened:true};if(m.action==='draft-member')return{ok:true,match:'matched',groupName:'Uji',members:1,completeMembers:1,opened:true};throw Error('unexpected')}}};
const ctx=vm.createContext({window:win,document:{body:{append(){}},createElement:el,readyState:'complete'},location:{origin:'https://siks.kemensos.go.id'},chrome,PKHSiksTarget21:api,PKHFormV221:{findForm:()=>null},setInterval(){},setTimeout:(fn,ms)=>ms===120?setTimeout(fn,0):0,clearTimeout,Date});
vm.runInContext(readFileSync(new URL('./extension/siks-v2.2.1/siks-relay.js',import.meta.url),'utf8'),ctx);
const click=e=>listeners.click({isTrusted:true,target:{},...e});
const msg=data=>listeners.message({source:win,origin:'https://siks.kemensos.go.id',data:{channel:'PKH-SIKS-BRIDGE-221',...data}});
await msg({type:'main-ready-v221'});await wait();
click({row,hit:{mask:'0000000000******'}});await msg({type:'official-nik-copy',nik:parentNik});await wait();
assert.equal(response[0].action,'lookup');assert.equal(response[0].draftName,'Pengurus Uji');
// The old rowMatches check goes false when the responsive grid changes.
actionClicked=true;roster={dialog:dlg,kk:'9999999999123456',rows:[member]};
click({row,action:true});await wait();
assert.equal(response.length,1,'wrong visible No KK must not record');
roster={dialog:dlg,kk,rows:[member]};click({hit:{code:'roster-other'}});await wait();
assert.equal(response[1].action,'draft-roster');
assert.equal(response[1].items[0].name,'Anak Uji');
click({row:memberRow,hit:{member,mask:member.mask}});await msg({type:'official-nik-copy',nik:memberNik});await wait();
assert.equal(response[2].action,'draft-member');assert.equal(response[2].memberNik,memberNik);assert.equal(response[2].draftId,'d');
assert(lastStatus.includes('NIK anggota 1/1'));
console.log('OK · simulated relay: same parent responsive redraw -> wrong KK blocked -> correct modal recorded -> official member copy persisted.');
