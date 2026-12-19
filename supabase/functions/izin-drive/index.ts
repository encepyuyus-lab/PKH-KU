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
    if (!user.id) return deny();
    const kode = crypto.randomUUID()+crypto.randomUUID();
    const res = await fetch(base+"/rest/v1/rpc/drive_ui", {
      method:"POST", headers:userHeaders, body:JSON.stringify({aksi:"pasang",kode})
    });
    if (!res.ok) return deny();
    const data = await res.json();
    if (!data.lama && (!data.sandi || !data.profil)) return deny();
    // Stable, non-routable identity. No pendamping, admin or group membership.
    const email = "drive-"+await digest(key+"|drive|"+user.id)+"@pkh.invalid";
    const post = (path:string,body:unknown)=>fetch(base+"/auth/v1/admin/"+path,{
      method:"POST", headers:service, body:JSON.stringify(body)
    });
    const create = await post("users",{email,email_confirm:true,app_metadata:{drive:true,pemilik:user.id},password:crypto.randomUUID()+crypto.randomUUID()});
    if(!create.ok && ![422,400,409].includes(create.status))return deny();
    const link=await post("generate_link",{type:"magiclink",email});
    if(!link.ok)return deny();
    const token=await link.json();
    if(!token.hashed_token || !token.app_metadata?.drive)return deny();
    return reply({kode,otp:token.hashed_token,root:data.root,dok:data.dok});
  }catch{return deny();}
});
