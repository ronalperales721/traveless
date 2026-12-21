import assert from "node:assert/strict";
import test from "node:test";
import { paymentInput, simulatorEnabled } from "../src/lib/payment-input.ts";
test("simulator fails closed outside explicit development and rejects identity/amount injection",()=>{
  const env={NODE_ENV:"development",ENABLE_PAYMENT_SIMULATOR:"true",PAYMENT_SIMULATOR_PROJECT_REF:"demo",NEXT_PUBLIC_SUPABASE_URL:"https://demo.supabase.co"};
  assert.equal(simulatorEnabled(env),true);
  for (const patch of [{NODE_ENV:"production"},{NODE_ENV:undefined},{VERCEL_ENV:"production"},{ENABLE_PAYMENT_SIMULATOR:"false"},{PAYMENT_SIMULATOR_PROJECT_REF:""},{NEXT_PUBLIC_SUPABASE_URL:"https://other.supabase.co"}]) assert.equal(simulatorEnabled({...env,...patch}),false);
  const body={reservation_id:"12345678-1234-1234-1234-123456789012",event_id:"12345678-1234-1234-1234-123456789013",decision:"approved"};
  assert.deepEqual(paymentInput(body),body);
  for(const value of [null,{},[],{...body,decision:["approved"]},{...body,decision:"paid"},{...body,event_id:"x"},{...body,amount_cents:1},{...body,tourist_id:body.reservation_id}]) assert.equal(paymentInput(value),null);
});
