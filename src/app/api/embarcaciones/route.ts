import { sameOrigin } from "@/lib/request-origin";
import { supabaseServer } from "@/lib/supabase";
import { boatInput } from "@/lib/boat-input";

const fields = "id,name,capacity,kind,life_jackets,oxygen,radio";
function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
async function operator() {
  const db = await supabaseServer(true);
  if (!db) return { response: reply({ error: "Service unavailable" }, 503) };
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user) return { response: reply({ error: "Authentication required" }, 401) };
  const profile = await db.from("profiles").select("role").eq("id", user.id).single();
  if (profile.error) return { response: reply({ error: "Service unavailable" }, 503) };
  if (profile.data.role !== "operator") return { response: reply({ error: "Operator required" }, 403) };
  return { db, user };
}
export async function GET() {
  const session = await operator();
  if (session.response) return session.response;
  const { data, error } = await session.db.from("boats").select(fields).eq("owner_id", session.user.id).order("id").limit(100);
  return error ? reply({ error: "Service unavailable" }, 503) : reply({ boats: data });
}
async function write(request: Request, update: boolean) {
  if (!sameOrigin(request)) return reply({ error: "Invalid origin" }, 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply({ error: "JSON required" }, 415);
  const session = await operator();
  if (session.response) return session.response;
  const id = new URL(request.url).searchParams.get("id");
  if (update && (!id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))) return reply({ error: "Invalid boat id" }, 400);
  let value;
  try {
    const body = await request.text();
    if (body.length > 4096) return reply({ error: "Body too large" }, 413);
    value = boatInput(JSON.parse(body));
  } catch { return reply({ error: "Invalid JSON" }, 400); }
  if (!value) return reply({ error: "Invalid boat fields" }, 400);
  const query = update
    ? session.db.from("boats").update(value).eq("id", id!).eq("owner_id", session.user.id)
    : session.db.from("boats").insert({ ...value, owner_id: session.user.id });
  const { data, error } = await query.select(fields).maybeSingle();
  if (error) return reply({ error: "Boat write failed" }, error.code === "42501" ? 403 : 503);
  if (!data) return reply({ error: "Boat not found" }, 404);
  return reply({ boat: data }, update ? 200 : 201);
}
export async function POST(request: Request) { return write(request, false); }
export async function PATCH(request: Request) { return write(request, true); }
