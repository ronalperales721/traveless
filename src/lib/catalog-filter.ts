import type { Departure } from "./journey";

export type DatePreset = "all" | "today" | "tomorrow" | "range";
export type TimeBand = "all" | "morning" | "afternoon" | "evening";
export type DurationBand = "all" | "short" | "half" | "full";
export type BoatKindFilter = "all" | "normal" | "fast";
export type ChargeTypeFilter = "all" | "included_only" | "has_external" | "has_optional";
export type SortOption = "soonest" | "price_asc" | "price_desc" | "duration_asc";

export type CatalogFilters = {
  query: string;
  destination: string;
  datePreset: DatePreset;
  dateFrom: string;
  dateTo: string;
  timeBand: TimeBand;
  minPricePen: string;
  maxPricePen: string;
  duration: DurationBand;
  boatKind: BoatKindFilter;
  chargeType: ChargeTypeFilter;
  sort: SortOption;
};

export const DEFAULT_CATALOG_FILTERS: CatalogFilters = {
  query: "",
  destination: "",
  datePreset: "all",
  dateFrom: "",
  dateTo: "",
  timeBand: "all",
  minPricePen: "",
  maxPricePen: "",
  duration: "all",
  boatKind: "all",
  chargeType: "all",
  sort: "soonest",
};

function peruParts(ms: number): { date: string; hour: number } {
  const shifted = new Date(ms - 5 * 3600_000);
  return {
    date: shifted.toISOString().slice(0, 10),
    hour: shifted.getUTCHours(),
  };
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function parsePenLimit(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned || !/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export function countActiveFilters(f: CatalogFilters): number {
  let count = 0;
  if (f.query.trim()) count++;
  if (f.destination) count++;
  if (f.datePreset !== "all") count++;
  if (f.timeBand !== "all") count++;
  if (f.minPricePen.trim() || f.maxPricePen.trim()) count++;
  if (f.duration !== "all") count++;
  if (f.boatKind !== "all") count++;
  if (f.chargeType !== "all") count++;
  if (f.sort !== "soonest") count++;
  return count;
}

export function filterAndSortDepartures(
  departures: Departure[],
  filters: CatalogFilters,
  nowMs = Date.now()
): Departure[] {
  const todayPeru = peruParts(nowMs).date;
  const tomorrowPeru = peruParts(nowMs + 86_400_000).date;
  const queryNorm = normalize(filters.query.trim());
  const minCents = parsePenLimit(filters.minPricePen);
  const maxCents = parsePenLimit(filters.maxPricePen);

  const filtered = departures.filter((dep) => {
    if (filters.destination && dep.destination !== filters.destination && dep.destination_slug !== filters.destination) {
      return false;
    }

    if (queryNorm) {
      const haystack = normalize(
        `${dep.destination} ${dep.tour} ${dep.boat_name ?? ""} ${dep.destination_description ?? ""}`
      );
      if (!haystack.includes(queryNorm)) return false;
    }

    const startMs = Date.parse(dep.starts_at);
    if (Number.isFinite(startMs)) {
      const { date, hour } = peruParts(startMs);
      if (filters.datePreset === "today" && date !== todayPeru) return false;
      if (filters.datePreset === "tomorrow" && date !== tomorrowPeru) return false;
      if (filters.datePreset === "range") {
        if (filters.dateFrom && date < filters.dateFrom) return false;
        if (filters.dateTo && date > filters.dateTo) return false;
      }

      if (filters.timeBand === "morning" && (hour < 5 || hour >= 12)) return false;
      if (filters.timeBand === "afternoon" && (hour < 12 || hour >= 18)) return false;
      if (filters.timeBand === "evening" && hour >= 5 && hour < 18) return false;
    }

    if (minCents !== null && dep.price_per_passenger_cents < minCents) return false;
    if (maxCents !== null && dep.price_per_passenger_cents > maxCents) return false;

    if (filters.duration === "short" && dep.duration_minutes > 180) return false;
    if (filters.duration === "half" && (dep.duration_minutes <= 180 || dep.duration_minutes > 360)) {
      return false;
    }
    if (filters.duration === "full" && dep.duration_minutes <= 360) return false;

    if (filters.boatKind !== "all" && dep.boat_kind !== filters.boatKind) return false;

    if (filters.chargeType === "included_only") {
      if (dep.charges.some((c) => c.kind !== "included")) return false;
    } else if (filters.chargeType === "has_external") {
      if (!dep.charges.some((c) => c.kind === "external")) return false;
    } else if (filters.chargeType === "has_optional") {
      if (!dep.charges.some((c) => c.kind === "optional")) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sort === "price_asc") {
      return a.price_per_passenger_cents - b.price_per_passenger_cents || Date.parse(a.starts_at) - Date.parse(b.starts_at);
    }
    if (filters.sort === "price_desc") {
      return b.price_per_passenger_cents - a.price_per_passenger_cents || Date.parse(a.starts_at) - Date.parse(b.starts_at);
    }
    if (filters.sort === "duration_asc") {
      return a.duration_minutes - b.duration_minutes || Date.parse(a.starts_at) - Date.parse(b.starts_at);
    }
    return Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id);
  });
}
