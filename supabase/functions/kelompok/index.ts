const base = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
const reply = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { headers, status });
async function digest(s: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(s),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({}, 405);
  const auth = req.headers.get("authorization") || "";
  const userHeaders = {
    apikey: Deno.env.get("SUPABASE_ANON_KEY")!,
    Authorization: auth,
    "Content-Type": "application/json",
  };
  const service = {
    apikey: key,
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
  };
  const deny = () => reply({ error: "Permintaan ditolak" }, 403);
  try {
    const who = await fetch(base + "/auth/v1/user", { headers: userHeaders });
    if (!who.ok) return deny();
    const user = await who.json();
    const role = await fetch(base + "/rest/v1/rpc/dasbor_saya", {
      method: "POST",
      headers: userHeaders,
      body: "{}",
    });
    if (!user.id || !role.ok) return deny();
    const profil = await role.json();
    const {
      jenis,
      nama,
      wilayah,
      username,
      password,
      groupName,
      chairName,
      kampung,
      desa,
    } = await req.json();
    const daftar = jenis === "pendamping";
    if (daftar ? profil?.admin !== true : !profil?.profil) return deny();
    if (
      !(
        daftar
          ? [username, nama, wilayah]
          : [username, groupName, chairName, kampung, desa]
      ).every((x) => typeof x === "string" && x.trim() && x.length <= 120) ||
      !/^[-.\w]{3,64}$/.test(username) ||
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 128
    )
      return reply({ error: "Periksa isian" }, 400);
    const alias = crypto.randomUUID() + "@login.pkhku.invalid",
      garam = crypto.randomUUID(),
      rahasia = crypto.randomUUID();
    const hashed = await digest(
      rahasia + (await digest(garam + "|" + password)),
    );
    const account = await fetch(base + "/auth/v1/admin/users", {
      method: "POST",
      headers: service,
      body: JSON.stringify({
        email: alias,
        password: hashed,
        email_confirm: true,
      }),
    });
    if (!account.ok) return deny();
    const { id } = await account.json();
    if (!id) return deny();
    const result = await fetch(
      base +
        "/rest/v1/rpc/" +
        (daftar ? "buat_pendamping_produksi" : "buat_kelompok_produksi"),
      {
        method: "POST",
        headers: service,
        body: JSON.stringify({
          pemilik: user.id,
          ketua_baru: id,
          data: {
            nama,
            wilayah,
            username,
            groupName,
            chairName,
            kampung,
            desa,
            alias,
            garam,
            rahasia,
          },
        }),
      },
    );
    if (!result.ok) {
      if (result.status === 409 || result.status === 400)
        await fetch(base + "/auth/v1/admin/users/" + id, {
          method: "DELETE",
          headers: service,
        });
      return reply({ error: "Periksa nama kelompok dan username." }, 409);
    }
    return reply({
      groupId: await result.json(),
      message: "Akun berhasil dibuat.",
    });
  } catch {
    return reply(
      { error: "Periksa koneksi dan daftar kelompok sebelum mencoba kembali." },
      500,
    );
  }
});
