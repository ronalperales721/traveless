import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { boardingInput } from "../src/lib/boarding-input.ts";

test("boarding accepts bounded UUID events only, never client identities or timestamps", () => {
  const event={event_id:randomUUID(),ticket_code:randomUUID()};
  const input={departure_id:randomUUID(),events:[event]};
  assert.deepEqual(boardingInput(input),input);
  for(const value of [null,[],{}, {...input,owner_id:randomUUID()}, {...input,departure_id:"invalid"},
    {...input,events:[]}, {...input,events:Array(101).fill(event)}, {...input,events:[null]},
    {...input,events:[{...event,boarded_at:"2020-01-01"}]}, {...input,events:[{...event,event_id:3}]},
    {...input,events:[{...event,ticket_code:"invalid"}]}]) assert.equal(boardingInput(value),null);
  // Repeated events are valid: PostgreSQL resolves replays and conflicting mappings.
  assert.ok(boardingInput({...input,events:[event,event]}));
});
