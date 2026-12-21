const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key));
}
function label(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
}
export function tourInput(value: unknown) {
  if (!record(value,["destination_slug","name_es","name_en","duration_minutes"]) ||
    typeof value.destination_slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value.destination_slug) || value.destination_slug.length>80 ||
    !label(value.name_es,120) || !label(value.name_en,120) || typeof value.duration_minutes !== "number" ||
    !Number.isInteger(value.duration_minutes) || value.duration_minutes<1 || value.duration_minutes>10080) return null;
  return {destination_slug:value.destination_slug,name_es:value.name_es.trim(),name_en:value.name_en.trim(),duration_minutes:value.duration_minutes};
}
export function departureInput(value: unknown) {
  if (!record(value,["tour_id","boat_id","starts_at","capacity","charges","published"]) ||
    typeof value.tour_id !== "string" || !uuid.test(value.tour_id) || typeof value.boat_id !== "string" || !uuid.test(value.boat_id) ||
    typeof value.starts_at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(value.starts_at) ||
    !Number.isFinite(Date.parse(value.starts_at)) || typeof value.capacity !== "number" || !Number.isInteger(value.capacity) ||
    value.capacity<1 || value.capacity>2147483647 || typeof value.published !== "boolean" ||
    !Array.isArray(value.charges) || value.charges.length<1 || value.charges.length>20) return null;
  let total=0;
  for (const item of value.charges) {
    if (!record(item,["kind","label_es","label_en","amount_cents"]) || !["included","external","optional"].includes(String(item.kind)) ||
      !label(item.label_es,200) || !label(item.label_en,200)) return null;
    if (item.amount_cents === null && item.kind !== "included") continue;
    if (typeof item.amount_cents !== "number" || !Number.isInteger(item.amount_cents) || item.amount_cents<0 || item.amount_cents>2147483647) return null;
    if (item.kind === "included") total+=item.amount_cents;
  }
  if (total<1 || total>2147483647) return null;
  return {tour_id:value.tour_id,boat_id:value.boat_id,starts_at:value.starts_at,capacity:value.capacity,charges:value.charges,published:value.published};
}
