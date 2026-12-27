import {normEvidence as norm,evidenceKind as kind,evidencePolicy,eligibleEvidence,evidencePhoto} from './asisten-active.js';
// Read-only provider for the local SIKS-NG form extension; no server mutations.
const CHANNEL='PKH-FORM-EVIDENCE-2';
const validPeriod=v=>typeof v==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const validNik=v=>typeof v==='string'&&/^\d{16}$/.test(v);
const safeText=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():'';

export function createFormLookup(call,{uuid=()=>crypto.randomUUID(),clock=()=>Date.now(),onPreview=()=>{},recording=()=>false,onDraft=()=>{}}={}){
 let active=null,draft=null,revision=0,preparation=0,disposed=false;
 const preview=(event)=>{try{onPreview(event);}catch{}};
 const fail=(code,message)=>({ok:false,code,message});
 async function lookup(nik, draftName=''){
   const rev=++revision;active=null;draft=null;preparation++;
   if(disposed)return fail('stale','Sesi telah ditutup.');
   preview({type:'lookup-start'});
   let draftResult=null, draftId=null;
   if(recording()&&validNik(nik)&&safeText(draftName,160)){
     try{
       const r=await call('recordSiksDraft',{action:'kpm',nik,name:safeText(draftName,160)});
       if(disposed||rev!==revision)return fail('stale','Pilihan KPM sudah berubah.');
       if(r?.ok!==true)throw Error('Draf belum tersimpan');
       draftId=uuid();draft={id:draftId,nik,expires:clock()+30*60*1000};draftResult=r;onDraft(r);
     }catch{if(disposed||rev!==revision)return fail('stale','Pilihan KPM sudah berubah.');onDraft({error:true});}
   }
   const d=draftId?{draftId,draftResult}:recording()?{draftError:true}:{};
   return {...await find(nik,rev),...d};
 }
 async function find(nik,rev){
   if(disposed||rev!==revision)return fail("stale","Sesi telah berubah.");
   const rejected=(code,message)=>{if(!disposed&&rev===revision)preview({type:'lookup-failed',message});return fail(code,message);};
   if(!validNik(nik))return rejected('invalid','NIK lengkap 16 digit diperlukan.');
   let rows;try{rows=await call('getKpmDirectory',{});}catch{return rejected('load','Daftar KPM belum dapat dimuat.');}
   if(disposed||rev!==revision)return fail('stale','Pilihan KPM sudah berubah.');
   const matches=rows.filter(r=>String(r.nik??'').trim()===nik);
   if(matches.length!==1)return rejected(matches.length?'duplicate':'not-found',matches.length?'NIK terdaftar ganda.':'NIK tidak ditemukan pada daftar Pendamping.');
   const row=matches[0];if(!row.kpmId||!safeText(row.name,160))return rejected('invalid','Identitas pengurus belum lengkap.');active={id:uuid(),kpmId:row.kpmId,nik,name:safeText(row.name,160),group:safeText(row.groupName,120),expires:clock()+30*60*1000};
   preview({type:'lookup-match',row,directory:rows});
   return {ok:true,selectionId:active.id,name:active.name,groupName:active.group};
 }
 async function prepare(request){
   const a=active,rev=revision,prep=++preparation;
   if(disposed||!a||a.expires<clock()||request.selectionId!==a.id)return fail('expired','Salin ulang NIK pengurus pada SIKS-NG.');
   const person=safeText(request.personName,120),period=request.period,type=request.componentType;
   if(!person||!validPeriod(period)||!['LANSIA','AUD'].includes(type))return fail('context','Anggota, komponen atau periode formulir belum pasti.');
   // This is the visible member of this form, not a complete roster. Record
   // independently of photo availability or confirmation, never in the SIKS reply.
   preview({type:'member-observed',kpmId:a.kpmId,nik:a.nik,period,personName:person,componentType:type});
   const rows=await call('evidenceMonth',a.kpmId,period);
   if(disposed||active!==a||rev!==revision||prep!==preparation||a.expires<clock())return fail('stale','KPM telah berubah.');
   if(rows.some(r=>r.kpmId!==a.kpmId||r.period!==period))return fail('scope','Laporan berada di luar konteks yang dipilih.');
   preview({type:'prepare-month',kpmId:a.kpmId,period,rows,personName:person,componentType:type});
   const candidates=evidencePolicy(rows).candidates.filter(r=>kind(r.component)===type);
   const exact=candidates.filter(r=>norm(r.personName)===norm(person));
   const unknown=candidates.filter(r=>!norm(r.personName));
   const base={ok:true,kpmName:a.name,requestedPerson:person,period};
   function material(record){
     if(!eligibleEvidence(record))return null;
     const note=typeof record.notes==='string'?record.notes.trim():'';
     const photo=evidencePhoto(record);
     if(!note&&!photo)return null;
     return {personName:safeText(record.personName,120),component:safeText(record.component,80),note:note.length<=250?note:'',noteTooLong:note.length>250,photo};
   }
   // A unique exact name retains the previous automatic behavior.
   // Older archives without member names require explicit human selection;
   // different named members are never presented as possible matches.
   let selected,match;
   if(exact.length===1){selected=exact[0];match='exact';}
   else if(exact.length===0&&candidates.length===1&&unknown.length===1){selected=unknown[0];match='confirm';}
   if(selected){
     if(!eligibleEvidence(selected))return fail('result','Laporan PKH-KU tidak tercatat memenuhi atau masih dikoreksi.');
     const evidence=material(selected);
     if(!evidence)return fail('empty','Laporan ditemukan, tetapi catatan/foto belum dapat digunakan.');
     return {...base,match,...evidence};
   }
   // Choice list is version-gated so the old extension still fails safe.
   if(request.allowChoices===true){
     const possible=exact.length>1?exact:unknown;
     if(!possible.length)return fail('not-found','Tidak ada eviden anggota dan bulan yang cocok.');
     if(possible.length>6)return fail('ambiguous','Terlalu banyak laporan untuk dipilih. Periksa arsip PKH-KU.');
     const choices=possible.map(material).filter(Boolean);
     if(!choices.length)return fail('empty','Laporan ditemukan, tetapi tidak ada eviden yang dapat digunakan.');
     if(choices.reduce((n,c)=>n+c.photo.length,0)>24000000)return fail('too-large','Bukti terlalu besar untuk pilihan otomatis. Periksa arsip PKH-KU.');
     return {...base,match:'choose',choices,totalCandidates:possible.length};
   }
   return fail('ambiguous',exact.length>1||unknown.length?'Identitas atau jumlah laporan belum pasti. Pilih eviden secara manual.':'Tidak ada eviden anggota dan bulan yang cocok.');
 }
 async function capture(request){
   const a=draft,rev=revision;
   if(disposed||!recording()||!a||request.draftId!==a.id||a.expires<clock())return fail('draft-expired','Perekaman tidak aktif atau KPM berubah. Salin ulang NIK pengurus.');
   const normalizeRow=r=>({name:safeText(r?.name,120),component:safeText(r?.component,80),mask:safeText(r?.mask,25)});
   let args;
   if(request.action==='draft-roster'&&Array.isArray(request.items)&&request.items.length>=1&&request.items.length<=100){
     args={action:'daftar',items:request.items.map(normalizeRow)};
   }else if(request.action==='draft-member'&&validNik(request.memberNik)){
     args={action:'anggota',...normalizeRow(request.member),memberNik:request.memberNik};
   }else return fail('invalid','Data daftar belum valid.');
   try{
     const result=await call('recordSiksDraft',{...args,nik:a.nik});
     if(disposed||rev!==revision||draft!==a||!recording())return fail('stale','Pilihan KPM sudah berubah.');
     if(result?.ok!==true)throw Error('Draf belum tersimpan');
     onDraft(result);return result;
   }catch{onDraft({error:true});return fail('draft-failed','Draf belum tersimpan. Ulangi tindakan pada daftar yang sama.');}
 }
 return {lookup,prepare,capture,clear(){revision++;preparation++;active=null;draft=null;if(!disposed)preview({type:'lookup-clear'});},dispose(){disposed=true;revision++;active=null;draft=null;}};
}

