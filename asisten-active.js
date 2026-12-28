// One policy for fetching photos, the comparison panel and the form provider.
// A revision replaces its own report ID. Old imports without a verified
// member/slot are never assumed to be a revision of another person's report.
export const normEvidence=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
export const evidenceKind=v=>/^(lansia)\b/i.test(String(v??''))?'LANSIA':/^(balita|anak usia dini|aud)\b/i.test(String(v??''))?'AUD':'';
export const eligibleEvidence=r=>normEvidence(r.result)==='memenuhi'&&!/koreksi|ditolak|tidak sah/i.test(String(r.status||''));
export const evidencePhoto=r=>typeof r.src==='string'&&r.src.length<=12000000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(r.src)?r.src:'';
const scope=r=>JSON.stringify([r.kpmId??'',r.period??'',evidenceKind(r.component)]);
const slot=r=>JSON.stringify([scope(r),normEvidence(r.component),normEvidence(r.personName)]);
const hasPhoto=(r,metadata)=>!!evidencePhoto(r)||(metadata||r.photoDeferred===true)&&r.hasPhoto===true;

export function evidencePolicy(rows,{metadata=false}={}){
 const unique=[],byId=new Map();
 for(const r of rows){
   if(!r.reportId){unique.push(r);continue;}
   const key=JSON.stringify([r.kpmId??'',r.period??'',r.reportId]),old=byId.get(key);
   if(!old||Number(r.reportVersion||0)>Number(old.reportVersion||0))byId.set(key,r);
 }
 unique.push(...byId.values());
 const slots=new Map(),archive=new Set(),state=new Map();
 for(const r of unique){
   if(!evidenceKind(r.component)||!normEvidence(r.personName))continue;
   const key=slot(r);
   if(!slots.has(key))slots.set(key,[]);
   slots.get(key).push(r);
 }
 for(const group of slots.values()){
   // A unique current record is authoritative for the same positively
   // identified member and slot, EVEN if it is blocked or missing its photo.
   // Never fall back to older approved evidence after the current report fails.
   const current=group.filter(r=>r.sourceKind==='current');
   if(current.length===1&&group.every(r=>r===current[0]||r.sourceKind==='legacy')){
     for(const r of group)if(r!==current[0])archive.add(r);
   }
 }
 const retained=unique.filter(r=>!archive.has(r)),candidates=[],blocked=[],incomplete=[];
 for(const r of retained){
   const name=normEvidence(r.personName),kind=evidenceKind(r.component);
   if(!kind||!eligibleEvidence(r)){state.set(r,'blocked');blocked.push(r);continue;}
   if(!hasPhoto(r,metadata)){state.set(r,'incomplete');incomplete.push(r);continue;}
   const same=retained.filter(v=>scope(v)===scope(r)&&normEvidence(v.personName)===name);
   // A conflicting record for the same member, or an unnamed record that
   // may replace this legacy slot, makes the identity/active report unclear.
   const unknownCurrent=r.sourceKind==='legacy'&&retained.some(v=>scope(v)===scope(r)&&normEvidence(v.component)===normEvidence(r.component)&&!normEvidence(v.personName)&&v.sourceKind==='current');
   state.set(r,!name||same.length!==1||unknownCurrent?'review':'active');
   candidates.push(r);
 }
 for(const r of archive)state.set(r,'archive');
 return {retained,candidates,archive:[...archive],blocked,incomplete,state};
}

// Scope to the actual selected person and component. If a named record is
// blocked/incomplete, do not quietly substitute an unnamed or older record.
export function evidenceSelection(policy,componentType,personName){
 const type=componentType,person=normEvidence(personName);
 const scopeRows=policy.retained.filter(r=>evidenceKind(r.component)===type);
 const exact=scopeRows.filter(r=>normEvidence(r.personName)===person&&person);
 const records=exact.length?exact:scopeRows.filter(r=>!normEvidence(r.personName));
 const allowed=new Set(policy.candidates);
 const options=records.filter(r=>allowed.has(r));
 const exactMatch=exact.length===1&&options.length===1&&policy.state.get(options[0])==='active';
 const confirm=exact.length===0&&options.length===1;
 const match=exactMatch?'exact':confirm?'confirm':'choose';
 return {records,options,match,scopeRows};
}

// Automatic panel previews only load active photographs. A sole unnamed
// eligible report in its component type may be displayed FOR CONFIRMATION.
// Multiple unassigned/ambiguous photos remain metadata until a deliberate
// review or a form request for the actual member.
export function evidencePreview(policy){
 const out=policy.candidates.filter(r=>policy.state.get(r)==='active');
 for(const r of policy.candidates){
   if(policy.state.get(r)==='review'&&policy.candidates.filter(v=>scope(v)===scope(r)).length===1)out.push(r);
 }
 return out;
}
