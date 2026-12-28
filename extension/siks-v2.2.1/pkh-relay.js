(()=>{"use strict";
const origin='https://pkh-ku.pkhkuok.workers.dev',channel='PKH-FORM-EVIDENCE-2';if(location.origin!==origin||globalThis.__PKH_PROVIDER_RELAY_V221__)return;globalThis.__PKH_PROVIDER_RELAY_V221__=true;
let token=null;const pending=new Map();
const emit=(type,extra={})=>window.postMessage({channel,type,...extra},origin);
function reset(){for(const p of pending.values()){clearTimeout(p.timer);p.reply({ok:false,code:'session',message:'Sesi Pendamping berubah.'});}pending.clear();}
window.addEventListener('message',e=>{
 if(e.source!==window||e.origin!==origin||e.data?.channel!==channel)return;
 const m=e.data;
 if(m.type==='provider-online'&&typeof m.token==='string'&&m.token.length>=16){if(token!==m.token)reset();token=m.token;return;}
 if(m.type==='provider-offline'&&m.token===token){token=null;reset();return;}
 if(m.type!=='form-response'||m.token!==token)return;
 const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);p.reply(m.result);
});
emit('provider-probe');
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==chrome.runtime.id)return;
 if(m?.type==='PKH_FORM_CHECK_V2'){if(token){reply({ready:true});return;}emit('provider-probe');setTimeout(()=>reply({ready:!!token}),180);return true;}
 if(m?.type!=='PKH_FORM_REQUEST_V2')return;
 if(!token||!['lookup','prepare','clear','draft-roster','draft-member'].includes(m.action)){reply({ok:false,code:'session',message:'Buka PKH-KU dan masuk sebagai Pendamping.'});return;}
 const id=crypto.randomUUID(),timer=setTimeout(()=>{pending.delete(id);reply({ok:false,code:'timeout',message:'PKH-KU belum merespons.'});},25000);
 pending.set(id,{reply,timer});
 emit('form-request',{token,id,action:m.action,nik:m.nik,selectionId:m.selectionId,personName:m.personName,period:m.period,componentType:m.componentType,allowChoices:m.allowChoices===true,draftName:m.draftName,draftId:m.draftId,items:m.items,member:m.member,memberNik:m.memberNik});return true;
});
})();
