// Comparison only; never writes a KPM, a report, SIKS-NG, or browser storage.
// Source groups can be partial (one member explicitly opened in SIKS-NG)
// or complete (the full roster for this NIK and component is verified).
const nikOk=v=>typeof v==='string'&&/^\d{16}$/.test(v.trim());
const nikOf=v=>nikOk(v)?v.trim():'';
const norm=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
const safeName=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=120?v.trim():'';
const kind=v=>{
 const n=norm(v);
 if(/^(lansia|lanjut usia)(?:\s*\(lansia\)|\s+(suami|istri))?$/.test(n))return 'Lansia';
 if(/^(balita|anak usia dini|aud)(?:\s*\(aud\)|\s+ke-?[12])?$/.test(n))return 'Balita';
 return '';
};
const countOf=(obj,k)=>{
 if(!obj||typeof obj!=='object'||Array.isArray(obj))return null;
 const v=obj[k]??0;
 if(typeof v!=='number'&&typeof v!=='string')return null;
 if(typeof v==='string'&&!/^\d+$/.test(v.trim()))return null;
 const n=Number(v);
 return Number.isInteger(n)&&n>=0&&n<=25?n:null;
};
const slotFor=(k,count)=>count===1?[k]:count===2?(k==='Lansia'?['Lansia Suami','Lansia Istri']:['Balita ke-1','Balita ke-2']):[];

export function compareComponentRosters(local=[],source=[]){
 const byNik=new Map(),groups=new Map(),results=[];
 const stats={localCount:local.length,validNik:0,invalidNik:0,duplicateNik:0,sourceGroups:source.length,byStatus:{}};
 for(const k of local){
   const nik=nikOf(k.nik);
   if(!nik){stats.invalidNik++;continue;}
   stats.validNik++;
   if(!byNik.has(nik))byNik.set(nik,[]);
   byNik.get(nik).push(k);
 }
 stats.duplicateNik=[...byNik.values()].filter(g=>g.length>1).length;
 // Never guess by a masked NIK, name, or number suffix. Never merge two
 // independently supplied groups for the same NIK/component automatically.
 for(let i=0;i<source.length;i++){
   const s=source[i],nik=nikOf(s?.nik),component=kind(s?.component);
   if(!nik||!component)continue;
   const key=nik+'\u0000'+component;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(i);
 }
 const finish=(base,status,extra={})=>{
   stats.byStatus[status]=(stats.byStatus[status]||0)+1;
   results.push({...base,status,...extra});
 };
 for(let i=0;i<source.length;i++){
   const s=source[i],nik=nikOf(s?.nik),component=kind(s?.component);
   const base={sourceIndex:i,component,complete:s?.complete===true};
   if(!nik){finish(base,'INVALID_NIK');continue;}
   if(!component){finish(base,'UNSUPPORTED_COMPONENT');continue;}
   if(groups.get(nik+'\u0000'+component).length!==1){finish(base,'DUPLICATE_SOURCE');continue;}
   const matched=byNik.get(nik)||[];
   if(!matched.length){finish(base,'NOT_FOUND');continue;}
   if(matched.length!==1){finish(base,'DUPLICATE_LOCAL');continue;}
   const row=matched[0];
   if(!row.kpmId){finish(base,'INVALID_LOCAL');continue;}
   const localCount=countOf(row.componentDetails,component);
   const context={...base,kpmId:row.kpmId,localCount};
   if(localCount===null){finish(context,'INVALID_LOCAL');continue;}
   const localNames=Object.entries(row.componentNames||{}).filter(([key])=>kind(key)===component).map(([slot,v])=>({slot,name:safeName(v)})).filter(x=>x.name);
   const members=Array.isArray(s.members)?s.members.map(m=>safeName(m?.name)):[];
   const sourceCount=base.complete?members.length:null;
   const detail={...context,sourceCount,localNames,sourceNames:members.filter(Boolean)};
   if(!Array.isArray(s.members)||members.some(n=>!n)||(!base.complete&&!members.length)){finish(detail,'INCOMPLETE_SOURCE');continue;}
   if(new Set(members.map(norm)).size!==members.length){finish(detail,'AMBIGUOUS_SOURCE_NAMES');continue;}
   if(new Set(localNames.map(x=>norm(x.name))).size!==localNames.length||localNames.length>localCount){finish(detail,'AMBIGUOUS_LOCAL_NAMES');continue;}
   const names=new Set(members.map(norm));
   if(!base.complete){
     // One open form is NOT an authoritative full roster. Show observed names,
     // but never infer absence, overwrite a count or assign a slot from it.
     finish(detail,'PARTIAL_SOURCE');continue;
   }
   if(localCount!==sourceCount){finish(detail,'COUNT_MISMATCH');continue;}
   const slots=slotFor(component,localCount);
   if(localCount>2){finish(detail,'SLOT_REVIEW');continue;}
   if(localNames.some(x=>!names.has(norm(x.name))||!slots.includes(x.slot))){finish(detail,'NAME_MISMATCH');continue;}
   const missing=members.filter(n=>!localNames.some(x=>norm(x.name)===norm(n)));
   if(!missing.length){finish(detail,'MATCHED');continue;}
   const vacant=slots.filter(slot=>!localNames.some(x=>x.slot===slot));
   if(missing.length===1&&vacant.length===1){
     finish(detail,'PROPOSE_NAME',{proposals:[{slot:vacant[0],name:missing[0]}]});
     continue;
   }
   // Never assign Suami/Istri or Balita order from spreadsheet/form ordering.
   finish(detail,'SLOT_REVIEW',{unassignedNames:missing,availableSlots:vacant});
 }
 return {stats,results};
}
