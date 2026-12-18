import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
type Member = { id: string; nama: string; desa: string; bantuan: string };
type Group = {
  trash?: { id: string; nama: string }[];
  id: string;
  nama: string;
  kpm: Member[];
};
type Info = Record<string, string>;
type Report = {
  id: string;
  kid: string;
  bagian: string;
  status: string;
  foto: boolean;
  data: Info;
  pesan: string;
  versi: number;
};
type Schedule = {
  tanggal: string;
  materi: string;
  tempat: string;
  status: string;
};
const components = [
  "Balita",
  "Bumil",
  "SD",
  "SMP",
  "SMA",
  "Lansia",
  "Disabilitas",
  "Non-Komponen",
];
const now = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" })
    .format(new Date())
    .slice(0, 7);
export async function compress(file: File) {
  if (!file?.size) return null;
  if (file.size > 16000000) throw Error("Ukuran foto melebihi 16 MB.");
  const img = await createImageBitmap(file);
  const c = document.createElement("canvas");
  const ratio = Math.min(1, 1080 / Math.max(img.width, img.height));
  c.width = img.width * ratio;
  c.height = img.height * ratio;
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const result = c.toDataURL("image/jpeg", 0.69);
  if (result.length > 450000)
    throw Error("Foto terlalu besar. Pilih foto yang lebih kecil.");
  return result;
}
function Photo({ required = false }) {
  return (
    <label>
      Foto bukti {required ? "(wajib)" : "(opsional)"}
      <input
        type="file"
        name="foto"
        required={required}
        accept="image/jpeg,image/png,image/webp"
      />
    </label>
  );
}
export default function Layanan({
  db,
  g,
  groups,
  owner,
  tab,
  refresh,
  create,
  initialMonth,
}: {
  db: SupabaseClient;
  g: Group;
  groups: Group[];
  owner: boolean;
  tab: number;
  refresh: () => void;
  create: boolean;
  initialMonth: string;
}) {
  const [bulan, month] = useState(initialMonth || now());
  const [details, detail] = useState<Record<string, Info>>({});
  const [rows, list] = useState<Report[]>([]);
  const [schedule, setSchedule] = useState<Schedule[]>([]);
  const [aktif, active] = useState("");
  const [tahap, stage] = useState("");
  const [query, search] = useState("");
  const [status, filter] = useState("");
  const [kid, select] = useState(create ? "baru" : "");
  const [version, reload] = useState(0);
  const [pending, wait] = useState(false);
  const [ready, loaded] = useState(false);
  const [note, notify] = useState("");
  const [photo, view] = useState("");
  const jenis = tab === 3 ? "K" : "R";
  const commit = jenis === "K";
  const open = commit ? aktif === bulan : !!tahap;
  const member = g.kpm.find((m) => m.id === kid);
  const info = details[kid] || {};
  const ledger = commit
    ? rows
    : rows.filter((r) => !tahap || r.bagian === tahap);
  const recorded = new Set(ledger.map((r) => r.kid));
  const completed = new Set(
    g.kpm
      .filter(
        (m) =>
          recorded.has(m.id) &&
          (!commit ||
            (details[m.id]?.komponen || "Non-Komponen")
              .split(/,\s*/)
              .every((c) =>
                ledger.some((r) => r.kid === m.id && r.bagian === c),
              )),
      )
      .map((m) => m.id),
  );
  const state = (id: string) =>
    ledger.some((r) => r.kid === id && r.status === "Koreksi")
      ? "Koreksi"
      : completed.has(id)
        ? "Sudah"
        : recorded.has(id)
          ? "Belum lengkap"
          : "Belum";
  let counts: Record<string, number> = {};
  try {
    counts = JSON.parse(info.detail || "{}") || {};
  } catch {}
  const match = (m: Member) =>
    [m.nama, m.desa, details[m.id]?.nik, m.bantuan]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  const visible = g.kpm.filter(
    (m) => match(m) && (!status || state(m.id) === status),
  );
  async function api(aksi: string, params: object = {}) {
    const { data, error } = await db.rpc("layanan", {
      grup_id: g.id,
      aksi,
      isi: { bulan, jenis, ...params },
    });
    if (error)
      throw Error(
        error.code === "P0001"
          ? error.message
          : "Tidak dapat memproses data. Periksa koneksi dan muat ulang.",
      );
    return data;
  }
  useEffect(() => {
    let live = true;
    loaded(false);
    Promise.all([
      api("anggota"),
      tab === 1 ? null : api(tab === 2 ? "jadwal" : "daftar"),
    ])
      .then(([meta, result]) => {
        if (!live) return;
        detail(meta || {});
        if (tab === 2) setSchedule(result || []);
        else if (result) {
          list(result.rows);
          active(result.aktif || "");
          stage(result.tahap || "");
        }
        loaded(true);
      })
      .catch((e) => {
        if (live) notify(e.message);
      });
    return () => {
      live = false;
    };
  }, [version, bulan, g.id, tab]);
  async function run(aksi: string, params: object, form?: HTMLFormElement) {
    if (pending) return;
    wait(true);
    notify("");
    try {
      const foto = form
        ? await compress(new FormData(form).get("foto") as File)
        : null;
      const result = await api(aksi, { ...params, foto });
      if (aksi.startsWith("foto")) {
        if (result) view(result);
        else notify("Foto belum tersedia.");
        return;
      }
      notify("Perubahan tersimpan.");
      if (tab === 1) {
        select("");
        refresh();
      } else reload((n) => n + 1);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      wait(false);
    }
  }
  const values = (f: HTMLFormElement) =>
    Object.fromEntries(
      [...new FormData(f)]
        .filter(([k]) => k !== "foto")
        .map(([k, v]) => [k, String(v).trim()]),
    );
  function editReport(bagian: string, r?: Report) {
    return (
      <form
        key={r?.id || bagian}
        onSubmit={(e) => {
          e.preventDefault();
          const data = values(e.currentTarget);
          if (!commit && !(Number(data.pkh) + Number(data.bpnt) > 0))
            return notify("Isi nominal PKH atau BPNT.");
          void run(
            "kirim",
            { kid, bagian, data, id: r?.id, versi: r?.versi },
            e.currentTarget,
          );
        }}
      >
        {commit ? (
          <>
            <label>
              Hasil komitmen
              <select name="hasil" defaultValue={r?.data.hasil} required>
                {[
                  "Memenuhi",
                  "Tidak Memenuhi",
                  "Perlu Verifikasi Lanjutan",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Catatan
              <input
                name="catatan"
                maxLength={2000}
                defaultValue={r?.data.catatan}
              />
            </label>
          </>
        ) : (
          ["pkh", "bpnt"].map((x) => (
            <div key={x}>
              <label>
                Nominal {x.toUpperCase()} (Rp)
                <input
                  type="number"
                  min="0"
                  max="9999999999"
                  name={x}
                  defaultValue={r?.data[x] || 0}
                  required
                />
              </label>
              <label>
                Tanggal pencairan {x.toUpperCase()}
                <input
                  type="date"
                  name={"tgl_" + x}
                  defaultValue={r?.data["tgl_" + x]}
                />
              </label>
            </div>
          ))
        )}
        <Photo required={!r} />
        <button disabled={pending}>
          {r
            ? "Kirim perbaikan"
            : commit
              ? "Simpan Komitmen"
              : "Simpan pencairan"}
        </button>
      </form>
    );
  }
  const selectedRows = rows.filter((r) => r.kid === kid);
  const options = (info.komponen || "Non-Komponen")
    .split(/,\s*/)
    .filter(Boolean);
  return (
    <div className="service">
      {tab !== 1 && (
        <label>
          Periode
          <input
            type="month"
            disabled={pending}
            value={bulan}
            onChange={(e) => {
              if (e.target.value) {
                month(e.target.value);
                notify("");
                select("");
                filter("");
              }
            }}
          />
        </label>
      )}
      <p role="status">{pending ? "Memproses…" : note}</p>
      {photo && (
        <dialog open className="proof">
          <button onClick={() => view("")}>Tutup foto</button>
          <img src={photo} alt="Bukti laporan" />
        </dialog>
      )}
      {!ready ? (
        !note && <p>Memuat…</p>
      ) : tab === 2 ? (
        <>
          <h3>Jadwal dan riwayat P2K2</h3>
          {schedule.length ? (
            schedule.map((r, i) => (
              <section key={i}>
                <b>
                  {r.tanggal} · {r.status}
                </b>
                <p>{r.materi}</p>
                {r.tempat}
              </section>
            ))
          ) : (
            <p>Belum ada jadwal bulan ini.</p>
          )}
        </>
      ) : (
        <>
          {tab !== 1 && (
            <>
              <section className="period">
                <b>
                  {commit
                    ? "Periode aktif · " + (aktif || "Ditutup")
                    : "Tahap aktif " +
                      bulan.slice(0, 4) +
                      " · " +
                      (tahap || "Ditutup")}
                </b>
                {owner &&
                  (commit ? (
                    <button
                      className="light"
                      disabled={pending}
                      onClick={() =>
                        confirm(
                          (open ? "Tutup " : "Aktifkan ") +
                            bulan +
                            " untuk seluruh kelompok dampingan?",
                        ) && run("periode", { buka: !open })
                      }
                    >
                      {open ? "Tutup periode" : "Aktifkan periode"}
                    </button>
                  ) : (
                    <select
                      aria-label="Tahap aktif"
                      value={tahap}
                      disabled={pending}
                      onChange={(e) =>
                        confirm(
                          "Ubah tahap untuk seluruh kelompok dampingan tahun " +
                            bulan.slice(0, 4) +
                            "?",
                        ) && run("periode", { tahap: e.target.value })
                      }
                    >
                      <option value="">Nonaktif</option>
                      {[1, 2, 3, 4].map((n) => (
                        <option value={n} key={n}>
                          Tahap {n}
                        </option>
                      ))}
                    </select>
                  ))}
                <p>
                  {g.kpm.filter((m) => completed.has(m.id)).length} dari{" "}
                  {g.kpm.length} KPM lengkap · {ledger.length} laporan
                </p>
                <progress
                  max={g.kpm.length || 1}
                  value={g.kpm.filter((m) => completed.has(m.id)).length}
                />
              </section>
              {!open && !owner && (
                <p>
                  Pengiriman ditutup. Hubungi pendamping untuk membuka periode
                  atau tahap.
                </p>
              )}
              <select
                aria-label="Filter laporan"
                onChange={(e) => {
                  filter(e.target.value);
                  select("");
                }}
                value={status}
              >
                <option value="">Semua status</option>
                <option>Sudah</option>
                {commit && <option>Belum lengkap</option>}
                <option>Belum</option>
                <option>Koreksi</option>
              </select>
            </>
          )}
          <label>
            Cari KPM
            <input
              type="search"
              placeholder="Nama, NIK, bantuan atau desa"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                select("");
              }}
            />
          </label>
          <label>
            Pilih KPM · {visible.length} orang
            <select
              value={kid}
              onChange={(e) => {
                select(e.target.value);
                notify("");
              }}
            >
              <option value="">Pilih anggota kelompok</option>
              {visible.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nama} · {m.desa}
                  {tab !== 1 ? " · " + state(m.id) : ""}
                </option>
              ))}
            </select>
          </label>
          {tab === 1 && (
            <>
              {!!g.trash?.length && (
                <details>
                  <summary>Arsip duplikat ({g.trash.length})</summary>
                  {g.trash.map((k) => (
                    <button
                      key={k.id}
                      className="light"
                      onClick={() => run("pulihkan", { kid: k.id })}
                    >
                      Pulihkan {k.nama}
                    </button>
                  ))}
                </details>
              )}
              <button
                onClick={() => {
                  select("baru");
                  notify("");
                }}
              >
                + Input Data KPM
              </button>
              {(member || kid === "baru") && (
                <section key={kid}>
                  <h3>{member ? "Edit KPM" : "Input KPM"}</h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = e.currentTarget;
                      const data = values(f);
                      const counts: Record<string, number> = {};
                      for (const c of components) {
                        if (Number(data[c]) > 0) counts[c] = Number(data[c]);
                        delete data[c];
                      }
                      if (
                        data.bantuan.includes("BPNT") &&
                        !counts["Non-Komponen"]
                      )
                        counts["Non-Komponen"] = 1;
                      if (!Object.keys(counts).length)
                        return notify(
                          "Isi jumlah untuk minimal satu komponen.",
                        );
                      data.komponen = Object.keys(counts).join(", ");
                      data.detail = JSON.stringify(counts);
                      void run("kpm", { kid: member?.id, data }, f);
                    }}
                  >
                    <label>
                      Nama lengkap
                      <input
                        name="nama"
                        defaultValue={member?.nama}
                        required
                        maxLength={150}
                      />
                    </label>
                    <label>
                      NIK
                      <input
                        name="nik"
                        inputMode="numeric"
                        pattern="[0-9]{16}"
                        placeholder="16 digit"
                        defaultValue={info.nik}
                        required
                      />
                    </label>
                    <label>
                      Jenis bantuan
                      <select name="bantuan" defaultValue={member?.bantuan}>
                        {["PKH", "BPNT", "PKH + BPNT"].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <b>Jumlah anggota per komponen</b>
                    <small>Isi 0 bila tidak ada.</small>
                    <div className="amounts">
                      {components.map((c) => (
                        <label key={c}>
                          {c}
                          <input
                            type="number"
                            name={c}
                            min="0"
                            max="99"
                            defaultValue={
                              counts[c] ??
                              (info.komponen && options.includes(c) ? 1 : 0)
                            }
                          />
                        </label>
                      ))}
                    </div>
                    {["Kampung", "RT", "RW", "Desa", "Kohor"].map((x) => (
                      <label key={x}>
                        {x}
                        <input
                          name={x.toLowerCase()}
                          defaultValue={
                            x === "Desa" ? member?.desa : info[x.toLowerCase()]
                          }
                          required
                        />
                      </label>
                    ))}
                    <Photo required={!member} />
                    <button disabled={pending}>Simpan KPM</button>
                  </form>
                  {info.adaFoto && (
                    <button
                      className="light"
                      onClick={() => run("foto_kpm", { kid })}
                    >
                      Lihat foto identitas
                    </button>
                  )}
                  {member && owner && (
                    <details>
                      <summary>Mutasi KPM antar kelompok</summary>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const data = values(e.currentTarget);
                          if (
                            confirm(
                              "Pindahkan " +
                                member.nama +
                                " ke " +
                                groups.find((x) => x.id === data.tujuan)?.nama +
                                "? Riwayat tetap di kelompok asal.",
                            )
                          )
                            void run("mutasi", { kid, ...data });
                        }}
                      >
                        <select name="tujuan" required>
                          <option value="">Kelompok tujuan</option>
                          {groups
                            .filter((x) => x.id !== g.id)
                            .map((x) => (
                              <option value={x.id} key={x.id}>
                                {x.nama}
                              </option>
                            ))}
                        </select>
                        <input
                          placeholder="Alasan mutasi"
                          required
                          minLength={3}
                          name="alasan"
                        />
                        <button disabled={pending}>Konfirmasi mutasi</button>
                      </form>
                    </details>
                  )}
                  {member && (
                    <button
                      className="light remove"
                      disabled={pending}
                      onClick={() =>
                        confirm(
                          "Arsipkan KPM baru tanpa riwayat ini? " + member.nama,
                        ) && run("hapus_kpm", { kid })
                      }
                    >
                      Arsipkan duplikat tanpa riwayat
                    </button>
                  )}
                </section>
              )}
            </>
          )}
          {member && tab !== 1 && (
            <div key={kid + version}>
              <h3>
                {member.nama} · {member.bantuan}
              </h3>
              {selectedRows.map((r) => (
                <section key={r.id}>
                  <b>
                    {commit ? r.bagian : "Tahap " + r.bagian} · {r.status}
                  </b>
                  <p>
                    {commit
                      ? [r.data.hasil, r.data.catatan]
                          .filter(Boolean)
                          .join(" · ")
                      : "PKH Rp " +
                        r.data.pkh +
                        " " +
                        (r.data.tgl_pkh || "") +
                        " · BPNT Rp " +
                        r.data.bpnt +
                        " " +
                        (r.data.tgl_bpnt || "")}
                  </p>
                  {r.pesan && <p>Pesan pendamping · {r.pesan}</p>}
                  {r.foto && (
                    <button
                      className="light"
                      onClick={() => run("foto", { id: r.id })}
                    >
                      Lihat bukti
                    </button>
                  )}
                  {owner ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const pesan = values(e.currentTarget).pesan;
                        const status = (
                          e.nativeEvent as SubmitEvent
                        ).submitter?.getAttribute("value");
                        if (status === "Koreksi" && !pesan)
                          return notify("Tuliskan alasan koreksi.");
                        void run("tinjau", {
                          id: r.id,
                          versi: r.versi,
                          status,
                          pesan,
                        });
                      }}
                    >
                      <input name="pesan" placeholder="Catatan pemeriksaan" />
                      <button disabled={pending} value="Disetujui">
                        Setujui
                      </button>
                      <button
                        className="light"
                        disabled={pending}
                        value="Koreksi"
                      >
                        Minta koreksi
                      </button>
                    </form>
                  ) : (
                    open &&
                    (commit || tahap === r.bagian) &&
                    !["Disetujui", "SUDAH KOMITMEN"].includes(r.status) && (
                      <details>
                        <summary>Edit laporan</summary>
                        {editReport(r.bagian, r)}
                      </details>
                    )
                  )}
                </section>
              ))}
              {!owner &&
                open &&
                (commit ? options : [tahap])
                  .filter((c) => !selectedRows.some((r) => r.bagian === c))
                  .map((c) => (
                    <section key={c}>
                      <b>{commit ? c : "Tahap " + c}</b>
                      {editReport(c)}
                    </section>
                  ))}
              {!selectedRows.length && owner && (
                <p>Belum ada laporan KPM ini.</p>
              )}
            </div>
          )}
          {!kid &&
            visible.map((m) => (
              <button
                className="light personRow"
                key={m.id}
                onClick={() => select(m.id)}
              >
                {m.nama}
                <small>{tab === 1 ? m.bantuan : state(m.id)}</small>
              </button>
            ))}
        </>
      )}
    </div>
  );
}
