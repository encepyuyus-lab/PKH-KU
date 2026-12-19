const el = (id) => document.getElementById(id);
const api = (name, d) => window.pkh(name, null, d);
const labels = { H: "Hadir", I: "Izin", S: "Sakit", A: "Alpa" };
const esc = (v) => window.esc(String(v ?? ""));
const btn = (text, action) =>
  '<button type="button" class="btn secondary" data-act="' +
  action +
  '" ' +
  (action === "hapus" ? 'style="color:#a41c26"' : "") +
  ">" +
  text +
  "</button>";
const send = (r, aksi, isi) =>
  api("koreksiP2K2", { kegiatan: r.meetingId, revisi: r.versi, aksi, isi });
const month = el("historyMonth"), year = el("historyYear");
const monthNames = "Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember".split(" ");
monthNames.forEach((name,i) => month.add(new Option(name,String(i+1).padStart(2,"0"))));
let request = 0;
window.toggleHistoryP2 = () => {
  const panel = el("historyBody"), toggle = el("historyToggle");
  panel.hidden = !panel.hidden;
  toggle.setAttribute("aria-expanded", String(!panel.hidden));
  toggle.textContent = panel.hidden ? "Tampilkan" : "Tutup";
  if (!panel.hidden && !el("p2HistoryList").childElementCount) return window.arsip();
};
window.arsip = async function (trash = false, offset = 0, q = "") {
  const box = el("p2HistoryList"),
    detail = el("p2HistoryDetail");
  detail.replaceChildren();
  el("p2PrintArea").classList.add("hidden");
  box.textContent = "Memuat riwayat…";
  try {
    const current = ++request;
    const all = [];
    for (;;) {
      const batch = await api("getP2K2History", { trash, offset: all.length });
      if (request !== current) return;
      all.push(...batch);
      if (batch.length < 100) break;
    }
    const selected = year.value;
    const years = new Set(all.map(r => r.date.slice(0,4)));
    if (selected) years.add(selected);
    year.replaceChildren(new Option("Semua tahun",""));
    [...years].sort().reverse().forEach(y => year.add(new Option(y,y)));
    year.value = selected;
    box.innerHTML =
      '<div class="actions">' +
      btn(trash ? "Kembali ke riwayat" : "Sampah", "toggle") +
      btn("Muat ulang", "reload") +
      '</div><input type="search" placeholder="Cari kelompok, tanggal, desa atau materi" aria-label="Cari riwayat"><small role="status" class="muted"></small><div class="actions" data-pages></div><div></div>';
    const input = box.querySelector("input"), pages = box.querySelector("[data-pages]"),
      list = box.lastElementChild;
    input.value = q;
    let rows;
    function render() {
      const query = input.value.trim().toLowerCase();
      const matches = all.filter(r =>
        (!month.value || r.date.slice(5,7) === month.value) &&
        (!year.value || r.date.slice(0,4) === year.value) &&
        [r.date,r.groupNames,r.moduleName,r.desa].join(" ").toLowerCase().includes(query)
      );
      offset = Math.min(offset, Math.max(0,Math.floor((matches.length-1)/100)*100));
      rows = matches.slice(offset,offset+100);
      box.querySelector("[role=status]").textContent =
        (trash ? "Sampah · " : "") + matches.length + " kegiatan" +
        (matches.length>100 ? " · Halaman "+(1+offset/100)+" dari "+Math.ceil(matches.length/100) : "");
      pages.innerHTML = (offset ? btn("Sebelumnya","prev") : "") +
        (offset+100 < matches.length ? btn("Berikutnya","next") : "");
      list.innerHTML = rows.map((r,i) =>
                '<article class="p2-row" data-row="' +
                i +
                '"><b>' +
                esc(r.groupNames) +
                " · " +
                esc(r.date) +
                "</b><p>" +
                esc(r.moduleName) +
                " · " +
                esc(r.desa) +
                '</p><div class="actions">' +
                (trash
                  ? btn("Pulihkan", "pulihkan")
                  : btn("Buka / Cetak PDF", "view") +
                    btn("Edit", "edit") +
                    btn("Hapus", "hapus")) +
                "</div></article>"
              ,
          )
          .join("") || "<p>Tidak ada kegiatan.</p>";
    }
    input.oninput = month.onchange = year.onchange = () => {
      offset = 0;
      render();
    };
    el("historyReset").onclick = () => {
      month.value = year.value = input.value = "";
      input.oninput();
    };
    render();
    box.onclick = async (e) => {
      const b = e.target.closest("[data-act]");
      if (!b || b.disabled) return;
      const a = b.dataset.act;
      if (a === "toggle") return window.arsip(!trash, 0, input.value);
      if (a === "reload") return window.arsip(trash, offset, input.value);
      if (["prev", "next"].includes(a))
        { offset += a === "prev" ? -100 : 100; return render(); }
      const r = rows[+b.closest("article").dataset.row];
      b.disabled = true;
      try {
        if (a === "view") {
          await window.openP2K2History(r.meetingId);
          detail.scrollIntoView();
          return;
        }
        if (a === "edit") {
          await edit(detail, r, input.value, offset);
          return;
        }
        const alasan = prompt(
          (trash ? "Pulihkan" : "Pindahkan ke Sampah") +
            " — " +
            r.groupNames +
            " · " +
            r.date +
            " · " +
            r.moduleName +
            "?\nBerlaku untuk semua peserta kegiatan ini. Isi alasan untuk melanjutkan.",
        );
        if (!alasan?.trim()) return;
        await send(r, a, { alasan });
        await window.arsip(trash, offset, input.value);
        detail.textContent = trash
          ? "Kegiatan dipulihkan."
          : "Kegiatan dipindahkan ke Sampah.";
      } catch (err) {
        alert(err.message);
      } finally {
        b.disabled = false;
      }
    };
  } catch (err) {
    box.textContent = err.message;
  }
};
async function edit(detail, r, q, offset) {
  const d = await api("getP2K2MeetingDetail", r.meetingId);
  if (d.versi !== r.versi) throw Error("Muat ulang riwayat sebelum mengedit.");
  el("p2PrintArea").classList.add("hidden");
  const form = document.createElement("form");
  const field = (name, label, value, type = "text", required = true) =>
    "<label>" +
    label +
    '<input name="' +
    name +
    '" type="' +
    type +
    '" maxlength="160" ' +
    (required ? "required" : "") +
    ' value="' +
    esc(value) +
    '"></label>';
  form.innerHTML =
    "<h3>Edit absensi · " +
    esc(d.groupNames) +
    "</h3><p>Koreksi berlaku untuk semua kelompok pada kegiatan ini. Foto, EXIF dan watermark lama tetap sama.</p>" +
    field("tanggal", "Tanggal", d.date, "date") +
    field("mulai", "Mulai", d.startTime, "time", false) +
    field("selesai", "Selesai", d.endTime, "time", false) +
    field("tempat", "Desa / tempat", d.desa) +
    field("kecamatan", "Kecamatan", d.kecamatan, "text", false) +
    field("materi", "Materi", d.moduleName) +
    "<h4>Daftar hadir</h4>" +
    d.attendance
      .map(
        (m) =>
          '<div class="p2-row"><strong>' +
          esc(m.name) +
          '</strong><select aria-label="Kehadiran">' +
          Object.entries(labels)
            .map(
              ([k, v]) =>
                '<option value="' +
                k +
                '" ' +
                (k === m.status ? "selected" : "") +
                ">" +
                v +
                "</option>",
            )
            .join("") +
          '</select><input placeholder="Catatan" maxlength="300" value="' +
          esc(m.note) +
          '"><div hidden>Paraf peserta<br><canvas width="320" height="110" style="border:1px solid #aaa;touch-action:none;max-width:100%"></canvas>' +
          btn("Ulangi paraf", "clear") +
          "</div></div>",
      )
      .join("") +
    field("alasan", "Alasan koreksi", "") +
    '<p role="alert"></p><div class="actions"><button class="btn" type="submit">Simpan perubahan</button>' +
    btn("Batal", "cancel") +
    "</div>";
  detail.replaceChildren(form);
  detail.scrollIntoView();
  form.querySelector("[data-act=cancel]").onclick = () =>
    detail.replaceChildren();
  const people = [...form.querySelectorAll("select")].map((s, i) => {
    const m = d.attendance[i],
      wrap = s.nextElementSibling.nextElementSibling,
      c = wrap.querySelector("canvas"),
      ctx = c.getContext("2d");
    let signed = false;
    s.onchange = () => (wrap.hidden = !(s.value === "H" && m.status !== "H"));
    const point = (e) => [
      (e.offsetX * c.width) / c.clientWidth,
      (e.offsetY * c.height) / c.clientHeight,
    ];
    c.onpointerdown = (e) => {
      c.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(...point(e));
    };
    c.onpointermove = (e) => {
      if (c.hasPointerCapture(e.pointerId)) {
        ctx.lineWidth = 2;
        ctx.lineTo(...point(e));
        ctx.stroke();
        signed = true;
      }
    };
    wrap.querySelector("button").onclick = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      signed = false;
    };
    return (isi) => {
      isi.presensi[m.kpmId] = labels[s.value];
      isi.catatan[m.kpmId] = s.nextElementSibling.value;
      if (s.value === "H" && m.status !== "H") {
        if (!signed) throw Error("Lengkapi paraf " + m.name);
        isi.paraf[m.kpmId] = c.toDataURL();
      }
    };
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    try {
      const isi = {
        ...Object.fromEntries(new FormData(form)),
        presensi: {},
        catatan: {},
        paraf: {},
      };
      people.forEach((fn) => fn(isi));
      if (isi.mulai && isi.selesai && isi.mulai >= isi.selesai)
        throw Error("Jam selesai harus setelah jam mulai.");
      await send(d, "edit", isi);
      await window.arsip(false, offset, q);
      detail.textContent = "Perubahan tersimpan.";
    } catch (err) {
      form.querySelector("[role=alert]").textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  };
}
