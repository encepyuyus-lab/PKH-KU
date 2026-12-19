import source from "./drive.gs?raw";
export function drivePanel(db, owner) {
  const el = document.getElementById('drivePanel');
  el.innerHTML = `<details style="padding:12px 16px;margin:12px 0;background:white;color:#174b3b;border:1px solid #cbded6;border-radius:14px">
  <summary style="cursor:pointer;font-weight:700">Google Drive · <span aria-live="polite">Memeriksa…</span></summary>
  <p data-note></p><p data-info></p>
  <button class="btn secondary" data-check>Periksa sekarang</button>
  <div data-owner hidden>
  <p>Gunakan akun Google pemilik folder. Konektor privat memerlukan izin Drive, koneksi ke Supabase dan penjadwalan setiap menit. Foto baru tetap tersedia di aplikasi. Jangan bagikan skrip atau kodenya.</p>
  <ol style="padding-left:18px;line-height:1.65">
  <li>Buka <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">proyek Apps Script baru ↗</a> di akun yang benar. Jangan timpa aplikasi lama.</li>
  <li>Kembali ke sini, lalu tekan <button class="btn" data-copy>Salin konektor</button>. Kode sekali pakai berlaku maksimal 15 menit.</li>
  <li>Tempel menggantikan contoh di Code.gs pada proyek baru. Simpan, pilih <b>hubungkan</b>, klik <b>Jalankan</b> dan izinkan akses Google.</li>
  <li>Periksa kembali status di sini. Jika sudah aktif, jangan jalankan hubungkan lagi.</li></ol>
  <button class="btn secondary" data-off hidden>Putuskan koneksi</button></div><p data-result role="status"></p></details>`;
  const get = name => el.querySelector('[data-'+name+']');
  const result = msg => get('result').textContent=msg;
  const summary = el.querySelector('span');
  const rpc = async aksi => {
    const {data,error}=await db.rpc('drive_ui',{aksi});
    if(error || !data) throw Error('Tidak dapat memeriksa Drive.');
    return data;
  };
  let state;
  async function check(){
    try {
      state=await rpc('status');
      summary.textContent=(!state.aktif?'Belum terhubung':!state.sehat?'Periksa koneksi':'Terhubung')+' · '+state.antre+' menunggu';
      const ready = state.lama || (state.sandi && state.profil);
      get('owner').hidden=!owner || !ready;
      get('off').hidden=!state.aktif;
      get('info').textContent=owner && !ready?'Buka pengaturan akun, ubah sandi awal dan simpan profil untuk melanjutkan.':(!owner?'Penyimpanan mengikuti pendamping kelompok.':state.lama?'Folder lama · DATA KPM DAN KOMITMEN':'Folder pribadi pendamping');
      get('note').textContent=(!state.aktif?'Foto sebelum aktivasi hanya tersimpan di aplikasi dan tidak dikirim otomatis.':!state.sehat?'Periksa izin Google dan pemicu sinkron.':state.antre?'Tunggu hingga antrean kosong.':'Tidak ada kiriman tertunda.')+(state.selesai?' Verifikasi terakhir '+new Date(state.selesai).toLocaleString('id-ID'): ' Belum ada foto baru terverifikasi.');
      if(state.aktif) result('');
    } catch { summary.textContent='Status belum tersedia'; }
  }
  get('check').onclick=check;
  get('copy').onclick=async()=>{
    if(state?.aktif && !confirm('Pasang ulang konektor? Setelah berhasil, pemicu lama harus dihapus.'))return;
    get('copy').disabled=true;
    result('Menyiapkan kode pribadi…');
    try{
      const {data,error}=await db.functions.invoke('izin-drive',{body:{}});
      if(error || !data?.otp)throw Error();
      await navigator.clipboard.writeText(source.replace('__SETELAN__',JSON.stringify({...data,url:import.meta.env.VITE_SUPABASE_URL,api:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY})));
      result('Tersalin. Tempel di proyek baru dan jalankan hubungkan sekarang.');
    } catch {result('Gagal menyalin. Periksa izin papan klip dan sesi login, lalu coba lagi.');}
    finally {get('copy').disabled=false;}
  };
  get('off').onclick=async()=>{
    if(!confirm('Hentikan pengiriman ke Drive? Berkas lama tetap ada.'))return;
    try{await rpc('putus');await check();result('Akses dicabut. Hapus pemicu sinkron di Apps Script.');}
    catch{result('Gagal memutuskan koneksi.');}
  };
  const first=check();
  const timer=setInterval(()=>{if(!document.hidden)check()},60000);
  return {stop:()=>clearInterval(timer),check,async guard(fn){
    await first;
    if(state && !state.lama && (!state.aktif || (owner && (!state.sandi || !state.profil))) && !['savePendampingProfile','changeOwnPassword'].includes(fn))
      throw Error(owner?'Lengkapi profil, ganti sandi dan hubungkan Drive terlebih dahulu.':'Pendamping perlu menghubungkan Drive terlebih dahulu.');
  },async password(){if(owner && !state?.lama)await rpc('sandi')}};
}
