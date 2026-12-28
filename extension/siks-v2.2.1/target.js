(()=>{"use strict";
if(globalThis.PKHSiksTarget21?.version==='2.2.1')return;
const path='/pkh/bnba-pendamping-verifikasi-komitmen';
const onPage=()=>location.origin==='https://siks.kemensos.go.id'&&location.pathname.replace(/\/$/,'')===path;
const cellSelector='td,mat-cell,[role="cell"],[role="gridcell"],.mat-mdc-cell,.mat-cell,.MuiDataGrid-cell';
const headerSelector='th,mat-header-cell,[role="columnheader"],.mat-mdc-header-cell,.mat-header-cell,.MuiDataGrid-columnHeader';
const rowSelector='tr,mat-row,[role="row"],.mat-mdc-row,.mat-row,.MuiDataGrid-row';
const gridSelector='table,mat-table,[role="table"],[role="grid"],[role="treegrid"],.mat-mdc-table,.mat-table,.MuiDataGrid-root';
function parseMask(mask){
 if(typeof mask!=='string')return null;
 if(/^[0-9]{16}$/.test(mask))return {prefix:mask,suffix:'',complete:true};
 const m=/^([0-9]{6,15})[*•●xX]{1,20}([0-9]{0,9})$/.exec(mask);
 if(!m||m[1].length+m[2].length>=16)return null;
 return {prefix:m[1],suffix:m[2],complete:false};
}
function maskFromText(text){
 const tokens=String(text||'').match(/[0-9*•●xX]+/g)||[];
 const masks=tokens.filter(x=>parseMask(x));
 return masks.length===1?masks[0]:null;
}
function matches(mask,nik){
 const parsed=parseMask(mask);
 if(!parsed||typeof nik!=='string'||!/^[0-9]{16}$/.test(nik))return false;
 return parsed.complete?nik===parsed.prefix:nik.startsWith(parsed.prefix)&&nik.endsWith(parsed.suffix);
}
function headerLabel(header){
 const title=header?.querySelector?.('.MuiDataGrid-columnHeaderTitle,.mat-sort-header-content,.p-column-title');
 return String(title?.innerText??header?.innerText??header?.textContent??'').trim().replace(/\s*(?:arrow_upward|arrow_downward|unfold_more|sort|expand_more)\s*$/i,'').replace(/\s+/g,' ');
}
const isNik=h=>/^NIK(?:\s+PENGURUS)?$/i.test(headerLabel(h));
const rect=e=>{const r=e?.getBoundingClientRect?.();return r&&Number.isFinite(r.left)&&Number.isFinite(r.right)&&r.right>r.left&&r.height>0?r:null;};
const usableHeader=h=>!h.getBoundingClientRect||!!rect(h);
function unique(items){return [...new Set(items)];}
function identifyHeader(cell,grid){
 // Modern virtualised data grids have headers/cells in different DOM subtrees.
 // Use column metadata only to associate a visible header; never read hidden NIK.
 const headers=unique([...grid.querySelectorAll(headerSelector)]).filter(h=>h.matches?.(headerSelector)&&usableHeader(h));
 for(const attr of ['data-field','aria-colindex','data-column-id','data-col-id']){
   const value=cell.getAttribute?.(attr);if(!value)continue;
   const matches=headers.filter(h=>h.getAttribute?.(attr)===value);
   if(matches.length===1)return {header:matches[0],via:'metadata'};
   if(matches.length>1)return {header:null,via:'ambiguous'};
 }
 // A clicked data cell and its header share substantially the same horizontal span.
 // Compare all visible headers, not just the NIK header, to prevent confusing NO KK.
 const c=rect(cell);
 if(c){
   const candidates=headers.map(h=>{const r=rect(h);if(!r)return null;
     const intersection=Math.max(0,Math.min(c.right,r.right)-Math.max(c.left,r.left));
     const coverage=intersection/(c.right-c.left);
     const center=(c.left+c.right)/2;
     return coverage>=0.70&&center>=r.left&&center<=r.right?{h,coverage}:null;
   }).filter(Boolean).sort((a,b)=>b.coverage-a.coverage);
   if(candidates.length===1||candidates.length>1&&candidates[0].coverage-candidates[1].coverage>0.2)return {header:candidates[0].h,via:'position'};
   if(candidates.length>1)return {header:null,via:'ambiguous'};
 }
 // Standard HTML tables: header and cells align by their sibling index.
 const row=cell.closest(rowSelector);
 const cells=row?[...row.children].filter(x=>x.matches(cellSelector)):[];
 const index=cells.indexOf(cell);
 if(index<0)return {header:null,via:'unsupported'};
 const headerRows=[...grid.querySelectorAll('thead tr,mat-header-row,[role="row"],.mat-mdc-header-row,.mat-header-row')].filter(h=>h.querySelector?.(headerSelector));
 const candidates=unique(headerRows.map(h=>[...h.children].filter(x=>x.matches(headerSelector))[index]).filter(Boolean));
 if(candidates.length===1)return {header:candidates[0],via:'index'};
 return {header:null,via:'unsupported'};
}
// Locate the actual rendered labels, even when a virtual grid omits header semantics.
// Both NIK and NO KK must be visible in the same header band, with distinct centers.
function visible(e,r){
 return !!r&&r.height>0&&r.width>0&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).display!=='none';
}
function visibleLabelPair(cell){
 const c=rect(cell);if(!c||!document.body)return null;
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 const a=[],b=[];let n,count=0;
 while((n=w.nextNode())&&++count<50000){
  const v=n.nodeValue.trim().replace(/\s+/g,' ').toUpperCase();
  if(!/^(NIK(?: PENGURUS)?|NO\.? KK|NOMOR KK)$/.test(v))continue;
  const e=n.parentElement;if(!e||e.closest('label,button,input,select,[role="dialog"],dialog'))continue;
  const range=document.createRange();range.selectNodeContents(n);const r=range.getBoundingClientRect();
  if(!visible(e,r)||r.bottom>c.top+5||c.top-r.bottom>900)continue;
  const entry={x:(r.left+r.right)/2,y:(r.top+r.bottom)/2};
  (/^NIK/.test(v)?a:b).push(entry);
 }
 const pairs=[];for(const x of a)for(const y of b)if(Math.abs(x.y-y.y)<15&&y.x-x.x>35&&y.x-x.x<650)pairs.push({x,y});
 const nearest=pairs.sort((p,q)=>q.x.y-p.x.y)[0];if(!nearest)return null;
 if(pairs.some(p=>Math.abs(p.x.y-nearest.x.y)<15&&(Math.abs(p.x.x-nearest.x.x)>8||Math.abs(p.y.x-nearest.y.x)>8)))return null;
 const inside=x=>x>c.left+3&&x<c.right-3;
 if(inside(nearest.x.x)&&!inside(nearest.y.x))return 'nik';
 if(inside(nearest.y.x)&&!inside(nearest.x.x))return 'other-column';
 return null;
}
function rowOf(event){const e=event.target?.closest?event.target:event.target?.parentElement;return e?.closest(rowSelector)||null;}
function isAction(event,row){const cell=event.target?.closest?.(cellSelector);if(!row||!cell||cell.closest(rowSelector)!==row)return false;const cells=[...row.querySelectorAll(cellSelector)].filter(c=>c.closest(rowSelector)===row);return cells.length>=3&&cells[0]===cell;}
function isKpmRow(row){return [...(row?.querySelectorAll(cellSelector)||[])].filter(c=>c.closest(rowSelector)===row&&maskFromText(c.innerText)).length>=2;}
function rowMatches(row,mask,name,nik){if(!row?.isConnected||!mask||!name)return false;const cells=[...row.querySelectorAll(cellSelector)].filter(c=>c.closest(rowSelector)===row);const norm=x=>String(x||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();return cells.some(c=>{const visible=maskFromText(c.innerText);return visible===mask||!!nik&&visible===nik;})&&cells.some(c=>norm(c.innerText)===norm(name));}
const memberDialogSelector='[role="dialog"],dialog,.MuiDialog-paper,.v-dialog,.modal-content,.mat-mdc-dialog-surface';
const clean=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ');
const normalizedMask=v=>maskFromText(v)?.replace(/[•●xX]/g,'*')||null;
function cellsOf(row){return [...(row?.querySelectorAll(cellSelector)||[])].filter(c=>c.closest(rowSelector)===row);}
function namedCell(row,pattern){
 const cells=cellsOf(row), found=[];
 for(const cell of cells){
  const grid=cell.closest('.MuiDataGrid-root')||cell.closest(gridSelector);
  if(!grid)continue;
  const h=identifyHeader(cell,grid).header;
  if(h&&pattern.test(headerLabel(h)))found.push(cell);
 }
 return found.length===1?found[0]:null;
}
function parentFields(row){
 if(!row?.isConnected)return null;
 const nikCell=namedCell(row,/^NIK(?: PENGURUS)?$/i),kkCell=namedCell(row,/^(?:NO\.? KK|NOMOR KK)$/i),nameCell=namedCell(row,/^NAMA PENGURUS$/i);
 const nik=nikCell&&maskFromText(nikCell.innerText),kk=kkCell&&maskFromText(kkCell.innerText),name=clean(nameCell?.innerText);
 return {nik:nik||null,kk:kk||null,name:name&&name.length<=160?name:'',distinct:!!nikCell&&!!kkCell&&nikCell!==kkCell};
}
function parentContext(row,mask,nik=''){
 const x=parentFields(row);
 if(!x?.distinct||!x.nik||!x.kk||!x.name||!(x.nik===mask||nik&&matches(x.nik,nik)))return null;
 return {name:x.name,kk:x.kk};
}
// Compare only visible masked/full values, never reconstruct hidden digits.
function maskCompatible(a,b){
 const x=parseMask(a),y=parseMask(b);if(!x||!y)return false;
 if(x.complete)return matches(b,a);
 if(y.complete)return matches(a,b);
 return (x.prefix.startsWith(y.prefix)||y.prefix.startsWith(x.prefix))&&(x.suffix.endsWith(y.suffix)||y.suffix.endsWith(x.suffix));
}
function actionIdentity(row,expected){
 if(!row?.isConnected||!expected?.nik||!expected?.kk||!expected?.name)return {draft:false,evidence:false};
 const same=row===expected.row,x=parentFields(row)||{};
 const namematch=!!x.name&&clean(x.name).toLowerCase()===clean(expected.name).toLowerCase();
 // A positively contradictory field is never excused by reused row identity.
 if(x.nik&&!matches(x.nik,expected.nik)||x.kk&&!maskCompatible(x.kk,expected.kk)||x.name&&!namematch)return {draft:false,evidence:false};
 const exactFields=x.distinct&&!!x.nik&&!!x.kk;
 // A narrow/virtualized grid may omit the name after the official NIK copy.
 // For the draft only, allow the same deliberately clicked row with a compatible NIK,
 // or a compatible KK and confirmed name, when another cell disappears.
 // The opened dialog must independently
 // match the previously observed No KK mask before any member is recorded.
 // A re-rendered row requires the two columns AND the visible source name.
 const draft=!!exactFields&&(same||namematch)||same&&(!!x.nik||!!x.kk&&namematch);
 const evidence=!!exactFields&&namematch;
 return {draft,evidence};
}
function sameObservedMember(a,b){return !!a&&!!b&&clean(a.name).toLowerCase()===clean(b.name).toLowerCase()&&clean(a.component).toLowerCase()===clean(b.component).toLowerCase()&&maskCompatible(a.mask,b.mask);}
function rosterIn(dialog,kk){
 const grids=[...dialog.querySelectorAll(gridSelector)].filter(e=>!e.parentElement?.closest(gridSelector)||!dialog.contains(e.parentElement.closest(gridSelector)));
 const found=[];
 for(const grid of grids){
  const hs=[...grid.querySelectorAll(headerSelector)].map(headerLabel);
  if(!hs.some(h=>/^NIK$/i.test(h))||!hs.some(h=>/^NAMA PENERIMA$/i.test(h))||!hs.some(h=>/^KOMPONEN$/i.test(h)))continue;
  const rows=[];
  for(const row of grid.querySelectorAll(rowSelector)){
   if(!row.querySelector(cellSelector)||!rect(row)||getComputedStyle(row).visibility!=='visible'||row.closest('[aria-hidden="true"]'))continue;
   const n=namedCell(row,/^NIK$/i),a=namedCell(row,/^NAMA PENERIMA$/i),k=namedCell(row,/^KOMPONEN$/i);
   if(!n||!a||!k)return null;
   const mask=normalizedMask(n.innerText),name=clean(a.innerText),component=clean(k.innerText);
   if(!mask||!(/^[0-9]{6,15}[*]{1,10}$/.test(mask)||/^[0-9]{16}$/.test(mask))||!name||name.length>120||!component||component.length>80)return null;
   rows.push({row,cell:n,mask,name,component});
  }
  if(rows.length>0&&rows.length<=100){
    const keys=rows.map(r=>JSON.stringify([r.mask,r.name.toLowerCase(),r.component.toLowerCase()]));
    if(new Set(keys).size!==keys.length)return null;
    found.push({dialog,kk,rows});
  }
 }
 return found.length===1?found[0]:null;
}
function findRoster(){
 if(!onPage()||!document.body)return null;
 const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 const hits=[];let node,i=0;
 while((node=walk.nextNode())&&++i<50000){
   const e=node.parentElement;
   if(!e||!/^Daftar Komponen PKH/i.test(clean(node.nodeValue))||!rect(e)||e.closest('[aria-hidden="true"]'))continue;
   let heading=e,m=null;
   for(let j=0;heading&&heading!==document.body&&j<4;j++,heading=heading.parentElement){
     const title=clean(heading.innerText||node.nodeValue);
     m=/^Daftar Komponen PKH\s+No\.?\s*KK\s*[:\-]?\s*([0-9]{16})$/i.exec(title);
     if(m)break;
   }
   if(!m||!heading)continue;
   const semantic=heading.closest(memberDialogSelector);
   if(semantic){const r=rosterIn(semantic,m[1]);if(r&&!hits.some(h=>h.dialog===r.dialog))hits.push(r);continue;}
   for(let el=heading,j=0;el&&el!==document.body&&j<12;el=el.parentElement,j++){
     const r=rosterIn(el,m[1]);if(r){if(!hits.some(h=>h.dialog===r.dialog))hits.push(r);break;}
   }
 }
 return hits.length===1?hits[0]:null;
}
function memberHit(event){
 const found=findRoster(),t=event.target?.closest?event.target:event.target?.parentElement;
 if(!found||!t||!found.dialog.contains(t))return null;
 const matched=found.rows.filter(r=>r.cell.contains(t));
 return matched.length===1?{...matched[0],dialog:found.dialog,kk:found.kk}:null;
}
function inspectClick(event){
 if(!event.isTrusted||!onPage())return {code:'outside'};
 const member=memberHit(event);if(member)return {code:'member-nik',mask:member.mask,member};
 const roster=findRoster();if(roster?.dialog.contains(event.target))return {code:'roster-other'};
 const target=event.target?.closest?event.target:event.target?.parentElement;
 const cell=target?.closest(cellSelector);
 if(!cell)return {code:'not-cell'};
 const semanticGrid=cell.closest('.MuiDataGrid-root')||cell.closest(gridSelector);
 const grid=semanticGrid||cell.closest(rowSelector)?.parentElement||cell.parentElement?.parentElement;
 if(semanticGrid){
   const hit=identifyHeader(cell,semanticGrid);
   if(hit.header){
     if(!isNik(hit.header))return {code:'other-column'};
     const mask=maskFromText(cell.innerText);
     return mask?{code:'nik',mask,via:hit.via}:{code:'mask-invalid',via:hit.via};
   }
 }
 const label=visibleLabelPair(cell);
 if(label==='other-column')return {code:'other-column'};
 if(label==='nik'){const mask=maskFromText(cell.innerText);return mask?{code:'nik',mask,via:'visible-pair'}:{code:'mask-invalid'};}
 return {code:'no-header'};
}
function clickMask(event){return inspectClick(event).mask||null;}
globalThis.PKHSiksTarget21=Object.freeze({version:"2.2.1",onPage,maskFromText,matches,inspectClick,clickMask,rowOf,isAction,rowMatches,isKpmRow,parentContext,actionIdentity,sameObservedMember,findRoster,memberHit});
})();
