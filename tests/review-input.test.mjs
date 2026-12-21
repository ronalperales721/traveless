import assert from 'node:assert/strict';
import test from 'node:test';
import {completionInput,reviewInput} from '../src/lib/review-input.ts';
const id='12345678-1234-1234-1234-123456789012';
test('completion and reviews reject identity injection, invalid scores and oversized comments',()=>{
  assert.deepEqual(completionInput({departure_id:id}),{departure_id:id});
  for(const input of [null,[],{}, {departure_id:'bad'},{departure_id:id,completed_at:'now'}])assert.equal(completionInput(input),null);
  const valid={reservation_id:id,rating:5,comment:'<script>alert(1)</script>'};
  assert.deepEqual(reviewInput(valid),valid);
  assert.ok(reviewInput({...valid,comment:''}));
  assert.ok(reviewInput({...valid,comment:'🛶'.repeat(2000)}));
  for(const input of [null,[],{}, {...valid,rating:0},{...valid,rating:6},{...valid,rating:1.5},
    {...valid,rating:'5'},{...valid,comment:null},{...valid,comment:'x'.repeat(2001)},
    {...valid,comment:'\u0000'},{...valid,reservation_id:'bad'},{...valid,tourist_id:id}])assert.equal(reviewInput(input),null);
});
