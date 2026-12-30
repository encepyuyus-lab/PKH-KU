// Conservative suggestion only. Match normalized village labels; never assign.
export function kampungKey(value,group=false){
 let s=String(value??'').normalize('NFKC').trim().toLowerCase()
  .replace(/^(?:kp\.?|kampung)\s+/i,'').replace(/\s*\b(?:rt|rw)\s*\.?\s*\d.*$/i,'');
 if(group)s=s.replace(/\s+\d{1,2}$/,'');
 return s.replace(/[^\p{L}\p{N}]/gu,'');
}
export const locationNameDiff=f=>!!f.nameP2K2&&String(f.nameP2K2).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()!==String(f.name??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export function suggestGroups(f,groups){
 if(f?.match!=='unmatched'||!f.kampungSiks||f.locationConflict||locationNameDiff(f))return [];
 const k=kampungKey(f.kampungSiks);
 if(!k)return [];
 return (Array.isArray(groups)?groups:[]).filter(g=>k===kampungKey(g.kampung)||k===kampungKey(g.name,true));
}
