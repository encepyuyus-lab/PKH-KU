"use strict";
const pkh='https://pkh-ku.pkhkuok.workers.dev/*';
const siks='https://siks.kemensos.go.id/*';
function validSender(sender){
 try{const u=new URL(sender.url);return sender.frameId===0&&u.origin==='https://siks.kemensos.go.id'&&u.pathname.replace(/\/$/,'')==='/pkh/bnba-pendamping-verifikasi-komitmen';}catch{return false;}
}
const short=(s,max)=>typeof s==='string'&&s.length>0&&s.length<=max;
const row=r=>r&&short(r.name,120)&&short(r.component,80)&&short(r.mask,25)&&(/^[0-9]{6,15}[*]{1,10}$/.test(r.mask)||/^[0-9]{16}$/.test(r.mask));
const valid=m=>m.action==='lookup'?typeof m.nik==='string'&&/^\d{16}$/.test(m.nik)&&(!m.draftName||short(m.draftName,160)):
 m.action==='draft-roster'?short(m.draftId,80)&&Array.isArray(m.items)&&m.items.length>0&&m.items.length<=100&&m.items.every(row):
 m.action==='draft-member'?short(m.draftId,80)&&row(m.member)&&typeof m.memberNik==='string'&&/^\d{16}$/.test(m.memberNik):
 m.action==='prepare'?typeof m.selectionId==='string'&&m.selectionId.length>=16&&typeof m.personName==='string'&&m.personName.length<=120&&/^20\d\d-(0[1-9]|1[0-2])$/.test(m.period)&&['LANSIA','AUD'].includes(m.componentType):false;
async function forward(m){
 const tabs=await chrome.tabs.query({url:pkh});
 const results=await Promise.all(tabs.filter(t=>Number.isInteger(t.id)).map(async t=>{
   try{const r=await chrome.tabs.sendMessage(t.id,{type:'PKH_FORM_CHECK_V2'},{frameId:0});return r?.ready?t.id:null;}catch{return null;}
 }));
 const target=results.filter(x=>x!==null);
 if(target.length!==1)return {ok:false,message:target.length?'Sisakan satu tab PKH-KU yang masuk sebagai Pendamping.':'Masuk ke PKH-KU sebagai Pendamping dan biarkan tab terbuka.'};
 try{return await chrome.tabs.sendMessage(target[0],{type:'PKH_FORM_REQUEST_V2',action:m.action,nik:m.action==='lookup'?m.nik:undefined,selectionId:m.selectionId,personName:m.personName,period:m.period,componentType:m.componentType,allowChoices:m.allowChoices===true,draftName:m.draftName,draftId:m.draftId,items:m.items,member:m.member,memberNik:m.memberNik},{frameId:0});}catch{return {ok:false,message:'Sesi PKH-KU belum dapat dihubungi.'};}
}
async function inspectTabs(pattern,type){
 const tabs=await chrome.tabs.query({url:pattern});
 const results=await Promise.all(tabs.filter(t=>Number.isInteger(t.id)).map(async t=>{
   try{return {reply:await chrome.tabs.sendMessage(t.id,{type},{frameId:0})};}catch(error){return {error:String(error?.message||error).slice(0,200)};}
 }));
 return {count:tabs.length,replies:results.map(x=>x.reply).filter(Boolean),error:results.find(x=>x.error)?.error||''};
}
async function diagnostics(){
 const [p,s]=await Promise.all([inspectTabs(pkh,'PKH_FORM_CHECK_V2'),inspectTabs(siks,'PKH_SIKS_SENDER_CHECK_V2')]);
 const active=s.replies.filter(r=>r.active===true&&r.version==='2.2.0');
 return {pkhTabs:p.count,pkhReady:p.replies.filter(r=>r.ready===true).length,siksTabs:s.count,siksActive:active.length,siksStatus:String(active[0]?.status||s.replies.find(r=>r.present)?.status||s.error||'').slice(0,200)};
}
function validPkh(sender){
 try{return sender.frameId===0&&new URL(sender.url).origin==='https://pkh-ku.pkhkuok.workers.dev';}catch{return false;}
}
function isPopup(sender){return sender.id===chrome.runtime.id&&sender.url===chrome.runtime.getURL('status.html');}
function exactSiks(url){
 try{const u=new URL(url);return u.origin==='https://siks.kemensos.go.id'&&u.pathname.replace(/\/$/,'')==='/pkh/bnba-pendamping-verifikasi-komitmen';}catch{return false;}
}
async function activateSiks(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!Number.isInteger(tab?.id)||!exactSiks(tab.url))return {ok:false,message:'Buka halaman verifikasi komitmen SIKS-NG sebagai tab aktif, lalu klik Aktivasi.'};
 const target={tabId:tab.id,frameIds:[0]};
 try{
   // Standard Chrome extension injection. No attempt to evade host permissions,
   // enterprise policy, page origin, or user controls.
   const [probe]=await chrome.scripting.executeScript({target,world:'ISOLATED',func:()=>({ok:location.origin==='https://siks.kemensos.go.id'&&location.pathname.replace(/\/$/,'')==='/pkh/bnba-pendamping-verifikasi-komitmen'})});
   if(probe?.result?.ok!==true)return {ok:false,message:'Tab berubah atau bukan halaman target; aktivasi dibatalkan.'};
   const current=await chrome.tabs.get(tab.id);
   if(!exactSiks(current.url))return {ok:false,message:'Alamat berubah; aktivasi dibatalkan.'};
   await chrome.scripting.executeScript({target,world:'MAIN',files:['target.js','siks-main.js']});
   await chrome.scripting.executeScript({target,world:'ISOLATED',files:['target.js','form.js','siks-relay.js']});
   let last=null;
   for(let i=0;i<5;i++){
     await new Promise(resolve=>setTimeout(resolve,400));
     try{last=await chrome.tabs.sendMessage(tab.id,{type:'PKH_SIKS_SENDER_CHECK_V2'},{frameId:0});}catch(error){last={error:String(error?.message||error).slice(0,200)};}
     if(last?.active===true&&last.version==='2.2.0')return {ok:true,message:'Skrip SIKS-NG aktif. Klik ikon salin NIK untuk uji.'};
   }
   return {ok:false,message:'Chrome mengizinkan aktivasi, tetapi belum ada konfirmasi pengamat salin: '+String(last?.status||last?.error||'tidak ada respons').slice(0,180)};
 }catch(error){
   return {ok:false,message:'Chrome menolak atau tidak dapat menjalankan skrip: '+String(error?.message||error).slice(0,200)};
 }
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(m?.type==='PKH_SIKS_ACTIVATE_V3'){
   if(!isPopup(sender)){reply({ok:false,message:'Permintaan tidak diizinkan.'});return;}
   activateSiks().then(reply,error=>reply({ok:false,message:String(error?.message||error).slice(0,200)}));return true;
 }
 if(m?.type==='PKH_BRIDGE_DIAG_V2'){
   if(!validPkh(sender)&&!isPopup(sender)){reply({ok:false});return;}
   diagnostics().then(reply,()=>reply({ok:false}));return true;
 }
 if(m?.type!=='PKH_FORM_FROM_SIKS_V2')return;
 if(!validSender(sender)||!valid(m)){reply({ok:false,reason:'invalid'});return;}
 forward(m).then(reply,()=>reply({ok:false,reason:'closed'}));return true;
});
