(()=>{"use strict";
const api=globalThis.PKHSiksTarget21;if(!api||globalThis.__PKH_SIKS_MAIN_V221__)return;globalThis.__PKH_SIKS_MAIN_V221__=true;
let pending=null,installed=false,modern=false,legacy=false;
window.addEventListener('click',event=>{if(!api.onPage()){pending=null;return;}const mask=api.clickMask(event);pending=mask?{mask,at:Date.now()}:null;},true);
function deliver(ticket,raw){
  if(!ticket||ticket!==pending||!api.onPage()||Date.now()-ticket.at>2500)return;
  const nik=typeof raw==='string'?raw.trim():'';
  if(!api.matches(ticket.mask,nik))return;
  pending=null;
  window.postMessage({channel:'PKH-SIKS-BRIDGE-221',type:'official-nik-copy',nik},location.origin);
}
function installHooks(){
 if(installed||!api.onPage())return;
 installed=true;
// Observe a successful original Clipboard API write within a trusted NIK click.
// No clipboardRead, background scraping, hidden values, or replacement of the original operation.
try{
  const clipboard=navigator.clipboard, original=clipboard?.writeText;
  if(typeof original==='function'){
    clipboard.writeText=function(value){
      const ticket=pending;
      const result=Reflect.apply(original,this,arguments);
      if(ticket&&typeof value==='string'&&api.matches(ticket.mask,value.trim())){
        Promise.resolve(result).then(()=>deliver(ticket,value),()=>{});
      }
      return result;
    };
    modern=clipboard.writeText!==original;
  }
}catch{/* preserve official site if method cannot be wrapped */}
// Legacy SIKS copy (e.g. Angular CDK): only signal a successful original copy
// command. The isolated relay may read the clipboard once, under normal site permission.
try{
 const original=document.execCommand;
 if(typeof original==='function'){
   document.execCommand=function(command){
     const ticket=pending;
     const result=Reflect.apply(original,this,arguments);
     if(result===true&&typeof command==='string'&&command.toLowerCase()==='copy'&&ticket&&ticket===pending&&api.onPage()&&Date.now()-ticket.at<=2500){
       pending=null;
       window.postMessage({channel:'PKH-SIKS-BRIDGE-221',type:'official-legacy-copy'},location.origin);
     }
     return result;
   };
   legacy=document.execCommand!==original;
 }
}catch{/* do not interfere with the official page */}
}
installHooks();
// Check only the URL for SPA navigation; no content reads outside the target route.
if(!installed){const routeTimer=setInterval(()=>{installHooks();if(installed)clearInterval(routeTimer);},500);}
window.addEventListener("popstate",installHooks);
window.addEventListener("message",event=>{
 if(event.source!==window||event.origin!==location.origin||!api.onPage())return;
 const m=event.data;if(m?.channel!=="PKH-SIKS-BRIDGE-221")return;

 if(m.type!=="probe-main-v221")return;
 installHooks();
 window.postMessage({channel:"PKH-SIKS-BRIDGE-221",type:"main-ready-v221",modern,legacy},location.origin);
});
// A custom trusted copy event carrying explicit plain text is also supported.
window.addEventListener('copy',event=>{
  const ticket=pending;
  if(api.onPage()&&event.isTrusted&&event.defaultPrevented&&ticket){
    const value=event.clipboardData?.getData('text/plain')||'';
    deliver(ticket,value);
  }
});
})();

