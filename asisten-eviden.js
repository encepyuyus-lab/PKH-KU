import {downloadRoster} from './siks-export.js';
import {mountFormProvider} from './asisten-form.js';
import {evidencePolicy,evidencePreview,evidenceKind,normEvidence} from './asisten-active.js';
import {compareComponentRosters} from './rekon-komponen.js';
const EVIDENCE_HOST_ID = 'pkhAsistenEvidenceHost';

export function mountEvidence(owner, call, today, demo=false) {
  if(!owner) return ()=>{};
  const anchor=document.getElementById('dashboardCommitProgress');
  if(!anchor) return ()=>{};
  // A session can be restored more than once while requests are still resolving.
  // Keep the dashboard launcher idempotent: one active host per document.
  document.getElementById(EVIDENCE_HOST_ID)?.remove();
  document.getElementById('pkhSchoolSettingsSlot')?.remove();
  const host=document.createElement('div');
  host.id=EVIDENCE_HOST_ID;
  anchor.before(host);
  const schoolSlot=document.createElement('div');schoolSlot.id='pkhSchoolSettingsSlot';schoolSlot.hidden=true;host.after(schoolSlot);
  const root=host.attachShadow({mode:'closed'});
  root.innerHTML=`
  <style>
  :host{display:block;margin-top:14px;font:15px/1.45 system-ui;color:#173e36}
  *{box-sizing:border-box}
  /* Keep the modal inside the viewport; only its contents scroll. The modal
     display rule must apply only when open, to preserve native dialog behavior. */
  dialog{color:inherit;border:0;border-radius:18px;position:fixed;inset:0;margin:auto;width:min(975px,calc(100vw - 24px));max-width:calc(100vw - 24px);height:min(900px,calc(100vh - 24px));max-height:calc(100vh - 24px);height:min(900px,calc(100dvh - 24px));max-height:calc(100dvh - 24px);padding:0;background:#f5f8f6;overflow:hidden}
  dialog[open]{display:flex;flex-direction:column}
  dialog::backdrop{background:#0b2926aa}header,.bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  header{flex:0 0 auto;padding:14px 18px;background:#064f40;color:white;justify-content:space-between}
  #evidenceBody{flex:1 1 auto;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior-y:contain;scrollbar-gutter:stable;touch-action:pan-y pinch-zoom;padding:16px}
  #evidenceBody:focus-visible{outline:2px solid #07805e;outline-offset:-2px}
  button,input,select,a{font:inherit;border-radius:9px;padding:9px 12px;background:white;color:#075946;border:1px solid #c7dcd4;max-width:100%;min-width:0}
  a,button{font-weight:600;cursor:pointer;text-decoration:none}button:hover,a:hover{background:#e0f5e9}
  button:disabled{cursor:not-allowed;opacity:.6}#siksCall{margin-bottom:8px}#siksStatus:empty{display:none}
  .primary{background:#006451;color:white}
  .work-menu{padding:14px;border:1px solid #cfe1d7;border-radius:12px;background:#f4f9f5}
  .work-menu h3{margin:0 0 9px;font-size:16px;color:#07533f}
  .work-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .work-grid button{min-height:78px;width:100%;text-align:left;display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:11px 12px;font-size:14px;background:#fff;border:1px solid #bbd6c9}
  .work-grid button:hover{background:#e0f5e9}.work-grid button small{font-weight:400;font-size:12px;margin:0;line-height:1.35;color:#49655e}
  #workMessage:empty,#recordingStatus:empty{display:none}
  #recordingStatus{font-weight:650;color:#075946}
  [hidden]{display:none!important}
  @media(max-width:480px){.work-grid{grid-template-columns:1fr}.work-grid button{min-height:0}}
  input{flex:1 1 235px}#list{max-height:155px;overflow:auto;margin:10px 0}
  #list button{width:100%;text-align:left;margin:2px 0}#list [aria-pressed=true]{background:#cfefdf;border-color:#007456}
  #cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  section{background:white;border:1px solid #dae6e0;border-radius:12px;padding:12px;overflow-wrap:anywhere}
  article{border-top:1px solid #dae6e0;margin-top:10px;padding-top:10px}
  img{width:100%;height:180px;object-fit:contain;background:#eef3f0;border-radius:8px;display:block;margin:8px 0}
  small{display:block;color:#49655e;margin:6px 0;font-size:14px}p{margin:8px 0}
  .warn{color:#874700;background:#fff2d6;padding:8px;border-radius:8px}
  label{display:block;margin:10px 0}#info{font-weight:650;margin-bottom:12px}
  #backgroundStatus{color:#075946;font-weight:650;margin:0 0 8px}details{margin:6px 0}summary{color:#075946;cursor:pointer;font-weight:600}#siksStatus{margin:4px 0}#observedPanel{background:#e7f3ed;border-radius:8px;padding:7px 10px;margin:6px 0}#observedPanel[hidden]{display:none}.active{color:#086249;font-weight:650}.focus{outline:2px solid #07805e;outline-offset:-2px}
  /* In a split screen each monthly report gets the full available width. */
  @media(max-width:820px){#cards{grid-template-columns:minmax(0,1fr);gap:8px}#evidenceBody{padding:12px}section{padding:10px}img{height:clamp(152px,35dvh,250px)}}
  @media(max-width:460px),(max-height:420px){header{padding:8px 12px}#evidenceBody{padding:10px}section{padding:8px}}
  </style>
  <section class="work-menu" aria-label="Menu pekerjaan SIKS-NG">
    <h3>Asisten SIKS-NG</h3>
    <div class="work-grid">
      <button id="launch" type="button">Verifikasi Lansia &amp; Balita<small>Siapkan foto dan catatan laporan komitmen.</small></button>
      <button id="educationLaunch" type="button">Pengaturan PDF Pendidikan<small>Tambah sumber absensi sekolah dari Drive.</small></button>
      <button id="draftLaunch" type="button">Rekam Komponen Keluarga<small>Catat NIK, nama, dan jenis komponen anggota.</small></button>
      <button id="distributionLaunch" type="button">Distribusi KPM ke Kelompok<small>Periksa calon P2K2 dan tentukan kelompoknya.</small></button>
    </div>
    <small id="recordingStatus" role="status"></small><small id="workMessage" role="status"></small>
  </section>
  <dialog aria-label="Asisten SIKS-NG"><header><b id="dialogTitle">Verifikasi Lansia &amp; Balita</b><button id="close" type="button">Tutup</button></header>
  <main id="evidenceBody" tabindex="0" autofocus aria-label="Isi pekerjaan — gulir untuk melihat seluruh isi">
  <small id="backgroundStatus" role="status" aria-live="polite">PKH-KU siap di latar belakang ketika penghubung terhubung.</small>
  <div id="evidenceView">
  <small id="hint"></small><small id="siksStatus" role="status" aria-live="polite"></small>
  <details id="manual" open><summary>Cari KPM secara manual</summary><div id="siksCall"><button id="callSiks" class="primary" type="button" disabled>Cari dari NIK yang disalin</button><small>Jika penghubung belum aktif, salin NIK pengurus lalu klik tombol ini atau tempel NIK lengkap.</small><small id="bridgeStatus" role="status">Pencarian manual tersedia.</small></div>
  <input id="q" aria-label="Cari keluarga" placeholder="Nama, NIK pengurus, atau kelompok" autocomplete="off"><div id="list"></div></details>
  <div class="bar"><select id="period" aria-label="Periode laporan"></select><button id="reload" type="button">Muat ulang laporan</button></div>
  <div id="info" role="status"></div>
  <div id="observedPanel" hidden><small id="observedStatus" role="status" aria-live="polite"></small><details id="observedMore"><summary>Anggota yang terlihat di formulir</summary><div id="observedList"></div><small>Hanya nama yang terlihat saat membuka formulir; bukan daftar komponen lengkap. Data induk dan laporan tidak berubah.</small></details></div>
  <div id="cards"></div>
  <small>Periksa foto, catatan, anggota, dan bulan sebelum menyimpan di SIKS-NG. Asisten tidak menekan Simpan.</small>
  </div>
  <section id="draftPanel" hidden><b>Perekaman daftar anggota keluarga</b><small>Di SIKS-NG → Verifikasi Komitmen: salin NIK pengurus, buka Aksi pada baris yang sama, lalu salin NIK setiap anggota. Hasil hanya draf, bukan perubahan data induk.</small><div class="bar"><button type="button" class="primary" id="draftToggle">Mulai rekam komponen</button><button type="button" id="draftRefresh">Periksa hasil rekaman</button><button type="button" id="draftDownload">Unduh Excel hasil rekaman</button></div><small id="draftStatus" role="status">Perekaman belum aktif.</small><small id="draftTotals" role="status"></small></section>
  </main></dialog>`;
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
  let rows=[],selected=null,rev=0,seq=0,clipSeq=0,ready=false,exactNik="",viewMode='evidence';
  let mirrored=null,mirrorMessage='',mirrorBusy=false;
  let observationRev=0, observation=null, observationMessage='', observedEvent=null;
  function forgetObservation(){
    observationRev++;observation=null;observationMessage='';observedEvent=null;
    $('observedPanel').hidden=true;$('observedStatus').textContent='';$('observedList').replaceChildren();
  }
  function drawObservation(){
    const panel=$('observedPanel'),list=$('observedList');
    panel.hidden=!mirrored||!selected||selected.kpmId!==mirrored.kpmId;
    if(panel.hidden)return;
    list.replaceChildren();
    const fallback=observationMessage||'Belum ada komponen SIKS-NG teramati. Buka formulir Komitmen seperti biasa.';
    if(!observation){$('observedStatus').textContent=fallback;return;}
    const local=observation.componentDetails||{},names=observation.componentNames||{},obs=observation.observations;
    const k=observedEvent;
    const label=t=>t==='LANSIA'?'Lansia':'Balita';
    const base='PKH-KU: Lansia '+String(local.Lansia??'—')+' · Balita '+String(local.Balita??'—');
    $('observedStatus').textContent=observationMessage||(k?'Komponen SIKS-NG tercatat: '+k.personName+' · '+label(k.componentType)+' · '+k.period:obs.length+' pengamatan tersimpan')+' | '+base;
    if(!obs.length){add(list,'small','Belum ada nama anggota yang terlihat di SIKS-NG.');return;}
    // The common reconciliation policy sees each observed component-period
    // as partial; it will never change counts/slots based on opened forms.
    const buckets=new Map();
    for(const o of obs){
      const key=o.period+'|'+o.component;
      if(!buckets.has(key))buckets.set(key,{period:o.period,component:o.component,members:[]});
      buckets.get(key).members.push({name:o.name});
    }
    for(const b of buckets.values()){
      const result=compareComponentRosters([{kpmId:mirrored.kpmId,nik:mirrored.nik,componentDetails:local,componentNames:names}],
        [{nik:mirrored.nik,component:b.component,members:b.members,complete:false}]).results[0];
      const localNames=Object.entries(names).filter(([slot])=>evidenceKind(slot)===b.component).map(([,name])=>normEvidence(name));
      add(list,'small',b.period+' · '+label(b.component)+' · '+b.members.map(m=>m.name+(localNames.includes(normEvidence(m.name))?' (sama di PKH-KU)':' (belum cocok di PKH-KU)')).join(', '));
      const n=result?.localCount;
      if(typeof n==='number'&&b.members.length>n)add(list,'small','Nama teramati melebihi jumlah PKH-KU; perlu periksa data.','warn');
      else if(result?.status==='AMBIGUOUS_LOCAL_NAMES'||result?.status==='AMBIGUOUS_SOURCE_NAMES')add(list,'small','Identitas belum pasti; perlu pemeriksaan.','warn');
    }
  }
  function requestObservation(event=null){
    const row=event?{kpmId:event.kpmId,nik:event.nik}:mirrored;
    if(!row||!/^\d{16}$/.test(String(row.nik??'').trim()))return;
    const visibleMirror=mirrored?.kpmId===row.kpmId&&String(mirrored.nik??'').trim()===String(row.nik??'').trim();
    const displayed=visibleMirror?mirrored:null,id=visibleMirror?++observationRev:null;
    if(visibleMirror){
      if(event){observedEvent=event;observationMessage='Mencatat anggota yang terlihat di formulir SIKS-NG…';}
      else observationMessage='Memuat pengamatan komponen…';
      drawObservation();
    }
    // Asynchronous, independent of the form response. Neither a failed
    // observation nor a slow database response may block evidence preparation.
    Promise.resolve().then(()=>call(event?'recordSiksObservation':'getSiksObservation',{
      kpmId:row.kpmId,nik:String(row.nik).trim(),
      ...(event?{period:event.period,componentType:event.componentType,personName:event.personName}:{})
    })).then(data=>{
      if(id===null||id!==observationRev||mirrored!==displayed)return;
      if(data?.kpmId!==row.kpmId||data.complete!==false||!Array.isArray(data.observations))throw Error('Pengamatan tidak sesuai');
      observation=data;observationMessage='';drawObservation();
    }).catch(()=>{
      if(id===null||id!==observationRev||mirrored!==displayed)return;
      observationMessage='Pengamatan SIKS-NG belum tersimpan. Penyiapan eviden tetap berjalan.';drawObservation();
    });
  }

  function mirrorEvent(event){
    if(event.type==='lookup-start'||event.type==='lookup-failed'||event.type==='lookup-clear'){
      forgetObservation();mirrored=null;mirrorBusy=event.type==='lookup-start';mirrorMessage=event.message||(mirrorBusy?'Mencocokkan NIK dari SIKS-NG…':'Pilihan SIKS-NG dikosongkan.');
      // Matching feedback belongs in the report dialog, not the menu title.
      if(dlg.open&&viewMode==='evidence'){seq++;clipSeq++;clear();exactNik='';$('q').value='';$('list').replaceChildren();$('siksStatus').textContent=mirrorMessage;$('manual').open=false;$('q').disabled=false;$('callSiks').disabled=!ready;}
      return;
    }
    if(event.type==='lookup-match'){
      mirrored=event.row;mirrorBusy=false;mirrorMessage='KPM cocok: '+event.row.name+' · '+event.row.groupName;
      // Matching feedback belongs in the report dialog, not the menu title.
      if(dlg.open&&viewMode==='evidence'){
        seq++;clipSeq++;rows=event.directory;ready=true;exactNik=String(event.row.nik??'').trim();$('q').value='';$('q').disabled=false;$('callSiks').disabled=false;
        $('manual').open=false;$('siksStatus').textContent=mirrorMessage+' — menampilkan laporan.';$('evidenceBody').scrollTop=0;show(event.row);bridgeOpen();
      }
      requestObservation();
      return;
    }
    if(event.type==='member-observed'){
      requestObservation(event);
      return;
    }
    if(event.type==='prepare-month'&&mirrored?.kpmId===event.kpmId&&dlg.open&&viewMode==='evidence'&&selected?.kpmId===event.kpmId){
      const [year,month]=event.period.split('-').map(Number),start=Math.floor((month-1)/3)*3,value=year+'-'+start;
      if($('period').value!==value){
        if(!Array.from($('period').children).some(o=>o.value===value))add($('period'),'option',months[start]+' – '+months[start+2]+' '+year).value=value;
        $('period').value=value;
      }
      $('siksStatus').textContent=mirrorMessage+' · Formulir '+months[month-1]+' '+year+' · '+event.personName;
      show(selected,event);
    }
  }
  let draftRecording=false,draftSummarySeq=0;
  async function refreshDraft(){
    const seq=++draftSummarySeq;
    try{const r=await call('getSiksDraftSummary',{});if(seq!==draftSummarySeq)return;
      $('draftTotals').textContent='Keluarga '+r.families+' · cocok '+r.matched+' · belum ada '+r.unmatched+' · NIK ganda '+r.duplicate+' · NIK anggota '+r.completeMembers+'/'+r.members+' · konflik '+r.conflicts;
    }catch{if(seq===draftSummarySeq)$('draftTotals').textContent='Ringkasan belum dapat dimuat.';}
  }
  function draftFeedback(r){
    if(!draftRecording)return;
    $('draftStatus').textContent=r.error?'Perekaman belum tersimpan; periksa koneksi.':
      (r.match==='matched'?'Cocok · '+r.groupName:r.match==='unmatched'?'KPM belum ada — masuk pemeriksaan':'NIK ganda — perlu pemeriksaan')+
      ' · NIK anggota '+r.completeMembers+'/'+r.members+(r.conflicts?' · konflik '+r.conflicts:'');
    void refreshDraft();
  }
  $('draftToggle').onclick=()=>{
    if(demo)return;
    draftRecording=!draftRecording;
    $('draftToggle').textContent=draftRecording?'Hentikan rekam komponen':'Mulai rekam komponen';
    $('recordingStatus').textContent=draftRecording?'Rekam Komponen Keluarga sedang aktif.':'';
    $('draftStatus').textContent=draftRecording?'Aktif. Salin NIK pengurus di SIKS-NG.':'Perekaman berhenti. Draf tersimpan tetap ada.';
    void refreshDraft();
  };
  $('draftRefresh').onclick=refreshDraft;
  const downloadButton=$('draftDownload');
  if(downloadButton)downloadButton.onclick=async()=>{
    if(demo||downloadButton.disabled)return;
    downloadButton.disabled=true;
    try{
      $('draftStatus').textContent='Menyiapkan Excel hasil perekaman…';
      const snapshot=await call('getSiksReconciliation',{});
      if(!snapshot?.families?.length)throw Error('Belum ada hasil perekaman.');
      downloadRoster(snapshot);
      $('draftStatus').textContent='Excel hasil perekaman telah dibuat. Simpan dengan aman.';
    }catch(e){$('draftStatus').textContent='Unduhan gagal: '+(e?.message||'periksa koneksi.');}
    finally{downloadButton.disabled=false;}
  };
  if(demo)for(const id of ['educationLaunch','draftLaunch','distributionLaunch'])$(id).hidden=true;
  const stopFormProvider=demo?()=>{}:mountFormProvider(call,message=>{$('backgroundStatus').textContent=message;},mirrorEvent,{recording:()=>draftRecording,onDraft:draftFeedback});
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
    if(!ready||!dlg.open||viewMode!=='evidence')return;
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
    if(mirrored||mirrorBusy)return;
    bridgeLast=m.order;clipSeq++;
    matchNik(m.nik);
  }
  window.addEventListener('message',bridgeMessage);
  function clear(){
    rev++;selected=null;$('observedPanel').hidden=true;$('cards').replaceChildren();$('info').textContent='';
  }
  function reset(){
    $('observedPanel').hidden=true;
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
      b.onclick=()=>{if(!b.disabled){forgetObservation();mirrored=null;mirrorBusy=false;mirrorMessage='';show(r);}};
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
  function card(section,r,p,state,focus=false,existing=null,repeatCount=0){
    const a=existing||add(section,'article');
    if(existing)a.replaceChildren();
    add(a,'strong',r.component+(r.personName?' · '+r.personName:''));
    if(focus)a.className='focus';
    if(state==='active')add(a,'small','Eviden aktif · anggota tercatat','active');
    else if(state==='review')add(a,'small','Perlu konfirmasi · belum dipilih otomatis','warn');
    else if(state==='blocked')add(a,'small',normEvidence(r.result)==='tidak memenuhi'&&!/koreksi|ditolak|tidak sah/i.test(String(r.status||''))?'Laporan terakhir · foto asli, status Tidak Memenuhi':'Laporan terakhir · belum dapat digunakan','warn');
    else if(state==='incomplete')add(a,'small','Eviden belum lengkap','warn');
    else if(state==='archive')add(a,'small','Arsip lama · bukan eviden aktif');
    if(repeatCount>1)add(a,'small','Foto terakhir dari '+repeatCount+' pengiriman identik. '+(repeatCount-1)+' versi tersimpan di arsip.');
    if(!r.personName)add(a,'small','Nama anggota belum tercatat pada laporan ini. Identitas Suami/Istri atau urutan Balita belum dapat dipastikan.','warn');
    add(a,'small',[r.status,r.result].filter(Boolean).join(' · '));
    let note=String(r.notes||'').trim();
    if(note)add(a,'p',note);else add(a,'small','Catatan asli belum tersedia.');
    const type=/^data:image\/(png|jpeg|webp);base64,/i.exec(r.src||'');
    if(!type&&r.photoDeferred&&r.reportId&&(state==='active'||state==='review'||state==='blocked'||state==='incomplete')){
      const view=add(a,'button','Lihat foto untuk pemeriksaan');
      view.type='button';
      view.onclick=async()=>{
        const id=rev,kpmId=selected?.kpmId;
        if(!kpmId||kpmId!==r.kpmId)return;
        view.disabled=true;view.textContent='Memuat foto…';
        try{
          const data=await call('evidenceMonth',kpmId,p,{mode:'review',reportId:r.reportId});
          if(id!==rev||selected?.kpmId!==kpmId)return;
          if(data.some(v=>v.kpmId!==kpmId||v.period!==p))throw Error('Konteks berbeda');
          const policy=evidencePolicy(data),photo=policy.retained.find(v=>v.reportId===r.reportId);
          if(!photo||photo.photoDeferred||!photo.src)throw Error('Foto tidak tersedia');
          card(section,photo,p,policy.state.get(photo),focus,a,policy.repeatCounts.get(photo));
        }catch{if(id===rev&&selected?.kpmId===kpmId){view.textContent='Foto belum dapat dimuat. Coba lagi';view.disabled=false;}}
      };
      return;
    }
    if(!type){add(a,'p',r.hasPhoto?'Foto gagal dimuat. Coba muat ulang.':'Laporan tanpa foto.','warn');return;}
    const img=add(a,'img');img.alt='Foto '+r.component+(r.personName?' '+r.personName:'')+' '+p;
    if(state==='archive'||state==='blocked'||state==='incomplete'){img.onerror=()=>{img.remove();};img.onload=()=>{};img.src=r.src;return;}
    const actions=add(a,'details');add(actions,'summary','Unduh / salin manual');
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
  function show(r,prepared=null){
    clear();selected=r;list();drawObservation();const id=rev;
    const [y,start]=$('period').value.split('-').map(Number);
    $('info').textContent=r.name+' · '+r.groupName+' · '+y;
    for(let i=start;i<start+3;i++){
      const p=y+'-'+String(i+1).padStart(2,'0'),section=add($('cards'),'section');
      add(section,'b',months[i]+' '+y);const wait=add(section,'small','Memuat laporan…');
      Promise.resolve().then(()=>id===rev?(prepared?.period===p?prepared.rows:call('evidenceMonth',r.kpmId,p)):[]).then(data=>{
        if(id!==rev)return;
        if(data.some(v=>v.period!==p||v.kpmId!==r.kpmId))throw Error();
        if(!data.length){wait.textContent='Belum ada laporan Lansia atau Balita untuk bulan ini.';return;}
        const policy=evidencePolicy(data);
        const activeCount=policy.candidates.filter(v=>policy.state.get(v)==='active').length;
        const reviewCount=policy.candidates.filter(v=>policy.state.get(v)==='review').length;
        const archiveCount=policy.archive.length;
        wait.textContent=policy.retained.length+' laporan tersedia'+(activeCount?' · '+activeCount+' memenuhi syarat':'')+(reviewCount?' · '+reviewCount+' perlu konfirmasi':'')+(policy.blocked.length?' · '+policy.blocked.length+' laporan belum memenuhi/koreksi':'');
        if(policy.retained.length===1)wait.textContent='1 laporan terakhir'+(activeCount?' · memenuhi syarat':'')+(reviewCount?' · perlu konfirmasi':'')+(policy.blocked.length?' · status asli belum memenuhi/koreksi':'');
        if(prepared?.period===p)section.className='focus';
        if(!policy.candidates.length&&policy.transferable.length)add(section,'p','Foto terakhir tersedia. Status asli laporan dipertahankan.','warn');
        else if(!policy.transferable.length)add(section,'p','Foto laporan belum dapat diisikan.','warn');
        const visible=evidencePreview(policy);
        const focused=v=>prepared?.period===p&&evidenceKind(v.component)===prepared.componentType&&normEvidence(v.personName)===normEvidence(prepared.personName);
        for(const v of visible)card(section,v,p,policy.state.get(v),focused(v),null,policy.repeatCounts.get(v));
        const review=policy.retained.filter(v=>!visible.includes(v));
        if(review.length){
          const details=add(section,'details');
          add(details,'summary','Perlu pemeriksaan ('+review.length+')');
          add(details,'small','Laporan berbeda belum dapat dipastikan sebagai satu anggota. Periksa anggota dan bulan.');
          for(const v of review)card(details,v,p,policy.state.get(v),focused(v),null,policy.repeatCounts.get(v));
        }
        if(archiveCount){
          const details=add(section,'details');add(details,'summary','Arsip versi sebelumnya ('+archiveCount+')');
          if(policy.repeatArchive.length)add(details,'small',policy.repeatArchive.length+' pengiriman foto dan data identik, ditampilkan foto terakhir saja.');
          if(archiveCount>policy.repeatArchive.length)add(details,'small',(archiveCount-policy.repeatArchive.length)+' laporan versi lama yang sudah digantikan.');
          add(details,'small','Laporan asli tetap tersedia di arsip Komitmen PKH-KU.');
        }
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
      if(mirrored){
        const nik=String(mirrored.nik??'').trim(),matches=rows.filter(r=>String(r.nik??'').trim()===nik);
        if(matches.length===1&&matches[0].kpmId===mirrored.kpmId){mirrored=matches[0];$('manual').open=false;matchNik(nik);$('siksStatus').textContent=mirrorMessage;requestObservation();}
        else {forgetObservation();mirrored=null;exactNik='';mirrorMessage='Identitas KPM berubah atau ganda. Salin ulang NIK pengurus.';$('siksStatus').textContent=mirrorMessage;}
      } else if(exactNik)matchNik(exactNik);
      else if(mirrorBusy||mirrorMessage){$('siksStatus').textContent=mirrorMessage;list();}
      else{list();const r=rows.find(x=>x.kpmId===old);if(r)show(r);}
      bridgeOpen();
    }catch{if(id===seq)$('info').textContent='Daftar gagal dimuat. Coba Muat ulang.';}
    finally{if(id===seq){$('q').disabled=false;$('callSiks').disabled=!ready;}}
  }
  $('callSiks').onclick=()=>{forgetObservation();mirrored=null;mirrorBusy=false;mirrorMessage='';return callSiks();};
  $('q').oninput=()=>{forgetObservation();mirrored=null;mirrorBusy=false;mirrorMessage='';clipSeq++;exactNik='';$('siksStatus').textContent='';const value=$('q').value.trim();if(/^[0-9]{16}$/.test(value))matchNik(value);else{clear();list();}};
  $('period').onchange=()=>{if(selected)show(selected);};
  $('reload').onclick=load;
  function openWork(mode){
    viewMode=mode;$('workMessage').textContent='';
    const evidence=mode==='evidence';$('dialogTitle').textContent=evidence?'Verifikasi Lansia & Balita':'Rekam Komponen Keluarga';
    dlg.setAttribute('aria-label',$('dialogTitle').textContent);
    $('evidenceView').hidden=!evidence;$('draftPanel').hidden=evidence;dlg.showModal();$('evidenceBody').scrollTop=0;
    if(evidence){$('manual').open=!mirrored;load();}else{void refreshDraft();}
  }
  $('launch').onclick=()=>openWork('evidence');
  $('draftLaunch').onclick=()=>openWork('draft');
  $('educationLaunch').onclick=()=>{
    const panel=document.querySelector('[data-pkh-school-settings]');
    if(!panel){$('workMessage').textContent='Pengaturan PDF memerlukan Asisten Eviden. Pasang ekstensi terbaru lalu refresh PKH-KU.';return;}
    schoolSlot.hidden=false;panel.open=true;panel.scrollIntoView({behavior:'smooth',block:'start'});$('workMessage').textContent='';
  };
  $('distributionLaunch').onclick=()=>{
    const panel=document.getElementById('siksDistPanel'),filter=document.getElementById('siksDistFilter');
    if(!panel||typeof window.navigatePendamping!=='function'){ $('workMessage').textContent='Buka menu Kelompok → Distribusi KPM ke Kelompok.';return;}
    if(filter)filter.value='p2k2';panel.open=true;window.navigatePendamping('groups');
    setTimeout(()=>panel.scrollIntoView({behavior:'smooth',block:'start'}),100);
  };
  $('close').onclick=()=>dlg.close();dlg.onclose=reset;
  return ()=>{forgetObservation();mirrored=null;stopFormProvider();window.removeEventListener('message',bridgeMessage);reset();dlg.close();host.remove();schoolSlot.remove();};
}



