async function hash(data) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
}
export async function gabungArsip(detail, asal, files) {
  const missing = [];
  async function ambil(id, label) {
    if (!id) return null;
    const entry = files[await hash(new TextEncoder().encode(id))];
    if (entry && /^image\/(jpeg|png|webp)$/.test(entry.mime)) {
      const bytes = Uint8Array.from(atob(entry.base64), (c) => c.charCodeAt(0));
      if ((await hash(bytes)) === entry.sidik) return entry;
    }
    missing.push(label);
    return null;
  }
  detail.logo ||= await ambil(asal.logo, "logo");
  detail.photo ||= await ambil(asal.foto, "foto kegiatan");
  detail.officerSignature ||= await ambil(asal.ttd, "tanda tangan pendamping");
  await Promise.all(
    detail.attendance.map(async (m) => {
      if (m.status === "H" && !m.signature)
        m.signature = await ambil(
          asal.peserta?.[m.kpmId]?.paraf,
          "paraf peserta",
        );
    }),
  );
  detail.missing = missing;
  return detail;
}
window.siapCetak = async function (d) {
  const area = document.getElementById("p2PrintArea");
  const current = area.dataset.archive;
  const box = document.getElementById("p2HistoryDetail");
  const hadir = d.attendance.filter((m) => m.status === "H");
  const n = hadir.filter((m) => m.signature).length;
  const info = document.createElement("p");
  info.textContent =
    "Paraf KPM " +
    n +
    " dari " +
    hadir.length +
    " hadir · Foto " +
    (d.photo ? "tersedia" : "belum tersedia") +
    " · Tanda tangan pendamping " +
    (d.officerSignature ? "tersedia" : "belum tersedia");
  box.append(info);
  if (d.photo) {
    const a = document.createElement("a");
    a.className = "btn secondary";
    a.textContent = "Unduh foto asli";
    a.href = "data:" + d.photo.mime + ";base64," + d.photo.base64;
    a.download =
      "P2K2-" +
      d.date +
      "-" +
      d.meetingId +
      "." +
      { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[
        d.photo.mime
      ];
    box.append(a);
  }
  const btn = box.querySelector('button[onclick*="printSavedP2K2"]');
  if (btn) btn.disabled = true;
  try {
    await Promise.all(
      [...area.querySelectorAll("img")].map((img) => img.decode()),
    );
    if (
      !d.photo ||
      !d.officerSignature ||
      n !== hadir.length ||
      d.missing?.length
    )
      throw Error();
    if (current !== area.dataset.archive) return;
    if (btn) btn.disabled = false;
    area.dataset.ready = "1";
  } catch {
    info.textContent +=
      ". Bukti belum lengkap. Muat ulang arsip sebelum mencetak.";
    info.className = "error";
  }
};
