export function boatInput(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fields = ["name", "capacity", "kind", "life_jackets", "oxygen", "radio"];
  if (Object.keys(value).some(key => !fields.includes(key))) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.trim().length > 120 ||
      typeof v.capacity !== "number" || !Number.isInteger(v.capacity) || v.capacity < 1 || v.capacity > 2147483647 ||
      (v.kind !== "normal" && v.kind !== "fast") ||
      typeof v.life_jackets !== "number" || !Number.isInteger(v.life_jackets) || v.life_jackets < 0 || v.life_jackets > 2147483647 ||
      typeof v.oxygen !== "boolean" || typeof v.radio !== "boolean") return null;
  return { name: v.name.trim(), capacity: v.capacity, kind: v.kind, life_jackets: v.life_jackets, oxygen: v.oxygen, radio: v.radio };
}
