import {suggestGroups,locationNameDiff} from './siks-kampung.js';
// Local-only .xlsx export. Inline text cells preserve all 16 NIK digits and
// prevent values from being interpreted as formulas. No upload or external API.
const enc=new TextEncoder();
const xml=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const col=i=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;};
const identityReview=f=>f.match==='duplicate'||f.match==='archived'||f.match==='matched'&&(!f.nameMatch||f.sameNames?.length>0)||f.match==='unmatched'&&f.sameNames?.length>0&&!f.distinctConfirmed;
const issue=f=>f.locationConflict||locationNameDiff(f)||!f.opened||f.memberCount<1||f.completeMembers!==f.memberCount||f.conflicts>0||f.match!=='matched'||identityReview(f)||f.assignedGroupId&&f.assignedGroupId!==f.groupId;
export function summarizeRoster(snapshot){
 if(!snapshot||!Array.isArray(snapshot.families)||!Array.isArray(snapshot.groups))throw Error('Data rekonsiliasi tidak lengkap.');
 const f=snapshot.families;
 return {families:f.length,matched:f.filter(x=>x.match==='matched').length,unmatched:f.filter(x=>x.match==='unmatched').length,
  nameDifferences:f.filter(x=>x.match==='matched'&&!x.nameMatch).length,members:f.reduce((s,x)=>s+x.memberCount,0),
  completeMembers:f.reduce((s,x)=>s+x.completeMembers,0),conflicts:f.reduce((s,x)=>s+x.conflicts,0),
  assigned:f.filter(x=>x.match==='unmatched'&&x.assignedGroupId).length,review:f.filter(issue).length};
}
function matchLabel(f){
 if(f.match==='matched')return f.nameMatch?(f.sameNames?.length?'NIK COCOK - ADA NAMA SAMA LAIN':'COCOK NIK DAN NAMA'):'NAMA BERBEDA - PERLU KOREKSI';
 if(f.match==='duplicate')return 'NIK GANDA';
 if(f.match==='archived')return 'NIK ADA DI ARSIP';
 if(f.sameNames?.length&&!f.distinctConfirmed)return 'NAMA SAMA - NIK BERBEDA (DITAHAN)';
 return f.assignedGroupId?'TERDISTRIBUSI - MENUNGGU PENDAFTARAN':'BELUM ADA DI PKH-KU';
}
function note(f){
 const v=[];
 if(!f.opened||f.memberCount<1)v.push('Daftar komponen belum lengkap');
 if(f.completeMembers!==f.memberCount||f.conflicts)v.push('Periksa NIK anggota/konflik');
 if(f.sameNames?.length)v.push(f.distinctConfirmed?'Keluarga berbeda dikonfirmasi':'Ada nama sama dengan NIK berbeda - periksa identitas');
 if(f.match==='matched'&&!f.nameMatch)v.push('Periksa perbedaan nama; koreksi KPM lama bila identitas sama');
 if(f.assignedGroupId&&f.match==='matched'&&f.assignedGroupId!==f.groupId)v.push('Kelompok penugasan berbeda dari data induk');
 return v.join('; ');
}
function rowsFor(snapshot){
 const f=snapshot.families,s=summarizeRoster(snapshot);
 const familyHead=['NIK Pengurus','Nama SIKS-NG','Nama PKH-KU','Kelompok PKH-KU','Jenis Bantuan PKH-KU','Status Pencocokan','Jumlah Anggota','NIK Lengkap','Konflik','Kelompok Tujuan','Catatan Pemeriksaan'];
 const row=x=>[x.nik,x.name,x.localName,x.groupName,x.aid,matchLabel(x),x.memberCount,x.completeMembers,x.conflicts,x.assignedGroupName,note(x)];
 return [
  {name:'Ringkasan',width:[42,60],rows:[['Rekap hasil perekaman','Nilai'],['Sumber','PKH-KU · rekaman SIKS-NG'],['Dibuat',snapshot.generatedAt],['Keluarga',s.families],['NIK pengurus cocok',s.matched],['Belum ada di PKH-KU',s.unmatched],['Perbedaan nama',s.nameDifferences],['Baris anggota',s.members],['NIK anggota lengkap',s.completeMembers],['Konflik anggota',s.conflicts],['Terdistribusi, belum terdaftar',s.assigned],['Keluarga perlu pemeriksaan',s.review],['Catatan','Data induk tidak diubah oleh ekspor. NIK disimpan sebagai teks.']]},
  {name:'Keluarga',width:[21,32,32,26,24,40,16,16,14,26,60],rows:[familyHead,...f.map(row)]},
  {name:'Anggota',width:[21,30,26,21,38,24,22,24,40],rows:[['NIK Pengurus','Nama Pengurus','Kelompok PKH-KU','NIK Anggota','Nama Anggota','Komponen SIKS-NG','Status Anggota','Kelompok Tujuan','Status Keluarga'],...f.flatMap(x=>(x.members||[]).map(m=>[x.nik,x.name,x.groupName,m.nik??m.mask,m.name,m.component,m.status,x.assignedGroupName,matchLabel(x)]))]},
  {name:'Belum Terpetakan',width:[21,32,32,26,24,40,16,16,14,26,60],rows:[familyHead,...f.filter(x=>x.match==='unmatched').map(row)]},
  {name:'Perlu Pemeriksaan',width:[21,32,32,26,24,40,16,16,14,26,60],rows:[familyHead,...f.filter(issue).map(row)]},
  {name:'Calon P2K2',width:[21,34,30,42,48],rows:[['NIK','Nama P2K2','Kampung KTP','Rekomendasi kelompok','Catatan'],...f.filter(x=>x.match==='unmatched'&&x.kampungSiks).map(x=>[x.nik,x.nameP2K2||x.name,x.kampungSiks,suggestGroups(x,snapshot.groups).map(g=>g.name).join(' · '),[x.locationConflict?'Alamat berbeda - periksa':null,locationNameDiff(x)?'Nama P2K2 berbeda':null,x.sameNames?.length&&!x.distinctConfirmed?'Periksa identitas':null,x.memberCount<1||x.completeMembers!==x.memberCount?'Komponen belum lengkap':null].filter(Boolean).join('; ')||'Periksa domisili sebelum memilih kelompok'])]},
  {name:'Pemeriksaan Identitas',width:[21,34,21,34,26,26,53],rows:[
   ['NIK SIKS-NG','Nama SIKS-NG','NIK PKH-KU','Nama PKH-KU','Kelompok PKH-KU','Desa','Tindak lanjut'],
   ...f.filter(identityReview).flatMap(x=>[
    ...(x.match==='matched'&&!x.nameMatch?[[x.nik,x.name,x.nik,x.localName,x.groupName,'','Nama berbeda - koreksi KPM lama setelah verifikasi']]:[]),
    ...(x.sameNames||[]).map(m=>[x.nik,x.name,m.nik??m.nikTail,m.name,m.groupName,m.desa,m.archived?'Arsip - periksa manual':m.alsoRecorded?'NIK lama juga terekam - periksa manual':x.match==='matched'?'NIK sudah cocok - periksa kemungkinan KPM ganda':'Nama sama - perbaiki KPM lama bila orang yang sama']),
    ...(x.match==='duplicate'||x.match==='archived'?[[x.nik,x.name,x.nik,x.localName,x.groupName,'','NIK ganda atau arsip - periksa manual']]:[])
   ])
  ]}
 ];
}
function sheet(s){
 const last=col(s.rows[0].length-1)+s.rows.length;
 return decl+'<worksheet xmlns="'+ns+'"><dimension ref="A1:'+last+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>'+
 s.width.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+
 s.rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
  const ref=col(j)+(i+1);
  return typeof v==='number'&&Number.isFinite(v)?'<c r="'+ref+'" s="'+(i?0:1)+'"><v>'+v+'</v></c>':'<c r="'+ref+'" s="'+(i?0:1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
 }).join('')+'</row>').join('')+'</sheetData><autoFilter ref="A1:'+last+'"/></worksheet>';
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zip(files){
 const parts=[],central=[];let offset=0,size=0;
 for(const [name,content] of files){
  const n=enc.encode(name),b=enc.encode(content),checksum=crc(b),head=new Uint8Array(30+n.length),h=new DataView(head.buffer);
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(12,0x21,true);h.setUint32(14,checksum,true);h.setUint32(18,b.length,true);h.setUint32(22,b.length,true);h.setUint16(26,n.length,true);head.set(n,30);
  const c=new Uint8Array(46+n.length),v=new DataView(c.buffer);
  v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint16(14,0x21,true);v.setUint32(16,checksum,true);v.setUint32(20,b.length,true);v.setUint32(24,b.length,true);v.setUint16(28,n.length,true);v.setUint32(42,offset,true);c.set(n,46);
  parts.push(head,b);central.push(c);offset+=head.length+b.length;size+=c.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,offset,true);
 const out=new Uint8Array(offset+size+end.length);let pos=0;for(const part of [...parts,...central,end]){out.set(part,pos);pos+=part.length;}return out;
}
export function rosterWorkbook(snapshot){
 const sheets=rowsFor(snapshot);
 const files=[
 ['[Content_Types].xml',decl+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'],
 ['_rels/.rels',decl+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ['xl/workbook.xml',decl+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+sheets.map((s,i)=>'<sheet name="'+xml(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'],
 ['xl/_rels/workbook.xml.rels',decl+'<Relationships xmlns="'+pkg+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
 ['xl/styles.xml',decl+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF075747"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
 ...sheets.map((s,i)=>['xl/worksheets/sheet'+(i+1)+'.xml',sheet(s)])
 ];
 return zip(files);
}
export function downloadRoster(snapshot){
 const b=new Blob([rosterWorkbook(snapshot)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 a.download='PKH-KU_Hasil_Perekaman_'+day+'.xlsx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

