const uuidRegex = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type OperatorCharge = {
  kind: "included" | "external" | "optional";
  label_es: string;
  label_en: string;
  amount_cents: number | null;
};

export type DeparturePayload = {
  tour_id: string;
  boat_id: string;
  starts_at: string;
  capacity: number;
  charges: OperatorCharge[];
  published: boolean;
};

export type OperatorDestination = {
  slug: string;
  name: string;
  description: string;
};

export type OperatorBoat = {
  id: string;
  name: string;
  capacity: number;
  kind: "normal" | "fast";
  life_jackets: number;
  oxygen: boolean;
  radio: boolean;
};

export type OperatorPermit = {
  id: string;
  boat_id: string;
  expires_on: string;
  mime_type: string;
  byte_size: number;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
};

export type OperatorTour = {
  id: string;
  destination_slug: string;
  name_es: string;
  name_en: string;
  duration_minutes: number;
};

export type OperatorDeparture = {
  id: string;
  tour_id: string;
  boat_id: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  charges: OperatorCharge[];
  total_cents: number;
  published: boolean;
  completed_at: string | null;
  reserved_seats?: number;
  confirmed_seats?: number;
  has_reservations?: boolean;
};

export type ChargeDraft = {
  id: string;
  kind: "included" | "external" | "optional";
  label_es: string;
  label_en: string;
  amount_pen: string;
};

export type DepartureTab = "to_complete" | "upcoming" | "drafts" | "completed" | "all";

export function peruDateTimeToIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return `${date}T${time}:00-05:00`;
}

export function peruDateFromIso(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms - 5 * 3600_000).toISOString().slice(0, 10);
}

export function peruTimeFromIso(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "08:00";
  return new Date(ms - 5 * 3600_000).toISOString().slice(11, 16);
}

export function defaultDepartureDateTime(nowMs = Date.now()): { date: string; time: string } {
  const peruTomorrow = new Date(nowMs - 5 * 3600_000 + 86400_000);
  return { date: peruTomorrow.toISOString().slice(0, 10), time: "08:00" };
}

export function penToCents(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, frac = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 2147483647) return null;
  return cents;
}

export function centsToPenInput(cents: number | null): string {
  if (cents === null) return "";
  return (cents / 100).toFixed(2);
}

export function formatPen(cents: number | null, lang: "es" | "en" = "es"): string {
  if (cents === null) return lang === "es" ? "Por confirmar" : "To be confirmed";
  return new Intl.NumberFormat(lang === "es" ? "es-PE" : "en-PE", {
    style: "currency",
    currency: "PEN",
  }).format(cents / 100);
}

export function formatPeruDate(iso: string, lang: "es" | "en" = "es"): string {
  return new Intl.DateTimeFormat(lang === "es" ? "es-PE" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Lima",
  }).format(new Date(iso));
}

export function boatHasApprovedPermit(
  boatId: string,
  permits: OperatorPermit[],
  requiredPeruDate: string
): boolean {
  return permits.some(
    (p) => p.boat_id === boatId && p.status === "approved" && p.expires_on >= requiredPeruDate
  );
}

export function canCompleteDeparture(departure: OperatorDeparture, nowMs: number): boolean {
  return !departure.completed_at && Date.parse(departure.ends_at) <= nowMs;
}

export function departureStatusLabel(
  departure: OperatorDeparture,
  nowMs: number,
  lang: "es" | "en" = "es"
): string {
  if (departure.completed_at) return lang === "es" ? "Completada" : "Completed";
  if (!departure.published) return lang === "es" ? "Borrador" : "Draft";
  if (Date.parse(departure.ends_at) <= nowMs)
    return lang === "es" ? "Finalizada (por completar)" : "Ended (pending close)";
  if (Date.parse(departure.starts_at) <= nowMs) return lang === "es" ? "En curso" : "In progress";
  return lang === "es" ? "Publicada" : "Published";
}

export function filterOperatorDepartures(
  departures: OperatorDeparture[],
  tab: DepartureTab,
  nowMs: number
): OperatorDeparture[] {
  const ordered = [...departures].sort(
    (a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at) || a.id.localeCompare(b.id)
  );
  if (tab === "all") return ordered;
  if (tab === "to_complete") return ordered.filter((d) => d.published && canCompleteDeparture(d, nowMs));
  if (tab === "upcoming")
    return ordered.filter((d) => d.published && !d.completed_at && Date.parse(d.ends_at) > nowMs);
  if (tab === "drafts") return ordered.filter((d) => !d.published && !d.completed_at);
  return ordered.filter((d) => !!d.completed_at);
}

export function computeReadiness(
  boats: OperatorBoat[],
  permits: OperatorPermit[],
  tours: OperatorTour[],
  destinations: OperatorDestination[],
  todayPeru: string
) {
  const readyBoats = boats.filter((b) => boatHasApprovedPermit(b.id, permits, todayPeru));
  return {
    permitReady: readyBoats.length > 0,
    readyBoatCount: readyBoats.length,
    tourReady: tours.length > 0,
    destinationReady: destinations.length > 0,
  };
}

