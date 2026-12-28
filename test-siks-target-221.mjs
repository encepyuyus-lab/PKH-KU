import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// Synthetic DOM only, no actual beneficiary data or access to SIKS-NG.
class El {
 constructor(tag,text='',attr={},rect={left:0,right:200,top:0,bottom:40,width:200,height:40}){this.tag=tag;this.text=text;this.attrs=attr;this.children=[];this.parentElement=null;this.rect=rect;this.isConnected=true;}
 add(...elements){for(const e of elements){e.parentElement=this;this.children.push(e)}return this}
 get innerText(){return [this.text,...this.children.map(e=>e.innerText)].filter(Boolean).join(' ')}
 get textContent(){return this.innerText}
 getAttribute(k){return this.attrs[k]??null}
 matches(selector){return selector.split(',').some(s=>{s=s.trim();if(s.includes(' '))return false;if(s.startsWith('.'))return String(this.attrs.class||'').split(' ').includes(s.slice(1));const a=/^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(s);return a?a[2]===undefined?a[1] in this.attrs:this.attrs[a[1]]===a[2]:s===this.tag})}
 closest(s){for(let el=this;el;el=el.parentElement)if(el.matches(s))return el;return null}
 querySelectorAll(s){return this.children.flatMap(e=>[...(e.matches(s)?[e]:[]),...e.querySelectorAll(s)])}
 querySelector(s){return this.querySelectorAll(s)[0]??null}
 contains(e){for(let x=e;x;x=x.parentElement)if(x===this)return true;return false}
 getBoundingClientRect(){return this.rect}
}
const e=(tag,text='',attrs={})=>new El(tag,text,attrs);
const mkTable=(labels,values)=>{
 const table=e('table'),head=e('thead'),body=e('tbody');
 head.add(e('tr').add(...labels.map((v,i)=>e('th',v,{'aria-colindex':String(i+1)}))));
 const rows=values.map(row=>e('tr').add(...row.map((v,i)=>e('td',v,{'aria-colindex':String(i+1)}))));
 body.add(...rows);table.add(head,body);return {table,rows};
};
const body=e('body'),main=mkTable(['AKSI','NIK','NO KK','NAMA PENGURUS'],[['','0000000000******','1010101010******','Pengurus Uji']]);
const members=mkTable(['NIK','Nama Penerima','Komponen','Bulan Ke-1'],[['111122223333****','Anak Uji','SEKOLAH',''],['111122224444****','Lansia Uji','LANSIA','']]);
const dialog=e('div','',{'role':'dialog'}).add(e('h2','Daftar Komponen PKH No KK 1010101010123456'),members.table);
body.add(main.table);
const nodes=root=>[...(root.text?[{nodeValue:root.text,parentElement:root}]:[]),...root.children.flatMap(nodes)];
const ctx=vm.createContext({location:{origin:'https://siks.kemensos.go.id',pathname:'/pkh/bnba-pendamping-verifikasi-komitmen'},document:{body,createTreeWalker(root){const list=nodes(root);let i=0;return {nextNode:()=>list[i++]??null}}},getComputedStyle:()=>({visibility:'visible',display:'block'}),NodeFilter:{SHOW_TEXT:4}});
vm.runInContext(readFileSync(new URL('./extension/siks-v2.2.1/target.js',import.meta.url),'utf8'),ctx);
const api=ctx.PKHSiksTarget21;
const norm=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(norm(api.parentContext(main.rows[0],'0000000000******','0000000000123456')),{name:'Pengurus Uji',kk:'1010101010******'});
assert.equal(api.findRoster(),null);
body.add(dialog);
const f=api.findRoster();assert(f);
assert.equal(f.kk,'1010101010123456');assert.deepEqual(norm(f.rows.map(({mask,name,component})=>({mask,name,component}))),[{mask:'111122223333****',name:'Anak Uji',component:'SEKOLAH'},{mask:'111122224444****',name:'Lansia Uji',component:'LANSIA'}]);
assert.equal(api.memberHit({target:members.rows[1].children[0]}).name,'Lansia Uji');
assert.equal(api.memberHit({target:members.rows[1].children[3]}),null);
assert.equal(api.inspectClick({target:members.rows[0].children[0],isTrusted:true}).code,'member-nik');
assert.equal(api.inspectClick({target:members.rows[0].children[3],isTrusted:true}).code,'roster-other');
assert.equal(api.inspectClick({target:main.rows[0].children[2],isTrusted:true}).code,'other-column');
assert(api.matches('1010101010******',f.kk));assert(!api.matches('9999999999******',f.kk));
assert.equal(api.inspectClick({target:members.rows[0].children[0],isTrusted:false}).code,'outside');
console.log('OK · synthetic parent & member table, official NIK column, NO KK rejected, distinct roster context.');
const expected={row:main.rows[0],nik:'0000000000123456',kk:'1010101010******',name:'Pengurus Uji'};
assert.deepEqual(norm(api.actionIdentity(main.rows[0],expected)),{draft:true,evidence:true});
const originalName=main.rows[0].children[3];
// Simulate responsive redraw: name not rendered and NIK mask length changed.
main.rows[0].children.pop();
main.rows[0].children[1].text='000000000012****';
assert.equal(api.rowMatches(main.rows[0],'0000000000******','Pengurus Uji','0000000000123456'),false);
assert.deepEqual(norm(api.actionIdentity(main.rows[0],expected)),{draft:true,evidence:false});
main.rows[0].children[2].text='9999999999******';
assert.deepEqual(norm(api.actionIdentity(main.rows[0],expected)),{draft:false,evidence:false},'conflicting KK must reject even same DOM row');
main.rows[0].children[2].text='1010101010******';
main.rows[0].children[1].text='9999999999******';
assert.deepEqual(norm(api.actionIdentity(main.rows[0],expected)),{draft:false,evidence:false},'conflicting NIK must reject even same DOM row');
main.rows[0].children[1].text='000000000012****';
main.rows[0].add(originalName);
const replacement=mkTable(['AKSI','NIK','NO KK','NAMA PENGURUS'],[['','000000000012****','1010101010******','Pengurus Uji']]);body.add(replacement.table);
assert.deepEqual(norm(api.actionIdentity(replacement.rows[0],expected)),{draft:true,evidence:true},'re-rendered row identified by both IDs and name');
replacement.rows[0].children[3].text='Pengurus Lain';
assert.deepEqual(norm(api.actionIdentity(replacement.rows[0],expected)),{draft:false,evidence:false},'different source name rejected');
assert(api.sameObservedMember({name:'Anak Uji',component:'SEKOLAH',mask:'111122223333****'},{name:'Anak Uji',component:'SEKOLAH',mask:'1111222233331234'}));
assert(!api.sameObservedMember({name:'Anak Uji',component:'SEKOLAH',mask:'111122223333****'},{name:'Anak Uji',component:'SEKOLAH',mask:'1111222244441234'}));
console.log('OK · responsive redraw, mask change, wrong NIK/KK rejected, draft separated from evidence, row replacement, member reveal.');
