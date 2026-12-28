(()=>{"use strict";
const api=globalThis.PKHSiksTarget21,form=globalThis.PKHFormV221;
if(!api||!form||globalThis.__PKH_SIKS_RELAY_V221__)return;globalThis.__PKH_SIKS_RELAY_V221__=true;
let copyEpoch=0,ticket=null,candidate=null,selection=null,draftSel=null,rosterSession=null,lookupTask=null,armed=false,draftArmed=false,generation=0,notice=null,active=false,mainReady=false,lastStatus='Belum masuk halaman verifikasi komitmen',session=null,panel=null,scanTimer=null;
function status(text){
 lastStatus=text;if(!api.onPage()||!document.body)return;
 if(!notice){notice=document.createElement('div');notice.dataset.pkhAssistBadge='2.2.1';notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');Object.assign(notice.style,{position:'fixed',bottom:'10px',right:'10px',maxWidth:'min(520px, 92vw)',zIndex:'2147483647',padding:'7px 11px',borderRadius:'7px',background:'#075946',color:'#fff',font:'13px system-ui',boxShadow:'0 2px 8px #0003',pointerEvents:'none'});}
 notice.textContent='PKH-KU V2.2.1: '+text;document.body.append(notice);notice.hidden=!!panel?.isConnected;
}
function dropPanel(){panel?.remove();panel=null;session=null;if(notice)notice.hidden=false;}
function clearSelection(){generation++;ticket=null;candidate=null;selection=null;draftSel=null;rosterSession=null;lookupTask=null;armed=false;draftArmed=false;dropPanel();}
const send=(action,extra)=>chrome.runtime.sendMessage({type:'PKH_FORM_FROM_SIKS_V2',action,...extra});
function rowPayload(r){return {name:r.name,component:r.component,mask:r.mask};}
function reportDraft(r){
 if(!r?.ok){status(r?.message||'Draf belum tersimpan.');return;}
 const label=r.match==='matched'?'Cocok · '+r.groupName:r.match==='unmatched'?'Belum ada di PKH-KU — draf pemeriksaan':'NIK ganda — draf pemeriksaan';
 status('Tercatat: '+label+' · NIK anggota '+r.completeMembers+'/'+r.members+(r.conflicts?' · perlu periksa konflik':'')+(r.opened?'':' · buka Aksi'));
}
function scanRoster(){
 if(!draftSel||!draftArmed)return;
 const f=api.findRoster();
 if(!f){rosterSession=null;return;}
 if(!draftArmed||!draftSel||!api.matches(draftSel.kk,f.kk)||generation!==draftSel.generation){
   if(draftSel&&draftArmed)status('Daftar komponen belum dapat dipastikan satu keluarga. Salin NIK pengurus lalu Aksi pada baris yang sama.');
   return;
 }
 if(rosterSession?.dialog===f.dialog&&rosterSession.rows.length===f.rows.length&&rosterSession.rows.every((r,i)=>r.name===f.rows[i].name&&r.component===f.rows[i].component&&(r.mask===f.rows[i].mask||api.matches(r.mask,f.rows[i].mask))))return;
 const draft=draftSel,rows=f.rows.map(rowPayload);
 const session={dialog:f.dialog,rows:f.rows,draft,ready:false,task:null};rosterSession=session;
 status('Merekam '+rows.length+' nama dan komponen yang terlihat…');
 session.task=send('draft-roster',{draftId:draft.id,items:rows}).then(r=>{
   if(rosterSession!==session||draftSel!==draft||generation!==draft.generation)return false;
   session.ready=!!r?.ok;reportDraft(r);return session.ready;
 }).catch(()=>{if(rosterSession===session)status('Daftar belum tersimpan. Tutup dan buka Aksi kembali.');return false;});
}
async function forwardMember(t,nik){
 const s=t.roster,d=t.draft;
 if(generation!==t.generation||rosterSession!==s||draftSel!==d||!api.matches(t.mask,nik))return;
 if(!await s.task||rosterSession!==s||draftSel!==d||generation!==t.generation)return;
 try{const r=await send('draft-member',{draftId:d.id,member:rowPayload(t.member),memberNik:nik});
  if(rosterSession===s&&draftSel===d)reportDraft(r);
 }catch{if(rosterSession===s)status('NIK anggota belum tersimpan. Klik Salin pada anggota itu lagi.');}
}
function forward(t,nik){
 if(generation!==t.generation||!api.onPage()||!api.matches(t.mask,nik))return;
 candidate=t;const parent=api.parentContext(t.row,t.mask,nik);t.parent=parent;t.nik=nik;status('Mencocokkan KPM di belakang layar…');
 lookupTask=send('lookup',{nik,draftName:parent?.name}).then(r=>{
   if(generation!==t.generation||!api.onPage())return null;
   if(r?.draftId&&parent){draftSel={id:r.draftId,kk:parent.kk,row:t.row,nik,name:parent.name,generation:t.generation};reportDraft(r.draftResult);}
   else if(r?.draftError)status('Perekaman KPM belum tersimpan; periksa PKH-KU.');
   if(!r?.ok){lookupTask=null;if(!draftSel)status(r?.message||'NIK belum ditemukan.');else reportDraft(r.draftResult);queueScan();return null;}
   if(!api.rowMatches(t.row,t.mask,r.name,nik)){if(!draftArmed)status('Nama pengurus pada baris SIKS-NG belum sesuai.');lookupTask=null;armed=false;queueScan();return null;}
   selection={id:r.selectionId,row:t.row,mask:t.mask,nik,name:r.name,generation:t.generation,expires:Date.now()+29*60*1000};
   if(!draftSel)status(r?.draftError?'Perekaman belum tersimpan. Periksa PKH-KU.':'KPM cocok: '+r.name+'. Klik Aksi dan periode.');queueScan();return selection;
 }).catch(()=>{if(generation===t.generation){lookupTask=null;status('PKH-KU belum terhubung.');queueScan();}return null;});
}
function ensurePanel(found){
 if(panel?.isConnected&&found.dialog.contains(panel))return panel;
 dropPanel();
 const el=document.createElement('section');panel=el;el.dataset.pkhAssistPanel='2.2.1';el.setAttribute('aria-live','polite');
 Object.assign(el.style,{background:'#eef8f4',border:'1px solid #97c7b7',borderRadius:'8px',padding:'9px 11px',margin:'8px 12px',font:'13px system-ui',color:'#174b3b',flexShrink:'0'});
 // Put the status directly beneath the real form heading. No floating overlap.
 let anchor=found.heading;while(anchor?.parentElement&&anchor.parentElement!==found.dialog)anchor=anchor.parentElement;
 if(anchor?.parentElement===found.dialog)anchor.after(el);else found.dialog.prepend(el);
 if(notice)notice.hidden=true;
 return el;
}
function say(found,text,{clear=true}={}){
 const el=ensurePanel(found);
 if(clear)el.replaceChildren();
 const heading=document.createElement('strong');heading.textContent='Asisten Eviden V2.2.1';heading.style.display='block';
 const p=document.createElement('div');p.textContent=text;Object.assign(p.style,{marginTop:'4px',lineHeight:'1.4'});
 el.append(heading,p);lastStatus=text;return el;
}
function shortContext(context){return context.personName+' · '+context.period;}
function queueScan(){if(scanTimer!==null)return;scanTimer=setTimeout(()=>{scanTimer=null;scan();},120);}
function selectChoice(found,s,result,items,apply){
 const prompt=result.match==='confirm'?'Nama anggota belum tercatat. Cocokkan bukti asli dengan anggota formulir.':'Ada beberapa laporan dalam bulan ini. Pilih hanya bukti yang benar untuk anggota formulir.';
 const el=say(found,shortContext(s.context)+' — '+prompt);
 if(result.totalCandidates>items.length){const warning=document.createElement('div');warning.textContent='Sebagian laporan tidak dapat digunakan. Periksa arsip bila bukti yang tepat tidak ditemukan.';warning.style.marginTop='4px';el.append(warning);}
 const list=document.createElement('div');Object.assign(list.style,{display:'flex',gap:'8px',overflowX:'auto',marginTop:'7px',maxWidth:'100%'});
 const buttons=[];
 for(const [i,item] of items.entries()){
  const card=document.createElement('div');Object.assign(card.style,{flex:items.length>1?'0 0 160px':'1 1 180px',border:'1px solid #c3dacf',borderRadius:'6px',background:'#fff',padding:'7px',minWidth:0});
  const name=document.createElement('strong');name.textContent=items.length>1?'Bukti '+(i+1)+(item.personName?' · '+item.personName:''):'Bukti asli';card.append(name);
  const button=document.createElement('button');buttons.push(button);button.type='button';button.textContent=items.length>1?'Pakai bukti ini':'Konfirmasi & isi foto';Object.assign(button.style,{background:'#075946',color:'white',border:0,borderRadius:'5px',padding:'7px 9px',cursor:'pointer',marginTop:'5px',width:'100%'});
  if(item.photo){
   const img=document.createElement('img');img.alt='Foto eviden asli '+(i+1);Object.assign(img.style,{display:'block',width:'100%',height:'92px',objectFit:'contain',background:'#f0f3f0',margin:'5px 0'});
   button.disabled=true;img.addEventListener('load',()=>{if(session===s)button.disabled=false;},{once:true});img.addEventListener('error',()=>{img.alt='Foto tidak dapat ditampilkan; jangan dipilih.';button.disabled=true;},{once:true});
   img.src=item.photo;card.append(img);
  }
  const note=document.createElement('div');note.textContent=item.note||'Catatan belum tercatat.';Object.assign(note.style,{fontSize:'12px',lineHeight:'1.3',maxHeight:'48px',overflowY:'auto'});card.append(note,button);
  button.addEventListener('click',e=>{if(!e.isTrusted||session!==s||s.applying||!valid(s))return;for(const b of buttons)b.disabled=true;void apply(item);},{once:true});list.append(card);
 }
 el.append(list);
}
function valid(s){return api.onPage()&&session===s&&generation===s.generation&&selection===s.selection&&!!s.selection&&armed&&Date.now()<s.selection.expires&&form.same(s.context,form.getContext(s.context.dialog))&&form.selectedChoice(s.context.dialog)==='yes';}
async function prepare(found,s){
 if(!valid(s))return;
 say(found,shortContext(s.context)+' — mencari eviden asli di PKH-KU…');
 let result;
 try{result=await send('prepare',{selectionId:s.selection.id,personName:s.context.personName,period:s.context.period,componentType:s.context.componentType,allowChoices:true});}
 catch{if(valid(s))say(found,'Koneksi PKH-KU belum merespons. Tutup dan buka kembali formulir.');return;}
 if(!valid(s))return;
 if(!result?.ok){say(found,shortContext(s.context)+' — '+(result?.message||'Eviden belum ditemukan.'));return;}
 if(result.period!==s.context.period||result.requestedPerson!==s.context.personName||result.kpmName!==s.selection.name||!['exact','confirm','choose'].includes(result.match)){say(found,'Konteks eviden berubah. Tidak ada pengisian.');return;}
 const allowed=item=>!!item&&(!item.personName||String(item.personName).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()===s.context.personName.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase())&&typeof item.note==='string'&&item.note.length<=250&&typeof item.photo==='string'&&(!item.photo||/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(item.photo));
 const apply=async(item)=>{
  if(!allowed(item)||!valid(s)||s.applying)return;s.applying=true;
  say(found,'Menyiapkan bukti asli '+shortContext(s.context)+'…');
  let r;try{r=await form.fill(s.context,item,()=>valid(s));}catch{if(valid(s))say(found,'Pengisian gagal. Tidak ada penyimpanan otomatis.');return;}
  if(r.stale||!valid(s))return;
  const notes=r.noteFilled?'catatan terisi':r.noteExisting?'catatan yang sudah diisi dipertahankan':item.note?'catatan belum masuk':'catatan asli kosong — isi sesuai kegiatan nyata';
  const photo=r.photoFilled?'foto dipasang pada input unggah':r.photoExisting?'foto yang ada dipertahankan':item.photo?'foto belum masuk; periksa input unggah':'foto belum tersedia';
  say(found,shortContext(s.context)+' — '+photo+'; '+notes+'. Periksa tampilan foto, tanggal, dan catatan sebelum Simpan.');
 };
 if(result.match==='exact'&&result.personName&&allowed(result)){await apply(result);return;}
 const items=(result.match==='choose'&&Array.isArray(result.choices)?result.choices:[result]).filter(allowed).slice(0,6);
 if(!items.length){say(found,'Eviden ditemukan, tetapi isinya tidak dapat digunakan.');return;}
 selectChoice(found,s,result,items,apply);
}
function scan(){
 if(!active||!mainReady||!api.onPage())return;
 scanRoster();
 const found=form.findForm();
 if(!found){if(panel||session)dropPanel();return;}
 // Recognition and feedback do not depend on a particular DOM click handler.
 if(!panel?.isConnected||!found.dialog.contains(panel))ensurePanel(found);
 const ctx=form.getContext(found.dialog,false);
 const reason=ctx?.reason||(!ctx?'Form upload ditemukan, tetapi konteksnya belum terbaca.':'');
 if(reason){if(session?.key!==reason){session={key:reason};say(found,reason);}return;}
 if(!selection||!armed){
  const reason=lookupTask&&!selection?'Mencocokkan NIK pengurus…':selection?'KPM cocok, tetapi Aksi pada baris yang sama belum terdeteksi.':'NIK pengurus belum dipilih. Salin NIK pada tabel terlebih dahulu.';
  if(session?.key!==reason){session={key:reason};say(found,reason);}return;
 }
 const key=selection.id+'|'+ctx.personName+'|'+ctx.period+'|'+ctx.componentType+'|'+ctx.choice;
 if(session?.key===key&&session?.context?.dialog===found.dialog)return;
 const s={key,context:ctx,generation,selection,applying:false};session=s;
 if(ctx.choice!=='yes'){say(found,ctx.choice==='no'?'Tidak Komitmen dipilih. Asisten tidak mengisi bukti; periksa draf yang mungkin sudah ada.':'Pilih Komitmen untuk menyiapkan bukti.');return;}
 // After a trusted same-row Action and user-opened period, an already selected
 // affirmative radio is sufficient to prepare the draft; no automatic Save.
 void prepare(found,s);
}
window.addEventListener('click',event=>{
 if(!event.isTrusted||!api.onPage())return;
 copyEpoch++;
 // Inside the upload dialog, period detection and affirmative state are
 // handled by scan, including an already selected radio and keyboard input.
 const current=form.findForm();
 if(current?.dialog.contains(event.target)){queueScan();return;}
 const row=api.rowOf(event),hit=api.inspectClick(event);
 if(hit.member){
   if(!draftSel||!rosterSession||hit.member.dialog!==rosterSession.dialog||!api.matches(draftSel.kk,hit.member.kk)){
     queueScan();return;
   }
   // Use the original observed masked row even after the official copy reveals
   // the complete NIK in the UI. A new/ambiguous row is never guessed.
   const candidates=rosterSession.rows.filter(r=>api.sameObservedMember(r,hit.member));
   if(candidates.length!==1){status('Baris anggota berubah. Tutup dan buka Aksi kembali.');return;}
   const member=candidates[0];
   ticket={kind:'member',mask:member.mask,member,roster:rosterSession,draft:draftSel,at:Date.now(),generation,copyEpoch};
   const t=ticket;status('Menunggu salinan resmi NIK anggota…');
   setTimeout(()=>{if(ticket===t){ticket=null;status('NIK anggota belum diterima. Klik ikon Salin anggota.');}},2600);return;
 }
 if(hit.code==='roster-other'){queueScan();return;}
 if(hit.mask){
  if(!api.isKpmRow(row)){status('Kolom bukan NIK pengurus yang dapat dipastikan.');return;}
  clearSelection();ticket={mask:hit.mask,row,at:Date.now(),generation,copyEpoch};const t=ticket;
  status('Menunggu salinan resmi NIK…');setTimeout(()=>{if(ticket===t){ticket=null;status('Salinan NIK belum diterima. Klik ikon salin NIK.');}},2600);return;
 }
 if(row){
  const selectedRow=selection?.row||candidate?.row||ticket?.row;
  if(selectedRow&&api.isAction(event,row)){
   const expected=(draftSel||candidate?.parent&&candidate.nik)?{
      row:draftSel?.row||candidate.row,nik:draftSel?.nik||candidate.nik,kk:draftSel?.kk||candidate.parent.kk,name:draftSel?.name||candidate.parent.name
   }:null;
   const checked=expected?api.actionIdentity(row,expected):{draft:false,evidence:false};
   const exactEvidence=!!selection&&row===selectedRow&&api.rowMatches(row,selection.mask,selection.name,selection.nik);
   // Recorder and evidence authorization are independent. Never use a draft-only
   // identity to autofill a form.
   if(checked.draft||exactEvidence||!selection&&!expected&&row===selectedRow){
     if(selection)selection.row=row;
     if(candidate)candidate.row=row;
     if(draftSel)draftSel.row=row;
     draftArmed=checked.draft;
     armed=exactEvidence||checked.evidence||!selection&&!expected&&row===selectedRow;
     rosterSession=null;dropPanel();
     status(draftArmed?'Aksi pada keluarga terpilih; membaca daftar komponen…':'Aksi KPM cocok; pilih periode.');
     queueScan();return;
   }
   clearSelection();status('Identitas pada baris Aksi belum sesuai. Salin NIK pengurus kembali.');return;
  }
  if(selectedRow&&row!==selectedRow&&api.isKpmRow(row)){clearSelection();status('KPM berubah. Klik ikon salin NIK pada baris baru.');}
 }
 queueScan();
},true);
window.addEventListener('change',event=>{if(event.isTrusted&&api.onPage())queueScan();},true);
window.addEventListener('message',async event=>{
 if(event.source!==window||event.origin!==location.origin||!api.onPage())return;
 const m=event.data,t=ticket;if(m?.channel!=='PKH-SIKS-BRIDGE-221')return;
 if(m.type==='main-ready-v221'&&!mainReady){mainReady=true;status('Aktif — klik ikon salin NIK.');queueScan();return;}
 if(!t||t.copyEpoch!==copyEpoch||Date.now()-t.at>2500)return;
 if(m.type==='official-nik-copy'&&api.matches(t.mask,m.nik)){ticket=null;t.kind==='member'?void forwardMember(t,m.nik):forward(t,m.nik);return;}
 if(m.type!=='official-legacy-copy')return;
 ticket=null;
 try{const nik=(await navigator.clipboard.readText()).trim();if(generation===t.generation&&t.copyEpoch===copyEpoch&&api.onPage()&&Date.now()-t.at<10000&&api.matches(t.mask,nik)){t.kind==='member'?void forwardMember(t,nik):forward(t,nik);}else status('Salinan tidak sesuai NIK yang diklik.');}
 catch{if(generation===t.generation)status('Izin papan klip diperlukan untuk salinan NIK resmi.');}
});
function routeCheck(){
 const now=api.onPage();
 if(now&&!active&&document.body){active=true;mainReady=false;status('Memeriksa penghubung…');}
 else if(!now&&active){active=false;mainReady=false;clearSelection();notice?.remove();notice=null;lastStatus='Belum masuk halaman verifikasi komitmen';}
 if(active&&!mainReady)window.postMessage({channel:'PKH-SIKS-BRIDGE-221',type:'probe-main-v221'},location.origin);
 if(active&&mainReady)queueScan();
}
routeCheck();if(document.readyState==='loading')window.addEventListener('DOMContentLoaded',routeCheck,{once:true});setInterval(routeCheck,500);
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||m?.type!=='PKH_SIKS_SENDER_CHECK_V2')return;
 reply({active:api.onPage()&&active&&mainReady,present:active,route:api.onPage()?'verifikasi':'lain',status:lastStatus,version:'2.2.1'});
});
})();
