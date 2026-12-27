'use strict';
const $=id=>document.getElementById(id);
const pkh=$('pkh'),siks=$('siks'),detail=$('detail'),checkButton=$('check'),activateButton=$('activate'),result=$('result'),stamp=$('stamp');
let busy=false;
function setBusy(value){
 busy=value;checkButton.disabled=value;activateButton.disabled=value;
}
async function update(){
 const r=await chrome.runtime.sendMessage({type:'PKH_BRIDGE_DIAG_V2'});
 if(!r||r.ok===false)throw Error('Pemeriksaan ditolak atau gagal.');
 pkh.textContent=r.pkhReady===1?'Terhubung — Pendamping siap di latar belakang.':r.pkhReady>1?'Lebih dari satu sesi PKH-KU aktif. Sisakan satu tab.':r.pkhTabs?'Tab tersedia — masuk sebagai Pendamping dan muat ulang jika perlu.':'Tab PKH-KU belum ditemukan.';
 siks.textContent=r.siksActive>0?'Terhubung — halaman verifikasi aktif.':r.siksTabs?'Tab tersedia — penghubung belum aktif. Gunakan tombol Aktivasi pada tab SIKS-NG.':'Tab SIKS-NG belum ditemukan dalam profil Chrome ini.';
 detail.textContent=r.siksStatus||'';
 stamp.textContent='Diperiksa '+new Date().toLocaleTimeString('id-ID');
}
async function check(){
 if(busy)return;
 setBusy(true);checkButton.textContent='Memeriksa…';result.textContent='';
 try{await update();}catch(error){result.textContent=String(error.message||error);}
 finally{checkButton.textContent='Periksa ulang';setBusy(false);}
}
async function activate(){
 if(busy)return;
 setBusy(true);activateButton.textContent='Mengaktifkan…';result.textContent='Menjalankan pemeriksaan izin Chrome…';
 try{
  const r=await chrome.runtime.sendMessage({type:'PKH_SIKS_ACTIVATE_V3'});
  result.textContent=r?.message||'Tidak ada jawaban dari Chrome.';
  await update();
 }catch(error){result.textContent=String(error.message||error);}
 finally{activateButton.textContent='Aktifkan pada tab SIKS-NG';setBusy(false);}
}
checkButton.addEventListener('click',check);activateButton.addEventListener('click',activate);check();
