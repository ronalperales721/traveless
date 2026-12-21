import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServerClient } from "@supabase/ssr";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3003";
const saved = JSON.parse(await readFile(new URL("../../.env.seed-actors.json", import.meta.url), "utf8"));
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, `https://${saved.project}.supabase.co`);
const sessions = [];
try {
  for (const actor of saved.actors) {
    const jar = new Map();
    const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: { getAll: () => [...jar].map(([name,value]) => ({name,value})),
        setAll: values => values.forEach(({name,value}) => jar.set(name,value)) },
    });
    const login = await db.auth.signInWithPassword({ email: actor.email, password: actor.password });
    assert.equal(login.error, null, "Fixture login failed");
    const call = (path = "", method = "GET", body, origin = base) => fetch(`${base}/api/embarcaciones${path}`, {
      method, headers: { origin, "content-type": "application/json", cookie: [...jar].map(([k,v]) => `${k}=${v}`).join("; ") },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    sessions.push({ actor, db, call, id: login.data.user.id });
    if (actor.role !== "operator") {
      assert.equal((await call()).status, 403);
      assert.equal((await call("", "POST", {})).status, 403);
      continue;
    }
    const list = await call();
    assert.equal(list.status, 200, "Apply boats migration first");
    const name = `T06 fixture ${actor.name}`;
    const fields = { name, capacity: 12, kind: sessions.filter(s => s.actor.role === "operator").length === 1 ? "normal" : "fast", life_jackets: 12, oxygen: true, radio: true };
    let boat = (await list.json()).boats.find(b => b.name === name);
    if (!boat) {
      const created = await call("", "POST", fields);
      assert.equal(created.status, 201);
      boat = (await created.json()).boat;
    }
    sessions.at(-1).boat = boat;
    const update = await call(`?id=${boat.id}`, "PATCH", fields);
    assert.equal(update.status, 200);
    assert.equal((await update.json()).boat.kind, fields.kind);
    assert.equal((await call("", "POST", { ...fields, capacity: 0 })).status, 400);
    assert.equal((await call("", "POST", { ...fields, owner_id: login.data.user.id })).status, 400);
    assert.equal((await call("", "POST", fields, "https://other.example")).status, 403);
    assert.equal((await db.from("boats").update({owner_id:login.data.user.id}).eq("id",boat.id)).error?.code, "42501");
  }
  const [a,b] = sessions.filter(s => s.boat);
  assert.ok(a && b, "Two operators required");
  for (const [caller,other] of [[a,b],[b,a]]) {
    assert.ok(!(await (await caller.call()).json()).boats.some(boat => boat.id === other.boat.id));
    const body = { ...other.boat };
    delete body.id;
    assert.equal((await caller.call(`?id=${other.boat.id}`, "PATCH", body)).status, 404);
    assert.deepEqual((await caller.db.from("boats").select("id").eq("id",other.boat.id)).data, []);
  }
  assert.equal((await fetch(`${base}/api/embarcaciones`)).status, 401);
  console.log("PASS T06: two operators create/read/edit own boats, both types persist, cross access/owner injection/zero capacity/CSRF denied; tourists and anonymous denied.");
} finally {
  for (const {db} of sessions) await db.auth.signOut({scope:"local"});
}
