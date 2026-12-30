import {suggestGroups,locationNameDiff} from './siks-kampung.js';
window.pkhSuggestGroups=suggestGroups;window.pkhLocationNameDiff=locationNameDiff;
import {schoolCloudRequest} from './school-cloud-provider.js';
import {downloadRoster} from './siks-export.js';
window.pkhDownloadRoster=downloadRoster;
import { evidencePolicy, evidenceSelection, evidencePreview } from './asisten-active.js';
import { mountEvidence } from './asisten-eviden.js';
let removeEvidence;
import {drivePanel} from "./drive.js";
let drive;
import "./riwayat.js";
import * as p2Exif from "./exif.js";
window.p2Exif = p2Exif;
import { createClient } from "@supabase/supabase-js";
import { p2k2 } from "./presensi.js";
// Upgrade existing browser sessions without storing a password. Never revive
// a legacy tab's credentials after a deliberate sign-out.
const authKey = 'sb-'+new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]+'-auth-token';
const migrationKey = 'pkh-session-storage-v1';
if (!localStorage.getItem(migrationKey)) {
  if (!localStorage.getItem(authKey) && sessionStorage.getItem(authKey)) {
    for (const key of [authKey,'username','kpmToken']) {
      const value=sessionStorage.getItem(key);
      if(value!==null)localStorage.setItem(key,value);
    }
  }
  localStorage.setItem(migrationKey,'1');
}
for (const key of [authKey,'username','kpmToken']) sessionStorage.removeItem(key);
const db = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { storage: localStorage, persistSession: true, autoRefreshToken: true } },
);
export async function read(request) {
  const { data, error } = await request;
  if (error)
    throw Error(
      error.code === "23505"
        ? "Data sudah tercatat."
        : error.message || "Permintaan gagal",
    );
  return data;
}
const rpc = (fn, params = {}) => read(db.rpc(fn, params));
const now = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(
    new Date(),
  );
