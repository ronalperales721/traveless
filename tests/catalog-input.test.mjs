import assert from "node:assert/strict";
import test from "node:test";
import {tourInput,departureInput} from "../src/lib/catalog-input.ts";
test("catalog validates money, ownership fields and explicit timezone",()=>{
  const tour={destination_slug:"demo-taquile",name_es:" Demo ",name_en:"Demo",duration_minutes:120};
  assert.equal(tourInput(tour).name_es,"Demo");
  assert.equal(tourInput({...tour,owner_id:"spoof"}),null);
  assert.equal(tourInput({...tour,duration_minutes:0}),null);
  const id="00000000-0000-4000-8000-000000000001";
  const included={kind:"included",label_es:"Viaje",label_en:"Trip",amount_cents:1250};
  const value={tour_id:id,boat_id:id,starts_at:"2099-01-01T10:00:00-05:00",capacity:10,charges:[included,{...included,kind:"external",amount_cents:null}],published:true};
  assert.ok(departureInput(value));
  for (const patch of [{starts_at:"2099-01-01T10:00:00"},{capacity:0},{published:"true"},{total_cents:1},{owner_id:id}]) assert.equal(departureInput({...value,...patch}),null);
  for (const cents of [-1,1.5,"1250",null,2147483648]) assert.equal(departureInput({...value,charges:[{...included,amount_cents:cents}]}),null);
  assert.equal(departureInput({...value,charges:[{...included,kind:"external"}]}),null);
  assert.equal(departureInput({...value,charges:[{...included,amount_cents:2147483647},included]}),null);
});
