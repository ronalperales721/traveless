import { createClient } from "@supabase/supabase-js";
import { cloudConfig } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const lang = new URL(request.url).searchParams.get("lang") ?? "es";
  if (lang !== "es" && lang !== "en") {
    return Response.json({ error: "Supported languages: es, en" }, { status: 400 });
  }
  const config = cloudConfig();
  if (!config) return Response.json({ error: "Catalog unavailable" }, { status: 503 });
  // Always anonymous: an administrator's cookies must not expose drafts here.
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.from("destinations")
    .select(`slug,name:name_${lang},description:description_${lang},image_path,image_alt:image_alt_${lang}`)
    .eq("published", true).order("slug").limit(100)
    .abortSignal(AbortSignal.timeout(8000));
  if (error) return Response.json({ error: "Catalog unavailable" }, { status: 503 });
  return Response.json({ lang, destinations: data }, { headers: { "Cache-Control": "no-store" } });
}
