import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CATALOG_FILTERS,
  countActiveFilters,
  filterAndSortDepartures,
} from "../src/lib/catalog-filter.ts";
import {
  bookingCode,
  formatChargeAmount,
  formatCountdown,
  formatDuration,
} from "../src/lib/journey.ts";
import {
  DESTINATIONS_META,
  destinationMetaFor,
  resolveDestinationImage,
} from "../src/lib/destinations-meta.ts";

const nowMs = Date.parse("2026-12-20T13:00:00Z"); // 08:00 Peru

const fixtures = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    starts_at: "2026-12-20T14:00:00Z", // 09:00 Peru (today, morning)
    ends_at: "2026-12-20T17:00:00Z",
    tour: "Travesía Uros",
    destination: "Islas Flotantes de los Uros",
    destination_slug: "demo-uros",
    duration_minutes: 180,
    boat_kind: "normal",
    boat_name: "Lancha Titicaca I",
    price_per_passenger_cents: 3500,
    charges: [
      { kind: "included", label_es: "Navegación", label_en: "Boat", amount_cents: 3500 },
      { kind: "external", label_es: "Ingreso", label_en: "Entry", amount_cents: 1000 },
    ],
    external_costs_notice: "",
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    starts_at: "2026-12-21T19:00:00Z", // 14:00 Peru (tomorrow, afternoon)
    ends_at: "2026-12-22T01:00:00Z",
    tour: "Taquile Express",
    destination: "Isla Taquile",
    destination_slug: "demo-taquile",
    duration_minutes: 360,
    boat_kind: "fast",
    boat_name: "Lancha Rápida Taquile",
    price_per_passenger_cents: 6500,
    charges: [
      { kind: "included", label_es: "Navegación rápida", label_en: "Fast boat", amount_cents: 6500 },
      { kind: "optional", label_es: "Almuerzo", label_en: "Lunch", amount_cents: null },
    ],
    external_costs_notice: "",
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    starts_at: "2026-12-23T00:00:00Z", // 19:00 Peru (evening)
    ends_at: "2026-12-23T08:00:00Z",
    tour: "Amantaní Vivencial",
    destination: "Isla Amantaní",
    destination_slug: "demo-amantani",
    duration_minutes: 480,
    boat_kind: "normal",
    boat_name: "Lancha Pachatata",
    price_per_passenger_cents: 9000,
    charges: [{ kind: "included", label_es: "Paquete completo", label_en: "Full fare", amount_cents: 9000 }],
    external_costs_notice: "",
  },
];

test("RF-07 multi-criteria catalog filter and sort handle all criteria accurately", () => {
  assert.equal(countActiveFilters(DEFAULT_CATALOG_FILTERS), 0);
  assert.deepEqual(
    filterAndSortDepartures(fixtures, DEFAULT_CATALOG_FILTERS, nowMs).map((d) => d.id),
    fixtures.map((d) => d.id)
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, query: "pachatata" }, nowMs).map((d) => d.id),
    [fixtures[2].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, datePreset: "today" }, nowMs).map((d) => d.id),
    [fixtures[0].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, datePreset: "tomorrow" }, nowMs).map((d) => d.id),
    [fixtures[1].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, timeBand: "afternoon" }, nowMs).map((d) => d.id),
    [fixtures[1].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, boatKind: "fast" }, nowMs).map((d) => d.id),
    [fixtures[1].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, minPricePen: "40", maxPricePen: "70" }, nowMs).map((d) => d.id),
    [fixtures[1].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, duration: "full" }, nowMs).map((d) => d.id),
    [fixtures[2].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, chargeType: "included_only" }, nowMs).map((d) => d.id),
    [fixtures[2].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, chargeType: "has_optional" }, nowMs).map((d) => d.id),
    [fixtures[1].id]
  );
  assert.deepEqual(
    filterAndSortDepartures(fixtures, { ...DEFAULT_CATALOG_FILTERS, sort: "price_desc" }, nowMs).map((d) => d.id),
    [fixtures[2].id, fixtures[1].id, fixtures[0].id]
  );
});

test("null charges render 'Por confirmar', countdown formats MM:SS, and all 4 destinations have verified photography", () => {
  assert.equal(formatChargeAmount(null, "es"), "Por confirmar");
  assert.equal(formatChargeAmount(null, "en"), "To be confirmed");
  assert.match(formatChargeAmount(4500, "es", 2), /90/);

  const cd = formatCountdown("2026-12-20T13:14:05Z", nowMs);
  assert.equal(cd.expired, false);
  assert.equal(cd.text, "14:05");
  assert.equal(formatCountdown("2026-12-20T12:59:59Z", nowMs).expired, true);

  assert.equal(bookingCode("1234abcd-0000-4000-8000-000000000001"), "TRV-1234ABCD");
  assert.equal(formatDuration(240, "es"), "4 h");
  assert.equal(formatDuration(195, "en"), "3 h 15 min");

  assert.deepEqual(Object.keys(DESTINATIONS_META).sort(), [
    "demo-amantani",
    "demo-llachon",
    "demo-taquile",
    "demo-uros",
  ]);
  assert.equal(resolveDestinationImage("/images/destinations/demo.svg", "demo-uros"), "/images/titicaca/uros.webp");
  assert.equal(destinationMetaFor("Islas Flotantes de los Uros").slug, "demo-uros");
});
