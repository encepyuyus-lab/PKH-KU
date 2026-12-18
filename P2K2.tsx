import { Cetak } from "./Cetak";
import { Sign, Location, proof, type Evidence } from "./Bukti";
import { useState, useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
type Member = { id: string; nama: string; desa: string };
type EventRow = {
  catatan?: string;
  riwayat?: {
    sebelum: string;
    sesudah: string;
    alasan: string;
    waktu: string;
  }[];
  bukti?: Evidence;
  gabungan?: string[];
  mulai?: string;
  selesai?: string;
  kecamatan?: string;
  dihapus?: boolean;
  kelompok_id?: string;
  peserta_lama?: Member[];
  grup_lama?: string;
  id: string;
  tanggal: string;
  materi: string;
  tempat: string;
  status: string;
  versi: number;
  presensi: Record<string, string>;
};
const choices = ["Hadir", "Izin", "Sakit", "Alpa"];
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(
    new Date(),
  );
function recap(rows: EventRow[]) {
  const all = rows.flatMap((r) => Object.values(r.presensi));
  return choices
    .map((c) => c + " " + all.filter((x) => x === c).length)
    .join(" · ");
}
export default function P2K2({
  db,
  group,
  owner,
  groups,
  initialMonth,
  expanded = false,
  changed,
}: {
  groups: { id: string; nama: string; kpm: Member[] }[];
  initialMonth: string;
  expanded?: boolean;
  changed?: () => void;
  db: SupabaseClient;
  group: { id: string; nama: string; kpm: Member[] };
  owner: string;
}) {
  const [month, setMonth] = useState(initialMonth || today().slice(0, 7));
  const [signs, sign] = useState<Record<string, string>>({});
  const [attendance, attend] = useState<Record<string, string>>({});
  const [records, setRows] = useState<EventRow[]>([]);
  const [edit, setEdit] = useState<EventRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [reload, setReload] = useState(0);
  const [opened, setOpened] = useState(expanded);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!opened) return;
    let current = true;
    setReady(false);
    const [y, m] = month.split("-").map(Number);
    const end = month + "-" + new Date(Date.UTC(y, m, 0)).getUTCDate();
    void db
      .from("p2k2")
      .select("*")
      .or(`kelompok_id.eq.${group.id},gabungan.cs.{${group.id}}`)
      .gte("tanggal", month + "-01")
      .lte("tanggal", end)
      .order("tanggal")
      .then(({ data, error }) => {
        if (!current) return;
        if (error) setNote("Gagal memuat kegiatan. Coba lagi.");
        else {
          setRows(data);
          setReady(true);
        }
      });
    return () => {
      current = false;
    };
  }, [month, group.id, reload, opened, db, group.kpm]);
  const rows = records.filter((r) => !r.dihapus);
  const trash = records.filter((r) => r.dihapus);
  async function move(r: EventRow) {
    if (busy) return;
    const label =
      (r.grup_lama || group.nama) +
      " · " +
      r.tanggal.split("-").reverse().join("/") +
      " · " +
      r.materi;
    if (
      !r.dihapus &&
      !window.confirm(
        "Hapus kegiatan dan absensinya dari laporan?\n" +
          label +
          "\nKegiatan bisa dipulihkan dari Sampah.",
      )
    )
      return;
    setBusy(true);
    setNote("");
    const { error } = await db
      .from("p2k2")
      .update({ dihapus: !r.dihapus })
      .eq("kelompok_id", r.kelompok_id ?? group.id)
      .eq("id", r.id)
      .eq("versi", r.versi)
      .select("id")
      .single();
    setBusy(false);
    if (error)
      return setNote(
        error.code === "23505"
          ? "Tidak bisa memulihkan karena kegiatan yang sama sudah ada pada tanggal tersebut."
          : "Perubahan gagal. Klik Perbarui dan coba lagi.",
      );
    changed?.();
    setRows((prev) =>
      prev.map((item) =>
        item.id === r.id
          ? { ...item, dihapus: !r.dihapus, versi: r.versi + 1 }
          : item,
      ),
    );
    setNote(
      r.dihapus
        ? "Kegiatan dan absensi dipulihkan."
        : "Kegiatan dan absensi dipindahkan ke Sampah.",
    );
  }
  const done = rows.filter((r) => r.status === "Terlaksana");
  const members = (row: EventRow) =>
    (
      row.peserta_lama ??
      (row.gabungan?.length
        ? groups
            .filter((g) => row.gabungan?.includes(g.id))
            .flatMap((g) => g.kpm)
        : group.kpm)
    ).filter(
      (k) =>
        !Object.keys(row.presensi).length || Object.hasOwn(row.presensi, k.id),
    );
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit || busy) return;
    const data = new FormData(e.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "").trim();
    const status = get("status");
    const tanggal = get("tanggal");
    if (get("mulai") && get("selesai") && get("mulai") >= get("selesai"))
      return setNote("Jam selesai harus setelah jam mulai.");
    let bukti: Evidence = {};
    if (status === "Terlaksana") {
      setBusy(true);
      try {
        bukti = await proof(
          data,
          edit.bukti || {},
          signs,
          edit.grup_lama ||
            groups
              .filter((g) => (edit.gabungan || [group.id]).includes(g.id))
              .map((g) => g.nama)
              .join(", "),
        );
      } catch {
        setBusy(false);
        return setNote(
          "Foto gagal diproses. Pilih foto berukuran lebih kecil.",
        );
      }
      setBusy(false);
    }
    const payload = {
      catatan: get("catatan"),
      alasan: !edit.id
        ? undefined
        : get("alasan") ||
          (status === "Terlaksana" ? "Presensi dikonfirmasi" : ""),
      bukti,
      tanggal,
      mulai: get("mulai") || null,
      selesai: get("selesai") || null,
      kecamatan: get("kecamatan"),
      materi: get("materi"),
      tempat: get("tempat"),
      status,
      presensi:
        status === "Terlaksana"
          ? Object.fromEntries(members(edit).map((k) => [k.id, get(k.id)]))
          : {},
    };
    if (!payload.materi && status === "Terjadwal")
      payload.materi = "Jadwal P2K2";
    if (!payload.materi || !payload.tempat)
      return setNote("Lengkapi materi dan tempat.");
    if (status === "Terlaksana" && tanggal > today())
      return setNote("Tanggal kegiatan belum tiba (WIB).");
    setBusy(true);
    const result = await (
      edit.id
        ? db
            .from("p2k2")
            .update(payload)
            .eq("id", edit.id)
            .eq("versi", edit.versi)
        : db.from("p2k2").insert({
            ...payload,
            gabungan: edit.gabungan || [group.id],
            kelompok_id: group.id,
          })
    )
      .select("id")
      .single();
    setBusy(false);
    if (result.error)
      return setNote(
        result.error.code === "23505"
          ? "Materi ini sudah tercatat pada tanggal yang sama."
          : "Gagal menyimpan. Periksa koneksi, lalu muat ulang jika data berubah.",
      );
    changed?.();
    setMonth(tanggal.slice(0, 7));
    setEdit(null);
    setNote("Kegiatan tersimpan.");
    setReload((n) => n + 1);
  }
  return (
    <details
      open={expanded}
      className="meet"
      onToggle={(e) => setOpened(e.currentTarget.open)}
    >
      <summary>P2K2 · Absensi & laporan</summary>
      {edit ? (
        <form onSubmit={submit}>
          <h3>
            {edit.id
              ? "Ubah kegiatan"
              : edit.status === "Terjadwal"
                ? "Jadwal P2K2"
                : "Absensi P2K2"}
          </h3>
          {edit.grup_lama && (
            <p>Perubahan berlaku untuk seluruh pertemuan {edit.grup_lama}.</p>
          )}
          {!edit.id && groups.length > 1 && (
            <details>
              <summary>
                Pilih kelompok gabungan · {edit.gabungan?.length || 1} dipilih
              </summary>
              {groups.map((g) => (
                <label className="multi" key={g.id}>
                  <input
                    type="checkbox"
                    checked={(edit.gabungan || [group.id]).includes(g.id)}
                    disabled={g.id === group.id}
                    onChange={(e) => {
                      const ids = edit.gabungan || [group.id];
                      setEdit({
                        ...edit,
                        gabungan: e.target.checked
                          ? [...ids, g.id]
                          : ids.filter((x) => x !== g.id),
                      });
                    }}
                  />
                  {g.nama} · {g.kpm.length} KPM
                </label>
              ))}
            </details>
          )}
          <label>
            Kecamatan
            <input name="kecamatan" defaultValue={edit.kecamatan || ""} />
          </label>
          <label>
            Jam mulai
            <input
              type="time"
              name="mulai"
              defaultValue={edit.mulai?.slice(0, 5)}
            />
          </label>
          <label>
            Jam selesai
            <input
              type="time"
              name="selesai"
              defaultValue={edit.selesai?.slice(0, 5)}
            />
          </label>
          <label>
            Tanggal
            <input
              type="date"
              name="tanggal"
              required
              defaultValue={edit.tanggal}
            />
          </label>
          <label>
            Materi
            <input
              name="materi"
              list="modul"
              required={edit.status === "Terlaksana"}
              maxLength={160}
              defaultValue={edit.materi}
            />
          </label>
          <datalist id="modul">
            {[
              "Pengasuhan dan Pendidikan Anak",
              "Pengelolaan Keuangan dan Perencanaan Usaha",
              "Kesehatan dan Gizi",
              "Perlindungan Anak",
              "Kesejahteraan Sosial",
            ].map((m) => (
              <option value={m} key={m} />
            ))}
          </datalist>
          <label>
            Catatan pendamping
            <input name="catatan" defaultValue={edit.catatan} />
          </label>
          {edit.id &&
            !Object.keys(edit.presensi).length &&
            edit.status !== "Terlaksana" && (
              <label>
                Alasan perubahan atau pembatalan
                <input name="alasan" required pattern=".*\S.*" />
              </label>
            )}
          <label>
            Tempat
            <input
              name="tempat"
              required
              maxLength={160}
              defaultValue={edit.tempat}
            />
          </label>
          <label>
            Status kegiatan
            <select
              name="status"
              value={edit.status}
              onChange={(e) => setEdit({ ...edit, status: e.target.value })}
            >
              {["Terjadwal", "Terlaksana", "Dibatalkan"]
                .filter(
                  (s) =>
                    !Object.keys(edit.presensi).length || s === "Terlaksana",
                )
                .map((s) => (
                  <option key={s}>{s}</option>
                ))}
            </select>
          </label>
          {edit.status === "Terlaksana" && (
            <>
              <details>
                <summary>Kop dan dokumentasi kegiatan</summary>
                <label>
                  Nama instansi
                  <input
                    name="kop"
                    defaultValue={edit.bukti?.kop || "Program Keluarga Harapan"}
                  />
                </label>
                <label>
                  Alamat kop
                  <input name="alamat" defaultValue={edit.bukti?.alamat} />
                </label>
                <Location initial={edit.bukti?.lokasi} />
                <label>
                  Foto kegiatan dari kamera atau galeri
                  <input type="file" name="dokumentasi" accept="image/*" />
                </label>
                <p>Paraf pendamping</p>
                <Sign
                  name={owner}
                  value={signs.petugas}
                  change={(v) => sign((prev) => ({ ...prev, petugas: v }))}
                />
              </details>
              <h3>Daftar hadir</h3>
              {!members(edit).length && <p>Tambahkan KPM terlebih dahulu.</p>}
              {members(edit).map((k) => (
                <div key={k.id}>
                  <label>
                    {k.nama} · {k.desa}
                    <select
                      name={k.id}
                      onChange={(e) => {
                        const v = e.target.value;
                        attend((prev) => ({ ...prev, [k.id]: v }));
                      }}
                      required
                      defaultValue={edit.presensi[k.id] || ""}
                    >
                      <option value="">Pilih kehadiran</option>
                      {choices.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <input
                    placeholder="Keterangan"
                    aria-label={"Keterangan " + k.nama}
                    name={"ket_" + k.id}
                    defaultValue={edit.bukti?.catatan?.[k.id]}
                  />
                  {attendance[k.id] === "Hadir" && (
                    <Sign
                      name={k.nama}
                      value={signs[k.id]}
                      change={(v) => sign((prev) => ({ ...prev, [k.id]: v }))}
                    />
                  )}
                </div>
              ))}
            </>
          )}
          <div className="actions">
            <button
              disabled={
                busy || (edit.status === "Terlaksana" && !members(edit).length)
              }
            >
              Simpan kegiatan
            </button>
            <button
              type="button"
              className="light"
              disabled={busy}
              onClick={() => {
                setEdit(null);
                setNote("");
              }}
            >
              Kembali
            </button>
          </div>
        </form>
      ) : (
        <>
          <label>
            Bulan laporan
            <input
              type="month"
              disabled={busy}
              value={month}
              onChange={(e) => {
                if (e.target.value) {
                  setMonth(e.target.value);
                  setNote("");
                }
              }}
            />
          </label>
          <div className="actions">
            <button
              disabled={busy}
              onClick={() => {
                setNote("");
                sign({});
                attend({});
                setEdit({
                  id: "",
                  tanggal: today().startsWith(month) ? today() : month + "-01",
                  materi: "",
                  tempat: "",
                  status: "Terjadwal",
                  versi: 0,
                  presensi: {},
                });
              }}
            >
              + Jadwal P2K2
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setNote("");
                sign({});
                attend({});
                setEdit({
                  id: "",
                  tanggal: today().startsWith(month) ? today() : month + "-01",
                  materi: "",
                  tempat: "",
                  status: "Terlaksana",
                  versi: 0,
                  presensi: {},
                });
              }}
            >
              + Absensi P2K2
            </button>
            <button
              disabled={busy}
              className="light"
              onClick={() => {
                setNote("");
                setReload((n) => n + 1);
              }}
            >
              Perbarui
            </button>
            {ready && rows.length > 0 && (
              <button
                className="light"
                onClick={(e) => {
                  const node = e.currentTarget.closest(".meet")!;
                  node.classList.add("printing");
                  try {
                    window.print();
                  } finally {
                    node.classList.remove("printing");
                  }
                }}
              >
                Cetak laporan
              </button>
            )}
          </div>
          {!ready ? (
            !note && <p>Memuat…</p>
          ) : (
            <>
              <h3>Riwayat kegiatan</h3>
              <div className="report">
                <h3>Laporan P2K2 · {month}</h3>
                <b>
                  {group.nama} · {owner}
                </b>
                <p>
                  {done.length} dari {rows.length} kegiatan terlaksana
                </p>
                {done.length > 0 && <b>{recap(done)}</b>}
                {rows.map((r) => (
                  <section key={r.id}>
                    {r.bukti?.kop && (
                      <div className="letter">
                        <b>{r.bukti.kop}</b>
                        <br />
                        {r.bukti.alamat}
                      </div>
                    )}
                    <b>
                      {r.tanggal.split("-").reverse().join("/")} · {r.status}
                    </b>
                    <h3>{r.materi}</h3>
                    {r.grup_lama && (
                      <p>
                        {r.grup_lama} · {members(r).length} peserta pertemuan
                      </p>
                    )}
                    {[
                      r.tempat,
                      r.kecamatan,
                      r.mulai?.slice(0, 5),
                      r.selesai?.slice(0, 5),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    {r.catatan && <p>Catatan · {r.catatan}</p>}
                    {!!r.riwayat?.length && (
                      <details>
                        <summary>
                          Riwayat perubahan ({r.riwayat.length})
                        </summary>
                        {r.riwayat.map((h, i) => (
                          <p key={i}>
                            <b>{h.waktu}</b>
                            <br />
                            {h.sebelum} → {h.sesudah}
                            <br />
                            {h.alasan}
                          </p>
                        ))}
                      </details>
                    )}
                    {r.status === "Terlaksana" && (
                      <>
                        <p>{recap([r])}</p>
                        {members(r).map((k) => (
                          <div key={k.id}>
                            {k.nama} — {r.presensi[k.id]}{" "}
                            {r.bukti?.paraf?.[k.id]?.startsWith(
                              "data:image/png;base64,",
                            ) && (
                              <img
                                src={r.bukti.paraf[k.id]}
                                width="84"
                                alt="Paraf"
                              />
                            )}
                          </div>
                        ))}
                      </>
                    )}
                    {r.bukti?.lokasi && <p>{r.bukti.lokasi}</p>}
                    {r.bukti?.foto?.startsWith("data:image/jpeg;base64,") && (
                      <>
                        <img
                          className="evidence"
                          src={r.bukti.foto}
                          alt="Foto kegiatan"
                        />
                        <a download="P2K2-watermark.jpg" href={r.bukti.foto}>
                          Unduh foto berwatermark
                        </a>
                        {r.bukti.asli?.startsWith(
                          "data:image/jpeg;base64,",
                        ) && (
                          <a download="P2K2.jpg" href={r.bukti.asli}>
                            Unduh tanpa watermark
                          </a>
                        )}
                      </>
                    )}
                    {r.bukti?.paraf?.petugas?.startsWith(
                      "data:image/png;base64,",
                    ) && (
                      <p>
                        Pendamping · {owner}
                        <br />
                        <img
                          width="125"
                          src={r.bukti.paraf.petugas}
                          alt="Paraf pendamping"
                        />
                      </p>
                    )}
                    <div className="actions">
                      {r.status === "Terlaksana" && (
                        <Cetak
                          db={db}
                          r={r}
                          group={group.nama}
                          members={members(r)}
                        />
                      )}
                      <button
                        className="light"
                        onClick={(e) => {
                          const section = e.currentTarget.closest("section")!,
                            node = section.closest(".meet")!;
                          section.classList.add("individual");
                          node.classList.add("printing");
                          try {
                            window.print();
                          } finally {
                            node.classList.remove("printing");
                            section.classList.remove("individual");
                          }
                        }}
                      >
                        Cetak kegiatan
                      </button>
                      <button
                        disabled={busy}
                        className="light"
                        onClick={() => {
                          sign(r.bukti?.paraf || {});
                          attend(r.presensi);
                          setEdit(r);
                          setNote("");
                        }}
                      >
                        {r.status === "Terjadwal"
                          ? "Ubah / Isi absensi"
                          : "Edit"}
                      </button>
                      <button
                        className="light remove"
                        disabled={busy}
                        onClick={() => move(r)}
                      >
                        Hapus
                      </button>
                    </div>
                  </section>
                ))}
              </div>
              {trash.length > 0 && (
                <details>
                  <summary>Sampah bulan ini ({trash.length})</summary>
                  {trash.map((r) => (
                    <section key={r.id}>
                      <b>
                        {r.tanggal.split("-").reverse().join("/")} · {r.materi}
                      </b>
                      <p>
                        {[
                          r.tempat,
                          r.kecamatan,
                          r.mulai?.slice(0, 5),
                          r.selesai?.slice(0, 5),
                        ]
                          .filter(Boolean)
                          .join(" · ")}{" "}
                        · {r.status}
                      </p>
                      <button
                        className="light"
                        disabled={busy}
                        onClick={() => move(r)}
                      >
                        Pulihkan
                      </button>
                    </section>
                  ))}
                </details>
              )}
            </>
          )}
        </>
      )}
      <p role="status">{note}</p>
    </details>
  );
}
