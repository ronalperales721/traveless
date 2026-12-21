export type Lang = "es" | "en";

export type Charge = {
  kind: "included" | "external" | "optional";
  label_es: string;
  label_en: string;
  amount_cents: number | null;
};

export type Departure = {
  id: string;
  starts_at: string;
  ends_at: string;
  capacity?: number;
  available_seats?: number;
  tour: string;
  destination: string;
  destination_slug?: string;
  destination_description?: string;
  image_path?: string;
  image_alt?: string;
  duration_minutes: number;
  boat_kind?: "normal" | "fast";
  boat_name?: string;
  boat_life_jackets?: number;
  boat_oxygen?: boolean;
  boat_radio?: boolean;
  permit_expires_on?: string | null;
  price_per_passenger_cents: number;
  charges: Charge[];
  external_costs_notice: string;
};

export type Journey = {
  id: string;
  departure_id: string;
  passengers: number;
  status: string;
  expires_at: string;
  total_cents: number;
  unit_price_cents: number;
  charges: Charge[];
  tour: string;
  destination: string;
  starts_at: string;
  ends_at: string;
  completed_at: string | null;
  boarded_at: string | null;
  ticket_code: string | null;
  review: { rating: number; comment: string } | null;
};

export const money = (cents: number, lang: Lang) =>
  new Intl.NumberFormat(lang === "es" ? "es-PE" : "en-PE", {
    style: "currency",
    currency: "PEN",
  }).format(cents / 100);

export function formatChargeAmount(
  amountCents: number | null | undefined,
  lang: Lang,
  multiplier = 1
): string {
  if (amountCents === null || amountCents === undefined) {
    return lang === "es" ? "Por confirmar" : "To be confirmed";
  }
  return money(amountCents * multiplier, lang);
}

export function formatDuration(minutes: number, lang: Lang): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return lang === "es" ? `${hours} h` : `${hours} hr`;
  return `${hours} h ${String(mins).padStart(2, "0")} min`;
}

export function formatCountdown(expiresAtIso: string, nowMs: number): {
  expired: boolean;
  remainingSeconds: number;
  text: string;
} {
  const target = Date.parse(expiresAtIso);
  if (!Number.isFinite(target) || nowMs <= 0) {
    return { expired: false, remainingSeconds: 0, text: "--:--" };
  }
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    expired: target <= nowMs,
    remainingSeconds: diffSec,
    text: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
  };
}

export function bookingCode(uuid: string): string {
  return `TRV-${uuid.slice(0, 8).toUpperCase()}`;
}

export const tripDate = (date: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "es" ? "es-PE" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Lima",
  }).format(new Date(date));

export const bookingStatus = (status: string, expires: string, now: number) =>
  status === "pending" && Date.parse(expires) <= now ? "expired" : status;

export function canReview(journey: Journey) {
  return (
    journey.status === "confirmed" &&
    !!journey.boarded_at &&
    !!journey.completed_at &&
    !journey.review
  );
}

export class ApiError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

export async function requestJSON<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  methodOverride?: "GET" | "POST" | "PATCH"
): Promise<T> {
  const timeout = AbortSignal.timeout(15000);
  const method = methodOverride ?? (body === undefined ? "GET" : "POST");
  const response = await fetch(path, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export function errorMessage(error: unknown, lang: Lang) {
  const en = lang === "en",
    status = error instanceof ApiError ? error.status : 0;
  if (status === 401)
    return en ? "Sign in again, then retry." : "Vuelve a iniciar sesión y reintenta.";
  if (status === 403)
    return en
      ? "Your account cannot perform this action. Check your role."
      : "Tu cuenta no puede realizar esta operación. Revisa tu rol.";
  if (status === 409)
    return en
      ? "The trip, booking or review has changed. Refresh before retrying."
      : "La salida, reserva o reseña cambió. Actualiza antes de reintentar.";
  if (status === 404)
    return en
      ? "This trip or operation is unavailable. Refresh the list."
      : "Esta salida u operación no está disponible. Actualiza la lista.";
  if (status === 400)
    return en
      ? "Check the number of passengers (1–8), rating and comment."
      : "Revisa los pasajeros (1 a 8), la calificación y el comentario.";
  return en
    ? "Could not confirm the result. Check your connection and retry the same request."
    : "No se pudo confirmar el resultado. Revisa tu conexión y reintenta la misma solicitud.";
}

export type BookingAttempt = {
  departure_id: string;
  passengers: number;
  operation_key: string;
};

export function readAttempt(
  storage: Pick<Storage, "getItem">,
  key: string
): BookingAttempt | null {
  const raw = storage.getItem(key);
  if (!raw) return null;
  const value = JSON.parse(raw) as BookingAttempt;
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (
    !uuid.test(value.departure_id) ||
    !uuid.test(value.operation_key) ||
    !Number.isInteger(value.passengers) ||
    value.passengers < 1 ||
    value.passengers > 8
  ) {
    throw new Error("Invalid saved attempt");
  }
  return value;
}

export type JourneyFilter = "all" | "upcoming" | "pending" | "past";

export function journeyGroup(journey: Journey, now: number) {
  const status = bookingStatus(journey.status, journey.expires_at, now);
  if (status === "expired" || status === "rejected") return "inactive";
  return Date.parse(journey.ends_at) <= now ? "past" : "upcoming";
}

export function filterJourneys(
  journeys: Journey[],
  filter: JourneyFilter,
  now: number
) {
  return journeys
    .filter(
      (j) =>
        filter === "all" ||
        (filter === "pending"
          ? bookingStatus(j.status, j.expires_at, now) === "pending"
          : journeyGroup(j, now) === filter)
    )
    .sort(
      (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id)
    );
}
