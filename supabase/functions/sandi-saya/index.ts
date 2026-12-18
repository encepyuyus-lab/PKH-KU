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
async function lookup(username: string) {
  const r = await fetch(base + "/rest/v1/rpc/identitas_lama", {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ nama_login: username }),
  });
  if (!r.ok) throw Error();
  return (await r.json())[0];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return reply({});
  const fail = () => reply({ error: "Perubahan ditolak" }, 400);
  try {
    const bearer = req.headers.get("authorization") || "";
    if (
      !bearer.startsWith("Bearer ") ||
      req.method !== "POST" ||
      Number(req.headers.get("content-length")) > 8192
    )
      return fail();
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userHeaders = {
      apikey: anon,
      Authorization: bearer,
      "Content-Type": "application/json",
    };
    const current = await fetch(base + "/auth/v1/user", {
      headers: userHeaders,
    });
    if (!current.ok) return fail();
    const user = await current.json();
    const { username, password, next } = await req.json();
    if (
      typeof password !== "string" ||
      !password ||
      password.length > 1024 ||
      typeof next !== "string" ||
      next.length < 10 ||
      next.length > 128 ||
      next === password ||
      !user.email
    )
      return fail();
    let before = password,
      after = next;
    if (user.email.endsWith("@login.pkhku.invalid")) {
      if (typeof username !== "string" || !username || username.length > 128)
        return fail();
      const entry = await lookup(username);
      if (!entry || entry.alias_email !== user.email) return fail();
      const derive = async (s: string) =>
        digest(entry.rahasia + (await digest(entry.garam + "|" + s)));
      before = await derive(password);
      after = await derive(next);
    }
    const verify = await fetch(base + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: anon, "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: before }),
    });
    if (!verify.ok) return fail();
    const session = await verify.json();
    if (session.user?.id !== user.id) return fail();
    try {
      const result = await fetch(base + "/auth/v1/user", {
        method: "PUT",
        headers: userHeaders,
        body: JSON.stringify({ current_password: before, password: after }),
      });
      return result.ok ? reply({ ok: true }) : fail();
    } finally {
      await fetch(base + "/auth/v1/logout?scope=local", {
        method: "POST",
        headers: {
          apikey: anon,
          Authorization: "Bearer " + session.access_token,
        },
      }).catch(() => {});
    }
  } catch {
    return fail();
  }
});