export function duplicateDepartureDefaults(
  departure: OperatorDeparture,
  nowMs = Date.now()
): {
  tourId: string;
  boatId: string;
  date: string;
  time: string;
  capacity: number;
  published: boolean;
  charges: ChargeDraft[];
} {
  const baseMs = Math.max(Date.parse(departure.starts_at), nowMs);
  const nextDayPeru = new Date(baseMs - 5 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
  return {
    tourId: departure.tour_id,
    boatId: departure.boat_id,
    date: nextDayPeru,
    time: peruTimeFromIso(departure.starts_at),
    capacity: departure.capacity,
    published: departure.published,
    charges: departure.charges.map((ch, idx) => ({
      id: `dup-${idx + 1}`,
      kind: ch.kind,
      label_es: ch.label_es,
      label_en: ch.label_en,
      amount_pen: centsToPenInput(ch.amount_cents),
    })),
  };
}

export function operatorErrorMessage(
  status: number,
  fallback = "No se pudo completar la operación."
): string {
  if (status === 401) return "Tu sesión expiró. Vuelve a iniciar sesión como operador.";
  if (status === 403) return "Tu cuenta no tiene permisos de operador para esta acción.";
  if (status === 404)
    return "No se encontró el registro seleccionado. Actualiza los datos e inténtalo de nuevo.";
  if (status === 409)
    return "No se puede aplicar este cambio en el estado actual (puede tener reservas o estar completada).";
  if (status === 413) return "El archivo o solicitud supera el tamaño máximo permitido (5 MiB).";
  if (status === 415) return "Formato no admitido. Usa PDF, PNG o JPEG válido.";
  if (status === 400) return fallback;
  return "No se pudo confirmar la operación. Revisa tu conexión e inténtalo de nuevo.";
}

type BuildDepartureArgs = {
  tourId: string;
  boatId: string;
  date: string;
  time: string;
  capacity: number;
  published: boolean;
  charges: ChargeDraft[];
  nowMs?: number;
};

export function buildDeparturePayload(args: BuildDepartureArgs):
  | { ok: true; payload: DeparturePayload; includedCents: number }
  | { ok: false; error: string } {
  if (!uuidRegex.test(args.tourId)) return { ok: false, error: "Selecciona un tour válido." };
  if (!uuidRegex.test(args.boatId)) return { ok: false, error: "Selecciona una embarcación válida." };
  const startsAt = peruDateTimeToIso(args.date, args.time);
  if (!startsAt) return { ok: false, error: "Indica una fecha y hora válidas." };
  if (Date.parse(startsAt) <= (args.nowMs ?? Date.now())) {
    return { ok: false, error: "La fecha y hora de salida deben ser futuras." };
  }
  if (!Number.isInteger(args.capacity) || args.capacity < 1 || args.capacity > 2147483647) {
    return { ok: false, error: "La capacidad debe ser un número entero mayor que cero." };
  }
  if (!args.charges.length || args.charges.length > 20) {
    return { ok: false, error: "Agrega entre 1 y 20 conceptos de tarifa." };
  }

  const normalizedCharges: OperatorCharge[] = [];
  let includedCents = 0;

  for (const row of args.charges) {
    const labelEs = row.label_es.trim();
    const labelEn = row.label_en.trim() || labelEs;
    if (!labelEs || labelEs.length > 200 || labelEn.length > 200) {
      return {
        ok: false,
        error: "Cada concepto de tarifa necesita una descripción (máx. 200 caracteres).",
      };
    }
    const rawAmount = row.amount_pen.trim();
    let cents: number | null;
    if (rawAmount === "") {
      if (row.kind === "included") {
        return { ok: false, error: `Indica el importe en soles para "${labelEs}".` };
      }
      cents = null;
    } else {
      cents = penToCents(rawAmount);
      if (cents === null) {
        return {
          ok: false,
          error: `Importe inválido en "${labelEs}". Usa soles con hasta 2 decimales (ej. 45.00).`,
        };
      }
    }
    if (row.kind === "included" && cents !== null) {
      includedCents += cents;
    }
    normalizedCharges.push({
      kind: row.kind,
      label_es: labelEs,
      label_en: labelEn,
      amount_cents: cents,
    });
  }

  if (includedCents < 1 || includedCents > 2147483647) {
    return {
      ok: false,
      error: "Debe haber al menos un cargo incluido con importe mayor a S/ 0.00.",
    };
  }

  return {
    ok: true,
    payload: {
      tour_id: args.tourId,
      boat_id: args.boatId,
      starts_at: startsAt,
      capacity: args.capacity,
      charges: normalizedCharges,
      published: args.published,
    },
    includedCents,
  };
}
