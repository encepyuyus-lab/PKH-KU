// PKH-KU. Simpan skrip ini secara pribadi. Jalankan hubungkan satu kali.
const SETELAN = __SETELAN__;
function hubungkan() {
  const props = PropertiesService.getUserProperties();
  const id = SETELAN.root || props.getProperty('folder');
  const root = id ? DriveApp.getFolderById(id) : DriveApp.createFolder('DATA KPM DAN KOMITMEN');
  periksa_(root);
  props.setProperty('folder',root.getId());
  sesi_(true);
  const key = Utilities.getUuid()+Utilities.getUuid();
  const trigger = ScriptApp.newTrigger('sinkron').timeBased().everyMinutes(1).create();
  try {
    panggil_(key,{root:root.getId(),pasang:SETELAN.kode,dok:SETELAN.dok});
  } catch(e) {
    ScriptApp.deleteTrigger(trigger);
    throw Error('Periksa akun dan jaringan. Jika kode sudah dipakai atau lewat 15 menit, salin kode baru dari PKH-KU.');
  }
  props.setProperty('kunci',key);
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='sinkron' && t.getUniqueId()!==trigger.getUniqueId()).forEach(t=>ScriptApp.deleteTrigger(t));
  sinkron();
}
function periksa_(root) {
  if(root.isTrashed() || root.getOwner().getEmail()!==Session.getEffectiveUser().getEmail())
    throw Error('Gunakan akun pemilik folder Drive.');
  if(SETELAN.dok) anak_(root,SETELAN.dok);
}
function anak_(root,id) {
  const dir=DriveApp.getFolderById(id), parents=dir.getParents();
  if(!dir.isTrashed()) while(parents.hasNext()) if(parents.next().getId()===root.getId()) return dir;
  throw Error('Folder lama tidak cocok. Periksa Drive.');
}
function panggil_(kunci,opsi) {
  const res=UrlFetchApp.fetch(SETELAN.url+'/rest/v1/rpc/drive_sinkron',{
    method:'post',headers:{apikey:SETELAN.api,Authorization:'Bearer '+sesi_(false)},contentType:'application/json',
    payload:JSON.stringify({kunci,opsi}),muteHttpExceptions:true,followRedirects:false
  });
  if(res.getResponseCode()!==200) throw Error('Sinkronisasi ditolak. Periksa koneksi di PKH-KU.');
  return JSON.parse(res.getContentText());
}
function sinkron() {
  const lock=LockService.getUserLock();
  if(!lock.tryLock(500))return;
  const props=PropertiesService.getUserProperties(),root=props.getProperty('folder'),key=props.getProperty('kunci');
  const kirim=o=>panggil_(key,Object.assign({root},o));
  try {
    const base=DriveApp.getFolderById(root);
    periksa_(base);
    const batas=Date.now()+45000;
    for(let i=0;i<12 && Date.now()<batas;i++){
      const item=kirim({});
      if(!item.id) break;
      let dir=item.folder?anak_(base,item.folder):base;
      item.jalur.forEach(n=>{
        if(n==='DOKUMENTASI P2K2' && SETELAN.dok) dir=anak_(base,SETELAN.dok);
        else {
          const dirs=dir.getFoldersByName(n);
          dir=dirs.hasNext()?dirs.next():dir.createFolder(n);
          if(dir.isTrashed()||dirs.hasNext())throw Error('Periksa folder ganda atau terhapus.');
        }
      });
      const mime=item.isi.split(';')[0].slice(5);
      const name=item.jenis+'-'+item.id+'.'+mime.split('/')[1];
      const bytes=Utilities.base64Decode(item.isi.split(',')[1]);
      const result=simpanTerverifikasi_(dir,name,bytes,mime);
      kirim({id:item.id,file:result.file.getId(),sha:result.sha});
      // Only after ACK: preserve empty placeholders under an explicit quarantine name.
      result.kosong.forEach(file=>{
        try {
          if(file.getSize()===0 && file.getName()===name)
            file.setName(name+'.INVALID-EMPTY-'+file.getId());
        } catch(ignore) {}
      });
    }
  } catch(e) {
    try {kirim({gagal:true});} catch(ignore){}
    throw e;
  } finally {lock.releaseLock();}
}
function sha_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(x=>('0'+(x&255).toString(16)).slice(-2)).join('');
}
function simpanTerverifikasi_(dir,name,bytes,mime) {
  if(!bytes.length) throw Error('Payload foto kosong.');
  const sha=sha_(bytes), kosong=[];
  let beda=false;
  const scan=(filename,utama)=>{
    const files=dir.getFilesByName(filename);
    while(files.hasNext()){
      const f=files.next();
      if(f.isTrashed()) continue;
      if(f.getSize()===0) {if(utama) kosong.push(f); continue;}
      if(f.getSize()===bytes.length && sha_(f.getBlob().getBytes())===sha) return f;
      if(utama) beda=true;
    }
    return null;
  };
  let file=scan(name,true);
  if(!file){
    // Retain non-empty mismatches; retry under a deterministic recovery name.
    const ext=name.lastIndexOf('.');
    const recovery=beda?name.slice(0,ext)+'-recovery-'+sha+name.slice(ext):name;
    file=(beda?scan(recovery,false):null)||dir.createFile(Utilities.newBlob(bytes,mime,recovery));
  }
  if(file.getSize()!==bytes.length || sha_(file.getBlob().getBytes())!==sha)
    throw Error('Isi foto Drive belum sesuai; antrean dipertahankan.');
  return {file,sha,kosong};
}
function sesi_(baru){
  const props=PropertiesService.getUserProperties();
  if(!baru && Number(props.getProperty('exp'))>Date.now()+90000) return props.getProperty('jwt');
  const res=UrlFetchApp.fetch(SETELAN.url+'/auth/v1/'+(baru?'verify':'token?grant_type=refresh_token'),{
    method:'post',contentType:'application/json',headers:{apikey:SETELAN.api},muteHttpExceptions:true,followRedirects:false,
    payload:JSON.stringify(baru?{type:'email',token_hash:SETELAN.otp}:{refresh_token:props.getProperty('refresh')})
  });
  if(res.getResponseCode()!==200)throw Error('Silakan hubungkan ulang melalui PKH-KU.');
  const data=JSON.parse(res.getContentText());
  props.setProperties({jwt:data.access_token,refresh:data.refresh_token,exp:String(Date.now()+data.expires_in*1000)});
  return data.access_token;
}
