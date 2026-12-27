import {mountFormProvider} from './asisten-form.js';
const EVIDENCE_HOST_ID = 'pkhAsistenEvidenceHost';

export function mountEvidence(owner, call, today, demo=false) {
  if(!owner) return ()=>{};
  const anchor=document.getElementById('dashboardCommitProgress');
  if(!anchor) return ()=>{};
  // A session can be restored more than once while requests are still resolving.
  // Keep the dashboard launcher idempotent: one active host per document.
  document.getElementById(EVIDENCE_HOST_ID)?.remove();
  const host=document.createElement('div');
  host.id=EVIDENCE_HOST_ID;
  anchor.before(host);
  const root=host.attachShadow({mode:'closed'});
  const stopFormProvider=demo?()=>{}:mountFormProvider(call,message=>{const el=root.getElementById('backgroundStatus');if(el)el.textContent=message;});
  root.innerHTML=`
  <style>
  :host{display:block;margin-top:14px;font:15px/1.45 system-ui;color:#173e36}
  *{box-sizing:border-box}dialog{color:inherit;border:0;border-radius:18px;width:min(975px,96vw);max-height:92dvh;padding:0;background:#f5f8f6}
  dialog::backdrop{background:#0b2926aa}header,.bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  header{position:sticky;top:0;z-index:1;padding:14px 18px;background:#064f40;color:white;justify-content:space-between}
  main{padding:16px}button,input,select,a{font:inherit;border-radius:9px;padding:9px 12px;background:white;color:#075946;border:1px solid #c7dcd4;max-width:100%;min-width:0}
  a,button{font-weight:600;cursor:pointer;text-decoration:none}button:hover,a:hover{background:#e0f5e9}
  button:disabled{cursor:not-allowed;opacity:.6}#siksCall{margin-bottom:8px}#siksStatus:empty{display:none}
  #launch,.primary{background:#006451;color:white}#launch{width:100%;display:flex;justify-content:space-between;padding:14px}
  input{flex:1 1 235px}#list{max-height:155px;overflow:auto;margin:10px 0}
  #list button{width:100%;text-align:left;margin:2px 0}#list [aria-pressed=true]{background:#cfefdf;border-color:#007456}
  #cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  section{background:white;border:1px solid #dae6e0;border-radius:12px;padding:12px;overflow-wrap:anywhere}
  article{border-top:1px solid #dae6e0;margin-top:10px;padding-top:10px}
  img{width:100%;height:180px;object-fit:contain;background:#eef3f0;border-radius:8px;display:block;margin:8px 0}
  small{display:block;color:#49655e;margin:6px 0;font-size:14px}p{margin:8px 0}
  .warn{color:#874700;background:#fff2d6;padding:8px;border-radius:8px}
  label{display:block;margin:10px 0}#info{font-weight:650;margin-bottom:12px}
  @media(max-width:700px){#cards{grid-template-columns:1fr}main{padding:10px}}
  </style>
  <button id="launch">Asisten Eviden <span> Buka →</span></button>
  <dialog aria-label="Asisten Eviden"><header><b>Asisten Eviden · Pendamping</b><button id="close">Tutup</button></header>
  <main><small id="hint"></small><div id="siksCall"><button id="callSiks" class="primary" type="button" disabled>Panggil dari SIKS-NG</button><small>Salin NIK pengurus dari SIKS-NG, lalu klik tombol ini. Jika izin papan klip ditolak, tempel NIK lengkap ke kolom pencarian.</small><small id="backgroundStatus" role="status" aria-live="polite">Asisten formulir bekerja di latar belakang ketika penghubung V2 terhubung.</small><small id="bridgeStatus" role="status">Pencarian manual tersedia.</small><small id="siksStatus" role="status" aria-live="polite"></small></div><div class="bar">
  <input id="q" aria-label="Cari keluarga" placeholder="Nama, NIK pengurus, atau kelompok" autocomplete="off">
  <select id="period" aria-label="Periode"></select><button id="reload">Muat ulang</button></div>
  <div id="list"></div><div id="info" role="status"></div><div id="cards"></div>
  <small>Periksa anggota, kegiatan, dan bulan sebelum memakai foto. Tidak ada pengiriman ke SIKS-NG.</small></main></dialog>`;
  const $=id=>root.getElementById(id), dlg=root.querySelector('dialog');
  const add=(parent,tag,value='',cls='')=>{
    const el=document.createElement(tag);el.textContent=value;el.className=cls;parent.append(el);return el;
  };
  const months='Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember'.split(' ');
  const filePart=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,48).replace(/_+$/g,'')||'tanpa_nama';
  const year=Number(today.slice(0,4)), quarter=Math.floor((Number(today.slice(5,7))-1)/3);
  for(let y=year;y>=year-4;y--)for(let m=y===year?quarter*3:9;m>=0;m-=3)
    add($('period'),'option',months[m]+' – '+months[m+2]+' '+y).value=y+'-'+m;
  $('hint').textContent=demo?'SIMULASI • Data fiktif. Pilih keluarga untuk mencoba.':'Lansia dan Anak Usia Dini • Pilih arsip keluarga.';
  let rows=[],selected=null,rev=0,seq=0,clipSeq=0,ready=false,exactNik="";
  // Extension bridge: no storage, no background clipboard access; only a ready dialog.
  const channel='PKH-SIKS-BRIDGE-1';
  let bridgeToken=null,bridgeLast=0;
  function bridgePost(type,extra={}){
    window.postMessage({channel,type,...extra},window.location.origin);
  }
  function bridgeClose(){
    if(bridgeToken)bridgePost('pkh-closed',{token:bridgeToken});
    bridgeToken=null;bridgeLast=0;
    $('bridgeStatus').textContent='Pencarian manual tersedia.';
  }
  function bridgeOpen(){
    if(!ready||!dlg.open)return;
    bridgeClose();
    bridgeToken=globalThis.crypto?.randomUUID?.()||null;
    if(bridgeToken){
      bridgePost('pkh-ready',{token:bridgeToken});
      $('bridgeStatus').textContent='Pencarian manual tersedia; status penghubung formulir dilihat di SIKS-NG.';
    }
  }
  function bridgeMessage(event){
    if(event.source!==window||event.origin!==window.location.origin||!ready||!dlg.open||!bridgeToken)return;
    const m=event.data;
    if(m?.channel!==channel||m.token!==bridgeToken)return;
    if(m.type==='extension-ready'){
      $('bridgeStatus').textContent='Penghubung satu klik siap — klik salin NIK di SIKS-NG.';
      return;
    }
    if(m.type!=='extension-nik'||typeof m.nik!=='string'||!/^[0-9]{16}$/.test(m.nik)||!Number.isSafeInteger(m.order)||m.order<=bridgeLast||Math.abs(Date.now()-Math.floor(m.order/1000))>15000)return;
    bridgeLast=m.order;clipSeq++;
    matchNik(m.nik);
  }
  window.addEventListener('message',bridgeMessage);
  function clear(){
    rev++;selected=null;$('cards').replaceChildren();$('info').textContent='';
  }
  function reset(){
    bridgeClose();seq++;clipSeq++;ready=false;exactNik='';clear();rows=[];$('list').replaceChildren();$('q').value='';$('siksStatus').textContent='';$('callSiks').disabled=true;
  }
  function list(){
    const q=$('q').value.trim().toLowerCase();
    $('list').replaceChildren();
    const matches=exactNik?rows.filter(r=>String(r.nik??'').trim()===exactNik):rows.filter(r=>[r.name,r.groupName,r.nik].some(v=>String(v||'').toLowerCase().includes(q)));
    for(const r of matches.slice(0,60)){
      const b=add($('list'),'button',r.name+' · '+r.groupName+' · NIK …'+String(r.nik||'').slice(-4));
      b.setAttribute('aria-pressed',String(selected===r));
      b.disabled=Boolean(exactNik&&matches.length!==1);
      b.onclick=()=>{if(!b.disabled)show(r);};
    }
    if(matches.length>60)add($('list'),'small','Persempit pencarian untuk melihat keluarga lainnya.');
    if(!matches.length&&!exactNik)add($('list'),'small','Tidak ditemukan. Coba nama atau NIK pengurus keluarga.');
    return matches;
  }
  // The clipboard is read only on a deliberate click. The identifier stays in memory.
  // Never auto-select by name, suffix, masked NIK or an ambiguous match.
  function matchNik(value){
    const nik=String(value??'').trim();
    clear();exactNik='';$('q').value='';$('list').replaceChildren();
    if(!ready){
      $('siksStatus').textContent='Daftar keluarga belum siap. Klik Muat ulang.';
      return;
    }
    if(!/^[0-9]{16}$/.test(nik)){
      $('siksStatus').textContent='NIK pengurus harus 16 digit lengkap. Salin ulang atau tempel NIK ke kolom pencarian.';
      $('q').focus?.();return;
    }
    exactNik=nik;
    const matches=list();
    if(matches.length!==1){
      $('siksStatus').textContent=matches.length
        ? 'NIK terdaftar lebih dari satu kali di PKH-KU. Periksa data KPM; foto tidak dibuka otomatis.'
        : 'NIK tidak ditemukan di daftar KPM Anda. Periksa NIK pengurus atau pembaruan data.';
      return;
    }
    show(matches[0]);
    $('siksStatus').textContent='KPM ditemukan berdasarkan NIK pengurus. Periksa nama, anggota, kegiatan, dan periode.';
  }
  async function callSiks(){
    if(!ready)return;
    const id=++clipSeq;
    exactNik='';clear();$('q').value='';$('list').replaceChildren();
    $('siksStatus').textContent='Membaca NIK yang Anda salin…';
    try{
      if(!navigator.clipboard?.readText)throw Error('Clipboard tidak tersedia');
      const value=await navigator.clipboard.readText();
      if(id!==clipSeq)return;
      matchNik(value);
    }catch{
      if(id!==clipSeq)return;
      $('siksStatus').textContent='Papan klip tidak bisa dibaca. Tempel NIK pengurus lengkap ke kolom pencarian (Ctrl+V).';
      $('q').focus?.();
    }
  }
  function card(section,r,p){
    const a=add(section,'article');
    add(a,'strong',r.component+(r.personName?' · '+r.personName:''));
    if(!r.personName)add(a,'small','Nama anggota belum tercatat pada laporan ini. Identitas Suami/Istri atau urutan Balita belum dapat dipastikan.','warn');
    add(a,'small',[r.status,r.result].filter(Boolean).join(' · '));
    let note=String(r.notes||'').trim();
    if(note)add(a,'p',note);
    const type=/^data:image\/(png|jpeg|webp);base64,/i.exec(r.src||'');
    if(!type){add(a,'p',r.hasPhoto?'Foto gagal dimuat. Coba muat ulang.':'Laporan tanpa foto.','warn');return;}
    const img=add(a,'img');img.alt='Foto '+r.component+(r.personName?' '+r.personName:'')+' '+p;
    const actions=add(a,'div');
    img.onerror=()=>{actions.textContent='Foto tidak terbaca.';img.remove();};
    img.onload=()=>{
      const confirm=add(actions,'div');
      const label=add(confirm,'label'), check=add(label,'input');check.type='checkbox';
      label.append(' Anggota, kegiatan, dan bulan sudah sesuai');
      const bar=add(confirm,'div','','bar');
      if(!note){
        const prompt=add(actions,'small','Catatan kosong. Pilih sesuai kegiatan yang sudah diperiksa.');
        const pick=add(actions,'select');
        pick.setAttribute('aria-label','Contoh catatan '+r.component+' '+p);
        add(pick,'option','Pilih catatan…').value='';
        const templates=['Mendapatkan pelayanan kesehatan.'];
        if(/^Lansia/i.test(r.component)) templates.push('Mendapatkan pelayanan Home Care.','Mengikuti kegiatan keagamaan.');
        for(const t of templates)add(pick,'option',t).value=t;
        const preview=add(actions,'p');
        pick.onchange=()=>{
          note=pick.value;preview.textContent=note;
          prompt.textContent=note?'Draf sementara. Data PKH-KU tetap sama.':'Pilih kegiatan yang sudah diperiksa.';
          check.checked=false;check.onchange();
        };
      }
      actions.append(confirm);
      check.onchange=()=>{
        bar.replaceChildren();if(!check.checked)return;
        const link=add(bar,'a','Unduh foto','primary');link.href=r.src;
        link.download='eviden_'+p.replace('-','')+'_'+filePart(r.component)+(r.personName?'_'+filePart(r.personName):'_tanpa_nama')+'.'+(type[1]==='jpeg'?'jpg':type[1]);
        if(note){
          const copy=add(bar,'button','Salin catatan');
          copy.onclick=async()=>{try{await navigator.clipboard.writeText(note);copy.textContent='Tersalin';}catch{copy.textContent='Salin teks di atas secara manual';}};
        }
      };
    };
    img.src=r.src;
  }
  function show(r){
    clear();selected=r;list();const id=rev;
    const [y,start]=$('period').value.split('-').map(Number);
    $('info').textContent=r.name+' · '+r.groupName+' · '+y;
    for(let i=start;i<start+3;i++){
      const p=y+'-'+String(i+1).padStart(2,'0'),section=add($('cards'),'section');
      add(section,'b',months[i]+' '+y);const wait=add(section,'small','Memuat laporan…');
      Promise.resolve().then(()=>id===rev?call('evidenceMonth',r.kpmId,p):[]).then(data=>{
        if(id!==rev)return;
        if(data.some(v=>v.period!==p||v.kpmId!==r.kpmId))throw Error();
        if(!data.length){wait.textContent='Belum ada laporan Lansia atau Balita untuk bulan ini.';return;}
        data.forEach(v=>card(section,v,p));wait.remove();
      }).catch(()=>{if(id===rev){section.replaceChildren();add(section,'b',months[i]);add(section,'p','Gagal memuat. Klik Muat ulang.','warn');}});
    }
  }
  async function load(){
    bridgeClose();const old=selected?.kpmId,id=++seq;clipSeq++;ready=false;clear();rows=[];$('list').replaceChildren();
    $('siksStatus').textContent='';$('info').textContent='Memuat daftar keluarga…';$('q').disabled=true;$('callSiks').disabled=true;
    try{
      const data=await call('getKpmDirectory',{});
      if(seq!==id)return;
      rows=data;ready=true;$('info').textContent='';
      if(exactNik)matchNik(exactNik);
      else{list();const r=rows.find(x=>x.kpmId===old);if(r)show(r);}
      bridgeOpen();
    }catch{if(id===seq)$('info').textContent='Daftar gagal dimuat. Coba Muat ulang.';}
    finally{if(id===seq){$('q').disabled=false;$('callSiks').disabled=!ready;}}
  }
  $('callSiks').onclick=callSiks;
  $('q').oninput=()=>{clipSeq++;exactNik='';$('siksStatus').textContent='';const value=$('q').value.trim();if(/^[0-9]{16}$/.test(value))matchNik(value);else{clear();list();}};
  $('period').onchange=()=>{if(selected)show(selected);};
  $('reload').onclick=load;
  $('launch').onclick=()=>{dlg.showModal();load();};
  $('close').onclick=()=>dlg.close();dlg.onclose=reset;
  return ()=>{stopFormProvider();window.removeEventListener('message',bridgeMessage);reset();dlg.close();host.remove();};
}

