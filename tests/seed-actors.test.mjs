import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureActor, seedConfig } from "../scripts/seed-actors.mjs";

test("seed refuses wrong projects and missing private configuration", () => {
  const env = { TRAVELESS_SEED_PROJECT_REF: "a".repeat(20), NEXT_PUBLIC_SUPABASE_URL: `https://${"a".repeat(20)}.supabase.co`, SUPABASE_SECRET_KEY: "private", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public" };
  assert.equal(seedConfig(env).ref, env.TRAVELESS_SEED_PROJECT_REF);
  assert.throws(() => seedConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" }));
  assert.throws(() => seedConfig({ ...env, SUPABASE_SECRET_KEY: "" }));
  assert.throws(() => seedConfig({ ...env, NODE_ENV: "production" }));
});

test("seed is idempotent across pages and never adopts unmarked users", async () => {
  const users = Array.from({ length: 100 }, (_, i) => ({ id: String(i), email: `other-${i}@example.invalid` }));
  let creates = 0;
  const admin = {
    listUsers: async ({ page, perPage }) => ({ data: { users: users.slice((page - 1) * perPage, page * perPage) }, error: null }),
    createUser: async attributes => {
      creates++;
      const user = { ...attributes, id: "fixture", email_confirmed_at: "2026-01-01" };
      users.push(user);
      return { data: { user }, error: null };
    },
  };
  const actor = { email: "traveless-tourist-a@example.invalid", password: "private" };
  assert.equal(await ensureActor(admin, actor), "fixture");
  assert.equal(await ensureActor(admin, actor), "fixture");
  assert.equal(creates, 1);
  await assert.rejects(ensureActor(admin, { ...actor, email: users[0].email }), /collision/);
  assert.equal(creates, 1);
});
