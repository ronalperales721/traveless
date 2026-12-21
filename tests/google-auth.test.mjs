import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { googleChallenge, googleCredential, googleNonceSeconds } from "../src/lib/google-auth.ts";

test("Google exchange binds the credential to a fresh server challenge and rejects injected fields", () => {
  const challenge = googleChallenge();
  assert.equal(challenge.hash, createHash("sha256").update(challenge.nonce).digest("hex"));
  assert.notEqual(googleChallenge().nonce, challenge.nonce);
  assert.notEqual(challenge.hash, challenge.nonce);
  const body = {credential:"header.payload.signature"};
  assert.deepEqual(googleCredential(body,challenge.nonce),{provider:"google",token:body.credential,nonce:challenge.nonce});
  for (const value of [null, [], {}, {credential:2}, {...body,role:"administrator"}, {...body,nonce:challenge.nonce}, {credential:"not-a-jwt"}, {credential:"a".repeat(16001)}]) {
    assert.equal(googleCredential(value,challenge.nonce),null);
  }
  for (const nonce of [undefined,"",challenge.hash,`${Date.now()-googleNonceSeconds*1000}.${"a".repeat(64)}`,`${Date.now()+60000}.${"a".repeat(64)}`]) {
    assert.equal(googleCredential(body,nonce),null);
  }
});
