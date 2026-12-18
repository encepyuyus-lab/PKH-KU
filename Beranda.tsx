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
export default function Beranda({
  db,
  owner,
  go,
  refresh,
  period,
  change,
}: {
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
  if (!data) return <p>{msg || "Memuat ringkasan…"}</p>;
  const profile = data.profil || {};
  const total = data.grup.reduce((a, g) => a + g.total, 0);
  return (
    <div className="service">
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
      <label>
        Periode laporan
        <input
          type="month"
          value={period}
          onChange={(e) => {
            if (e.target.value) change(e.target.value);
          }}
        />
      </label>
      <div className="indicators">
        {(["komit", "cair"] as const).map((k, i) => {
          const n = data.grup.reduce((sum, g) => sum + g[k], 0);
          return (
            <section key={k}>
              <b>{i ? "Rekonsiliasi pencairan" : "Komitmen bulanan"}</b>
              <h2>
                {n} / {total} KPM
              </h2>
              <progress max={total || 1} value={n} />
              <p>
                {i
                  ? "Tahap " + (data.tahap || "belum aktif")
                  : "Periode aktif · " + (data.aktif || "Ditutup")}
              </p>
              <button className="light" onClick={() => go(i ? 4 : 3)}>
                {i ? "Buka pencairan" : "Buka komitmen"}
              </button>
            </section>
          );
        })}
      </div>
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
      {!data.jadwal.length && <p>Belum ada kegiatan pada periode ini.</p>}
      {data.jadwal.map((r, i) => (
        <section key={i}>
          <b>
            {r.tanggal} · {r.status}
          </b>
          <p>
            {r.nama} · {r.tempat}
          </p>
          {r.materi}
          {owner && (
            <button className="light" onClick={() => go(2, r.grup)}>
              Buka kegiatan
            </button>
          )}
        </section>
      ))}
    </div>
  );
}
