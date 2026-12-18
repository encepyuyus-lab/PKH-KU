import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
export default function Sandi({ db }: { db: SupabaseClient }) {
  const [note, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <details>
      <summary>Pengaturan akun · Ganti kata sandi</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget,
            d = new FormData(f);
          if (d.get("next") !== d.get("confirm"))
            return set("Kata sandi baru tidak sama.");
          if (d.get("next") === d.get("password"))
            return set("Pilih kata sandi yang berbeda.");
          wait(true);
          set("Memeriksa akun…");
          try {
            const { data, error } = await db.functions.invoke("sandi-saya", {
              body: {
                username: String(d.get("username")).trim(),
                password: d.get("password"),
                next: d.get("next"),
              },
            });
            if (error || !data?.ok) throw Error();
            set(
              "Kata sandi PKH-KU berhasil diganti. Gunakan kata sandi baru saat masuk berikutnya.",
            );
          } catch {
            set(
              "Belum berhasil. Periksa username dan kata sandi lama, lalu coba lagi.",
            );
          } finally {
            wait(false);
            f.reset();
          }
        }}
      >
        <label>
          Username atau email
          <input
            name="username"
            required
            autoComplete="username"
            autoCapitalize="none"
          />
        </label>
        <label>
          Kata sandi saat ini
          <input
            type="password"
            required
            name="password"
            autoComplete="current-password"
          />
        </label>
        <label>
          Kata sandi baru · minimal 10 karakter
          <input
            type="password"
            name="next"
            minLength={10}
            maxLength={128}
            required
            autoComplete="new-password"
          />
        </label>
        <label>
          Ulangi kata sandi baru
          <input
            type="password"
            name="confirm"
            minLength={10}
            maxLength={128}
            required
            autoComplete="new-password"
          />
        </label>
        <button disabled={busy}>Simpan kata sandi</button>
      </form>
      <p role="status">{note}</p>
    </details>
  );
}
