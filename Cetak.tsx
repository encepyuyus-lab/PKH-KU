import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Evidence } from "./Bukti";
import { createPortal } from "react-dom";
export function Drive({
  ids,
  label = "Bukti lama",
}: {
  ids?: string[];
  label?: string;
}) {
  const keys = [
    ...new Set((ids || []).filter((x) => x && /^[\w-]{15,}$/.test(x))),
  ];
  return (
    <>
      {keys.map((key, i) => (
        <a
          className="drive"
          key={key}
          target="_blank"
          rel="noopener noreferrer"
          href={"https://drive.google.com/open?id=" + encodeURIComponent(key)}
        >
          {label}
          {keys.length > 1 ? " " + (i + 1) : ""} ↗
        </a>
      ))}
    </>
  );
}
type RecordRow = {
  id: string;
  grup_lama?: string;
  materi: string;
  tanggal: string;
  tempat: string;
  mulai?: string;
  selesai?: string;
  kecamatan?: string;
  presensi: Record<string, string>;
  bukti?: Evidence;
};
type Report = {
  nama: string;
  nip: string;
  kop: string;
  alamat: string;
  kecamatan: string;
  desa: string;
  mulai: string;
  selesai: string;
  foto: string;
  ttd: string;
  logo: string;
  peserta: Record<string, Record<string, string>>;
};
export function Cetak({
  db,
  r,
  group,
  members,
}: {
  db: SupabaseClient;
  r: RecordRow;
  group: string;
  members: { id: string; nama: string; desa: string }[];
}) {
  const [data, set] = useState<Report>();
  const [note, msg] = useState("");
  const b = r.bukti;
  return (
    <>
      <button
        type="button"
        className="light"
        disabled={note === "Memuat…"}
        onClick={async () => {
          msg("Memuat…");
          const res = await db.rpc("cetak_p2k2", { kegiatan: r.id });
          if (!res.data || res.error)
            return msg("Gagal membuka laporan. Muat ulang dan coba lagi.");
          set(res.data);
          msg("");
        }}
      >
        Pratinjau & cetak daftar hadir
      </button>
      {note && <p>{note}</p>}
      {data &&
        createPortal(
          <div
            className="sheetPreview"
            role="dialog"
            aria-modal="true"
            aria-label="Pratinjau daftar hadir"
          >
            <div className="previewTools">
              <button onClick={() => window.print()}>Cetak / Simpan PDF</button>
              <button className="light" onClick={() => set(undefined)}>
                Tutup
              </button>
              <Drive ids={[data.foto]} label="Foto kegiatan" />
              <Drive ids={[data.ttd]} label="Tanda tangan" />
              <Drive ids={[data.logo]} label="Logo" />
              <small>
                Dokumen berisi NIK. Simpan secara pribadi. Lampiran Drive
                memerlukan izin dan tidak tertanam di PDF.
              </small>
            </div>
            <div className="paper">
              <div className="letter">
                <b>{b?.kop || data.kop || "Program Keluarga Harapan"}</b>
                <br />
                {b?.alamat || data.alamat}
              </div>
              <h2>DAFTAR HADIR KEGIATAN P2K2</h2>
              <p>
                Nama kelompok · {r.grup_lama || group}
                <br />
                Desa / tempat · {r.tempat || data.desa} · Kecamatan{" "}
                {r.kecamatan || data.kecamatan || "—"}
                <br />
                Materi modul · {r.materi}
                <br />
                Tanggal · {r.tanggal.split("-").reverse().join("/")} · Jam{" "}
                {r.mulai?.slice(0, 5) || data.mulai || "—"} –{" "}
                {r.selesai?.slice(0, 5) || data.selesai || "—"}
              </p>
              <table>
                <thead>
                  <tr>
                    {[
                      "No.",
                      "Nama KPM / NIK",
                      "Kampung / RT-RW",
                      "Presensi",
                      "Keterangan",
                      "Paraf",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {members.map((k, i) => {
                    const a = data.peserta?.[k.id] || {},
                      sign = b?.paraf?.[k.id];
                    return (
                      <tr key={k.id}>
                        <td>{i + 1}</td>
                        <td>
                          {k.nama}
                          <br />
                          <small>{a.nik || "—"}</small>
                        </td>
                        <td>
                          {a.kampung || k.desa}
                          <br />
                          RT {a.rt || "—"} / RW {a.rw || "—"}
                        </td>
                        <td>{r.presensi[k.id]}</td>
                        <td>{b?.catatan?.[k.id] ?? a.catatan}</td>
                        <td>
                          {sign?.startsWith("data:image/png;base64,") ? (
                            <img src={sign} alt="Paraf" />
                          ) : (
                            <Drive ids={[a.paraf]} label="Paraf" />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="officer">
                Pendamping Sosial
                <br />
                {b?.paraf?.petugas?.startsWith("data:image/png;base64,") ? (
                  <img
                    width="110"
                    src={b.paraf.petugas}
                    alt="Paraf pendamping"
                  />
                ) : (
                  <br />
                )}
                <br />
                <b>{data.nama}</b>
                <br />
                NIP. {data.nip || "—"}
              </div>
              {b?.foto?.startsWith("data:image/jpeg;base64,") && (
                <div className="photoPage">
                  <h2>Dokumentasi kegiatan P2K2</h2>
                  <img width="100%" src={b.foto} alt="Dokumentasi" />
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