export function mountFormProvider(call,onStatus=()=>{},onPreview=()=>{},options={}){
 const token=globalThis.crypto?.randomUUID?.();
 if(!token)return ()=>{};
 const lookup=createFormLookup(call,{onPreview,...options});
 let disposed=false;
 const post=(type,extra={})=>window.postMessage({channel:CHANNEL,type,token,...extra},window.location.origin);
 const listener=async event=>{
   if(disposed||event.source!==window||event.origin!==window.location.origin||event.data?.channel!==CHANNEL)return;
   const m=event.data;
   if(m.type==='provider-probe'){post('provider-online');return;}
   if(m.type!=='form-request'||m.token!==token||typeof m.id!=='string'||!/^[-a-z0-9]{12,80}$/i.test(m.id))return;
   let result;
   try{
     if(m.action==='lookup')result=await lookup.lookup(m.nik,m.draftName);
     else if(m.action==='prepare')result=await lookup.prepare(m);
     else if(['draft-roster','draft-member'].includes(m.action))result=await lookup.capture(m);
     else if(m.action==='clear'){lookup.clear();result={ok:true};}
     else result={ok:false,code:'invalid',message:'Tindakan tidak dikenal.'};
   }catch{result={ok:false,code:'load',message:'Data PKH-KU belum dapat dimuat. Periksa koneksi atau sesi.'};}
   if(!disposed){
     post('form-response',{id:m.id,result});
     try{if(m.action==='lookup'&&result.code!=='stale')onStatus(result.ok?'KPM terhubung: '+result.name+' · Asisten latar belakang SIKS-NG aktif.':result.message||'NIK belum ditemukan.');else if(m.action==='prepare'&&result.code!=='stale')onStatus(result.ok?(result.match==='exact'?'Eviden '+result.period+' dikirim sebagai draf ke formulir SIKS-NG.':'Eviden '+result.period+' memerlukan pemeriksaan anggota/foto di SIKS-NG.'):result.message||'Eviden belum tersedia.');}catch{}
   }
 };
 window.addEventListener('message',listener);
 post('provider-online');
 return ()=>{disposed=true;lookup.dispose();window.removeEventListener('message',listener);post('provider-offline');};
}



