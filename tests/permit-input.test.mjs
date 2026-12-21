import assert from "node:assert/strict";
import test from "node:test";
import {validPermitDate,validPermitBytes,boundedBody,maxPermitBytes} from "../src/lib/permit-input.ts";

test("permit boundaries reject spoofed types, oversized streams and invalid dates", async () => {
  assert.equal(validPermitDate("2028-02-29"),true);
  for (const date of [null,"2027-02-29","2026-04-31","infinity","2026-1-1","1899-12-31"]) assert.equal(validPermitDate(date),false);
  const pdf = new TextEncoder().encode("%PDF-1.4\nTest");
  assert.equal(validPermitBytes(pdf,"application/pdf"),true);
  assert.equal(validPermitBytes(pdf,"image/png"),false);
  assert.equal(validPermitBytes(pdf,"text/html"),false);
  assert.equal(validPermitBytes(new Uint8Array(),"application/pdf"),false);
  assert.equal(validPermitBytes(new Uint8Array([255,216,255,224]),"image/jpeg"),true);
  assert.equal(validPermitBytes(new Uint8Array([137,80,78,71,13,10,26,10]),"image/png"),true);
  const large = new Uint8Array(maxPermitBytes + 1); large.set(pdf);
  assert.equal(validPermitBytes(large,"application/pdf"),false);
  assert.equal(await boundedBody(new Request("http://test",{method:"POST",body:large}),maxPermitBytes),null);
  assert.deepEqual(await boundedBody(new Request("http://test",{method:"POST",body:pdf}),maxPermitBytes),pdf);
});
