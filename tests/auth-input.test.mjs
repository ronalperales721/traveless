import assert from "node:assert/strict";
import test from "node:test";
import { credentials, confirmation } from "../src/lib/auth-input.ts";

test("auth inputs reject malformed values and never forward roles", () => {
  const form = new FormData();
  form.set("email", " tourist@example.com ");
  form.set("password", "a-long-demo-password");
  form.set("role", "administrator");
  assert.deepEqual(credentials(form), { email: "tourist@example.com", password: "a-long-demo-password" });
  form.set("password", "short");
  assert.equal(credentials(form), null);
  form.set("token", "123456");
  assert.deepEqual(confirmation(form), { email: "tourist@example.com", token: "123456" });
  form.set("token", "12345x");
  assert.equal(confirmation(form), null);
  form.set("email", new Blob(["invalid"]), "email.txt");
  assert.equal(credentials(form), null);
  form.set("email", "invalid");
  assert.equal(confirmation(form), null);
});
