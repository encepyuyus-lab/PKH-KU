import Sandi from "./Sandi";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { compress } from "./Layanan";
type Summary = {
  profil: Record<string, string>;
  aktif: string;
  tahap: string;
  grup: {
    nama: string;
    id: string;
    total: number;
    komit: number;
    cair: number;
    koreksi: number;
  }[];
  jadwal: {
    nama: string;
    grup: string;
    status: string;
    tanggal: string;
    tempat: string;
    materi: string;
  }[];
  duplikat: string[];
};
function usePeriod(
  db: SupabaseClient,
  month: string,
  base: string,
  data?: Summary,
) {
  const [result, set] = useState<{ month: string; data: Summary | null }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    if (month !== base)
      void db.rpc("beranda", { bulan: month }).then((r) => {
        if (live) set({ month, data: r.error ? null : r.data });
      });
    return () => {
      live = false;
    };
  }, [month, base, db, attempt]);
  const current =
    month === base ? data : result?.month === month ? result.data : undefined;
  return {
    current,
    notice:
      current === null ? (
        <button onClick={() => retry(attempt + 1)}>
          Gagal memuat · Coba lagi
        </button>
      ) : (
        <p>Memuat…</p>
      ),
  };
}
export default function Beranda({
  identity,
  members,
  meetings,
  db,
  owner,
  go,
  refresh,
  period,
  change,
}: {
  identity: string;
  members: { bantuan: string }[];
  meetings: number;
  db: SupabaseClient;
  owner: boolean;
  go: (n: number, g?: string) => void;
  refresh: () => void;
  period: string;
  change: (s: string) => void;
}) {
  const [data, set] = useState<Summary>();
  const [msg, note] = useState("");
  useEffect(() => {
    let live = true;
    set(undefined);
    void db.rpc("beranda", { bulan: period }).then((r) => {
      if (live) {
        if (r.error) note("Gagal memuat ringkasan. Tekan Muat ulang.");
        else set(r.data);
      }
    });
    return () => {
      live = false;
    };
  }, [period]);
  const [recon, reconcile] = useState(period);
  const [schedule, plan] = useState(period);
  const money = usePeriod(db, recon, period, data);
  const events = usePeriod(db, schedule, period, data);
  if (!data) return <p>{msg || "Memuat ringkasan…"}</p>;
  const profile = data.profil || {};
  const total = data.grup.reduce((a, g) => a + g.total, 0);
  return (
    <div className="service produksi">
      <div className="profil-asli">
        {profile.foto ? (
          <img alt="" src={profile.foto} />
        ) : (
          <b>{(profile.nama || identity || "P").slice(0, 1)}</b>
        )}
        <div>
          <strong>{profile.nama || identity}</strong>
          <br />
          {owner
            ? [
                "Pendamping",
                profile.nip,
                profile.desa,
                profile.kecamatan,
                profile.kabupaten,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Ketua Kelompok · " + identity}
        </div>
      </div>
      <details>
        <summary>Edit profil dan pengaturan akun</summary>
        <Sandi db={db} />
        <details>
          <summary>
            Profil {owner ? "Pendamping" : "Ketua Kelompok"} ·{" "}
            {profile.nama || "Lengkapi profil"}
          </summary>
          {profile.foto && <img alt="Pas foto" width="90" src={profile.foto} />}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              note("Menyimpan…");
              try {
                const foto = await compress(f.get("foto") as File);
                const r = await db.rpc("beranda", {
                  bulan: period,
                  perubahan: { ...Object.fromEntries(f), foto },
                });
                if (r.error) throw Error();
                set(r.data);
                note("Profil tersimpan.");
                refresh();
              } catch {
                note("Profil gagal disimpan. Periksa foto dan koneksi.");
              }
            }}
          >
            {(owner
              ? ["Nama", "NIP", "Kabupaten", "Kecamatan", "Desa"]
              : ["Nama"]
            ).map((x) => (
              <label key={x}>
                {x}
                <input
                  required={x === "Nama"}
                  maxLength={120}
                  name={x.toLowerCase()}
                  defaultValue={profile[x.toLowerCase()]}
                />
              </label>
            ))}
            <label>
              Pas foto
              <input type="file" accept="image/*" name="foto" />
            </label>
            <button>Simpan profil</button>
          </form>
          <p>{msg}</p>
        </details>
      </details>
      <div className="kartu-asli">
        {["Jumlah KPM", "PKH", "BPNT", "PKH + BPNT"].map((title, i) => (
          <div key={title}>
            <b>
              {i
                ? members.filter(
                    (m) =>
                      m.bantuan?.replace(/\s/g, "").toUpperCase() ===
                      title.replace(/\s/g, ""),
                  ).length
                : members.length}
            </b>
            {title}
          </div>
        ))}
      </div>
      {[false, true].map((cair) => {
        const selected = cair ? money.current : data;
        const label = cair ? "Pencairan" : "Komitmen";
        const month = cair ? recon : period;
        const done =
          selected?.grup.reduce((a, g) => a + (cair ? g.cair : g.komit), 0) ||
          0;
        return (
          <div key={label}>
            <div className="baris-asli">
              <h3>
                {cair
                  ? "Ketercapaian Rekonsiliasi Pencairan"
                  : "Komitmen Bulanan"}
              </h3>
              <label>
                Periode {label.toLowerCase()}
                <input
                  type="month"
                  value={month}
                  onChange={(e) =>
                    e.target.value &&
                    (cair ? reconcile : change)(e.target.value)
                  }
                />
              </label>
            </div>
            {!selected ? (
              money.notice
            ) : (
              <div className="capaian">
                <div>
                  <b>{done}</b>Sudah {label}
                </div>
                <div>
                  <b>{total - done}</b>Belum {label}
                </div>
                <div>
                  <strong>
                    Persentase {label} ·{" "}
                    {(total ? (100 * done) / total : 0).toLocaleString(
                      "id-ID",
                      { maximumFractionDigits: 1 },
                    )}
                    %
                  </strong>
                  <progress value={done} max={total || 1} />
                  <div className="baris-asli">
                    <span>
                      {done} dari {total} KPM{" "}
                      {cair
                        ? "· Tahap " + (selected.tahap || "belum aktif")
                        : ""}
                    </span>
                    <button
                      className="light"
                      onClick={() => {
                        change(month);
                        go(cair ? 4 : 3);
                      }}
                    >
                      Buka {label.toLowerCase()}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
      <p>Rekap kelompok dan koreksi · {period}</p>
      <details open={!owner}>
        <summary>Rekap kelompok · {data.grup.length}</summary>
        {data.grup.map((g) => (
          <section key={g.id}>
            <b>
              {g.nama} · {g.total} KPM
            </b>
            <p>
              Komitmen {g.komit} · Pencairan {g.cair} · Koreksi {g.koreksi}
            </p>
            <button className="light" onClick={() => go(3, g.id)}>
              Komitmen
            </button>{" "}
            <button className="light" onClick={() => go(4, g.id)}>
              Pencairan
            </button>
          </section>
        ))}
      </details>
      {owner && (
        <details>
          <summary>
            Pemeriksaan KPM duplikat · {data.duplikat?.length || 0}
          </summary>
          {data.duplikat?.length ? (
            data.duplikat.map((d, i) => <p key={i}>{d}</p>)
          ) : (
            <p>Tidak ada NIK 16 digit yang berulang.</p>
          )}
        </details>
      )}
      <h3>Jadwal dan riwayat P2K2</h3>
      {owner && <p>{meetings} kegiatan terlaksana seluruh periode</p>}
      <label>
        Periode P2K2
        <input
          type="month"
          value={schedule}
          onChange={(e) => e.target.value && plan(e.target.value)}
        />
      </label>
      {!events.current
        ? events.notice
        : [true, false].map((active) => {
            const items = events
              .current!.jadwal.filter(
                (r) => (r.status === "Terjadwal") === active,
              )
              .sort((a, b) =>
                active
                  ? a.tanggal.localeCompare(b.tanggal)
                  : b.tanggal.localeCompare(a.tanggal),
              );
            return (
              <div key={String(active)}>
                <h3>{active ? "Jadwal Aktif" : "Riwayat P2K2 Periode Ini"}</h3>
                {!items.length && <p>Belum ada kegiatan pada periode ini.</p>}
                {items.map((r, i) => (
                  <section key={i}>
                    <b>
                      {r.tanggal} · {r.status}
                    </b>
                    <p>
                      {r.nama} · {r.tempat}
                    </p>
                    {r.materi}
                    {owner && (
                      <button
                        className="light"
                        onClick={() => {
                          change(schedule);
                          go(2, r.grup);
                        }}
                      >
                        Buka kegiatan
                      </button>
                    )}
                  </section>
                ))}
              </div>
            );
          })}
    </div>
  );
}
