"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type Lang,
  type Departure,
  type BookingAttempt,
  money,
  tripDate,
  formatDuration,
  requestJSON,
  errorMessage,
  ApiError,
  readAttempt,
} from "@/lib/journey";
import { destinationMetaFor, resolveDestinationImage, TRIP_FAQ } from "@/lib/destinations-meta";
import { MAX_PASSENGERS_PER_BOOKING } from "@/lib/reservation-input";
import { JourneyNav, FareGrouped } from "../journey-parts";

type DetailTab = "descripcion" | "detalles" | "cargos" | "reserva" | "preguntas";

export function TripDetailClient({
  departureId,
  lang,
  identity,
  role,
}: {
  departureId: string;
  lang: Lang;
  identity: string | null;
  role: string | null;
}) {
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const router = useRouter();

  const [allTrips, setAllTrips] = useState<Departure[]>([]);
  const [trip, setTrip] = useState<Departure | null>(null);
  const [availability, setAvailability] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const [tab, setTab] = useState<DetailTab>("descripcion");
  const [photoIdx, setPhotoIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [passengers, setPassengers] = useState(1);
  const [attempt, setAttempt] = useState<BookingAttempt | null>(null);

  const lock = useRef(false);
  const storageKey = `traveless-booking:${identity}`;

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    Promise.all([
      requestJSON<{ departures: Departure[] }>(`/api/salidas?lang=${lang}`, undefined, controller.signal),
      requestJSON<{ availability: { available_seats: number } }>(
        `/api/salidas?id=${departureId}`,
        undefined,
        controller.signal
      ).catch(() => null),
    ])
      .then(([listRes, availRes]) => {
        if (!live) return;
        const found = listRes.departures.find((d) => d.id === departureId) ?? null;
        setAllTrips(listRes.departures);
        setTrip(found);
        const seats = availRes?.availability?.available_seats ?? found?.available_seats ?? null;
        setAvailability(seats);
        if (seats !== null && seats > 0) {
          setPassengers((prev) => Math.min(Math.max(1, prev), Math.min(MAX_PASSENGERS_PER_BOOKING, seats)));
        }
        setError(found ? "" : t("Esta salida ya no está publicada o ya comenzó.", "This departure is no longer published or has already started."));
        if (identity) {
          try {
            setAttempt(readAttempt(sessionStorage, storageKey));
          } catch {
            sessionStorage.removeItem(storageKey);
            setAttempt(null);
          }
        }
      })
      .catch((e) => {
        if (live) setError(errorMessage(e, lang));
      })
      .finally(() => {
        if (live) {
          setLoading(false);
          setChecking(false);
        }
      });
    return () => {
      live = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departureId, lang, identity, storageKey, version]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopiedLink(false);
    }
  }

  async function reserve(saved?: BookingAttempt) {
    if (lock.current || !identity || !trip) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    let operation = saved;
    try {
      const capped = Math.min(Math.max(1, passengers), MAX_PASSENGERS_PER_BOOKING);
      operation =
        operation ??
        readAttempt(sessionStorage, storageKey) ?? {
          departure_id: trip.id,
          passengers: capped,
          operation_key: crypto.randomUUID(),
        };
      sessionStorage.setItem(storageKey, JSON.stringify(operation));
      setAttempt(operation);
      const result = await requestJSON<{ reservation: { id: string } }>("/api/reservas", operation);
      if (!result.reservation?.id) throw new Error("Missing reservation");
      sessionStorage.removeItem(storageKey);
      setAttempt(null);
      router.push(`/mis-viajes/${result.reservation.id}/pagar?lang=${lang}`);
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        sessionStorage.removeItem(storageKey);
        setAttempt(null);
      }
      setNotice(errorMessage(e, lang));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const nextLang: Lang = lang === "es" ? "en" : "es";
  const meta = destinationMetaFor(trip?.destination_slug ?? trip?.destination ?? "demo-taquile");
  const activePhoto = meta.gallery[photoIdx % meta.gallery.length];
  const recommended = allTrips.filter((d) => d.id !== departureId).slice(0, 3);
  const maxAllowed = availability !== null ? Math.min(MAX_PASSENGERS_PER_BOOKING, availability) : 1;

  const tabs: [DetailTab, string][] = [
    ["descripcion", t("Descripción", "Description")],
    ["detalles", t("Detalles y seguridad", "Details & safety")],
    ["cargos", t("Cargos", "Charges")],
    ["reserva", t("Reserva y pago", "Booking & payment")],
    ["preguntas", t("Preguntas", "FAQ")],
  ];

  return (
    <main id="contenido" className="page-wrap journey-page" lang={lang}>
      <JourneyNav lang={lang} current="viajes" langHref={`/viajes/${departureId}?lang=${nextLang}`} />
      <Link className="back-link" href={`/viajes?lang=${lang}`}>
        ← {t("Volver al catálogo de salidas", "Back to departures catalog")}
      </Link>

      {loading ? (
        <div className="skeleton-card" role="status">
          <div className="skeleton-media tall" />
          <div className="skeleton-line wide" />
          <div className="skeleton-line" />
        </div>
      ) : error || !trip ? (
        <div role="alert" className="notice">
          <p>{error || t("Salida no encontrada.", "Departure not found.")}</p>
          <Link className="button button-secondary" href={`/viajes?lang=${lang}`}>
            {t("Explorar salidas disponibles", "Explore available departures")}
          </Link>
        </div>
      ) : (
        <>
          <div className="detail-top-bar">
            <div>
              <span className="pilot-badge">
                {t("SALIDA VERIFICADA · DICAPI", "VERIFIED DEPARTURE · DICAPI")}
              </span>
              <h1>{trip.tour}</h1>
              <p className="intro">
                <strong>{trip.destination}</strong> · {formatDuration(trip.duration_minutes, lang)} ·{" "}
                {trip.boat_kind === "fast"
                  ? t("Lancha rápida", "Fast boat")
                  : t("Lancha normal", "Standard boat")}{" "}
                · {meta.altitude_m} m s. n. m.
              </p>
            </div>
            <div className="action-row">
              <button type="button" className="button-secondary" onClick={() => void copyLink()}>
                {copiedLink ? t("Enlace copiado", "Link copied") : t("Copiar enlace", "Copy link")}
              </button>
            </div>
          </div>

          <section className="detail-gallery" aria-label={t("Galería del destino", "Destination gallery")}>
            <figure className="gallery-stage">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePhoto.src}
                alt={lang === "es" ? activePhoto.alt_es : activePhoto.alt_en}
              />
              <figcaption>
                <span className="gallery-counter">
                  {String((photoIdx % meta.gallery.length) + 1).padStart(2, "0")} /{" "}
                  {String(meta.gallery.length).padStart(2, "0")}
                </span>
                <span>
                  {lang === "es" ? activePhoto.alt_es : activePhoto.alt_en} — {activePhoto.credit} ({activePhoto.license})
                </span>
              </figcaption>
            </figure>
            <div className="gallery-thumbs" role="group" aria-label={t("Seleccionar fotografía", "Select photograph")}>
              {meta.gallery.map((item, idx) => (
                <button
                  key={item.src}
                  type="button"
                  className={`thumb-btn ${idx === photoIdx ? "active" : ""}`}
                  aria-pressed={idx === photoIdx}
                  onClick={() => setPhotoIdx(idx)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.src} alt={lang === "es" ? item.alt_es : item.alt_en} />
                </button>
              ))}
            </div>
          </section>

          <div className="journey-columns detail-columns">
            <section className="detail-main-sheet">
              <div className="detail-tabs" role="tablist" aria-label={t("Secciones de la salida", "Departure sections")}>
                {tabs.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    id={`tab-${key}`}
                    aria-selected={tab === key}
                    aria-controls={`panel-${key}`}
                    className="tab-btn"
                    onClick={() => setTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tab === "descripcion" && (
                <div role="tabpanel" id="panel-descripcion" aria-labelledby="tab-descripcion" className="tab-panel">
                  <p className="status-mark">{lang === "es" ? meta.culture_es : meta.culture_en}</p>
                  <h2>{trip.destination}</h2>
                  <p>{trip.destination_description || t("Recorrido lacustre interpretativo en el lago Titicaca.", "Interpretive lake crossing on Lake Titicaca.")}</p>
                  <h3>{t("Qué vivirás en esta ruta", "Highlights on this route")}</h3>
                  <ul className="ledger-bullets">
                    {(lang === "es" ? meta.highlights_es : meta.highlights_en).map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                  <div className="notice">
                    <strong>{t("Punto de embarque sugerido:", "Suggested boarding point:")}</strong>{" "}
                    {lang === "es" ? meta.meeting_point_es : meta.meeting_point_en}
                  </div>
                </div>
              )}

              {tab === "detalles" && (
                <div role="tabpanel" id="panel-detalles" aria-labelledby="tab-detalles" className="tab-panel">
                  <h2>{t("Embarcación y permiso DICAPI", "Vessel & DICAPI permit")}</h2>
                  <div className="dicapi-banner">
                    <strong>{t("PERMISO DICAPI APROBADO", "APPROVED DICAPI PERMIT")}</strong>
                    <span>
                      {trip.permit_expires_on
                        ? `${t("Vigente hasta", "Valid until")} ${trip.permit_expires_on}`
                        : t("Verificado por el sistema para la fecha de salida", "Verified by the system for the departure date")}
                    </span>
                  </div>
                  <dl className="profile-fields detail-specs-grid">
                    <div>
                      <dt>{t("Embarcación", "Vessel")}</dt>
                      <dd>{trip.boat_name ?? t("Lancha registrada en flota", "Registered fleet vessel")}</dd>
                    </div>
                    <div>
                      <dt>{t("Tipo de navegación", "Vessel kind")}</dt>
                      <dd>
                        {trip.boat_kind === "fast"
                          ? t("Lancha rápida", "Fast boat")
                          : t("Lancha normal", "Standard boat")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Salida (hora de Perú)", "Departure (Peru time)")}</dt>
                      <dd>{tripDate(trip.starts_at, lang)}</dd>
                    </div>
                    <div>
                      <dt>{t("Retorno estimado", "Estimated return")}</dt>
                      <dd>{tripDate(trip.ends_at, lang)}</dd>
                    </div>
                    <div>
                      <dt>{t("Capacidad publicada", "Published capacity")}</dt>
                      <dd>{trip.capacity ?? "—"} {t("pasajeros", "passengers")}</dd>
                    </div>
                    <div>
                      <dt>{t("Chalecos salvavidas declarados", "Declared life jackets")}</dt>
                      <dd>{trip.boat_life_jackets ?? t("Declarados en flota", "Declared in fleet")}</dd>
                    </div>
                    <div>
                      <dt>{t("Oxígeno medicinal a bordo", "Medicinal oxygen on board")}</dt>
                      <dd>
                        {trip.boat_oxygen === undefined
                          ? t("Declarado", "Declared")
                          : trip.boat_oxygen
                          ? t("Sí, disponible", "Yes, on board")
                          : t("No declarado", "Not declared")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Radio VHF de comunicación", "VHF Marine Radio")}</dt>
                      <dd>
                        {trip.boat_radio === undefined
                          ? t("Declarada", "Declared")
                          : trip.boat_radio
                          ? t("Sí, operativa", "Yes, operational")
                          : t("No declarada", "Not declared")}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {tab === "cargos" && (
                <div role="tabpanel" id="panel-cargos" aria-labelledby="tab-cargos" className="tab-panel">
                  <h2>{t("Transparencia tarifaria", "Fare transparency")}</h2>
                  <p>{trip.external_costs_notice}</p>
                  <FareGrouped charges={trip.charges} lang={lang} passengers={passengers} />
                </div>
              )}

              {tab === "reserva" && (
                <div role="tabpanel" id="panel-reserva" aria-labelledby="tab-reserva" className="tab-panel">
                  <h2>{t("Protocolo de reserva y pago", "Booking & payment protocol")}</h2>
                  <ol className="ledger-steps">
                    <li>
                      <strong>{t("01 · Bloqueo atómico de 15 minutos", "01 · 15-minute atomic hold")}</strong>
                      <p>
                        {t(
                          "Al pulsar Reservar, el servidor descuenta tus cupos (1 a 8 pasajeros) durante 15 minutos reales con reloj visible.",
                          "Once you book, the server holds your seats (1 to 8 passengers) for 15 minutes with a live countdown."
                        )}
                      </p>
                    </li>
                    <li>
                      <strong>{t("02 · Pago y verificación del servidor", "02 · Payment & server verification")}</strong>
                      <p>
                        {t(
                          "Completa el pago dentro de la ventana de 15 minutos. Si un pago llega tarde tras el vencimiento, se gestiona el reembolso automático sin emitir ticket.",
                          "Complete payment within the 15-minute window. Any late payment after expiration is automatically refunded without issuing a ticket."
                        )}
                      </p>
                    </li>
                    <li>
                      <strong>{t("03 · Ticket QR colectivo sin datos personales", "03 · Collective QR ticket without personal data")}</strong>
                      <p>
                        {t(
                          "Recibes un único QR para todo tu grupo, válido incluso cuando el operador valida sin conexión en el muelle.",
                          "You receive one QR for your whole group, valid even when the operator boards offline at the pier."
                        )}
                      </p>
                    </li>
                  </ol>
                </div>
              )}

              {tab === "preguntas" && (
                <div role="tabpanel" id="panel-preguntas" aria-labelledby="tab-preguntas" className="tab-panel">
                  <h2>{t("Preguntas frecuentes", "Frequently asked questions")}</h2>
                  {TRIP_FAQ[lang].map((item, idx) => (
                    <details key={idx} open={idx === 0}>
                      <summary>{item.q}</summary>
                      <p>{item.a}</p>
                    </details>
                  ))}
                </div>
              )}
            </section>

            <aside className="booking-leaf sticky-leaf" aria-labelledby="reserve-box-title">
              <h2 id="reserve-box-title">{t("Reservar esta salida", "Book this departure")}</h2>
              <p className="fare-total">
                <span>{t("Tarifa incluida", "Included fare")}</span>
                <strong>{money(trip.price_per_passenger_cents, lang)}</strong>
              </p>
              <p className="small-print">
                {t("Por persona · Moneda: soles peruanos (PEN)", "Per person · Currency: Peruvian Soles (PEN)")}
              </p>

              <p role="status">
                {checking
                  ? t("Consultando cupos en vivo…", "Checking live seats…")
                  : availability === null
                  ? t("Disponibilidad temporalmente no verificada.", "Availability temporarily unavailable.")
                  : availability === 0
                  ? t("Salida agotada.", "Departure sold out.")
                  : `${availability} ${t("cupos disponibles ahora.", "seats available right now.")}`}
              </p>

              {attempt && (
                <div className="notice">
                  <p>
                    {t(
                      "Tienes una solicitud pendiente de confirmar. Recupérala antes de crear otra.",
                      "You have an unresolved request. Recover it before creating another."
                    )}
                  </p>
                  <button type="button" disabled={busy} onClick={() => void reserve(attempt)}>
                    {t("Recuperar reserva", "Recover booking")}
                  </button>
                </div>
              )}

              {notice && (
                <p role="alert" aria-live="polite">
                  {notice}
                </p>
              )}

              {!identity ? (
                <Link className="button" href={`/acceso?lang=${lang}`}>
                  {t("Inicia sesión para reservar", "Sign in to book")}
                </Link>
              ) : role !== "tourist" ? (
                <p className="notice">
                  {t(
                    "Estás en una cuenta de operador o administrador. Para reservar cupos inicia sesión con una cuenta de turista.",
                    "You are signed in as an operator or administrator. Sign in with a tourist account to book seats."
                  )}
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void reserve();
                  }}
                >
                  <label htmlFor="detail-passengers">
                    {t(
                      `Pasajeros (mín. 1 · máx. ${MAX_PASSENGERS_PER_BOOKING})`,
                      `Passengers (min 1 · max ${MAX_PASSENGERS_PER_BOOKING})`
                    )}
                  </label>
                  <input
                    id="detail-passengers"
                    type="number"
                    min={1}
                    max={Math.max(1, maxAllowed)}
                    required
                    value={passengers}
                    disabled={busy || !!attempt || !availability}
                    onChange={(e) =>
                      setPassengers(
                        Math.min(
                          MAX_PASSENGERS_PER_BOOKING,
                          Math.max(1, Number(e.target.value) || 1)
                        )
                      )
                    }
                  />
                  <p className="fare-total">
                    <span>{t("Total estimado", "Estimated total")}</span>
                    <strong>{money(trip.price_per_passenger_cents * passengers, lang)}</strong>
                  </p>
                  <p className="small-print">
                    {t(
                      "Al reservar pasarás a la pantalla de confirmación de pago con reloj regresivo de 15:00 min.",
                      "After booking you will enter the payment review screen with a 15:00 countdown."
                    )}
                  </p>
                  <button type="submit" disabled={busy || !!attempt || checking || !availability}>
                    {busy
                      ? t("Reservando…", "Booking…")
                      : t("Reservar y revisar pago", "Book & review payment")}
                  </button>
                </form>
              )}

              <button
                type="button"
                className="button-secondary refresh-seats"
                disabled={busy}
                onClick={() => {
                  setChecking(true);
                  setVersion((v) => v + 1);
                }}
              >
                {t("Actualizar cupos", "Refresh seats")}
              </button>
            </aside>
          </div>

          {recommended.length > 0 && (
            <section className="info-band" aria-labelledby="also-lake-title">
              <h2 id="also-lake-title">{t("También en el lago", "Also on the lake")}</h2>
              <div className="recommended-grid">
                {recommended.map((item) => (
                  <article key={item.id} className="departure-card">
                    <div className="departure-thumb">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveDestinationImage(item.image_path, item.destination_slug ?? item.destination)}
                        alt={item.image_alt ?? item.destination}
                        loading="lazy"
                      />
                      <span className="departure-dest-tag">{item.destination}</span>
                    </div>
                    <div className="departure-card-body">
                      <h3>{item.tour}</h3>
                      <p className="small-print">
                        {tripDate(item.starts_at, lang)} · {formatDuration(item.duration_minutes, lang)}
                      </p>
                      <div className="departure-action">
                        <strong>{money(item.price_per_passenger_cents, lang)}</strong>
                        <Link className="button button-secondary" href={`/viajes/${item.id}?lang=${lang}`}>
                          {t("Ver salida", "View departure")}
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
