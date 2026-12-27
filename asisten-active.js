// One evidence policy for the comparison panel and the SIKS-NG draft provider.
// Never merge unnamed migrated reports, guess member names, or replace a valid
// current report with an older archive. Distinct member/component slots remain separate.
export const normEvidence=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
export const evidenceKind=v=>/^(lansia)\b/i.test(String(v??''))?'LANSIA':/^(balita|anak usia dini|aud)\b/i.test(String(v??''))?'AUD':'';
export const eligibleEvidence=r=>normEvidence(r.result)==='memenuhi'&&!/koreksi|ditolak|tidak sah/i.test(String(r.status||''));
export const evidencePhoto=r=>typeof r.src==='string'&&r.src.length<=12000000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(r.src)?r.src:'';

export function evidencePolicy(rows){
 // A single report ID represents a revision, not a second eviden.
 const unique=[],byId=new Map();
 for(const r of rows){
   if(!r.reportId){unique.push(r);continue;}
   const old=byId.get(r.reportId);
   if(!old||Number(r.reportVersion||0)>Number(old.reportVersion||0))byId.set(r.reportId,r);
 }
 unique.push(...byId.values());
 const slots=new Map(),archive=new Set(),state=new Map();
 for(const r of unique){
   const k=evidenceKind(r.component),name=normEvidence(r.personName);
   if(!k||!name)continue;
   const slot=k+'\u0000'+normEvidence(r.component)+'\u0000'+name;
   if(!slots.has(slot))slots.set(slot,[]);
   slots.get(slot).push(r);
 }
 for(const group of slots.values()){
   // Only positively identified current and legacy sources may be separated.
   // Do not infer precedence from import timestamps or file names.
   const current=group.filter(r=>r.sourceKind==='current');
   if(current.length===1&&group.every(r=>r===current[0]||r.sourceKind==='legacy')){
     for(const r of group)if(r!==current[0])archive.add(r);
   }
 }
 const candidates=unique.filter(r=>!archive.has(r));
 for(const r of candidates){
   const name=normEvidence(r.personName),kind=evidenceKind(r.component);
   const same=candidates.filter(v=>evidenceKind(v.component)===kind&&normEvidence(v.personName)===name);
   state.set(r,!eligibleEvidence(r)?'blocked':!name||same.length!==1?'review':evidencePhoto(r)?'active':'incomplete');
 }
 return {candidates,archive:[...archive],state};
}
