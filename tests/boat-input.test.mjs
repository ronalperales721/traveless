import assert from "node:assert/strict";
import test from "node:test";
import { boatInput } from "../src/lib/boat-input.ts";

test("boats reject invalid capacity, equipment and ownership injection", () => {
  const valid = { name: " Demo ", capacity: 12, kind: "normal", life_jackets: 12, oxygen: true, radio: false };
  assert.deepEqual(boatInput(valid), { ...valid, name: "Demo" });
  assert.equal(boatInput({ ...valid, kind: "fast" }).kind, "fast");
  for (const patch of [{ capacity: 0 }, { capacity: -1 }, { capacity: 1.2 }, { capacity: "12" },
    { capacity: 2147483648 }, { life_jackets: -1 }, { life_jackets: 1.2 }, { oxygen: "true" },
    { radio: null }, { name: " " }, { name: "a".repeat(121) }, { kind: "other" }, { owner_id: "someone" }]) {
    assert.equal(boatInput({ ...valid, ...patch }), null);
  }
  for (const input of [null, [], {}, true]) assert.equal(boatInput(input), null);
});
