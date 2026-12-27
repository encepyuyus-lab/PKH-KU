// Read-only provider for the local SIKS-NG form extension; no server mutations.
const CHANNEL='PKH-FORM-EVIDENCE-2';
const norm=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
const kind=v=>/^(lansia)\b/i.test(String(v??''))?'LANSIA':/^(balita|anak usia dini|aud)\b/i.test(String(v??''))?'AUD':'';
const validPeriod=v=>typeof v==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const validNik=v=>typeof v==='string'&&/^\d{16}$/.test(v);
const safeText=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():'';

export function createFormLookup(call,{uuid=()=>crypto.randomUUID(),clock=()=>Date.now()}={}){
 let active=null,revision=0,disposed=false;
 const fail=(code,message)=>({ok:false,code,message});
 async function lookup(nik){
   const rev=++revision;active=null;
   if(disposed||!validNik(nik))return fail('invalid','NIK lengkap 16 digit diperlukan.');
   const rows=await call('getKpmDirectory',{});
   if(disposed||rev!==revision)return fail('stale','Pilihan KPM sudah berubah.');
   const matches=rows.filter(r=>String(r.nik??'').trim()===nik);
   if(matches.length!==1)return fail(matches.length?'duplicate':'not-found',matches.length?'NIK terdaftar ganda.':'NIK tidak ditemukan pada daftar Pendamping.');
   const row=matches[0];if(!row.kpmId||!safeText(row.name,160))return fail('invalid','Identitas pengurus belum lengkap.');active={id:uuid(),kpmId:row.kpmId,name:safeText(row.name,160),group:safeText(row.groupName,120),expires:clock()+30*60*1000};
   return {ok:true,selectionId:active.id,name:active.name,groupName:active.group};
 }
 async function prepare(request){
   const a=active,rev=revision;
   if(disposed||!a||a.expires<clock()||request.selectionId!==a.id)return fail('expired','Salin ulang NIK pengurus pada SIKS-NG.');
   const person=safeText(request.personName,120),period=request.period,type=request.componentType;
   if(!person||!validPeriod(period)||!['LANSIA','AUD'].includes(type))return fail('context','Anggota, komponen atau periode formulir belum pasti.');
   const rows=await call('evidenceMonth',a.kpmId,period);
   if(disposed||active!==a||rev!==revision||a.expires<clock())return fail('stale','KPM telah berubah.');
   if(rows.some(r=>r.kpmId!==a.kpmId||r.period!==period))return fail('scope','Laporan berada di luar konteks yang dipilih.');
   const candidates=rows.filter(r=>kind(r.component)===type);
   const exact=candidates.filter(r=>norm(r.personName)===norm(person));
   const unknown=candidates.filter(r=>!norm(r.personName));
   let record,match;
   if(exact.length===1){record=exact[0];match='exact';}
   else if(exact.length===0&&candidates.length===1&&unknown.length===1){record=unknown[0];match='confirm';}
   else return fail('ambiguous',exact.length>1||unknown.length?'Identitas atau jumlah laporan belum pasti. Pilih eviden secara manual.':'Tidak ada eviden anggota dan bulan yang cocok.');
   if(norm(record.result)!=='memenuhi'||/koreksi|ditolak|tidak sah/i.test(String(record.status||'')))return fail('result','Laporan PKH-KU tidak tercatat memenuhi atau masih dikoreksi.');
   const note=typeof record.notes==='string'?record.notes.trim():'';
   const source=typeof record.src==='string'&&record.src.length<=12000000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(record.src)?record.src:'';
   if(!note&&!source)return fail('empty','Laporan tidak memiliki catatan atau foto yang bisa digunakan.');
   return {ok:true,match,kpmName:a.name,personName:match==='exact'?safeText(record.personName,120):'',requestedPerson:person,period,component:safeText(record.component,80),note:note.length<=250?note:'',noteTooLong:note.length>250,photo:source};
 }
 return {lookup,prepare,clear(){revision++;active=null;},dispose(){disposed=true;revision++;active=null;}};
}

export function mountFormProvider(call){
 const token=globalThis.crypto?.randomUUID?.();
 if(!token)return ()=>{};
 const lookup=createFormLookup(call);
 let disposed=false;
 const post=(type,extra={})=>window.postMessage({channel:CHANNEL,type,token,...extra},window.location.origin);
 const listener=async event=>{
   if(disposed||event.source!==window||event.origin!==window.location.origin||event.data?.channel!==CHANNEL)return;
   const m=event.data;
   if(m.type==='provider-probe'){post('provider-online');return;}
   if(m.type!=='form-request'||m.token!==token||typeof m.id!=='string'||!/^[-a-z0-9]{12,80}$/i.test(m.id))return;
   let result;
   try{
     if(m.action==='lookup')result=await lookup.lookup(m.nik);
     else if(m.action==='prepare')result=await lookup.prepare(m);
     else if(m.action==='clear'){lookup.clear();result={ok:true};}
     else result={ok:false,code:'invalid',message:'Tindakan tidak dikenal.'};
   }catch{result={ok:false,code:'load',message:'Data PKH-KU belum dapat dimuat. Periksa koneksi atau sesi.'};}
   if(!disposed)post('form-response',{id:m.id,result});
 };
 window.addEventListener('message',listener);
 post('provider-online');
 return ()=>{disposed=true;lookup.dispose();window.removeEventListener('message',listener);post('provider-offline');};
}
