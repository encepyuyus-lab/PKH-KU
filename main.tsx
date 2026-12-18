import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {createClient} from '@supabase/supabase-js'
import './style.css'

const env=import.meta.env
const client=env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY
 ? createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false}}) : null
type Group={id:string,nama:string,kpm:{nama:string,desa:string,bantuan:string}[]}
function Dashboard({logout}:{logout:()=>void}){
 const [groups,setGroups]=useState<Group[]>([])
 const [owner,setOwner]=useState<{id:string,nama:string}>()
 const [message,setMessage]=useState('Memuat profil…')
 const [busy,setBusy]=useState(true)
 async function refresh(){
  setBusy(true)
  const p=await client!.from('pendamping').select('id,nama').single()
  if(!p.data){setOwner(undefined);setGroups([]);setMessage('Profil pendamping aktif belum tersedia.');setBusy(false);return}
  setOwner(p.data)
  const g=await client!.from('kelompok').select('id,nama,kpm(nama,desa,bantuan)').order('nama')
  setGroups(g.data??[])
  setMessage(g.error?'Gagal memuat kelompok.':g.data.length?'':'Belum ada kelompok.')
  setBusy(false)
 }
 useEffect(()=>{void refresh()},[])
 return <><button onClick={logout}>Keluar</button><h1>Kelompok dampingan</h1>
 {owner&&<><p>{owner.nama}</p><form onSubmit={async e=>{
  e.preventDefault()
  const form=e.currentTarget
  const nama=String(new FormData(form).get('nama')).trim()
  if(!nama||busy)return
  setBusy(true)
  const {error}=await client!.from('kelompok').insert({pendamping_id:owner.id,nama})
  if(error){setMessage(error.code==='23505'?'Nama kelompok sudah digunakan.':'Kelompok gagal disimpan.');setBusy(false);return}
  form.reset();await refresh()
 }}><input name="nama" aria-label="Nama kelompok" placeholder="Nama kelompok" required maxLength={120}/><button disabled={busy}>Tambah kelompok</button></form></>}
 <p role="status">{message}</p>
 {groups.map(g=><details key={g.id}><summary>{g.nama} · {g.kpm.length} KPM</summary>
 <form onSubmit={async e=>{
  e.preventDefault()
  if(busy)return
  const form=e.currentTarget
  const data=new FormData(form)
  const field=(name:string)=>String(data.get(name)??'').trim()
  if(!field('nama')){setMessage('Isi nama KPM.');return}
  setBusy(true)
  const {error}=await client!.from('kpm').insert({kelompok_id:g.id,nama:field('nama'),desa:field('desa'),bantuan:field('bantuan')})
  if(error){setMessage('KPM gagal disimpan.');setBusy(false);return}
  form.reset();await refresh()
 }}>
 <label>Nama KPM<input required maxLength={150} name="nama"/></label>
 <label>Desa<input name="desa"/></label>
 <label>Jenis bantuan<input name="bantuan"/></label>
 <button disabled={busy}>Tambah KPM</button></form>
 {g.kpm.map((k,i)=><p key={i}>{k.nama} · {k.desa} · {k.bantuan}</p>)}</details>)}</>
}
function App(){
 const [uid,setUid]=useState('')
 const [error,setError]=useState('')
 useEffect(()=>{const sub=client?.auth.onAuthStateChange((_,s)=>setUid(s?.user.id??''))
 return ()=>sub?.data.subscription.unsubscribe()},[])
 if(!client)return <p>Proyek Supabase belum terhubung. Lihat README untuk konfigurasi.</p>
 if(uid)return <Dashboard key={uid} logout={()=>{setUid('');void client.auth.signOut({scope:'local'})}}/>
 return <><h1>Masuk sebagai pendamping</h1>
 <form onSubmit={async e=>{
 e.preventDefault()
 const data=new FormData(e.currentTarget)
 setError('Memeriksa akun…')
 const r=await client.auth.signInWithPassword({email:String(data.get('email')),password:String(data.get('password'))})
 setError(r.error?'Gagal masuk. Periksa akun dan koneksi.':'')
 }}><label>Email<input type="email" name="email" required autoComplete="username"/></label>
 <label>Kata sandi<input type="password" name="password" required autoComplete="current-password"/></label>
 <button>Masuk</button></form><p role="status">{error}</p></>
}
createRoot(document.getElementById('root')!).render(<main><strong>PKH-KU</strong><App/></main>)
