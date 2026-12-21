import { sameOrigin } from "@/lib/request-origin";
import { supabaseServer } from "@/lib/supabase";
import { boundedBody, maxPermitBytes, validPermitBytes, validPermitDate } from "@/lib/permit-input";

const bucket = "boat-permits";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function reply(data: unknown, status = 200) {
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
async function session() {
  const db = await supabaseServer(true);
  if (!db) return {response:reply({error:"Service unavailable"},503)};
  const {data:{user},error} = await db.auth.getUser();
  if (error || !user) return {response:reply({error:"Authentication required"},401)};
  const profile = await db.from("profiles").select("role").eq("id",user.id).single();
  if (profile.error) return {response:reply({error:"Service unavailable"},503)};
  if (!["operator","administrator"].includes(profile.data.role)) return {response:reply({error:"Access denied"},403)};
  return {db,user,role:profile.data.role};
}
export async function GET(request: Request) {
  const auth = await session();
  if (auth.response) return auth.response;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    if (auth.role === "administrator") {
      const rich = await auth.db.rpc("admin_permits");
      if (!rich.error && Array.isArray(rich.data)) {
        return reply({ permits: rich.data });
      }
    }
    const { data, error } = await auth.db.from("boat_permits").select("*").order("created_at", { ascending: false }).limit(100);
    return error ? reply({ error: "Service unavailable" }, 503) : reply({ permits: data });
  }
  if (!uuid.test(id)) return reply({error:"Invalid permit id"},400);
  const permit = await auth.db.from("boat_permits").select("*").eq("id",id).maybeSingle();
  if (permit.error) return reply({error:"Service unavailable"},503);
  if (!permit.data) return reply({error:"Permit not found"},404);
  const signed = await auth.db.storage.from(bucket).createSignedUrl(permit.data.object_path,60,{download:true});
  if (signed.error) return reply({error:"Document unavailable"},503);
  return reply({permit:permit.data,url:signed.data.signedUrl,expiresIn:60});
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({error:"Invalid origin"},403);
  const auth = await session();
  if (auth.response) return auth.response;
  if (auth.role !== "operator") return reply({error:"Operator required"},403);
  const params = new URL(request.url).searchParams;
  const boat = params.get("boat_id"), expires = params.get("expires_on");
  if (!boat || !uuid.test(boat) || !validPermitDate(expires)) return reply({error:"Invalid boat or expiration date"},400);
  const mime = request.headers.get("content-type")?.split(";")[0].trim() ?? "";
  if (!["application/pdf","image/jpeg","image/png"].includes(mime)) return reply({error:"Unsupported file type"},415);
  const own = await auth.db.from("boats").select("id").eq("id",boat).eq("owner_id",auth.user.id).maybeSingle();
  if (own.error) return reply({error:"Service unavailable"},503);
  if (!own.data) return reply({error:"Boat not found"},404);
  let bytes;
  try { bytes = await boundedBody(request,maxPermitBytes); }
  catch { return reply({error:"Invalid file stream"},400); }
  if (!bytes) return reply({error:"Maximum file size is 5 MiB"},413);
  if (!validPermitBytes(bytes,mime)) return reply({error:"File signature does not match its type"},400);
  const id = crypto.randomUUID();
  const row = await auth.db.from("boat_permits").insert({id,boat_id:boat,owner_id:auth.user.id,expires_on:expires,mime_type:mime,byte_size:bytes.length}).select("*").single();
  if (row.error) return reply({error:"Permit registration failed"},row.error.code === "42501" ? 403 : 503);
  const upload = await auth.db.storage.from(bucket).upload(row.data.object_path,bytes,{contentType:mime,upsert:false});
  // A failed upload leaves a pending record, never an approvable missing document.
  if (upload.error) return reply({error:"Upload failed; retry as a new submission",permitId:id},503);
  return reply({permit:row.data},201);
}
export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return reply({error:"Invalid origin"},403);
  const auth = await session();
  if (auth.response) return auth.response;
  if (auth.role !== "administrator") return reply({error:"Administrator required"},403);
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !uuid.test(id)) return reply({error:"Invalid permit id"},400);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply({error:"JSON required"},415);
  let decision;
  try {
    const bytes = await boundedBody(request,1024);
    if (!bytes) return reply({error:"Body too large"},413);
    decision = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return reply({error:"Invalid JSON"},400); }
  if (!decision || typeof decision !== "object" || Object.keys(decision).length !== 1 ||
      !["approved","rejected"].includes(decision.status)) return reply({error:"Invalid decision"},400);
  const {error} = await auth.db.rpc("review_boat_permit",{permit_id:id,decision:decision.status});
  if (error) return reply({error:"Review rejected"},error.code === "42501" ? 403 : error.code === "P0002" ? 404 : error.code === "22023" ? 409 : 503);
  return reply({id,status:decision.status});
}
