import { useState, useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
type Member = { id: string; nama: string; desa: string };
type EventRow = {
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
  expanded = false,
  changed,
}: {
  expanded?: boolean;
  changed?: () => void;
  db: SupabaseClient;
  group: { id: string; nama: string; kpm: Member[] };
  owner: string;
}) {
  const [month, setMonth] = useState(today().slice(0, 7));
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
    (row.peserta_lama ?? group.kpm).filter(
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
    const payload = {
      tanggal,
      materi: get("materi"),
      tempat: get("tempat"),
      status,
      presensi:
        status === "Terlaksana"
          ? Object.fromEntries(members(edit).map((k) => [k.id, get(k.id)]))
          : {},
    };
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
        : db.from("p2k2").insert({ ...payload, kelompok_id: group.id })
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
          <h3>{edit.id ? "Ubah kegiatan" : "Kegiatan baru"}</h3>
          {edit.grup_lama && (
            <p>Perubahan berlaku untuk seluruh pertemuan {edit.grup_lama}.</p>
          )}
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
              required
              maxLength={160}
              defaultValue={edit.materi}
            />
          </label>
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
              <h3>Daftar hadir</h3>
              {!members(edit).length && <p>Tambahkan KPM terlebih dahulu.</p>}
              {members(edit).map((k) => (
                <label key={k.id}>
                  {k.nama} · {k.desa}
                  <select
                    name={k.id}
                    required
                    defaultValue={edit.presensi[k.id] || ""}
                  >
                    <option value="">Pilih kehadiran</option>
                    {choices.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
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
              + Kegiatan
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
                    <b>
                      {r.tanggal.split("-").reverse().join("/")} · {r.status}
                    </b>
                    <h3>{r.materi}</h3>
                    {r.grup_lama && (
                      <p>
                        {r.grup_lama} · {members(r).length} peserta pertemuan
                      </p>
                    )}
                    {r.tempat}
                    {r.status === "Terlaksana" && (
                      <>
                        <p>{recap([r])}</p>
                        {members(r).map((k) => (
                          <div key={k.id}>
                            {k.nama} — {r.presensi[k.id]}
                          </div>
                        ))}
                      </>
                    )}
                    <div className="actions">
                      <button
                        disabled={busy}
                        className="light"
                        onClick={() => {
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
                        {r.tempat} · {r.status}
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
