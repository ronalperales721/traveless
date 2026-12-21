import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import {
  boatHasApprovedPermit,
  buildDeparturePayload,
  canCompleteDeparture,
  computeReadiness,
  departureStatusLabel,
  duplicateDepartureDefaults,
  filterOperatorDepartures,
  penToCents,
  peruDateTimeToIso,
} from "../src/lib/operator-panel.ts";

const tourId = "11111111-1111-4111-8111-111111111111";
const boatId = "22222222-2222-4222-8222-222222222222";

test("operator date, money, permit and completion helpers enforce exact boundaries", () => {
  assert.equal(peruDateTimeToIso("2026-12-28", "08:30"), "2026-12-28T08:30:00-05:00");
  assert.equal(peruDateTimeToIso("2026-02-30", "08:00"), null);
  assert.equal(peruDateTimeToIso("2026-12-28", "24:00"), null);

  assert.equal(penToCents("45"), 4500);
  assert.equal(penToCents("19.99"), 1999);
  assert.equal(penToCents("12,5"), 1250);
  assert.equal(penToCents("-1"), null);
  assert.equal(penToCents("12.345"), null);

  const permits = [
    { id: "p1", boat_id: boatId, expires_on: "2027-01-01", mime_type: "image/png", byte_size: 100, status: "approved", created_at: "", reviewed_at: "" },
    { id: "p2", boat_id: "other", expires_on: "2029-12-31", mime_type: "image/png", byte_size: 100, status: "pending", created_at: "", reviewed_at: null },
  ];
  assert.equal(boatHasApprovedPermit(boatId, permits, "2027-01-01"), true);
  assert.equal(boatHasApprovedPermit(boatId, permits, "2027-01-02"), false);
  assert.equal(boatHasApprovedPermit("other", permits, "2026-12-20"), false);

  const now = Date.parse("2026-12-25T15:00:00Z");
  const ended = { id: "d1", tour_id: tourId, boat_id: boatId, starts_at: "2026-12-25T10:00:00Z", ends_at: "2026-12-25T14:00:00Z", capacity: 10, charges: [], total_cents: 1000, published: true, completed_at: null };
  assert.equal(canCompleteDeparture(ended, now), true);
  assert.equal(departureStatusLabel(ended, now), "Finalizada (por completar)");
  assert.equal(canCompleteDeparture({ ...ended, completed_at: "2026-12-25T14:30:00Z" }, now), false);
  assert.equal(departureStatusLabel({ ...ended, completed_at: "2026-12-25T14:30:00Z" }, now), "Completada");
  assert.equal(departureStatusLabel({ ...ended, published: false }, now), "Borrador");
});

test("buildDeparturePayload produces valid API payloads and rejects invalid schedules or fares", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  const ok = buildDeparturePayload({
    tourId,
    boatId,
    date: "2026-12-28",
    time: "08:00",
    capacity: 10,
    published: true,
    nowMs: now,
    charges: [
      { id: "1", kind: "included", label_es: "Navegación", label_en: "", amount_pen: "45.50" },
      { id: "2", kind: "optional", label_es: "Almuerzo", label_en: "Lunch", amount_pen: "" },
    ],
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.includedCents, 4550);
    assert.equal(ok.payload.starts_at, "2026-12-28T08:00:00-05:00");
    assert.deepEqual(ok.payload.charges, [
      { kind: "included", label_es: "Navegación", label_en: "Navegación", amount_cents: 4550 },
      { kind: "optional", label_es: "Almuerzo", label_en: "Lunch", amount_cents: null },
    ]);
  }

  const past = buildDeparturePayload({
    tourId,
    boatId,
    date: "2026-12-19",
    time: "08:00",
    capacity: 10,
    published: true,
    nowMs: now,
    charges: [{ id: "1", kind: "included", label_es: "Bote", label_en: "Boat", amount_pen: "10" }],
  });
  assert.equal(past.ok, false);

  const noIncluded = buildDeparturePayload({
    tourId,
    boatId,
    date: "2026-12-28",
    time: "08:00",
    capacity: 10,
    published: true,
    nowMs: now,
    charges: [{ id: "1", kind: "external", label_es: "Balsa", label_en: "Raft", amount_pen: "15" }],
  });
  assert.equal(noIncluded.ok, false);
});

