import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import "./style.css";

const env = import.meta.env;
const client =
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY
    ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false },
      })
    : null;
type Person = { id: string; nama: string; aktif: boolean; akun: string };
type Group = {
  id: string;
  nama: string;
  ketua: string | null;
  pendamping_id: string;
  kpm: { nama: string; desa: string; bantuan: string }[];
};
const uuid =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
function Dashboard({ uid, logout }: { uid: string; logout: () => void }) {
  const db = client!;
  const [groups, setGroups] = useState<Group[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [admin, setAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [query, setQuery] = useState("");
  const owner = people.find((p) => p.akun === uid && p.aktif);
  async function refresh(note = "") {
    setBusy(true);
    const [a, p, g] = await Promise.all([
      db.from("admin_pusat").select("akun").eq("akun", uid),
      db.from("pendamping").select("id,nama,aktif,akun").order("nama"),
      db
        .from("kelompok")
        .select("id,nama,ketua,pendamping_id,kpm(nama,desa,bantuan)")
        .order("nama"),
    ]);
    const failed = a.error || p.error || g.error;
    setAdmin(!failed && !!a.data?.length);
    setPeople(failed ? [] : (p.data ?? []));
    setGroups(failed ? [] : (g.data ?? []));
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
  return (
    <>
      <button onClick={logout}>Keluar</button>
      <h1>
        {admin
          ? "Admin Pusat"
          : owner
            ? "Kelompok dampingan"
            : groups.length
              ? "Ketua Kelompok"
              : "Akses akun"}
      </h1>
      <p role="status">{busy ? "Memuat…" : message}</p>
      <button className="light" disabled={busy} onClick={() => refresh()}>
        Muat ulang
      </button>
      {!busy && !admin && !owner && !groups.length && (
        <section>
          Jika belum mendapat akses, sampaikan ID akun ini secara pribadi kepada
          pengelola.
          <p>
            <code>{uid}</code>
          </p>
        </section>
      )}
      {admin && (
        <>
          <section>
            <b>{people.filter((p) => p.aktif).length} aktif</b> ·{" "}
            {people.filter((p) => !p.aktif).length} nonaktif
          </section>
          <details>
            <summary>Daftarkan pendamping</summary>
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
                  void save(db.from("pendamping").insert({ akun, nama }), form);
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
          <input
            type="search"
            aria-label="Cari pendamping"
            placeholder="Cari pendamping"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {people
            .filter((p) => match(p.nama))
            .map((p) => (
              <section key={p.id}>
                <b>{p.nama}</b> · {p.aktif ? "Aktif" : "Nonaktif"}
                <p>
                  <code>{p.akun}</code>
                </p>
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
      {!admin && (
        <>
          {owner && (
            <>
              <section>
                {owner.nama} · {groups.length} kelompok
              </section>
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
              placeholder="Cari nama KPM atau desa"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {groups.map((g) => {
            const rows = g.kpm.filter((k) => match(k.nama + " " + k.desa));
            if (query && !rows.length) return null;
            return (
              <details key={g.id} open={!!query || groups.length === 1}>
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
                              String(new FormData(form).get("ketua")) || null;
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
                              db
                                .from("kpm")
                                .insert({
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
                {rows.map((k, i) => (
                  <section key={i}>
                    <b>{k.nama}</b>
                    <br />
                    {[k.desa, k.bantuan].filter(Boolean).join(" · ")}
                  </section>
                ))}
              </details>
            );
          })}
          {query &&
            !groups.some((g) =>
              g.kpm.some((k) => match(k.nama + " " + k.desa)),
            ) && <p>Tidak ada KPM yang cocok.</p>}
        </>
      )}
    </>
  );
}
function App() {
  const [signup, setSignup] = useState(false);
  const [sending, setSending] = useState(false);
  const [uid, setUid] = useState("");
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
  if (uid)
    return (
      <Dashboard
        uid={uid}
        key={uid}
        logout={() => {
          setUid("");
          void client.auth.signOut({ scope: "local" });
        }}
      />
    );
  return (
    <>
      <h1>{signup ? "Daftar akun" : "Masuk ke PKH-KU"}</h1>
      {signup && (
        <p>
          Setelah verifikasi email, masuk dan sampaikan ID akun kepada pengelola
          untuk mendapat akses.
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
            const r = await client.auth.signInWithPassword({
              email: String(data.get("email")),
              password: String(data.get("password")),
            });
            setError(r.error ? "Gagal masuk. Periksa akun dan koneksi." : "");
          } catch {
            setError("Koneksi gagal. Coba lagi.");
          } finally {
            setSending(false);
          }
        }}
      >
        <label>
          Email
          <input type="email" name="email" required autoComplete="username" />
        </label>
        <label>
          Kata sandi
          <input
            type="password"
            name="password"
            required
            minLength={signup ? 10 : undefined}
            placeholder={signup ? "Minimal 10 karakter" : undefined}
            autoComplete={signup ? "new-password" : "current-password"}
          />
        </label>
        <button disabled={sending}>{signup ? "Daftar" : "Masuk"}</button>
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
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <main>
    <strong>PKH-KU</strong>
    <App />
  </main>,
);
