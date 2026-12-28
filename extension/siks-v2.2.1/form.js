(()=>{"use strict";
if(globalThis.PKHFormV221)return;
const months=['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'];
const clean=s=>String(s??'').normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/\s+/g,' ');
function parseTitle(title){
 const m=/^Form Upload Laporan Komponen\s+(LANSIA|AUD|ANAK USIA DINI|BALITA)\s*[-–—]\s*(.+?)\s*[-–—]\s*([a-z]+)(?:\s+(20\d\d))?$/i.exec(clean(title));
 if(!m)return null;
 const month=months.indexOf(m[3].toLowerCase())+1,personName=clean(m[2]);
 if(month<1||!personName||personName.length>120)return null;
 return {componentType:m[1].toUpperCase()==='LANSIA'?'LANSIA':'AUD',personName,month,year:m[4]||''};
}
function parseDate(v){
 const t=clean(v);let m=/^(20\d\d)-(\d{2})-(\d{2})(?:T.*)?$/.exec(t);
 if(m)return {year:m[1],month:+m[2]};
 m=/^(\d{1,2})[\/-](\d{1,2})[\/-](20\d\d)$/.exec(t);
 return m?{year:m[3],month:+m[2]}:null;
}
const visible=e=>!!e?.isConnected&&!!e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).display!=='none';
function labels(input){
 const texts=[input.getAttribute('aria-label'),...Array.from(input.labels||[],l=>l.innerText)];
 const ids=(input.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean);
 for(const id of ids)texts.push(document.getElementById(id)?.innerText);
 texts.push(input.closest('label,[role="radio"]')?.innerText);
 // Some UI libraries put the label in an adjacent span in a small wrapper.
 const p=input.parentElement;if(p){texts.push(p.innerText);if(p.parentElement?.querySelectorAll('input,[role="radio"]').length===1)texts.push(p.parentElement.innerText);}
 return texts.map(clean).filter(Boolean);
}
function radioKind(input){const t=labels(input);if(t.some(s=>/^Tidak Komitmen$/i.test(s)))return 'no';if(t.some(s=>/^(?:Sudah )?Komitmen$/i.test(s)))return 'yes';return '';}
const radioSelector='input[type="radio"],[role="radio"]';
function choice(event){
 const target=event.target?.closest?event.target:event.target?.parentElement;
 if(!target)return '';
 const radio=target.closest(radioSelector)||target.closest('label')?.control||target.closest('label')?.querySelector(radioSelector);
 if(radio)return radioKind(radio);
 for(let e=target,i=0;e&&i<4;e=e.parentElement,i++){
   const t=clean(e.innerText);if(!/^(?:(?:Tidak|Sudah) )?Komitmen$/i.test(t))continue;
   const r=e.querySelectorAll(radioSelector);
   if(r.length===1)return radioKind(r[0])||(/^Tidak/i.test(t)?'no':'yes');
 }
 return '';
}
function titleNodes(root){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),hits=[];let n,i=0;
 while((n=walker.nextNode())&&++i<50000){
  if(!/^Form\s+Upload\s+Laporan\s+Komponen/i.test(n.nodeValue.trim()))continue;
  let e=n.parentElement,t=parseTitle(n.nodeValue)||parseTitle(e.innerText);
  for(let j=0;!t&&e.parentElement&&j<3;j++){e=e.parentElement;t=parseTitle(e.innerText);}
  if(t&&visible(e)&&!e.closest('[aria-hidden="true"],[data-pkh-assist-panel]')&&!hits.some(h=>h.element===e))hits.push({element:e,title:t});
 }
 return hits;
}
const semanticDialog='[role="dialog"],dialog,.MuiDialog-paper,.v-dialog,.modal-content,.mat-mdc-dialog-surface';
function findForm(root=document.body){
 if(!root)return null;
 const hits=titleNodes(root);
 if(hits.length!==1)return null;
 const {element,title}=hits[0];
 // Prefer the actual upload dialog; the component-selection dialog may still
 // be open underneath. Do not bind to the table or a hidden previous form.
 const semantic=element.closest(semanticDialog);
 if(semantic&&visible(semantic)&&titleNodes(semantic).length===1)return {dialog:semantic,title,heading:element};
 for(let e=element,i=0;e&&e!==document.body&&i<15;e=e.parentElement,i++){
  if(e.querySelector(radioSelector)&&e.querySelector('textarea,input[type="file"]')&&titleNodes(e).length===1)return {dialog:e,title,heading:element};
 }
 return null;
}
function dialogFor(event){
 const found=findForm();const target=event.target?.closest?event.target:event.target?.parentElement;
 return found&&target&&found.dialog.contains(target)?found.dialog:null;
}
const checked=r=>r.checked===true||r.getAttribute('aria-checked')==='true';
function selectedChoice(dialog){
 const radios=[...dialog.querySelectorAll(radioSelector)].filter(checked);
 const kinds=[...new Set(radios.map(radioKind).filter(Boolean))];
 return kinds.length===1?kinds[0]:'';
}
function dateContext(dialog,t){
 const inputs=[...dialog.querySelectorAll('input:not([type="radio"]):not([type="file"]):not([type="hidden"])')].filter(visible);
 const labelled=inputs.filter(i=>i.type==='date'||labels(i).some(s=>/Tanggal Kegiatan KPM/i.test(s)));
 const plausible=labelled.length?labelled:inputs.filter(i=>parseDate(i.value));
 if(plausible.length>1)return {reason:'Ada beberapa isian tanggal; periode belum pasti.'};
 let date=plausible.length===1?parseDate(plausible[0].value):null;
 // MUI date pickers may use visible editable date sections rather than one input.
 if(!date){
  const groups=[...dialog.querySelectorAll('[role="group"],[role="spinbutton"],[contenteditable="true"]')].filter(visible);
  const values=groups.map(e=>parseDate(e.innerText)||parseDate(e.getAttribute('aria-valuetext'))).filter(Boolean);
  const uniques=[...new Set(values.map(x=>x.year+'-'+x.month))];
  if(uniques.length===1)date=values[0];
  if(uniques.length>1)return {reason:'Tanggal kegiatan belum pasti.'};
 }
 if(date&&date.month!==t.month||t.year&&date&&t.year!==date.year)return {reason:'Tanggal kegiatan tidak sesuai bulan formulir.'};
 const year=t.year||date?.year;
 if(!year)return {reason:'Tahun periode belum terbaca. Periksa tanggal kegiatan.'};
 return {period:year+'-'+String(t.month).padStart(2,'0')};
}
function getContext(dialog,requiredYes=true){
 if(!visible(dialog))return null;
 const titles=titleNodes(dialog);if(titles.length!==1)return null;
 const t=titles[0].title,choice=selectedChoice(dialog),date=dateContext(dialog,t);
 if(date.reason)return {dialog,choice,reason:date.reason,title:t};
 if(requiredYes&&choice!=='yes')return null;
 const notes=[...dialog.querySelectorAll('textarea')].filter(visible);
 const labelledNotes=notes.filter(i=>labels(i).some(s=>/Catatan Laporan/i.test(s)));
 const targetNotes=labelledNotes.length?labelledNotes:notes;
 const fileInputs=[...dialog.querySelectorAll('input[type="file"]')].filter(i=>!i.disabled&&(!i.accept||/image|jpg|jpeg|png/i.test(i.accept)));
 // Absence of the file input must not prevent recognition or note insertion.
 // Do not select a file field if the form exposes more than one possible target.
 return {dialog,choice,componentType:t.componentType,personName:t.personName,period:date.period,noteInput:targetNotes.length===1?targetNotes[0]:null,fileInput:fileInputs.length===1?fileInputs[0]:null,title:t};
}
const same=(a,b)=>!!a&&!!b&&!a.reason&&!b.reason&&a.dialog===b.dialog&&a.personName===b.personName&&a.period===b.period&&a.componentType===b.componentType;
async function photoFile(src){
 if(typeof src!=='string'||src.length>12000000||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(src))return null;
 const [header,base64]=src.split(','),mime=header.slice(5,header.indexOf(';'));
 let blob=new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:mime});
 // Decode even small existing files before accepting the genuine archived photo.
 const bitmap=await createImageBitmap(blob);
 try{
  if(!bitmap.width||!bitmap.height)return null;
  if(blob.size>500000||!['image/jpeg','image/png'].includes(blob.type)){
   const canvas=document.createElement('canvas');
   for(const edge of [1800,1400,1100,850,650,480]){
    const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');if(!ctx)return null;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.85,.72,.58,.45]){
     blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
     if(blob&&blob.size<=500000&&blob.type==='image/jpeg')break;
    }
    if(blob&&blob.size<=500000&&blob.type==='image/jpeg')break;
   }
  }
  if(!blob||blob.size>500000||!['image/jpeg','image/png'].includes(blob.type))return null;
  return new File([blob],'Eviden-PKH-KU.'+(blob.type==='image/png'?'png':'jpg'),{type:blob.type});
 }finally{bitmap.close();}
}
async function fill(context,result,valid){
 let file=null,photoError=false;
 if(result.photo)try{file=await photoFile(result.photo);photoError=!file;}catch{photoError=true;}
 if(!valid())return {stale:true};
 const c=getContext(context.dialog);if(!same(context,c))return {stale:true};
 const note=c.noteInput,upload=c.fileInput;
 let noteFilled=false,photoFilled=false,noteExisting=!!note?.value?.trim(),photoExisting=!!upload?.files?.length;
 if(note&&result.note&&!noteExisting&&!note.disabled&&!note.readOnly&&result.note.length<=Math.min(250,note.maxLength>0?note.maxLength:250)){
  try{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(note,result.note);note.dispatchEvent(new Event('input',{bubbles:true}));note.dispatchEvent(new Event('change',{bubbles:true}));noteFilled=note.value===result.note;}catch{}
 }
 if(file&&upload&&!photoExisting&&valid()&&same(context,getContext(context.dialog))){
  try{const dt=new DataTransfer();dt.items.add(file);upload.files=dt.files;upload.dispatchEvent(new Event('input',{bubbles:true}));upload.dispatchEvent(new Event('change',{bubbles:true}));photoFilled=upload.files?.[0]?.size===file.size;}catch{photoError=true;}
 }
 return {noteFilled,photoFilled,noteExisting,photoExisting,photoError:photoError||!!file&&!upload,noteFieldMissing:!note,fileFieldMissing:!upload};
}
globalThis.PKHFormV221=Object.freeze({parseTitle,parseDate,choice,findForm,dialogFor,getContext,selectedChoice,same,photoFile,fill});
})();