test("OperatorPanel renders accessible navigation and section controls", async () => {
  const require = createRequire(import.meta.url);
  const fileUrl = (p) => pathToFileURL(require.resolve(p)).href;
  let source = await readFile(new URL("../src/app/operador/panel.tsx", import.meta.url), "utf8");
  for (const [from, to] of [
    ["react", fileUrl("react")],
    ["next/link", fileUrl("next/link")],
    ["@/lib/journey", new URL("../src/lib/journey.ts", import.meta.url).href],
    ["@/lib/operator-panel", new URL("../src/lib/operator-panel.ts", import.meta.url).href],
  ]) {
    source = source.replaceAll(`"${from}"`, JSON.stringify(to)).replaceAll(`'${from}'`, JSON.stringify(to));
  }
  const js = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled = `import React from ${JSON.stringify(fileUrl("react"))};\n${js}`;
  const { OperatorPanel } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
  const html = renderToStaticMarkup(React.createElement(OperatorPanel, { identity: tourId }));
  assert.match(html, /Tus salidas y flota\./);
  assert.match(html, /href="\/embarque\.html"/);
  assert.match(html, /href="\/viajes"/);
  assert.match(html, /Salidas \(0\)/);
  assert.match(html, /Tours \(0\)/);
  assert.match(html, /Embarcaciones y permisos \(0\)/);
});

test("operator readiness strip (RF-21), 5 departure tabs (RF-22) and duplication (RF-23)", () => {
  const now = Date.parse("2026-12-25T15:00:00Z");
  const base = {
    tour_id: tourId,
    boat_id: boatId,
    capacity: 12,
    charges: [{ kind: "included", label_es: "Bote", label_en: "Boat", amount_cents: 4500 }],
    total_cents: 4500,
  };
  const list = [
    { ...base, id: "to-comp", starts_at: "2026-12-25T10:00:00Z", ends_at: "2026-12-25T14:00:00Z", published: true, completed_at: null },
    { ...base, id: "upcoming", starts_at: "2026-12-26T13:00:00Z", ends_at: "2026-12-26T17:00:00Z", published: true, completed_at: null },
    { ...base, id: "draft", starts_at: "2026-12-27T13:00:00Z", ends_at: "2026-12-27T17:00:00Z", published: false, completed_at: null },
    { ...base, id: "done", starts_at: "2026-12-24T10:00:00Z", ends_at: "2026-12-24T14:00:00Z", published: true, completed_at: "2026-12-24T15:00:00Z" },
  ];
  assert.deepEqual(filterOperatorDepartures(list, "to_complete", now).map((d) => d.id), ["to-comp"]);
  assert.deepEqual(filterOperatorDepartures(list, "upcoming", now).map((d) => d.id), ["upcoming"]);
  assert.deepEqual(filterOperatorDepartures(list, "drafts", now).map((d) => d.id), ["draft"]);
  assert.deepEqual(filterOperatorDepartures(list, "completed", now).map((d) => d.id), ["done"]);
  assert.equal(filterOperatorDepartures(list, "all", now).length, 4);

  const dup = duplicateDepartureDefaults(list[1], now);
  assert.equal(dup.date, "2026-12-27");
  assert.equal(dup.time, "08:00");
  assert.equal(dup.charges[0].amount_pen, "45.00");

  const readiness = computeReadiness(
    [{ id: boatId, name: "Lancha", capacity: 12, kind: "normal", life_jackets: 14, oxygen: true, radio: true }],
    [{ id: "p1", boat_id: boatId, expires_on: "2027-01-01", mime_type: "image/png", byte_size: 100, status: "approved", created_at: "", reviewed_at: "" }],
    [{ id: tourId, destination_slug: "demo-uros", name_es: "Uros", name_en: "Uros", duration_minutes: 180 }],
    [{ slug: "demo-uros", name: "Uros", description: "" }],
    "2026-12-25"
  );
  assert.equal(readiness.permitReady, true);
  assert.equal(readiness.tourReady, true);
  assert.equal(readiness.destinationReady, true);
});
