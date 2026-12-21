// Uses real Auth sessions and RLS, never the administrative Supabase key.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";

async function verify() {
  const saved = JSON.parse(await readFile(new URL("../../.env.seed-actors.json", import.meta.url), "utf8"));
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, `https://${saved.project}.supabase.co`, "Fixture project mismatch");
  const owner = parseEnv(await readFile(new URL("../../.env.test.local", import.meta.url), "utf8"));
  const actors = [...saved.actors, { name: "administrator", role: "administrator", email: owner.TEST_EMAIL, password: owner.TEST_PASSWORD }];
  assert.deepEqual(actors.map(actor => actor.role), ["tourist", "tourist", "operator", "operator", "administrator"]);
  const client = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const sessions = [];
  try {
    for (const actor of actors) {
      const supabase = client();
      const { data, error } = await supabase.auth.signInWithPassword({ email: actor.email, password: actor.password });
      assert.equal(error, null, `Login failed: ${actor.name}`);
      sessions.push({ ...actor, supabase, id: data.user.id });
    }
    assert.equal(new Set(sessions.map(actor => actor.id)).size, 5, "Expected five distinct actors");
    for (const actor of sessions) {
      const own = await actor.supabase.from("profiles").select("id,role");
      assert.equal(own.error, null, `Profile read failed: ${actor.name}`);
      assert.deepEqual(own.data, [{ id: actor.id, role: actor.role }], `RLS isolation failed: ${actor.name}`);
      for (const other of sessions.filter(other => other.id !== actor.id)) {
        const cross = await actor.supabase.from("profiles").select("id").eq("id", other.id);
        assert.equal(cross.error, null, "Cross-profile query failed");
        assert.deepEqual(cross.data, [], `Cross-profile exposure: ${actor.name}`);
      }
      const direct = await actor.supabase.from("profiles").update({ role: actor.role }).eq("id", actor.id);
      assert.equal(direct.error?.code, "42501", "Direct profile writes must be denied, including administrators");
      // Reassigning the existing role avoids changing persistent authorization.
      const rpc = await actor.supabase.rpc("set_profile_role", { target_id: actor.id, new_role: actor.role });
      if (actor.role === "administrator") assert.equal(rpc.error, null, "Administrator RPC denied");
      else assert.equal(rpc.error?.code, "42501", "Non-administrator RPC accepted");
      console.log(`PASS ${actor.name}: real login, own profile, four cross-profile denials, role permissions`);
    }
    const anonymous = await client().from("profiles").select("id");
    assert.equal(anonymous.error?.code, "42501", "Anonymous profile access accepted");
  } finally {
    for (const actor of sessions) {
      assert.equal((await actor.supabase.auth.signOut({ scope: "local" })).error, null, "Fixture logout failed");
    }
  }
  console.log("PASS T04: five distinct actors; 20 cross-profile denials; sessions closed.");
}

try { await verify(); }
catch (error) {
  console.error(error.code === "ERR_ASSERTION" ? error.message.split("\n")[0] : "Actor verification failed; check private fixtures and Cloud availability.");
  process.exitCode = 1;
}
