import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const html=fs.readFileSync(new URL("./index.html",import.meta.url),"utf8");
const before=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
for(const script of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(script[1]);
assert.equal((html.match(/id="dashboardCommitPeriod"/g)||[]).length,1);
assert.match(html,/id="dashboardCommitPeriod" type="month"[^>]*onchange="updateCommitmentStats\(this.value\)"/);
assert.match(html,/dashboardCommitProgress'\)\.classList\.toggle\('hidden',!\(ketua\|\|pendamping\)\)/);
assert(!before("async function loadKpmDirectory(force=false)","function invalidateKpmDirectoryCache_").includes("updateCommitmentStats"));
const js=before("let dashboardCommitRequest=0;","async function updateReconciliationProgressStats(period){");
for(const role of ["PENDAMPING","KETUA"]){
 const input={value:""},box={innerHTML:""},recon={value:"2026-12"};
 const profile={role},calls=[],requests=[];
 const testRows={
  "2026-10":[{commitment:"SUDAH"},{commitment:"SUDAH"},{commitment:"BELUM LENGKAP"},{commitment:"BELUM"}],
  "2026-11":[{commitment:"BELUM"},{commitment:"SUDAH"},{commitment:"SUDAH"}],
  "2026-12":[{commitment:"BELUM"},{commitment:"BELUM"}],
  "2026-09":[]
 };
 const c=vm.createContext({profile,token:"test-session",Date,Intl,$:id=>({dashboardCommitPeriod:input,commitmentStats:box,dashboardReconPeriod:recon}[id]),esc:String,callServer:(name,token,d)=>{calls.push({name,token,...d});return new Promise((resolve,reject)=>requests.push({period:d.period,resolve,reject}));}});
 vm.runInContext(js,c);
 const result=c.initDashboardCommitment(Promise.resolve({currentPeriod:"2026-10"}));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(input.value,"2026-10");
 assert.equal(calls.at(-1).period,"2026-10");
 assert.equal(calls.at(-1).groupId,"");
 assert.equal(calls.at(-1).assistance.length,0);
 requests.shift().resolve(testRows["2026-10"]);await result;
 assert.match(box.innerHTML,/50%/);assert.match(box.innerHTML,/2 dari 4 KPM pada periode Oktober 2026/);
 assert.match(box.innerHTML,/<b>2<\/b><span>Belum Komitmen/);
 input.value="2026-11";const early=c.updateCommitmentStats(input.value);
 input.value="2026-12";const late=c.updateCommitmentStats(input.value);
 requests[1].resolve(testRows["2026-12"]);await late;
 requests[0].resolve(testRows["2026-11"]);await early;requests.length=0;
 assert.match(box.innerHTML,/0 dari 2 KPM pada periode Desember 2026/);
 input.value="2026-09";const empty=c.updateCommitmentStats(input.value);
 requests.shift().resolve([]);await empty;assert.match(box.innerHTML,/0%/);
 input.value="2026-11";const error=c.updateCommitmentStats(input.value);requests.shift().reject(new Error("Network"));await error;
 assert.match(box.innerHTML,/Gagal memuat komitmen November 2026/);
 const retry=c.updateCommitmentStats();requests.shift().resolve(testRows["2026-11"]);await retry;
 assert.match(box.innerHTML,/66,7%/);assert.match(box.innerHTML,/2 dari 3 KPM pada periode November 2026/);
 const clear=c.updateCommitmentStats("");await clear;assert.match(box.innerHTML,/Pilih bulan dan tahun/);
 assert.equal(recon.value,"2026-12");assert.equal(requests.length,0);
 console.log("OK",role,"periode awal, cakupan, statistik, balapan permintaan, kosong, gagal, retry, rekonsiliasi terpisah");
}
