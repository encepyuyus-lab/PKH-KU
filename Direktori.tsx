import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import Layanan, { type Group } from "./Layanan";
type Detail = {
  nik: string;
  komponen: string;
  kohor: string;
  kampung: string;
  rt: string;
  rw: string;
  komit: boolean;
  rekon: boolean;
  koreksi: boolean;
};
export default function Direktori({
  db,
  groups,
  owner,
  period,
  refresh,
  start,
}: {
  db: SupabaseClient;
  groups: Group[];
  owner: boolean;
  period: string;
  refresh: () => void;
  start: string;
}) {
  const [q, search] = useState("");
  const [group, choose] = useState(start);
  const [aid, pick] = useState("");
  const [k, setK] = useState(period),
    [r, setR] = useState(period);
  const [ks, filterK] = useState(""),
    [rs, filterR] = useState("");
  const [meta, set] = useState<Record<string, Detail>>({});
  const [msg, note] = useState("Memuat daftar…");
  const [page, to] = useState(0);
  const [id, select] = useState("");
  const [section, open] = useState(1);
  const [version, bump] = useState(0);
  useEffect(() => {
    let current = true;
    note("Memuat daftar…");
    void db.rpc("direktori", { komit: k, rekon: r }).then(({ data, error }) => {
      if (current) {
        set(data || {});
        note(error ? "Daftar gagal dimuat. Tekan Muat ulang." : "");
      }
    });
    return () => {
      current = false;
    };
  }, [k, r, db, version]);
  const all = groups.flatMap((g) =>
    g.kpm.map((m) => ({ m, g, d: meta[m.id] })),
  );
  const duplicates = new Map<string, typeof all>();
  if (owner)
    for (const row of all) {
      const nik = row.d?.nik?.trim();
      if (nik && /^\d{16}$/.test(nik)) {
        const list = duplicates.get(nik) || [];
        list.push(row);
        duplicates.set(nik, list);
      }
    }
  const repeated = [...duplicates.entries()].filter(
    ([, list]) => list.length > 1,
  );
  const selected = all.find((x) => x.m.id === id);
  const rows = all
    .filter(
      ({ g, m, d }) =>
        (!group || g.id === group) &&
        (!aid || aid === m.bantuan) &&
        (!ks || !!d?.komit === (ks === "Sudah")) &&
        (!rs || !!d?.rekon === (rs === "Sudah")) &&
        [m.nama, g.nama, m.desa, d?.nik, d?.kampung]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase().trim()),
    )
    .sort((a, b) => a.m.nama.localeCompare(b.m.nama, "id"));
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const pos = Math.min(page, pages - 1);
  const status = (
    label: string,
    m: string,
    change: (v: string) => void,
    val: string,
    filter: (v: string) => void,
  ) => (
    <div>
      <label>
        Periode {label}
        <input
          type="month"
          value={m}
          onChange={(e) => e.target.value && change(e.target.value)}
        />
      </label>
      <label>
        Status {label}
        <select value={val} onChange={(e) => filter(e.target.value)}>
          <option value="">Semua status</option>
          <option>Sudah</option>
          <option>Belum</option>
        </select>
      </label>
    </div>
  );
  if (selected)
    return (
      <div className="service">
        <button
          className="light"
          onClick={() => {
            select("");
            bump((n) => n + 1);
          }}
        >
          ← Kembali ke daftar
        </button>
        <h3>
          {selected.m.nama} · {selected.g.nama}
        </h3>
        <div className="switches">
          {["Data KPM", "Komitmen", "Pencairan"].map((name, i) => (
            <button
              key={i}
              className={section === [1, 3, 4][i] ? "" : "light"}
              onClick={() => open([1, 3, 4][i])}
            >
              {name}
            </button>
          ))}
        </div>
        <Layanan
          key={section + id}
          db={db}
          groups={groups}
          g={selected.g}
          owner={owner}
          tab={section}
          initialKid={id}
          create={false}
          initialMonth={section === 4 ? r : k}
          refresh={refresh}
        />
      </div>
    );
  return (
    <div className="service">
      {owner && !msg && (
        <details>
          <summary>Periksa NIK duplikat · {repeated.length}</summary>
          <p>
            {duplicates.size} NIK berbeda dengan 16 digit diperiksa di seluruh
            kelompok dampingan.
          </p>
          {!repeated.length && <p>Tidak ditemukan NIK duplikat.</p>}
          {repeated.map(([nik, list]) => (
            <section key={nik}>
              <b>
                NIK berakhiran {nik.slice(-4)} · {list.length} data
              </b>
              {list.map(({ m, g }) => (
                <p key={m.id}>
                  <button
                    className="light"
                    onClick={() => {
                      open(1);
                      select(m.id);
                    }}
                  >
                    {m.nama} · {g.nama}
                  </button>
                </p>
              ))}
            </section>
          ))}
        </details>
      )}
      <div onChange={() => to(0)}>
        <label>
          Cari KPM
          <input
            type="search"
            placeholder="Nama, NIK, desa atau kelompok"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="pair">
          {owner && (
            <label>
              Kelompok
              <select value={group} onChange={(e) => choose(e.target.value)}>
                <option value="">Semua kelompok</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nama}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Jenis bantuan
            <select value={aid} onChange={(e) => pick(e.target.value)}>
              <option value="">Semua bantuan</option>
              <option>PKH</option>
              <option>BPNT</option>
              <option>PKH + BPNT</option>
            </select>
          </label>
        </div>
        <div className="pair">
          {status("komitmen", k, setK, ks, filterK)}
          {status("pencairan", r, setR, rs, filterR)}
        </div>
      </div>
      <div className="switches">
        <button
          className="light"
          onClick={() => {
            choose("");
            search("");
            pick("");
            filterK("");
            filterR("");
            setK(period);
            setR(period);
            to(0);
          }}
        >
          Hapus filter
        </button>
        {owner && (
          <button
            onClick={() => {
              choose(group || groups[0].id);
              select("baru");
            }}
          >
            Tambah KPM
          </button>
        )}
      </div>
      {id === "baru" && (
        <details open>
          <summary>
            Input KPM · {groups.find((g) => g.id === group)?.nama}
          </summary>
          <Layanan
            key={group}
            db={db}
            g={groups.find((g) => g.id === group) || groups[0]}
            groups={groups}
            owner={owner}
            tab={1}
            create
            initialMonth={period}
            refresh={refresh}
          />
          <button className="light" onClick={() => select("")}>
            Batal
          </button>
        </details>
      )}
      {msg ? (
        <p role="status">{msg}</p>
      ) : (
        <>
          <p>
            <b>{rows.length} KPM</b> · {rows.filter((x) => x.d?.komit).length}{" "}
            sudah melapor komitmen · {rows.filter((x) => x.d?.rekon).length}{" "}
            tercatat pencairan
          </p>
          {rows.slice(pos * 20, pos * 20 + 20).map(({ m, g, d }) => (
            <section key={m.id}>
              <b>{m.nama}</b> · {g.nama}
              <p>
                {[m.bantuan, d?.komponen, d?.kohor].filter(Boolean).join(" · ")}
              </p>
              <p>
                {[
                  d?.kampung,
                  d?.rt && "RT " + d.rt,
                  d?.rw && "RW " + d.rw,
                  m.desa,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="switches">
                {[
                  ["Data KPM", 1],
                  ["Komitmen · " + (d?.komit ? "Sudah" : "Belum"), 3],
                  ["Pencairan · " + (d?.rekon ? "Sudah" : "Belum"), 4],
                ].map(([label, n]) => (
                  <button
                    className="light"
                    key={n}
                    onClick={() => {
                      select(m.id);
                      open(Number(n));
                      window.scrollTo(0, 0);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {d?.koreksi && <strong>Perlu koreksi</strong>}
            </section>
          ))}
          {pages > 1 && (
            <div className="switches">
              <button
                disabled={!pos}
                onClick={() => {
                  to(pos - 1);
                  window.scrollTo(0, 0);
                }}
              >
                Sebelumnya
              </button>
              {pos + 1} / {pages}
              <button
                disabled={pos + 1 >= pages}
                onClick={() => {
                  to(pos + 1);
                  window.scrollTo(0, 0);
                }}
              >
                Berikutnya
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
