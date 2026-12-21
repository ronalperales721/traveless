"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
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
import {
  type CatalogFilters,
  DEFAULT_CATALOG_FILTERS,
  countActiveFilters,
  filterAndSortDepartures,
} from "@/lib/catalog-filter";
import { resolveDestinationImage } from "@/lib/destinations-meta";
import { MAX_PASSENGERS_PER_BOOKING } from "@/lib/reservation-input";
import { JourneyNav, Fare } from "./journey-parts";

type Destination = {
  slug: string;
  name: string;
  description: string;
  image_path?: string;
  image_alt?: string;
};

export function Catalog({
  lang,
  identity,
  role,
}: {
  lang: Lang;
  identity: string | null;
  role: string | null;
}) {
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const router = useRouter();

  const [trips, setTrips] = useState<Departure[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [selected, setSelected] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [filters, setFilters] = useState<CatalogFilters>(DEFAULT_CATALOG_FILTERS);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [visibleCount, setVisibleCount] = useState(6);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState<BookingAttempt | null>(null);
  const [version, setVersion] = useState(0);
  const [nowMs, setNowMs] = useState(0);
  const [availability, setAvailability] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);

  const lock = useRef(false);
  const storageKey = `traveless-booking:${identity}`;

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    Promise.all([
      requestJSON<{ departures: Departure[] }>(`/api/salidas?lang=${lang}`, undefined, controller.signal),
      requestJSON<{ destinations: Destination[] }>(`/api/destinos?lang=${lang}`, undefined, controller.signal),
    ])
      .then(([a, b]) => {
        if (!live) return;
        setTrips(a.departures);
        setDestinations(b.destinations);
        setNowMs(Date.now());
        setError("");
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
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [lang, identity, storageKey, version]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    const controller = new AbortController();
    requestJSON<{ availability: { available_seats: number } }>(
      `/api/salidas?id=${selected}`,
      undefined,
      controller.signal
    )
      .then((r) => {
        if (!live) return;
        const seats = r.availability.available_seats;
        setAvailability(seats);
        setPassengers((prev) =>
          seats > 0 ? Math.min(Math.max(1, prev), Math.min(MAX_PASSENGERS_PER_BOOKING, seats)) : 1
        );
      })
      .catch((e) => {
        if (live) {
          setAvailability(null);
          setNotice(errorMessage(e, lang));
        }
      })
      .finally(() => {
        if (live) setChecking(false);
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [selected, lang, version]);

  const filteredTrips = useMemo(
    () => filterAndSortDepartures(trips, filters, nowMs || Date.parse("2026-01-01T00:00:00Z")),
    [trips, filters, nowMs]
  );

  const visibleTrips = filteredTrips.slice(0, visibleCount);
  const activeFilterCount = countActiveFilters(filters);
  const trip = trips.find((d) => d.id === selected);
  const selectedDestObj = destinations.find((d) => d.name === filters.destination);

  function updateFilter<K extends keyof CatalogFilters>(key: K, value: CatalogFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setVisibleCount(6);
  }

  function clearFilters() {
    setFilters(DEFAULT_CATALOG_FILTERS);
    setVisibleCount(6);
  }

  async function reserve(saved?: BookingAttempt) {
    if (lock.current || !identity) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    let operation = saved;
    try {
      const cappedPassengers = Math.min(Math.max(1, passengers), MAX_PASSENGERS_PER_BOOKING);
      operation =
        operation ??
        readAttempt(sessionStorage, storageKey) ?? {
          departure_id: selected,
          passengers: cappedPassengers,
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

  const maxAllowedSeats = availability !== null ? Math.min(MAX_PASSENGERS_PER_BOOKING, availability) : 1;

  return (
    <main id="contenido" className="page-wrap journey-page" lang={lang}>
      <JourneyNav lang={lang} current="viajes" />

      <div className="catalog-header">
        <div className="journey-heading">
          <span className="pilot-badge">
            {t("SALIDAS VERIFICADAS · LAGO TITICACA", "VERIFIED DEPARTURES · LAKE TITICACA")}
          </span>
          <h1>{t("Elige tu salida al lago.", "Choose your lake departure.")}</h1>
          <p>
            {t(
              "Salidas verificadas con permiso DICAPI vigente y desglose completo de cargos antes de reservar.",
              "Verified departures with valid DICAPI permits and full charge breakdowns before booking."
            )}
          </p>
        </div>
        <div className="catalog-counters" aria-label={t("Resumen del catálogo", "Catalog summary")}>
          <div className="counter-box">
            <strong>{loading ? "—" : filteredTrips.length}</strong>
            <span>{t("Salidas", "Departures")}</span>
          </div>
          <div className="counter-box">
            <strong>{loading ? "—" : destinations.length}</strong>
            <span>{t("Destinos", "Destinations")}</span>
          </div>
        </div>
      </div>

      {attempt && (
        <div className="notice">
          <p>
            {t(
              "Hay una solicitud sin resolver. Reinténtala para recuperar el resultado sin crear otra reserva.",
              "A request is unresolved. Retry it to recover the result without another booking."
            )}
          </p>
          <button disabled={busy} onClick={() => void reserve(attempt)}>
            {t("Recuperar mi reserva", "Recover my booking")}
          </button>
        </div>
      )}

      {!trip && (
        <p role="status" aria-live="polite">
          {notice}
        </p>
      )}

      {loading ? (
        <div className="catalog-skeletons" role="status" aria-label={t("Consultando salidas…", "Loading departures…")}>
          <p className="sr-only">{t("Consultando salidas…", "Loading departures…")}</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-card" aria-hidden="true">
              <div className="skeleton-media" />
              <div className="skeleton-line wide" />
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div role="alert">
          <p>{error}</p>
          <button
            onClick={() => {
              setLoading(true);
              setVersion((v) => v + 1);
            }}
          >
            {t("Reintentar", "Retry")}
          </button>
        </div>
      ) : (
        <>
          <section className="filter-panel" aria-label={t("Filtros de salidas", "Departure filters")}>
            <div className="filter-row-main">
              <div>
                <label htmlFor="search-q">{t("Buscar ruta, isla o lancha", "Search route, island or boat")}</label>
                <input
                  id="search-q"
                  type="search"
                  placeholder={t("Ej. Uros, Taquile, amanecer…", "e.g. Uros, Taquile, morning…")}
                  value={filters.query}
                  onChange={(e) => updateFilter("query", e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="destination">{t("Destino", "Destination")}</label>
                <select
                  id="destination"
                  value={filters.destination}
                  onChange={(e) => updateFilter("destination", e.target.value)}
                >
                  <option value="">{t("Todos los destinos", "All destinations")}</option>
                  {destinations.map((d) => (
                    <option key={d.slug} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sort-by">{t("Ordenar por", "Sort by")}</label>
                <select
                  id="sort-by"
                  value={filters.sort}
                  onChange={(e) => updateFilter("sort", e.target.value as CatalogFilters["sort"])}
                >
                  <option value="soonest">{t("Más próximas primero", "Soonest first")}</option>
                  <option value="price_asc">{t("Menor precio (S/)", "Lowest price (PEN)")}</option>
                  <option value="price_desc">{t("Mayor precio (S/)", "Highest price (PEN)")}</option>
                  <option value="duration_asc">{t("Menor duración", "Shortest duration")}</option>
                </select>
              </div>
            </div>

            <div className="filter-toolbar">
              <div className="chip-group" role="group" aria-label={t("Fecha rápida", "Quick date")}>
                {(
                  [
                    ["all", t("Cualquier fecha", "Any date")],
                    ["today", t("Hoy", "Today")],
                    ["tomorrow", t("Mañana", "Tomorrow")],
                    ["range", t("Rango", "Date range")],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className="button-secondary chip-btn"
                    aria-pressed={filters.datePreset === val}
                    onClick={() => updateFilter("datePreset", val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="toolbar-right">
                <button
                  type="button"
                  className="button-secondary chip-btn"
                  aria-expanded={showAdvanced}
                  onClick={() => setShowAdvanced((v) => !v)}
                >
                  {showAdvanced
                    ? t("Ocultar filtros avanzados", "Hide advanced filters")
                    : t("Más filtros", "More filters")}
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </button>
                {activeFilterCount > 0 && (
                  <button type="button" className="button-secondary chip-btn" onClick={clearFilters}>
                    {t("Limpiar filtros", "Clear filters")}
                  </button>
                )}
                <div className="view-toggle" role="group" aria-label={t("Modo de vista", "View mode")}>
                  <button
                    type="button"
                    className="button-secondary chip-btn"
                    aria-pressed={viewMode === "grid"}
                    onClick={() => setViewMode("grid")}
                  >
                    {t("Rejilla", "Grid")}
                  </button>
                  <button
                    type="button"
                    className="button-secondary chip-btn"
                    aria-pressed={viewMode === "list"}
                    onClick={() => setViewMode("list")}
                  >
                    {t("Lista", "List")}
                  </button>
                </div>
              </div>
            </div>

            {filters.datePreset === "range" && (
              <div className="filter-advanced-grid">
                <div>
                  <label htmlFor="date-from">{t("Desde fecha", "From date")}</label>
                  <input
                    id="date-from"
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => updateFilter("dateFrom", e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="date-to">{t("Hasta fecha", "To date")}</label>
                  <input
                    id="date-to"
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => updateFilter("dateTo", e.target.value)}
                  />
                </div>
              </div>
            )}

            {showAdvanced && (
              <div className="filter-advanced-grid">
                <div>
                  <label htmlFor="time-band">{t("Franja horaria (Perú)", "Time of day (Peru)")}</label>
                  <select
                    id="time-band"
                    value={filters.timeBand}
                    onChange={(e) => updateFilter("timeBand", e.target.value as CatalogFilters["timeBand"])}
                  >
                    <option value="all">{t("Todo el día", "All day")}</option>
                    <option value="morning">{t("Mañana (05:00–11:59)", "Morning (05:00–11:59)")}</option>
                    <option value="afternoon">{t("Tarde (12:00–17:59)", "Afternoon (12:00–17:59)")}</option>
                    <option value="evening">{t("Noche (18:00–04:59)", "Evening (18:00–04:59)")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="boat-kind">{t("Tipo de embarcación", "Vessel type")}</label>
                  <select
                    id="boat-kind"
                    value={filters.boatKind}
                    onChange={(e) => updateFilter("boatKind", e.target.value as CatalogFilters["boatKind"])}
                  >
                    <option value="all">{t("Todas", "All")}</option>
                    <option value="normal">{t("Lancha normal", "Standard boat")}</option>
                    <option value="fast">{t("Lancha rápida", "Fast boat")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="duration-band">{t("Duración", "Duration")}</label>
                  <select
                    id="duration-band"
                    value={filters.duration}
                    onChange={(e) => updateFilter("duration", e.target.value as CatalogFilters["duration"])}
                  >
                    <option value="all">{t("Cualquier duración", "Any duration")}</option>
                    <option value="short">{t("Hasta 3 h", "Up to 3 hrs")}</option>
                    <option value="half">{t("3 h a 6 h (medio día)", "3–6 hrs (half day)")}</option>
                    <option value="full">{t("Más de 6 h (día completo)", "Over 6 hrs (full day)")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="charge-type">{t("Tipo de cargos", "Charge structure")}</label>
                  <select
                    id="charge-type"
                    value={filters.chargeType}
                    onChange={(e) => updateFilter("chargeType", e.target.value as CatalogFilters["chargeType"])}
                  >
                    <option value="all">{t("Todos los desgloses", "All breakdowns")}</option>
                    <option value="included_only">{t("Solo incluidos (sin extras)", "Included only")}</option>
                    <option value="has_external">{t("Con cargos externos declarados", "With declared external charges")}</option>
                    <option value="has_optional">{t("Con servicios opcionales", "With optional services")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="price-min">{t("Precio mín. (S/)", "Min price (PEN)")}</label>
                  <input
                    id="price-min"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={filters.minPricePen}
                    onChange={(e) => updateFilter("minPricePen", e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="price-max">{t("Precio máx. (S/)", "Max price (PEN)")}</label>
                  <input
                    id="price-max"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="200"
                    value={filters.maxPricePen}
                    onChange={(e) => updateFilter("maxPricePen", e.target.value)}
                  />
                </div>
              </div>
            )}
          </section>

          {selectedDestObj && (
            <div className="destination-banner">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveDestinationImage(selectedDestObj.image_path, selectedDestObj.slug)}
                alt={selectedDestObj.image_alt ?? selectedDestObj.name}
              />
              <div>
                <h2>{selectedDestObj.name}</h2>
                <p>{selectedDestObj.description}</p>
              </div>
            </div>
          )}

          <div className="journey-columns">
            <section aria-label={t("Salidas disponibles", "Available departures")}>
              {filteredTrips.length === 0 ? (
                <div className="notice">
                  <p>
                    {t(
                      "No hay salidas publicadas que coincidan con estos filtros. Prueba otra combinación o limpia los filtros.",
                      "No published departures match these filters. Try another combination or clear filters."
                    )}
                  </p>
                  {activeFilterCount > 0 && (
                    <button type="button" className="button-secondary" onClick={clearFilters}>
                      {t("Limpiar filtros", "Clear filters")}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <ul className={`departure-list ${viewMode === "grid" ? "departure-grid" : "departure-rows"}`}>
                    {visibleTrips.map((d) => {
                      const imgSrc = resolveDestinationImage(d.image_path, d.destination_slug ?? d.destination);
                      const soldOut = d.available_seats === 0;
                      const boatLabel =
                        d.boat_kind === "fast"
                          ? t("Lancha rápida", "Fast boat")
                          : t("Lancha normal", "Standard boat");
                      return (
                        <li
                          key={d.id}
                          className={`departure-card ${selected === d.id ? "selected" : ""} ${soldOut ? "sold-out" : ""}`}
                        >
                          <div className="departure-thumb">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={imgSrc} alt={d.image_alt ?? d.destination} loading="lazy" />
                            <span className="departure-dest-tag">{d.destination}</span>
                            {soldOut && (
                              <span className="status-tag urgent">{t("AGOTADA", "SOLD OUT")}</span>
                            )}
                          </div>
                          <div className="departure-card-body">
                            <h2>{d.tour}</h2>
                            <p className="departure-meta-line">
                              <time dateTime={d.starts_at}>{tripDate(d.starts_at, lang)}</time> ·{" "}
                              {t("hora de Perú", "Peru time")}
                            </p>
                            <div className="departure-specs">
                              <span className="spec-pill">{formatDuration(d.duration_minutes, lang)}</span>
                              <span className="spec-pill">{boatLabel}</span>
                              {typeof d.available_seats === "number" && (
                                <span className={`spec-pill ${soldOut ? "urgent" : ""}`}>
                                  {soldOut
                                    ? t("Sin cupos", "No seats")
                                    : `${d.available_seats} ${t("cupos", "seats")}`}
                                </span>
                              )}
                            </div>
                            <div className="departure-action">
                              <strong>
                                {money(d.price_per_passenger_cents, lang)}{" "}
                                <span>{t("/ persona", "/ person")}</span>
                              </strong>
                              <div className="action-row">
                                <Link
                                  className="button button-secondary"
                                  href={`/viajes/${d.id}?lang=${lang}`}
                                >
                                  {t("Ver detalle", "Full details")}
                                </Link>
                                <button
                                  type="button"
                                  aria-pressed={selected === d.id}
                                  disabled={busy || !!attempt || soldOut}
                                  onClick={() => {
                                    setSelected(d.id);
                                    setAvailability(null);
                                    setChecking(true);
                                    setNotice("");
                                    if (selected === d.id) setVersion((v) => v + 1);
                                    document.getElementById("booking-title")?.scrollIntoView({ block: "start" });
                                  }}
                                >
                                  {soldOut ? t("Agotada", "Sold out") : t("Reservar rápido", "Quick book")}
                                </button>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {visibleTrips.length < filteredTrips.length && (
                    <div className="booking-more">
                      <p className="small-print">
                        {t("Mostrando", "Showing")} {visibleTrips.length} {t("de", "of")}{" "}
                        {filteredTrips.length} {t("salidas", "departures")}
                      </p>
                      <button
                        type="button"
                        className="button-secondary"
                        onClick={() => setVisibleCount((c) => c + 6)}
                      >
                        {t("Ver más salidas", "Show more departures")}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="booking-leaf" aria-labelledby="booking-title">
              <h2 id="booking-title">{t("Tu página de viaje", "Your trip page")}</h2>
              {!trip ? (
                <p>
                  {t(
                    "Selecciona una salida con «Reservar rápido» o abre su ficha completa para revisar embarcación, permiso DICAPI y desglose de cargos.",
                    "Choose a departure with “Quick book” or open full details to review the vessel, DICAPI permit and charge breakdown."
                  )}
                </p>
              ) : (
                <>
                  <p role="status" aria-live="polite">
                    {notice}
                  </p>
                  <h3>{trip.tour}</h3>
                  <p>
                    {trip.destination} · {formatDuration(trip.duration_minutes, lang)} ·{" "}
                    {trip.boat_kind === "fast"
                      ? t("Lancha rápida", "Fast boat")
                      : t("Lancha normal", "Standard boat")}
                    <br />
                    {tripDate(trip.starts_at, lang)} — {t("Hasta", "Until")} {tripDate(trip.ends_at, lang)} ·{" "}
                    {t("Perú", "Peru")}
                  </p>
                  <p>
                    <Link href={`/viajes/${trip.id}?lang=${lang}`}>
                      {t("Abrir ficha completa y equipamiento →", "Open full trip sheet & equipment →")}
                    </Link>
                  </p>
                  <Fare charges={trip.charges} lang={lang} />
                  <p className="small-print">
                    {trip.external_costs_notice} {t("Importes por persona.", "Amounts per person.")}
                  </p>
                  <p role="status">
                    {checking
                      ? t("Comprobando cupos…", "Checking seats…")
                      : availability === null
                      ? t(
                          "No se pudo comprobar disponibilidad. Actualiza para reintentar.",
                          "Availability unavailable. Refresh to retry."
                        )
                      : availability === 0
                      ? t("Salida agotada en este momento.", "This departure is currently sold out.")
                      : `${availability} ${t(
                          "cupos disponibles al consultar. Se confirman al reservar.",
                          "seats available when checked. Confirmed when booking."
                        )}`}
                  </p>
                  {!identity ? (
                    <Link className="button" href={`/acceso?lang=${lang}`}>
                      {t("Inicia sesión para reservar", "Sign in to book")}
                    </Link>
                  ) : role !== "tourist" ? (
                    <p>{t("Reserva desde una cuenta de turista.", "Use a tourist account to book.")}</p>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void reserve();
                      }}
                    >
                      <label htmlFor="passengers">
                        {t(
                          `Pasajeros del grupo (1 a ${MAX_PASSENGERS_PER_BOOKING})`,
                          `Passengers in your group (1 to ${MAX_PASSENGERS_PER_BOOKING})`
                        )}
                      </label>
                      <input
                        id="passengers"
                        type="number"
                        min="1"
                        max={Math.max(1, maxAllowedSeats)}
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
                        {t("Total incluido estimado", "Estimated included total")}{" "}
                        <strong>{money(trip.price_per_passenger_cents * passengers, lang)}</strong>
                      </p>
                      <p className="small-print">
                        {t(
                          "El servidor calcula y guarda el importe definitivo. Tendrás 15 minutos con reloj visible para confirmar tu pago.",
                          "The server calculates and saves the final amount. You have 15 minutes with a live countdown to complete your payment."
                        )}
                      </p>
                      <button disabled={busy || !!attempt || checking || !availability}>
                        {busy
                          ? t("Reservando…", "Booking…")
                          : t("Reservar cupos y pasar a pago", "Book seats & review payment")}
                      </button>
                    </form>
                  )}
                  <button
                    className="button-secondary refresh-seats"
                    disabled={busy}
                    onClick={() => {
                      setChecking(true);
                      setVersion((v) => v + 1);
                    }}
                  >
                    {t("Actualizar disponibilidad", "Refresh availability")}
                  </button>
                </>
              )}
            </section>
          </div>

          <section className="info-band" aria-labelledby="before-sailing-title">
            <h2 id="before-sailing-title">{t("Antes de salir al lago", "Before heading onto the lake")}</h2>
            <div className="info-grid-4">
              <article>
                <h3>{t("Altitud y clima (3 812 m)", "Altitude & weather (3,812 m)")}</h3>
                <p>
                  {t(
                    "Lleva agua, bloqueador solar y cortaviento. El clima lacustre cambia rápido en la tarde.",
                    "Bring water, sunscreen and a windproof jacket. Lake weather changes quickly in the afternoon."
                  )}
                </p>
              </article>
              <article>
                <h3>{t("Permisos DICAPI verificados", "Verified DICAPI permits")}</h3>
                <p>
                  {t(
                    "Solo se publican embarcaciones con permiso aprobado vigente y equipamiento declarado.",
                    "Only vessels with approved active permits and declared safety gear appear here."
                  )}
                </p>
              </article>
              <article>
                <h3>{t("Sin cargos ocultos", "No hidden fees")}</h3>
                <p>
                  {t(
                    "Diferenciamos lo incluido en el pasaje de los gastos externos (balsas de totora, ingresos o almuerzos).",
                    "Included fare items are separated from external costs (reed rafts, entry fees or meals)."
                  )}
                </p>
              </article>
              <article>
                <h3>{t("Embarque sin internet", "Offline pier boarding")}</h3>
                <p>
                  {t(
                    "Tu ticket QR colectivo no contiene datos personales y el operador lo valida incluso sin señal.",
                    "Your collective QR ticket holds zero personal data and works offline at the pier."
                  )}
                </p>
              </article>
            </div>
          </section>

          <section className="journey-note" aria-labelledby="how-booking-works">
            <h2 id="how-booking-works">
              {t("Cómo funciona tu reserva", "How your booking works")}
            </h2>
            <ol className="steps">
              <li>
                <strong>{t("Elige y reserva hasta 8 cupos", "Pick & book up to 8 seats")}</strong>
                <span>
                  {t(
                    "Bloqueamos tus asientos por 15 minutos reales mientras revisas el desglose.",
                    "We hold your seats for 15 server-enforced minutes while you review the fare."
                  )}
                </span>
              </li>
              <li>
                <strong>{t("Confirma tu pago", "Confirm your payment")}</strong>
                <span>
                  {t(
                    "Completa el pago de forma segura y sigue la verificación del servidor en tiempo real.",
                    "Complete your payment securely and track live server confirmation."
                  )}
                </span>
              </li>
              <li>
                <strong>{t("Embarca con QR y reseña", "Board with QR & review")}</strong>
                <span>
                  {t(
                    "Presenta tu QR colectivo en el muelle; al cerrar el viaje podrás dejar una reseña verificada.",
                    "Show your collective QR at the pier; once completed, submit a verified review."
                  )}
                </span>
              </li>
            </ol>
          </section>
        </>
      )}
    </main>
  );
}
