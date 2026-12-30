// Account-scoped school source metadata only. RLS is authoritative.
const idOK=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{10,120}$/.test(v);
const uuidOK=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const periodOK=v=>typeof v==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const num=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const str=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(v)?v:'';
const pick=(v,allowed)=>allowed.includes(v)?v:null;
const sourceFields='source_uid,source,revision,deleted,updated_at';
function sanitizeSource(s){
 if(!s||!uuidOK(s.uid)||!idOK(s.id)||!str(s.label,100).trim()||!periodOK(s.start)||!periodOK(s.end)||!['quarter','monthly'].includes(s.coverage))throw Error('source');
 const n=p=>Number(p.slice(0,4))*12+Number(p.slice(5));
 if(n(s.end)-n(s.start)<0||n(s.end)-n(s.start)>2)throw Error('period');
 return {uid:s.uid,id:s.id,kind:'folder',resourceKey:key(s.resourceKey),label:str(s.label,100),start:s.start,end:s.end,coverage:s.coverage,enabled:s.enabled!==false};
}
export function sanitizeSchoolIndex(i){
 if(i==null)return null;
 if(!Array.isArray(i.files)||i.files.length>10000)throw Error('index');
 const files=i.files.map(f=>{
  if(!idOK(f.id))throw Error('file');
  const hash=/^[a-f0-9]{64}$/.test(f.hash||'')?f.hash:'',npsn=/^\d{8}$/.test(f.npsn||'')?f.npsn:'';
  const state=pick(f.state,['pending','verified','unreadable','error','oversize'])||'pending';
  return {id:f.id,resourceKey:key(f.resourceKey),name:str(f.name,240),listedName:str(f.listedName,500),path:str(f.path,2000),marker:str(f.marker,100),periods:(Array.isArray(f.periods)?f.periods:[]).filter(periodOK).slice(0,3),state:state==='verified'&&(!hash||!npsn||num(f.size)<5||num(f.size)>1000000)?'pending':state,hash,npsn,size:num(f.size),schoolLabel:str(f.schoolLabel,180),schoolAddress:str(f.schoolAddress,500)};
 });
 const report=(Array.isArray(i.folderFindings)?i.folderFindings:[]).slice(0,1500).map(f=>({id:idOK(f.id)?f.id:'',resourceKey:key(f.resourceKey),path:str(f.path,2000),status:pick(f.status,['empty','no_pdf','access','unavailable','temporary','incomplete','limit'])||'incomplete',messages:(Array.isArray(f.messages)?f.messages:[]).slice(0,30).map(s=>str(s,300))}));
 const out={files,status:pick(i.status,['listing','scanning','partial','complete'])||'partial',listed:i.listed===true,listedAt:num(i.listedAt),updatedAt:num(i.updatedAt),checkedAt:num(i.checkedAt),pausedByUser:i.pausedByUser===true,errors:(Array.isArray(i.errors)?i.errors:[]).slice(0,1500).map(s=>str(s,2300)),folderFindings:report};
 if(JSON.stringify(out).length>4500000)throw Error('size');
 return out;
}
export async function schoolCloudRequest(db,r){
 const fail=(code,message)=>({ok:false,code,message});
 try{
  const t=()=>db.from('eviden_sekolah_sumber');
  if(r?.op==='list'){
   const {data,error}=await t().select(sourceFields).order('updated_at',{ascending:false}).limit(1000);
   if(error)throw error;return {ok:true,rows:data};
  }
  if(r?.op==='read'&&uuidOK(r.uid)){
   const {data,error}=await t().select(sourceFields+',index_data').eq('source_uid',r.uid).maybeSingle();
   if(error)throw error;return {ok:true,row:data};
  }
  if(!['put','delete'].includes(r?.op)||!uuidOK(r.uid)||!Number.isSafeInteger(r.expected)||r.expected<0||r.expected>=2147483647)return fail('invalid','Permintaan sumber tidak valid.');
  let result;
  if(r.op==='delete'){
   if(r.expected===0)return fail('conflict','Sumber belum tersinkron.');
   result=await t().update({deleted:true,index_data:null,revision:r.expected+1,updated_at:new Date().toISOString()}).eq('source_uid',r.uid).eq('revision',r.expected).eq('deleted',false).select('revision').maybeSingle();
  }else{
   const source=sanitizeSource(r.source);if(source.uid!==r.uid)return fail('invalid','ID sumber berbeda.');
   const index_data=sanitizeSchoolIndex(r.index);
   if(r.expected===0)result=await t().insert({source_uid:r.uid,source,index_data,revision:1}).select('revision').single();
   else result=await t().update({source,index_data,revision:r.expected+1,updated_at:new Date().toISOString()}).eq('source_uid',r.uid).eq('revision',r.expected).eq('deleted',false).select('revision').maybeSingle();
  }
  if(result.error?.code==='23505'||!result.error&&!result.data)return fail('conflict','Sumber telah berubah di perangkat lain. Sinkronkan kembali.');
  if(result.error)throw result.error;
  return {ok:true,revision:result.data.revision};
 }catch(e){return fail('cloud','Penyimpanan akun belum dapat diakses atau data melebihi batas. Indeks lokal tetap disimpan.');}
}
