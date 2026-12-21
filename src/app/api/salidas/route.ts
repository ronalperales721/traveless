import { createClient } from "@supabase/supabase-js";
import { cloudConfig } from "@/lib/supabase";
import { catalogBody, catalogError, catalogOperator, catalogReply } from "@/lib/catalog-http";
import { departureInput } from "@/lib/catalog-input";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("mine") === "true") {
    const session = await catalogOperator();
    if (session.response) return session.response;
    const rich = await session.db.rpc("operator_departures");
    if (!rich.error && Array.isArray(rich.data)) {
      return catalogReply({ departures: rich.data });
    }
    const { data, error } = await session.db
      .from("departures")
      .select("*")
      .order("starts_at")
      .limit(100);
    return error ? catalogError(error.code) : catalogReply({ departures: data });
  }
  const lang = params.get("lang") ?? "es";
  if (!["es", "en"].includes(lang)) {
    return catalogReply({ error: "Supported languages: es, en" }, 400);
  }
  const id = params.get("id");
  if (id !== null && !uuid.test(id)) {
    return catalogReply({ error: "Invalid departure" }, 400);
  }
  const config = cloudConfig();
  if (!config) return catalogReply({ error: "Service unavailable" }, 503);
  const db = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  if (id) {
    const { data, error } = await db
      .rpc("departure_availability", { p_departure: id })
      .abortSignal(AbortSignal.timeout(8000));
    return error
      ? catalogError(error.code)
      : data
      ? catalogReply({ availability: data })
      : catalogReply({ error: "Departure unavailable" }, 404);
  }
  const { data, error } = await db
    .rpc("public_departures", { p_lang: lang })
    .abortSignal(AbortSignal.timeout(8000));
  return error ? catalogError(error.code) : catalogReply({ lang, departures: data });
}

export async function POST(request: Request) {
  const body = await catalogBody(request);
  if (body.response) return body.response;
  const session = await catalogOperator();
  if (session.response) return session.response;
  const value = departureInput(body.value);
  if (!value) return catalogReply({ error: "Invalid departure" }, 400);
  const { data, error } = await session.db.rpc("create_departure", {
    p_tour: value.tour_id,
    p_boat: value.boat_id,
    p_starts: value.starts_at,
    p_capacity: value.capacity,
    p_charges: value.charges,
    p_published: value.published,
  });
  return error ? catalogError(error.code) : catalogReply({ departure: data }, 201);
}

export async function PATCH(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !uuid.test(id)) {
    return catalogReply({ error: "Invalid departure" }, 400);
  }
  const body = await catalogBody(request);
  if (body.response) return body.response;
  const session = await catalogOperator();
  if (session.response) return session.response;
  const value = departureInput(body.value);
  if (!value) return catalogReply({ error: "Invalid departure" }, 400);
  const { data, error } = await session.db.rpc("update_departure", {
    p_departure: id,
    p_tour: value.tour_id,
    p_boat: value.boat_id,
    p_starts: value.starts_at,
    p_capacity: value.capacity,
    p_charges: value.charges,
    p_published: value.published,
  });
  return error ? catalogError(error.code) : catalogReply({ departure: data }, 200);
}
