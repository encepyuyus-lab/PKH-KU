import P2K2 from "./P2K2";
import "@fontsource-variable/plus-jakarta-sans/index.css";
import {
  Users,
  CalendarDays,
  ClipboardCheck,
  Wallet,
  UserCheck,
  UserMinus,
  RefreshCw,
  LogOut,
  Plus,
  Search,
  House,
  Eye,
  EyeOff,
  ArrowRight,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import "./style.css";

const env = import.meta.env;
const client =
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY
    ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          storage: window.sessionStorage,
          autoRefreshToken: true,
        },
      })
    : null;
type Person = { id: string; nama: string; aktif: boolean; akun: string };
type Group = {
  id: string;
  nama: string;
  ketua: string | null;
  pendamping_id: string;
  kpm: { id: string; nama: string; desa: string; bantuan: string }[];
};
const uuid =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const menu = [
  ["Kelompok", House],
  ["Data KPM", Users],
  ["P2K2 & Absensi", CalendarDays],
  ["Komitmen", ClipboardCheck],
  ["Rekonsiliasi", Wallet],
] as const;
type Entry = {
  nama: string;
  periode: string;
  uraian: string;
  hasil: string;
  status: string;
};
function Archive({ group, tab }: { group: string; tab: number }) {
  const [rows, set] = useState<Entry[] | null>(null);
  const [search, find] = useState("");
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    void client!
      .rpc("arsip_grup", {
        grup: group,
        jenis: tab === 3 ? "KOMITMEN" : "REKONSILIASI_PENCAIRAN",
      })
      .then(({ data, error }) => {
        if (active) {
          fail(!!error);
          set(data ?? []);
        }
      });
    return () => {
      active = false;
    };
  }, [group, tab]);
  if (failed) return <p>Arsip gagal dimuat. Tekan Muat ulang.</p>;
  if (!rows) return <p>Memuat arsip…</p>;
  const list = rows.filter((r) =>
    Object.values(r)
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <>
      <p>Arsip lama · Hanya baca · {list.length} laporan</p>
      <input
        type="search"
        placeholder="Cari nama, periode, atau hasil"
        aria-label="Cari arsip"
        value={search}
        onChange={(e) => find(e.target.value)}
      />
      {list.map((r, i) => (
        <section className="entry" key={i}>
          <div>
            <b>{r.nama}</b>
            <br />
            {r.periode}
          </div>
          <div>
            {r.uraian}
            <br />
            {r.hasil}
          </div>
          <strong>{r.status}</strong>
        </section>
      ))}
    </>
  );
}
function Dashboard({ uid, logout }: { uid: string; logout: () => void }) {
  const db = client!;
  const [groups, setGroups] = useState<Group[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [admin, setAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState<{ id: string; nama: string } | null>(null);
  const [meetings, setMeetings] = useState(0);
  const key = "menu:" + uid;
  const [tab, setTab] = useState(
    () => Number(sessionStorage.getItem(key)) || 0,
  );
  const [selected, choose] = useState(
    () => sessionStorage.getItem(key + ":group") || "",
  );
  const current = groups.find((g) => g.id === selected) ?? groups[0];
  const [revision, bump] = useState(0);
  async function refresh(note = "") {
    setBusy(true);
    const role = await db.rpc("dasbor_saya");
    const info = role.data;
    const isAdmin = info?.admin === true;
    const profile = info?.profil;
    const p = isAdmin
      ? await db.from("pendamping").select("id,nama,aktif,akun").order("nama")
      : { data: [], error: null };
    const scope = db
      .from("kelompok")
      .select("id,nama,ketua,pendamping_id,kpm(id,nama,desa,bantuan)")
      .order("nama");
    const g =
      isAdmin || (!profile && !info?.ketua)
        ? { data: [], error: null }
        : await (profile
            ? scope.eq("pendamping_id", profile.id)
            : scope.eq("id", info.ketua).eq("ketua", uid));
    const failed = role.error || !info || p.error || g.error;
    setAdmin(!failed && isAdmin);
    setOwner(failed ? null : (profile ?? null));
    setMeetings(info?.kegiatan ?? 0);
    setPeople(failed ? [] : (p.data ?? []));
    setGroups(failed ? [] : (g.data ?? []));
    bump((n) => n + 1);
    setMessage(failed ? "Gagal memuat data. Coba muat ulang." : note);
    setBusy(false);
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function save(
    op: PromiseLike<{ error: { code: string } | null }>,
    form?: HTMLFormElement,
  ) {
    setBusy(true);
    const { error } = await op;
    if (!error) form?.reset();
    await refresh(
      !error
        ? "Perubahan tersimpan."
        : error.code === "23505"
          ? "Akun atau nama kelompok sudah digunakan."
          : error.code === "23503"
            ? "ID akun belum terdaftar."
            : "Gagal menyimpan. Periksa data dan hak akses.",
    );
  }
  const match = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase());
  const [filter, setFilter] = useState("Semua");
  const visible = people.filter(
    (p) =>
      match(p.nama) && (filter === "Semua" || p.aktif === (filter === "Aktif")),
  );
  const title = admin
    ? "Admin Pusat"
    : owner
      ? "Dasbor Pendamping"
      : groups.length
        ? "Ketua Kelompok"
        : "Akses akun";
  const active = people.filter((p) => p.aktif).length;
  return (
    <>
      <header>
        <nav>
          <Brand />
          <button className="light" onClick={logout}>
            <LogOut />
            Keluar
          </button>
        </nav>
      </header>
      <article>
        <div className="hero">
          <small>PROGRAM KELUARGA HARAPAN</small>
          <h1>{title}</h1>
          <span>
            {admin
              ? "Kelola akun dan akses pendamping."
              : owner
                ? owner.nama
                : groups.length
                  ? groups[0].nama
                  : "Informasi akun Anda"}
          </span>
        </div>
        {owner && !admin && (
          <>
            <div className="stats">
              <div>
                <House />
                <span>
                  Kelompok<b>{groups.length}</b>
                </span>
              </div>
              <div>
                <Users />
                <span>
                  Total KPM<b>{groups.reduce((n, g) => n + g.kpm.length, 0)}</b>
                </span>
              </div>
              <div>
                <CalendarDays />
                <span>
                  P2K2 terlaksana<b>{meetings}</b>
                </span>
              </div>
            </div>
            <div className="modules" role="group" aria-label="Menu pendamping">
              {menu.map(([label, Icon], i) => (
                <button
                  key={label}
                  aria-pressed={tab === i}
                  onClick={() => {
                    setTab(i);
                    setQuery("");
                    setMessage("");
                    sessionStorage.setItem(key, String(i));
                  }}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {admin && (
          <div className="stats">
            <div>
              <Users />
              <span>
                Total pendamping<b>{people.length}</b>
              </span>
            </div>
            <div>
              <UserCheck />
              <span>
                Aktif<b>{active}</b>
              </span>
            </div>
            <div>
              <UserMinus />
              <span>
                Nonaktif<b>{people.length - active}</b>
              </span>
            </div>
          </div>
        )}
        <div className="panel">
          <div className="heading">
            <h2>
              {admin
                ? "Daftar pendamping"
                : owner
                  ? tab === 0
                    ? "Daftar kelompok"
                    : menu[tab][0]
                  : groups.length
                    ? "Anggota kelompok"
                    : "Status akses"}
            </h2>
            <button className="light" disabled={busy} onClick={() => refresh()}>
              <RefreshCw />
              Muat ulang
            </button>
          </div>
          <p role="status">{busy ? "Memuat…" : message}</p>
          {!busy && !admin && !owner && !groups.length && (
            <section>
              Jika belum mendapat akses, sampaikan ID akun ini secara pribadi
              kepada pengelola.
              <p>
                <code>{uid}</code>
              </p>
            </section>
          )}
          {admin && (
            <>
              <details className="add">
                <summary>
                  <Plus />
                  Daftarkan pendamping
                </summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget,
                      data = new FormData(form);
                    const akun = String(data.get("akun")),
                      nama = String(data.get("nama")).trim();
                    if (
                      nama &&
                      confirm(
                        "Berikan akses pendamping kepada " +
                          nama +
                          " dengan ID " +
                          akun +
                          "?",
                      )
                    )
                      void save(
                        db.from("pendamping").insert({ akun, nama }),
                        form,
                      );
                  }}
                >
                  <label>
                    Nama lengkap
                    <input name="nama" required maxLength={120} />
                  </label>
                  <label>
                    ID akun Supabase Auth
                    <input name="akun" required pattern={uuid} />
                  </label>
                  <button disabled={busy}>Daftarkan</button>
                </form>
              </details>
              <div className="tools">
                <label className="search">
                  <Search />
                  <input
                    type="search"
                    aria-label="Cari pendamping"
                    placeholder="Cari nama pendamping"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Status pendamping"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  {["Semua", "Aktif", "Nonaktif"].map((x) => (
                    <option key={x} value={x}>
                      {x === "Semua" ? "Semua status" : x}
                    </option>
                  ))}
                </select>
              </div>
              {!busy && !visible.length && (
                <div className="empty">
                  <Users />
                  <h3>
                    {people.length
                      ? "Pendamping tidak ditemukan"
                      : "Belum ada pendamping"}
                  </h3>
                  {people.length ? (
                    <button
                      className="light"
                      onClick={() => {
                        setFilter("Semua");
                        setQuery("");
                      }}
                    >
                      Hapus filter
                    </button>
                  ) : (
                    <span>
                      Daftarkan pendamping pertama dengan ID akun yang sudah
                      diverifikasi.
                    </span>
                  )}
                </div>
              )}
              {visible.map((p) => (
                <section className="person" key={p.id}>
                  <div>
                    <b>{p.nama}</b>{" "}
                    <small className={p.aktif ? "on" : "off"}>
                      {p.aktif ? "Aktif" : "Nonaktif"}
                    </small>
                    <p>
                      <code>{p.akun}</code>
                    </p>
                  </div>
                  <button
                    disabled={busy}
                    className="light"
                    onClick={() => {
                      if (
                        confirm(
                          (p.aktif
                            ? "Nonaktifkan akses beserta ketua kelompok"
                            : "Aktifkan kembali akses") +
                            " untuk " +
                            p.nama +
                            "?",
                        )
                      )
                        void save(
                          db
                            .from("pendamping")
                            .update({ aktif: !p.aktif })
                            .eq("id", p.id)
                            .select("id")
                            .single(),
                        );
                    }}
                  >
                    {p.aktif ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </section>
              ))}
            </>
          )}
          {owner &&
            !admin &&
            tab >= 2 &&
            (current ? (
              <>
                <label>
                  Pilih kelompok
                  <select
                    className="pick"
                    value={current.id}
                    onChange={(e) => {
                      choose(e.target.value);
                      sessionStorage.setItem(key + ":group", e.target.value);
                    }}
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.nama}
                      </option>
                    ))}
                  </select>
                </label>
                {tab === 2 ? (
                  <P2K2
                    key={current.id}
                    expanded
                    db={db}
                    owner={owner.nama}
                    group={current}
                    changed={() => void refresh()}
                  />
                ) : (
                  <Archive
                    key={tab + current.id + revision}
                    group={current.id}
                    tab={tab}
                  />
                )}
              </>
            ) : (
              <p>Tambahkan kelompok terlebih dahulu.</p>
            ))}
          {!admin && (!owner || tab < 2) && (
            <>
              {owner && tab === 0 && (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget,
                        nama = String(new FormData(form).get("nama")).trim();
                      if (nama)
                        void save(
                          db
                            .from("kelompok")
                            .insert({ pendamping_id: owner.id, nama }),
                          form,
                        );
                    }}
                  >
                    <input
                      name="nama"
                      aria-label="Nama kelompok"
                      placeholder="Nama kelompok"
                      required
                      maxLength={120}
                    />
                    <button disabled={busy}>Tambah kelompok</button>
                  </form>
                </>
              )}
              {groups.length > 0 && (
                <input
                  type="search"
                  aria-label="Cari KPM"
                  placeholder="Cari kelompok, KPM atau desa"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              )}
              {groups.map((g) => {
                const rows = g.kpm.filter((k) =>
                  match(g.nama + " " + k.nama + " " + k.desa),
                );
                if (query && !rows.length && !match(g.nama)) return null;
                return (
                  <details
                    key={g.id}
                    open={
                      !!query || groups.length === 1 || (!!owner && tab === 1)
                    }
                  >
                    <summary>
                      {g.nama} · {rows.length} KPM
                    </summary>
                    {owner?.id === g.pendamping_id && (
                      <>
                        <details>
                          <summary>
                            Ketua kelompok ·{" "}
                            {g.ketua ? "Terhubung" : "Belum diatur"}
                          </summary>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const form = e.currentTarget,
                                ketua =
                                  String(new FormData(form).get("ketua")) ||
                                  null;
                              if (
                                confirm(
                                  ketua
                                    ? "Berikan akses baca " +
                                        g.nama +
                                        " kepada " +
                                        ketua +
                                        "?"
                                    : "Lepas akses ketua " + g.nama + "?",
                                )
                              )
                                void save(
                                  db
                                    .from("kelompok")
                                    .update({ ketua })
                                    .eq("id", g.id)
                                    .select("id")
                                    .single(),
                                );
                            }}
                          >
                            <label>
                              ID akun ketua
                              <input
                                key={g.ketua}
                                name="ketua"
                                pattern={uuid}
                                defaultValue={g.ketua ?? ""}
                              />
                            </label>
                            <small>Kosongkan untuk melepas akses ketua.</small>
                            <button disabled={busy}>Simpan akses</button>
                          </form>
                        </details>
                        <button
                          className="light"
                          onClick={() => {
                            choose(g.id);
                            setTab(2);
                            sessionStorage.setItem(key, "2");
                            sessionStorage.setItem(key + ":group", g.id);
                            window.scrollTo(0, 0);
                          }}
                        >
                          Buka P2K2
                        </button>
                        <details>
                          <summary>Tambah KPM</summary>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const form = e.currentTarget,
                                data = new FormData(form);
                              const field = (name: string) =>
                                String(data.get(name) ?? "").trim();
                              if (field("nama"))
                                void save(
                                  db.from("kpm").insert({
                                    kelompok_id: g.id,
                                    nama: field("nama"),
                                    desa: field("desa"),
                                    bantuan: field("bantuan"),
                                  }),
                                  form,
                                );
                            }}
                          >
                            <label>
                              Nama KPM
                              <input required maxLength={150} name="nama" />
                            </label>
                            <label>
                              Desa
                              <input name="desa" />
                            </label>
                            <label>
                              Jenis bantuan
                              <input name="bantuan" />
                            </label>
                            <button disabled={busy}>Simpan KPM</button>
                          </form>
                        </details>
                      </>
                    )}
                    {rows.map((k) => (
                      <section key={k.id}>
                        <b>{k.nama}</b>
                        <br />
                        {[k.desa, k.bantuan].filter(Boolean).join(" · ")}
                        {owner?.id === g.pendamping_id && (
                          <details>
                            <summary>Edit KPM</summary>
                            <form
                              key={JSON.stringify(k)}
                              onSubmit={(e) => {
                                e.preventDefault();
                                const form = e.currentTarget;
                                const values = new FormData(form);
                                const field = (name: string) =>
                                  String(values.get(name) ?? "").trim();
                                if (field("nama"))
                                  void save(
                                    db
                                      .from("kpm")
                                      .update({
                                        nama: field("nama"),
                                        desa: field("desa"),
                                        bantuan: field("bantuan"),
                                      })
                                      .eq("id", k.id)
                                      .select("id")
                                      .single(),
                                  );
                              }}
                            >
                              <label>
                                Nama KPM
                                <input
                                  name="nama"
                                  defaultValue={k.nama}
                                  required
                                  maxLength={150}
                                />
                              </label>
                              <label>
                                Desa
                                <input name="desa" defaultValue={k.desa} />
                              </label>
                              <label>
                                Jenis bantuan
                                <input
                                  name="bantuan"
                                  defaultValue={k.bantuan}
                                />
                              </label>
                              <button disabled={busy}>Simpan perubahan</button>
                            </form>
                          </details>
                        )}
                      </section>
                    ))}
                  </details>
                );
              })}
              {query &&
                !groups.some(
                  (g) =>
                    match(g.nama) ||
                    g.kpm.some((k) => match(k.nama + " " + k.desa)),
                ) && <p>Tidak ada KPM yang cocok.</p>}
            </>
          )}
        </div>
      </article>
    </>
  );
}
function Brand() {
  return (
    <div className="brand">
      <img src="/pkh-ku.svg" alt="" width="54" height="48" />
      <span>
        PKH<em>-KU</em>
      </span>
    </div>
  );
}
function App() {
  const [show, setShow] = useState(false);
  const [signup, setSignup] = useState(false);
  const [sending, setSending] = useState(false);
  const [uid, setUid] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const sub = client?.auth.onAuthStateChange((_, s) =>
      setUid(s?.user.id ?? ""),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  if (!client)
    return (
      <p>Proyek Supabase belum terhubung. Lihat README untuk konfigurasi.</p>
    );
  if (uid === null) return <p role="status">Memulihkan sesi…</p>;
  if (uid)
    return (
      <Dashboard
        uid={uid}
        key={uid}
        logout={async () => {
          setSignup(false);
          setError("");
          try {
            const { error } = await client.auth.signOut({ scope: "local" });
            if (error) throw error;
          } catch {
            window.alert(
              "Belum berhasil keluar. Periksa koneksi dan coba lagi.",
            );
          }
        }}
      />
    );
  return (
    <>
      <div className="auth">
        <aside>
          <Brand />
          <h2>
            Program Keluarga
            <br />
            Harapan
          </h2>
        </aside>
        <div className="login">
          <h1>{signup ? "Daftar akun" : "Masuk ke PKH-KU"}</h1>
          {!signup && <p>Gunakan username lama atau email akun Anda.</p>}
          {signup && (
            <p>
              Setelah verifikasi email, masuk dan sampaikan ID akun kepada
              pengelola untuk mendapat akses.
            </p>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              setSending(true);
              setError("Memeriksa akun…");
              try {
                if (signup) {
                  const result = await client.auth.signUp({
                    email: String(data.get("email")).trim(),
                    password: String(data.get("password")),
                  });
                  setError(
                    result.error
                      ? "Pendaftaran gagal. Periksa email dan ketentuan kata sandi atau coba lagi nanti."
                      : "Periksa email untuk konfirmasi, lalu masuk dengan akun Anda.",
                  );
                  if (!result.error) setSignup(false);
                  return;
                }
                const username = String(data.get("email")).trim();
                const password = String(data.get("password"));
                const r = username.includes("@")
                  ? await client.auth.signInWithPassword({
                      email: username,
                      password,
                    })
                  : await (async () => {
                      const result = await client.functions.invoke(
                        "masuk-lama",
                        { body: { username, password } },
                      );
                      if (result.error || !result.data?.access_token)
                        return { error: true };
                      return client.auth.setSession(result.data);
                    })();
                setError(
                  r.error ? "Gagal masuk. Periksa akun dan koneksi." : "",
                );
              } catch {
                setError("Koneksi gagal. Coba lagi.");
              } finally {
                setSending(false);
              }
            }}
          >
            <label>
              {signup ? "Email" : "Username atau email"}
              <input
                placeholder={
                  signup ? "nama@email.com" : "Username lama atau email"
                }
                autoCapitalize="none"
                type={signup ? "email" : "text"}
                name="email"
                required
                autoComplete="username"
              />
            </label>
            <label>
              Kata sandi
              <span className="pass">
                <input
                  type={show ? "text" : "password"}
                  name="password"
                  required
                  minLength={signup ? 10 : undefined}
                  placeholder={
                    signup ? "Minimal 10 karakter" : "Masukkan kata sandi"
                  }
                  autoComplete={signup ? "new-password" : "current-password"}
                />
                <button
                  type="button"
                  aria-label={
                    show ? "Sembunyikan kata sandi" : "Lihat kata sandi"
                  }
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </label>
            <button disabled={sending}>
              {signup ? "Daftar" : "Masuk"}
              <ArrowRight />
            </button>
          </form>
          <button
            className="light"
            disabled={sending}
            onClick={() => {
              setSignup(!signup);
              setError("");
            }}
          >
            {signup ? "Kembali untuk masuk" : "Daftar akun baru"}
          </button>
          <p role="status">{error}</p>
        </div>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <main>
    <App />
  </main>,
);