const previewReadonly = import.meta.env.VITE_PREVIEW_READONLY === "1";
const ok = { message: "Data tersimpan." };
let ctx;
let sessionUserId=null,sessionGeneration=0;
function clearLoginState() {
  for(const key of ['username','kpmToken']) {
    localStorage.removeItem(key);sessionStorage.removeItem(key);
  }
}
if (typeof db !== "undefined") db.auth?.onAuthStateChange?.((event,session)=>{
  if(event==='SIGNED_OUT' || (sessionUserId&&session?.user?.id&&session.user.id!==sessionUserId)){
    sessionGeneration++;
    sessionUserId=null;
    drive?.stop();removeEvidence?.();ctx=null;
    // On explicit logout the login view is already hidden from other tabs
    // by the storage event. Revocation also clears this browser's UI.
    if(event==='SIGNED_OUT')clearLoginState();
    if(document.body.classList.contains('authenticated')) location.reload();
  }
});
const pending = new Map();
function share(key, fn) {
  if (!pending.has(key))
    pending.set(
      key,
      fn().finally(() => pending.delete(key)),
    );
  return pending.get(key);
}
export function image(x) {
  return x?.base64 && /^image\/(png|jpeg|webp)$/.test(x.mime)
    ? "data:" + x.mime + ";base64," + x.base64
    : null;
}
async function session(username) {
  const generation=sessionGeneration;
  const {data,error}=await db.auth.getSession();
  if(error)throw error;
  if(!data?.session?.user){const e=Error("Sesi login tidak tersedia.");e.code="AUTH_REQUIRED";throw e;}
  const user=data.session.user;
  username=username||user.email||"";
  removeEvidence?.();
  const role = await rpc("dasbor_saya");
  if (role?.admin) {
    // The admin page may use its own legacy sessionStorage-based client.
    const saved=localStorage.getItem(authKey);
    if(saved)sessionStorage.setItem(authKey,saved);
    if(username)sessionStorage.setItem("username",username);
    localStorage.removeItem(authKey);localStorage.removeItem("username");localStorage.removeItem("kpmToken");
    location.replace("/admin.html");
    return new Promise(() => {});
  }
  if (!role?.profil && !role?.ketua) {const e=Error("Akun belum aktif.");e.code="AUTH_REQUIRED";throw e;}
  const owner = !!role.profil;
  const query = db
    .from("kelompok")
    .select(
      "id,nama,alamat,nama_ketua,desa,kampung,pengguna_ketua,ketua_nonaktif,kpm(id,nama,desa,bantuan,diarsipkan)",
    )
    .order("nama");
  const scope = await read(
    owner
      ? query.eq("pendamping_id", role.profil.id)
      : query.eq("id", role.ketua),
  );
  const groups = scope.map((g) => ({
    groupId: g.id,
    groupName: g.nama,
    address: g.alamat || "",
    desa:
      g.desa ||
      g.alamat
        ?.match(/(?:Ds\.?|Desa)\s*(.*)$/i)?.[1]
        ?.trim()
        .replace(/[;,]+$/, "") ||
      g.kpm.find((k) => !k.diarsipkan)?.desa ||
      "",
    chairName: g.nama_ketua,
    active: !g.ketua_nonaktif,
    username: g.pengguna_ketua,
    kampung: g.kampung,
  }));
  const members = scope.flatMap((g) =>
    g.kpm
      .filter((m) => !m.diarsipkan)
      .map((m) => ({
        kpmId: m.id,
        name: m.nama,
        assistance: m.bantuan,
        desa: m.desa,
        groupId: g.id,
        groupName: g.nama,
      })),
  );
  const profile = {
    role: owner ? "PENDAMPING" : "KETUA",
    username,
    groupName: groups[0]?.groupName,
    chairName: groups[0]?.chairName,
  };
  if(generation!==sessionGeneration)throw Error("Sesi berubah; buka kembali aplikasi.");
  sessionUserId=user.id;
  drive?.stop();
  drive=drivePanel(db,owner);
  ctx = { groups, members, profile, owner };
  const currentSession = ctx;
  removeEvidence = mountEvidence(owner, (name,...args) => {
    if (!owner || currentSession !== ctx) throw Error("Sesi berakhir");
    return action(name,"session",...args);
  },now());
  return { token: "session", profile };
}
window.pkh = async function (fn,...args) {
  if (previewReadonly && !["login","validateSession","logout"].includes(fn) && !/^(get|list|scan|evidence|info)/.test(fn))
    throw Error("Mode uji aman: tindakan perubahan data dinonaktifkan. Gunakan aplikasi produksi untuk menyimpan perubahan.");
  const write=/^(save|update|create|resubmit|koreksi|changeOwnPassword|setGroup)/.test(fn);
  if(write) await drive?.guard(fn);
  const result=await action(fn,...args);
  if(write) {
    if(fn==='changeOwnPassword')await drive?.password();
    void drive?.check();
  }
  return result;
};
async function action(fn, token, d, arg, rp) {
  if (fn === "login") {
    const username = token.trim();
    try {
      if (username.includes("@"))
        await read(
          db.auth.signInWithPassword({ email: username, password: d }),
        );
      else
        await read(
          db.auth.setSession(
            await read(
              db.functions.invoke("masuk-lama", {
                body: { username, password: d },
              }),
            ),
          ),
        );
    } catch {
      throw Error("Periksa username dan password.");
    }
    localStorage.setItem("username", username);
    return session(username);
  }
  if (fn === "validateSession")
    return session(localStorage.getItem("username"));
  if (fn === "logout") {
    drive?.stop();
    removeEvidence?.();
    ctx = null;sessionUserId=null;sessionGeneration++;
    clearLoginState();
    try {await db.auth.signOut({ scope: "local" });}
    finally {
      // Even offline or on a failed sign-out request, remove this browser's
      // saved credentials; other devices are not signed out.
      localStorage.removeItem(authKey);sessionStorage.removeItem(authKey);
      clearLoginState();
    }
    return;
  }
  if (!ctx) throw Error("Silakan masuk kembali.");
  if (fn === "infoDukungan") return read(db.from("dukungan_aplikasi").select("bsi,wa,lokal").single());
  const { groups, members, profile, owner } = ctx;
  if(fn==="evidenceSchoolCloud"){
    if(!owner || previewReadonly)throw Error("Penyimpanan sumber hanya untuk Pendamping produksi.");
    return schoolCloudRequest(db,d);
  }
  const current = now().slice(0, 7);
  const summary = (bulan) =>
    share("dashboard" + bulan, () => rpc("beranda", { bulan }));
  const service = (aksi, isi = {}, grup_id = groups[0]?.groupId) =>
    rpc("layanan", {
      grup_id,
      aksi,
      isi: { bulan: current, jenis: "K", ...isi },
    });
  async function directory(f = {}) {
    const period = f.period || current,
      reconciliationPeriod = f.reconciliationPeriod || current;
    const meta = await share(period + reconciliationPeriod, () =>
      rpc("direktori", { komit: period, rekon: reconciliationPeriod }),
    );
    return members
      .map((m) => {
        const a = meta[m.kpmId] || {};
        return {
          ...m,
          ...a,
          components: a.komponen || "",
          address: [
            a.kampung,
            "RT " + (a.rt || "-") + "/RW " + (a.rw || "-"),
            m.desa,
          ]
            .filter(Boolean)
            .join(", "),
          period,
          reconciliationPeriod,
          commitment: a.komit ? "SUDAH" : a.sebagian ? "BELUM LENGKAP" : "BELUM",
          reconciliation: a.rekon ? "SUDAH" : "BELUM",
        };
      })
      .filter(
        (m) =>
          (!f.groupId || f.groupId === m.groupId) &&
          (!f.assistance?.length || f.assistance.includes(m.assistance)) &&
          (!f.commitment || m.commitment === f.commitment || (f.commitment === "BELUM" && m.commitment === "BELUM LENGKAP")) &&
          (!f.reconciliation || m.reconciliation === f.reconciliation),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "id"));
  }
  if (fn.includes("P2K2"))
    return p2k2(
      { db, read, rpc, groups, owner, directory, now, summary, image },
      fn,
      d,
    );
  const reports = (ctx.reports ??= new Map());
  async function ledger(jenis, bulan, groupId = groups[0].groupId) {
    const [{ rows }, media] = await Promise.all([
      service("daftar", { jenis, bulan }, groupId),
      rpc("info_bukti", { grup: groupId, periode: bulan, tipe: jenis }),
    ]);
    return rows.map((r) => {
      const info = { jenis, bulan, id: r.id, versi: r.versi };
      reports.set(r.id, { info, groupId, r });
      return {
        reportId: r.id,
        reportVersion: r.versi,
        kpmId: r.kid,
        period: bulan,
        status: r.status,
        hasPhoto: media[r.id]?.k ?? r.foto,
        sourceKind: jenis==="K" ? (r.foto ? "current" : media[r.id]?.k ? "legacy" : "unknown") : undefined,
        duplicateKey: jenis==="K" ? media[r.id]?.duplikatK : undefined,
        date: media[r.id]?.waktu,
        createdAt: media[r.id]?.waktu,
        component: r.bagian,
        personName: jenis==="K" ? r.data.nama_anggota || "" : "",
        result: r.data.hasil,
        notes: r.data.catatan,
        stage: r.bagian,
        pkhDate: r.data.tgl_pkh,
        bpntDate: r.data.tgl_bpnt,
        pkhAmount: Number(String(r.data.pkh).replace(",", ".")) || 0,
        bpntAmount: Number(String(r.data.bpnt).replace(",", ".")) || 0,
        hasPkhPhoto: !!media[r.id]?.p,
        hasBpntPhoto: !!media[r.id]?.b,
      };
    });
  }
  function ref(id) {
    const r = reports.get(id);
    if (!r) throw Error("Muat ulang laporan.");
    return r;
  }
  async function mediaFor(ids) {
    const list = [...new Set(ids)].filter(Boolean),
      result = {};
    for (let i = 0; i < list.length; i += 10) {
      const daftar = list.slice(i, i + 10);
      Object.assign(result, await rpc("bukti_laporan", { daftar }));
    }
    return result;
  }
  async function messages(ids) {
    const out = {};
    for (let i = 0; i < ids.length; i += 6)
      await Promise.all(
        ids.slice(i, i + 6).map(async (id) => {
          const { info, groupId } = ref(id);
          out[id] = (await service("pesan", info, groupId)).map((h) => ({
            message: h.pesan,
            createdAt: h.waktu,
            senderName: "Pendamping",
          }));
        }),
      );
    return out;
  }
  switch (fn) {
    case "scanDuplicateKpm": {
      if (!owner) throw Error("Akses ditolak");
      const buckets = new Map();
      let invalidNikRows = 0;
      for (const k of await directory()) {
        if (!/^\d{16}$/.test(k.nik)) {
          invalidNikRows++;
          continue;
        }
        if (!buckets.has(k.nik)) buckets.set(k.nik, []);
        buckets.get(k.nik).push({ ...k, row: "—" });
      }
      const found = [...buckets]
        .filter(([, records]) => records.length > 1)
        .map(([nik, records]) => ({ nik, records }));
      return {
        groups: found,
        totalRows: members.length,
        totalDuplicateGroups: found.length,
        totalDuplicateRecords: found.reduce((n, g) => n + g.records.length, 0),
        invalidNikRows,
        readOnly: true,
      };
    }
    case "previewKpmTransfer": {
      const k = (await directory()).find((m) => m.kpmId === d),
        target = groups.find((g) => g.groupId === arg);
      if (!owner || !k || !target || k.groupId === arg)
        throw Error("Periksa kelompok tujuan.");
      const info = (await service("anggota", {}, k.groupId))[d];
      return {
        ...k,
        sourceGroupName: k.groupName,
        targetGroupName: target.groupName,
        targetGroupId: arg,
        photo: {
          exists: !!info?.adaFoto,
          name: "Foto identitas",
          sourceFolder: k.groupName,
          targetFolder: target.groupName,
        },
        historyPolicy: "Laporan lama tetap pada kelompok asal.",
      };
    }
    case "transferKpmToGroup": {
      const k = members.find((m) => m.kpmId === d.kpmId);
      await service(
        "mutasi",
        { kid: d.kpmId, tujuan: d.targetGroupId, alasan: d.reason },
        k.groupId,
      );
      await session(profile.username);
      return ok;
    }
    case "saveReconciliationKpm":
    case "updateReconciliationKpm": {
      const old = d.reportId ? ref(d.reportId) : null;
      if (old && old.info.jenis !== "R") throw Error("Jenis laporan salah.");
      await rpc("rekon_produksi", {
        grup: groups[0].groupId,
        isi: {
          bulan: d.period,
          jenis: "R",
          ...old?.info,
          kid: old?.r.kid || d.kpmId,
          bagian: String(d.stage),
          foto: image(d.pkhPhoto),
          bpnt: image(d.bpntPhoto),
          data: {
            pkh: d.pkhAmount || 0,
            bpnt: d.bpntAmount || 0,
            tgl_pkh: d.pkhDate,
            tgl_bpnt: d.bpntDate,
          },
        },
      });
      return ok;
    }
    case "getReportMedia":
      return mediaFor(d);
    case "getReconciliationEvidencePhoto":
    case "getReconciliationReviewPhoto": {
      const row = (await mediaFor([d]))[d];
      const dataUrl = arg === "BPNT" ? row?.bpnt : row?.pkh;
      if (!dataUrl) throw Error("Bukti belum tersedia.");
      return { dataUrl };
    }
    case "searchKpm":
    case "searchKpmForTransfer":
      return (await directory())
        .filter((m) =>
          [m.name, m.nik]
            .join(" ")
            .toLowerCase()
            .includes(String(d).trim().toLowerCase()),
        )
        .slice(0, 50);
    case "getKpmForEdit": {
      const k = (await directory()).find((m) => m.kpmId === d);
      const detail = (await service("anggota", {}, k.groupId))[d];
      return { ...k, componentDetails: JSON.parse(detail?.detail || "{}"), componentNames: detail?.nama_komponen || {} };
    }
    case "saveKpm":
    case "updateKpm":
    case "deleteKpm": {
      if (owner) throw Error("Gunakan akun Ketua Kelompok.");
      if (fn === "deleteKpm") await service("hapus_kpm", { kid: d });
      else {
        const registration={
          kid: d.kpmId,
          foto: image(d.photo),
          data: {
            nama: d.name,
            nik: d.nik,
            bantuan: d.assistance,
            kampung: d.kampung,
            rt: d.rt,
            rw: d.rw,
            desa: d.desa,
            kohor: d.kohor,
            detail: JSON.stringify(d.componentDetails),
            nama_komponen: d.componentNames || {},
            komponen:
              Object.keys(d.componentDetails).join(", ") || "Non-Komponen",
          },
        };
        if(d.assignedNik){
          if(fn!=="saveKpm"||previewReadonly||d.kpmId||d.nik!==d.assignedNik)throw Error("Periksa KPM hasil distribusi.");
          await rpc("rekonsiliasi_siks",{aksi:"register",data:{nik:d.assignedNik,registration}});
        }else await service("kpm",registration);
      }
      await session(profile.username);
      return ok;
    }
    case "getKetuaCommitmentPageData": {
      const periods = await window.pkh("getCommitmentPeriods", token);
      const period = periods.periods.some((p) => p.value === d)
        ? d
        : periods.currentPeriod;
      const [recordGroups, detailGroups] = await Promise.all([
        period
          ? Promise.all(groups.map((g) => ledger("K", period, g.groupId)))
          : Promise.resolve(groups.map(() => [])),
        Promise.all(groups.map((g) => service("anggota", {}, g.groupId))),
      ]);
      const records = recordGroups.flat();
      const detailByGroup = new Map(
        groups.map((g, i) => [g.groupId, detailGroups[i]]),
      );
      const rows = (await directory({ period })).map((m) => {
        const detail = detailByGroup.get(m.groupId)?.[m.kpmId] || {};
        const componentDetails = JSON.parse(detail.detail || "{}");
        const baseParts = m.bagian_wajib ?? m.components
          .split(",")
          .map((c) => c.trim())
          .filter((c) => c && c !== "Non-Komponen");
        const parts = baseParts.flatMap((c) => {
          if (c === "Lansia" && Number(componentDetails.Lansia) === 2)
            return ["Lansia Suami", "Lansia Istri"];
          if (c === "Balita" && Number(componentDetails.Balita) === 2)
            return ["Balita ke-1", "Balita ke-2"];
          return [c];
        });
        const submittedReports = records.filter((r) => r.kpmId === m.kpmId);
        const submittedComponents = parts.filter((c) =>
          submittedReports.some((r) => r.component === c),
        );
        const legacyReports = submittedReports.filter((r) =>
          (r.component === "Lansia" && Number(componentDetails.Lansia) === 2) ||
          (r.component === "Balita" && Number(componentDetails.Balita) === 2),
        );
        return {
          ...m,
          components: parts,
          componentsText: m.components,
          componentDetails,
          componentNames: detail.nama_komponen || {},
          submittedReports,
          submittedComponents,
          legacyReports,
          expectedCount: parts.length,
          submittedCount: submittedComponents.length,
          status: m.komit
            ? "SUDAH"
            : submittedComponents.length || legacyReports.length
              ? "BELUM LENGKAP"
              : "BELUM",
        };
      });
      const count = (s) => rows.filter((r) => r.status === s).length;
      return {
        periods,
        overview: {
          period,
          periodLabel: period,
          total: rows.length,
          completed: count("SUDAH"),
          incomplete: count("BELUM LENGKAP"),
          notStarted: count("BELUM"),
          rows,
        },
      };
    }
    case "saveCommitment": {
      const member = members.find((m) => String(m.kpmId) === String(d.kpmId));
      if (!member) throw Error("KPM tidak ditemukan pada kelompok pendamping.");
      await rpc("komitmen_produksi", {
        grup: member.groupId,
        kid: d.kpmId,
        periode: d.period,
        items: d.items.map((i) => ({
          bagian: i.component,
          ...(i.personName ? {nama_anggota:i.personName} : {}),
          hasil: i.result,
          catatan: i.notes,
          foto: image(i.photo),
        })),
      });
      return ok;
    }
    case "getKetuaReportMessages":
      return messages(d);
    case "getSiksReconciliation":
    case "getSiksAssigned":
    case "confirmSiksName":
    case "correctSiksIdentity":
    case "confirmSiksDistinct":
    case "assignSiksDistribution": {
      const active=ctx,assignment=fn==="assignSiksDistribution",verifyName=fn==="confirmSiksName",
        correct=fn==="correctSiksIdentity",distinct=fn==="confirmSiksDistinct",mutation=assignment||verifyName||correct||distinct;
      if(fn==="getSiksAssigned"?owner:!owner)throw Error("Akses ditolak");
      if(assignment&&(previewReadonly||typeof d?.nik!=="string"||!/^[0-9]{16}$/.test(d.nik)||!groups.some(g=>g.groupId===d.groupId&&g.active)||d.confirmed!==true))throw Error("Periksa NIK, kelompok, dan konfirmasi.");
      if((verifyName||correct||distinct)&&(previewReadonly||typeof d?.nik!=="string"||!/^[0-9]{16}$/.test(d.nik)||d.confirmed!==true))throw Error("Konfirmasi identitas diperlukan.");
      const result=await rpc("rekonsiliasi_siks",{aksi:assignment?"assign":verifyName?"confirm_name":correct?"correct_identity":distinct?"confirm_distinct":fn==="getSiksAssigned"?"ketua":"snapshot",data:mutation?d:{}});
      if(correct&&result?.ok){const m=members.find(v=>v.kpmId===d.kpmId);if(m)m.name=d.sourceName.trim();}
      if(ctx!==active)throw Error("Sesi berakhir");
      return result;
    }
    case "recordSiksCandidateLocation": {
      if(!owner||previewReadonly)throw Error("Perekaman lokasi hanya untuk Pendamping produksi.");
      const active=ctx;
      if(typeof d?.nik!=="string"||!/^\d{16}$/.test(d.nik)||typeof d.name!=="string"||!d.name.trim()||d.name.length>160||typeof d.kampung!=="string"||!d.kampung.trim()||d.kampung.length>100)throw Error("NIK, nama atau kampung belum lengkap.");
      const result=await rpc("calon_kpm_p2k2",{data:{nik:d.nik,name:d.name,kampung:d.kampung}});
      if(ctx!==active)throw Error("Sesi berakhir");
      return result;
    }
    case "recordSiksDraft":
    case "getSiksDraftSummary": {
      const recording=fn==="recordSiksDraft",active=ctx;
      if(!owner||recording&&previewReadonly)throw Error("Perekaman hanya untuk Pendamping pada produksi.");
      if(recording&&(!["kpm","daftar","anggota"].includes(d?.action)||typeof d.nik!=="string"||!/^\d{16}$/.test(d.nik)))throw Error("Perekaman belum valid.");
      const result=await rpc("draf_siks",{aksi:recording?d.action:"ringkasan",data:recording?d:{}});
      if(ctx!==active)throw Error("Sesi berakhir");
      return result;
    }
    case "getSiksObservation":
    case "recordSiksObservation": {
      const member = members.find(m=>m.kpmId===d?.kpmId);
      if(!owner||!member||typeof d?.nik!=="string"||!/^\d{16}$/.test(d.nik))
        throw Error("Periksa akses dan NIK KPM");
      const record=fn==="recordSiksObservation",active=ctx;
      if(record&&previewReadonly)throw Error("Mode uji aman: pengamatan tidak disimpan.");
      if(record&&(!["LANSIA","AUD"].includes(d.componentType)||!/^20\d\d-(0[1-9]|1[0-2])$/.test(d.period||"")||typeof d.personName!=="string"||!d.personName.trim()||d.personName.length>120))
        throw Error("Periksa anggota dan periode");
      const result=await rpc("komponen_siks",{
        aksi:record?"rekam":"lihat",kid:member.kpmId,nik:d.nik,
        periode:record?d.period:null,tipe:record?d.componentType:null,anggota:record?d.personName:null
      });
      if(ctx!==active)throw Error("Sesi berakhir");
      if(result?.kpmId!==member.kpmId||result.complete!==false||!Array.isArray(result.observations))throw Error("Data pengamatan tidak sesuai");
      return result;
    }
    case "evidenceMonth": {
      const member = members.find(m => m.kpmId === d);
      if (!owner || !member || !/^20\d\d-(0[1-9]|1[0-2])$/.test(arg))
        throw Error("Periksa anggota dan periode");
      const active = ctx;
      const rows = (await ledger("K",arg,member.groupId)).filter(r =>
        r.kpmId === d && /^(Lansia|Balita|Anak Usia Dini)\b/i.test(r.component));
      if (ctx !== active) throw Error("Sesi berakhir");
      // Select one verified revision before loading photo bytes. The panel
      // may display a non-eligible latest report; the form provider cannot use it.
      const policy=evidencePolicy(rows,{metadata:true});
      let requested;
      if(rp?.mode==='prepare'){
        if(!['LANSIA','AUD'].includes(rp.componentType)||typeof rp.personName!=='string'||!rp.personName.trim()||rp.personName.length>120)throw Error('Periksa anggota');
        const selection=evidenceSelection(policy,rp.componentType,rp.personName,{sourceStatusAware:rp.sourceStatusAware===true});
        const display=evidencePreview(policy).filter(r=>policy.state.get(r)==='blocked');
        requested=[...(selection.options.length<=6?selection.options:[]),...display];
      }else if(rp?.mode==='review'){
        // Only a retained report in this authorized family and month.
        // A blocked photo is view-only; never sent to the form as material.
        requested=policy.retained.filter(r=>r.hasPhoto&&r.reportId===rp.reportId);
      }else requested=evidencePreview(policy);
      const requestedIds=new Set(requested.map(r=>r.reportId));
      const photos=await mediaFor([...requestedIds]);
      if (ctx !== active) throw Error("Sesi berakhir");
      const retainedIds=new Set(policy.retained.filter(r=>r.hasPhoto).map(r=>r.reportId));
      return rows.map(r=>{
        const media=photos[r.reportId],src=media?.komitmen || "";
        return {...r,src,photoDeferred:retainedIds.has(r.reportId)&&!requestedIds.has(r.reportId)};
      });
    }
    case "getCommitmentPhotos": {
      const rows = await mediaFor(d);
      return {
        photos: Object.fromEntries(
          d.map((id) => [id, rows[id]?.komitmen || ""]),
        ),
        sources: Object.fromEntries(
          d.map((id) => [id, rows[id]?.sumberK || ""]),
        ),
      };
    }
    case "getCommitmentPhoto": {
      const row = (await mediaFor([d]))[d];
      return { dataUrl: row?.komitmen };
    }
    case "getKpmReportReviewData": {
      const kpm = (await directory()).find((m) => m.kpmId === d);
      const subset = async (j, p) =>
        (await ledger(j, p, kpm.groupId)).filter((r) => r.kpmId === d);
      const commitments = await subset("K", arg || current),
        reconciliations = await subset("R", rp || current);
      const all = [...commitments, ...reconciliations],
        msgs = await messages(all.map((r) => r.reportId));
      for (const r of all) r.messages = msgs[r.reportId];
      return {
        kpm,
        commitments,
        reconciliations,
        commitPeriod: arg || current,
        reconPeriod: rp || current,
      };
    }
    case "sendReportCorrectionMessage": {
      const { info, groupId } = ref(d.reportId);
      await service(
        "tinjau",
        { ...info, status: "Koreksi", pesan: d.message },
        groupId,
      );
      return ok;
    }
    case "resubmitCorrectedCommitment": {
      const { info, groupId, r } = ref(d.reportId);
      await service(
        "kirim",
        {
          ...info,
          kid: r.kid,
          bagian: r.bagian,
          data: { hasil: d.result, catatan: d.notes, ...(r.data.nama_anggota ? {nama_anggota:r.data.nama_anggota} : {}) },
          foto: image(d.photo),
        },
        groupId,
      );
      return ok;
    }
    case "getReconciliationHistory":
    case "getReconciliationEligibleKpm": {
      const rows = await ledger("R", d);
      const people = await directory();
      return fn === "getReconciliationHistory"
        ? rows.map((r) => ({
            ...people.find((k) => k.kpmId === r.kpmId),
            ...r,
          }))
        : people.filter(
            (k) =>
              !rows.some((r) => r.kpmId === k.kpmId && String(arg) === r.stage),
          );
    }

    case "changeOwnPassword":
      await read(
        db.functions.invoke("sandi-saya", {
          body: { username: profile.username, password: d, next: arg },
        }),
      );
      return ok;
    case "getDashboard": {
      const count = (a) => members.filter((m) => m.assistance === a).length;
      return {
        kpm: members.length,
        pkh: count("PKH"),
        bpnt: count("BPNT"),
        pkhBpnt: count("PKH + BPNT"),
        role: profile.role,
      };
    }
    case "getKetuaProfile":
    case "getPendampingProfile": {
      const a = (await summary(current)).profil || {};
      return {
        ...a,
        name: a.nama || (owner ? profile.username : profile.chairName),
        photoDataUrl: a.foto,
      };
    }
    case "saveKetuaProfile":
    case "savePendampingProfile":
      await rpc("beranda", {
        bulan: current,
        perubahan: {
          nama: d.name,
          nip: d.nip,
          desa: d.desa,
          kecamatan: d.kecamatan,
          kabupaten: d.kabupaten,
          foto: image(d.photo),
        },
      });
      return ok;
    case "createGroupAccount": {
      if (!owner || d.password.length < 10)
        throw Error("Gunakan sandi minimal 10 karakter.");
      const result = await read(db.functions.invoke("kelompok", { body: d }));
      await session(profile.username);
      return result;
    }
    case "setGroupActive":
    case "updateGroupAccount": {
      if (!owner || d.password)
        throw Error("Perubahan sandi ketua dilakukan melalui akun ketua.");
      await rpc("atur_kelompok_produksi", {
        grup: d.groupId || d,
        data: fn === "setGroupActive" ? { aktif: arg } : d,
      });
      await session(profile.username);
      return ok;
    }
    case "listGroups": {
      const photos = owner
        ? await share("ketua-photos", () => rpc("foto_ketua_saya"))
        : {};
      return groups.map((g) => ({
        ...g,
        chairPhotoDataUrl: photos[g.groupId],
      }));
    }
    case "getKpmDirectory":
      if (!d?.photo) return directory(d);
      const [rows, missing] = await Promise.all([
        directory(d),
        rpc("kpm_tanpa_foto"),
      ]);
      const missingIds = new Set(missing);
      return rows.filter(
        (m) => missingIds.has(m.kpmId) === (d.photo === "missing"),
      );
    case "getKpmPhoto": {
      const member = members.find((m) => m.kpmId === d);
      if (!member) return {};
      return { dataUrl: await service("foto_kpm", { kid: d }, member.groupId) };
    }
    case "getKpmPhotos":
    case "getKpmPhotosForPendamping":
      return { photos: await rpc("foto_profil_kpm", { daftar: d }) };
    case "getCommitmentPeriods":
    case "listCommitmentPeriodAdmin": {
      const calendar = groups.length ? await service("kalender") : {};
      const periods = Object.keys(calendar)
        .sort()
        .reverse()
        .map((value) => ({
          value,
          label: new Date(value + "-01T12:00:00").toLocaleDateString("id-ID", {
            month: "long",
            year: "numeric",
          }),
          isOpen: calendar[value],
          status: calendar[value] ? "TERBUKA" : "DITUTUP",
        }));
      const openPeriods = periods.filter((p) => p.isOpen);
      return fn === "listCommitmentPeriodAdmin"
        ? periods
        : {
            periods,
            openPeriods,
            currentPeriod:
              (
                openPeriods.find((p) => p.value === current) ||
                openPeriods[0] ||
                periods[0]
              )?.value || "",
          };
    }
    case "addCommitmentPeriod":
    case "setCommitmentPeriodStatus":
      await service("periode", {
        bulan: d,
        buka: fn === "addCommitmentPeriod" || arg === "TERBUKA",
      });
      return ok;
    case "setActiveReconciliationStage":
      await service("periode", {
        jenis: "R",
        bulan: d + "-01",
        tahap: String(arg || ""),
      });
      return ok;
    case "getActiveReconciliationStage": {
      const stage = (await summary(d + "-01")).tahap;
      return { year: d, stage, active: !!stage };
    }
    case "getReconciliationDashboard": {
      const period = d.period || current,
        stage = (await summary(period)).tahap;
      const empty = () => ({ kpm: 0, pkh: 0, bpnt: 0, total: 0 });
      const totals = {
        ...empty(),
        groups: {},
        assistance: {},
        target: stage ? members.length : 0,
      };
      if (stage) {
        const lookup = new Map(members.map((m) => [m.kpmId, m]));
        for (const r of await rpc("ringkas_rekon", { periode: period })) {
          const m = lookup.get(r.kid);
          if (!m) continue;
          for (const a of [
            totals,
            (totals.groups[r.grup] ??= { ...empty(), groupName: m.groupName }),
            (totals.assistance[m.assistance] ??= empty()),
          ]) {
            a.kpm++;
            a.pkh += Number(r.pkh) || 0;
            a.bpnt += Number(r.bpnt) || 0;
            a.total = a.pkh + a.bpnt;
          }
        }
      }
      totals.remaining = totals.target - totals.kpm;
      totals.progress = totals.target ? (100 * totals.kpm) / totals.target : 0;
      return {
        period,
        stage,
        active: !!stage,
        year: Number(period.slice(0, 4)),
        totals,
      };
    }
    default:
      throw Error("Fungsi ini belum terhubung di versi uji.");
  }
};






