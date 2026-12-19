import { gabungArsip } from "./dokumen.js";
const attachment = (s) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    s || "",
  );
  return m ? { mime: m[1], base64: m[2] } : null;
};
const labels = { H: "Hadir", S: "Sakit", A: "Alpa" };
function history(r) {
  const b = r.bukti || {};
  return {
    meetingId: r.id,
    versi: r.versi,
    date: r.tanggal,
    groupNames: r.grup_lama,
    desa: r.tempat,
    kecamatan: r.kecamatan,
    moduleName: r.materi,
    startTime: r.mulai?.slice(0, 5),
    endTime: r.selesai?.slice(0, 5),
    officer: b.nama || "",
  };
}
export async function p2k2(
  { db, read, rpc, groups, owner, directory, now, image },
  fn,
  d,
) {
  const message = "Data tersimpan.";
  const table = () => db.from("p2k2");
  const identity = () => rpc("identitas_kegiatan");
  if (fn === "getP2K2Schedules") {
    const rows = await rpc("jadwal_produksi", { bulan: d });
    return rows.map((r) => ({
      scheduleId: r.id,
      groupId: r.kelompok_id,
      groupName: r.grup_lama,
      desa: r.desa,
      period: d,
      date: r.tanggal,
      startTime: r.mulai?.slice(0, 5) || "",
      endTime: r.selesai?.slice(0, 5) || "",
      place: r.tempat,
      note: r.catatan,
      status:
        r.status === "Dibatalkan"
          ? "DIBATALKAN"
          : r.done
            ? "SUDAH DILAKSANAKAN"
            : r.tanggal < now()
              ? "BELUM DIKONFIRMASI"
              : "TERJADWAL",
      reason: r.alasan,
      history: r.riwayat.map((h) => ({
        oldDate: h.sebelum,
        newDate: h.sesudah,
        reason: h.alasan,
        changedAt: h.waktu,
      })),
    }));
  }
  if (!owner) throw Error("Hanya untuk pendamping.");
  switch (fn) {
    case "getP2K2Groups":
      return groups.filter((g) => g.active);
    case "getP2K2Kpm":
      return (await directory())
        .filter(
          (m) =>
            [].concat(d).includes(m.groupId) &&
            ["PKH", "PKH + BPNT"].includes(m.assistance),
        )
        .sort(
          (a, b) =>
            a.groupName.localeCompare(b.groupName, "id") ||
            a.name.localeCompare(b.name, "id"),
        );
    case "getP2K2Identity": {
      const a = await identity();
      return {
        exists: !!a.ttd,
        kopName: a.kop,
        kopAddress: a.alamat,
        workDistrict: a.kecamatan,
        officer: a.nama,
        nip: a.nip,
        logo: attachment(a.logo),
        officerSignature: attachment(a.ttd),
      };
    }
    case "saveP2K2Identity": {
      const old = await identity();
      await rpc("identitas_kegiatan", {
        perubahan: {
          nama: d.officer,
          nip: d.nip,
          kecamatan: d.workDistrict,
          kop: d.kopName,
          alamat: d.kopAddress,
          logo: image(d.logo) || old.logo,
          ttd: image(d.officerSignature) || old.ttd,
        },
      });
      return { message };
    }
    case "saveP2K2Schedule":
    case "cancelP2K2Schedule":
    case "confirmP2K2ScheduleCompleted": {
      const row = {
        tanggal: d.date,
        mulai: d.startTime || null,
        selesai: d.endTime || null,
        tempat: d.place,
        catatan: d.note || "",
      };
      if (d.scheduleId) {
        const old = await read(
          table().select("versi,status").eq("id", d.scheduleId).single(),
        );
        if (old.status !== "Terjadwal")
          throw Error("Jadwal ini sudah ditutup.");
        const patch =
          fn === "confirmP2K2ScheduleCompleted"
            ? { bukti: { konfirmasi: true }, alasan: "Dikonfirmasi pendamping" }
            : {
                ...(fn === "cancelP2K2Schedule"
                  ? { status: "Dibatalkan" }
                  : row),
                alasan: d.reason,
              };
        if (!patch.alasan?.trim()) throw Error("Alasan wajib diisi.");
        await read(
          table()
            .update(patch)
            .eq("id", d.scheduleId)
            .eq("versi", old.versi)
            .select("id")
            .single(),
        );
      } else {
        if (!d.groupIds?.length) throw Error("Pilih kelompok.");
        await read(
          table().insert(
            d.groupIds.map((id) => ({
              ...row,
              materi: "Jadwal P2K2",
              kelompok_id: id,
              gabungan: [id],
              status: "Terjadwal",
            })),
          ),
        );
      }
      return { message };
    }
    case "saveP2K2Meeting": {
      const a = await identity();
      if (!a.ttd || !image(d.activityPhoto) || !d.attendees.length)
        throw Error("Lengkapi identitas, foto dan daftar hadir.");
      const presensi = {},
        paraf = { petugas: a.ttd };
      for (const item of d.attendees) {
        if (!labels[item.status] || presensi[item.kpmId])
          throw Error("Periksa daftar hadir.");
        presensi[item.kpmId] = labels[item.status];
        if (item.status === "H") {
          if (!image(item.signature)) throw Error("Lengkapi paraf.");
          paraf[item.kpmId] = image(item.signature);
        }
      }
      const bukti = {
        asal: "produksi",
        paraf,
        kop: a.kop,
        alamat: a.alamat,
        logo: a.logo,
        nama: a.nama,
        nip: a.nip,
        foto: image(d.activityPhoto),
        geo: d.geo,
        waktuFoto: d.waktuFoto,
      };
      if (JSON.stringify(bukti).length > 2380000)
        throw Error("Ukuran dokumentasi terlalu besar.");
      const saved = await read(
        table()
          .insert({
            kelompok_id: d.groupIds[0],
            gabungan: d.groupIds,
            tanggal: d.meetingDate,
            mulai: d.startTime,
            selesai: d.endTime,
            tempat: d.desa,
            kecamatan: d.kecamatan,
            materi: d.moduleName,
            status: "Terlaksana",
            presensi,
            bukti,
          })
          .select("id")
          .single(),
      );
      return { meetingId: saved.id, message };
    }
    case "koreksiP2K2":
      return rpc("koreksi_p2k2", d);
    case "getP2K2History":
      return (
        await read(
          table()
            .select(
              "id,versi,tanggal,grup_lama,tempat,kecamatan,materi,mulai,selesai,petugas:bukti->>nama",
            )
            .eq("dihapus", !!d?.trash)
            .eq("status", "Terlaksana")
            .order("tanggal", { ascending: false })
            .order("id")
            .range(d?.offset || 0, (d?.offset || 0) + 99),
        )
      ).map((r) => ({ ...history(r), officer: r.petugas || "" }));
    case "getP2K2MeetingDetail": {
      const r = await read(
        table().select("*").eq("id", d).eq("dihapus", false).single(),
      );
      const a = await rpc("cetak_p2k2", { kegiatan: d }),
        b = r.bukti || {};
      const people =
        r.peserta_lama ||
        (await directory()).map((m) => ({ id: m.kpmId, nama: m.name }));
      const detail = {
        ...history(r),
        groupIds: r.gabungan?.join(","),
        startTime:
          r.mulai?.slice(0, 5) || a.mulai?.padStart(5, "0").slice(0, 5),
        endTime:
          r.selesai?.slice(0, 5) || a.selesai?.padStart(5, "0").slice(0, 5),
        kecamatan: r.kecamatan || a.kecamatan,
        drivePhoto: /^[a-zA-Z0-9_-]{15,}$/.test(a.foto) ? a.foto : null,
        officer: b.nama || a.nama,
        nip: b.nip || a.nip,
        kopName: b.kop || a.kop,
        kopAddress: b.alamat || a.alamat,
        logo: attachment(b.logo),
        officerSignature: attachment(b.paraf?.petugas),
        photo: attachment(b.foto),
        attendance: people
          .filter((m) => r.presensi[m.id])
          .map((m) => ({
            ...a.peserta?.[m.id],
            kpmId: m.id,
            name: m.nama,
            status: r.presensi[m.id][0],
            note: b.catatan?.[m.id] ?? a.peserta?.[m.id]?.catatan ?? "",
            signature:
              r.presensi[m.id] === "Hadir" ? attachment(b.paraf?.[m.id]) : null,
          })),
      };
      if (!r.ref_lama) return detail;
      return gabungArsip(detail, a, await rpc("dokumen_p2k2", { kegiatan: d }));
    }
    default:
      throw Error("Operasi P2K2 tidak dikenal.");
  }
}
