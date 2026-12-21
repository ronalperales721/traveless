// Development CLI only. Never import this file into the Next.js application.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";

export const fixtureNames = ["tourist-a", "tourist-b", "operator-a", "operator-b"];
const marker = "traveless-t04-v1";
const credentialsFile = new URL("../.env.seed-actors.json", import.meta.url);
const authOptions = { auth: { persistSession: false, autoRefreshToken: false } };

export function seedConfig(env) {
  const ref = env.TRAVELESS_SEED_PROJECT_REF;
  assert.match(ref || "", /^[a-z0-9]{20}$/, "Configure the development project reference");
  assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, `https://${ref}.supabase.co`, "Seed project mismatch");
  assert.ok(env.SUPABASE_SECRET_KEY, "Configure SUPABASE_SECRET_KEY in .env.seed.local");
  assert.ok(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, "Missing publishable key");
  assert.notEqual(env.NODE_ENV, "production", "Seed is development-only");
  return { ref, url: env.NEXT_PUBLIC_SUPABASE_URL };
}

// Refuse to adopt an existing account unless its server-controlled marker matches.
export async function ensureActor(admin, actor) {
  let existing;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 100 });
    assert.equal(error, null, "Cannot list Auth users");
    existing = data.users.find(user => user.email === actor.email);
    if (existing || data.users.length < 100) break;
  }
  if (existing) {
    assert.equal(existing.app_metadata?.traveless_fixture, marker, "Fixture email collision; account left unchanged");
    assert.ok(existing.email_confirmed_at, "Existing fixture is not confirmed");
    return existing.id;
  }
  const { data, error } = await admin.createUser({
    email: actor.email, password: actor.password, email_confirm: true,
    app_metadata: { traveless_fixture: marker },
  });
  assert.equal(error, null, "Cannot create Auth fixture");
  return data.user.id;
}

async function seed() {
  const { url, ref } = seedConfig(process.env);
  const adminCredentials = parseEnv(await readFile(new URL("../.env.test.local", import.meta.url), "utf8"));
  const owner = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, authOptions);
  const { data: session, error } = await owner.auth.signInWithPassword({
    email: adminCredentials.TEST_EMAIL, password: adminCredentials.TEST_PASSWORD,
  });
  assert.equal(error, null, "Cannot sign in the existing administrator");
  try {
    const profile = await owner.from("profiles").select("role").single();
    assert.equal(profile.error, null, "Cannot read administrator profile");
    assert.equal(profile.data?.role, "administrator", "Existing account must be administrator");
    let saved;
    try { saved = JSON.parse(await readFile(credentialsFile, "utf8")); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      saved = { project: ref, actors: fixtureNames.map(name => ({
        name, email: `traveless-${name}@example.invalid`,
        role: name.startsWith("operator") ? "operator" : "tourist",
        password: randomBytes(32).toString("base64url"),
      })) };
      // Save before remote writes: an interrupted run keeps the same passwords.
      await writeFile(credentialsFile, JSON.stringify(saved, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    }
    assert.equal(saved.project, ref, "Credentials belong to another project");
    assert.deepEqual(saved.actors.map(actor => actor.name), fixtureNames, "Invalid fixture inventory");
    const service = createClient(url, process.env.SUPABASE_SECRET_KEY, authOptions);
    for (const actor of saved.actors) {
      assert.equal(actor.email, `traveless-${actor.name}@example.invalid`, "Unexpected fixture address");
      assert.equal(actor.role, actor.name.startsWith("operator") ? "operator" : "tourist");
      assert.match(actor.password, /^[A-Za-z0-9_-]{43}$/, "Invalid fixture password");
      const id = await ensureActor(service.auth.admin, actor);
      assert.notEqual(id, session.user.id, "Cannot modify owner through fixtures");
      const login = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, authOptions);
      const checked = await login.auth.signInWithPassword({ email: actor.email, password: actor.password });
      assert.equal(checked.error, null, "Fixture credentials mismatch; restore the original private credentials file");
      try { assert.equal(checked.data.user.id, id, "Fixture identity mismatch"); }
      finally { await login.auth.signOut({ scope: "local" }); }
      const assigned = await owner.rpc("set_profile_role", { target_id: id, new_role: actor.role });
      assert.equal(assigned.error, null, "Cannot assign fixture role");
      console.log(`READY ${actor.name} (${actor.role})`);
    }
    console.log("READY existing administrator. Four fixtures reconciled; credentials remain private.");
  } finally {
    await owner.auth.signOut({ scope: "local" });
  }
}

if (import.meta.main) {
  try { await seed(); }
  catch (error) {
    // Assertion objects may contain credentials: never print actual/expected/stack.
    console.error(error.code === "ERR_ASSERTION" ? error.message.split("\n")[0] : "Seed failed; check private configuration and Cloud availability.");
    process.exitCode = 1;
  }
}
