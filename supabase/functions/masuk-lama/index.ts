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
  const fail = () => reply({ error: "Login gagal" }, 401);
  try {
    if (
      req.method !== "POST" ||
      Number(req.headers.get("content-length")) > 8192
    )
      return fail();
    const input = await req.json();
    // LOGIN
    const { username, password } = input;
    if (
      typeof username !== "string" ||
      !username ||
      username.length > 128 ||
      typeof password !== "string" ||
      !password ||
      password.length > 1024
    )
      return fail();
    const entry = await lookup(username);
    if (!entry) return fail();
    const hash = await digest(entry.garam + "|" + password);
    const r = await fetch(base + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: {
        apikey: Deno.env.get("SUPABASE_ANON_KEY")!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: entry.alias_email,
        password: await digest(entry.rahasia + hash),
      }),
    });
    if (!r.ok) return fail();
    const { access_token, refresh_token } = await r.json();
    return reply({ access_token, refresh_token });
  } catch {
    return fail();
  }
});
