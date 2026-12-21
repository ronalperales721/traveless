import assert from "node:assert/strict";
import test from "node:test";
import { reservationInput } from "../src/lib/reservation-input.ts";

test("reservations accept only departure, 1..8 integer passengers (RN-03) and operation UUID", () => {
  const value = {
    departure_id: "12345678-1234-1234-1234-123456789012",
    passengers: 2,
    operation_key: "12345678-1234-1234-1234-123456789013",
  };
  assert.deepEqual(reservationInput(value), value);
  assert.deepEqual(reservationInput({ ...value, passengers: 8 }), { ...value, passengers: 8 });
  for (const invalid of [
    null,
    [],
    {},
    { ...value, total_cents: 1 },
    { ...value, tourist_id: value.departure_id },
    { ...value, operation_key: "" },
    { ...value, departure_id: "bad" },
    ...[0, -1, 1.5, "2", 9, 2147483648].map((passengers) => ({ ...value, passengers })),
  ]) {
    assert.equal(reservationInput(invalid), null);
  }
});
