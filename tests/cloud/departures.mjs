import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServerClient } from "@supabase/ssr";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3005";
const saved = JSON.parse(await readFile(new URL("../../.env.seed-actors.json", import.meta.url), "utf8"));
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, `https://${saved.project}.supabase.co`);
const sessions = [];
const charges = [
  { kind: "included", label_es: "Transporte ficticio", label_en: "Demo transport", amount_cents: 1250 },
  { kind: "included", label_es: "Visita ficticia", label_en: "Demo visit", amount_cents: 250 },
  { kind: "external", label_es: "Balsa", label_en: "Raft", amount_cents: 900 },
  { kind: "optional", label_es: "Traslado periférico", label_en: "Peripheral transfer", amount_cents: null },
];
try {
  for (const actor of saved.actors) {
    const jar = new Map();
    const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: { getAll: () => [...jar].map(([name,value]) => ({name,value})),
        setAll: values => values.forEach(({name,value}) => jar.set(name,value)) },
    });
    sessions.push({ actor, db });
    const login = await db.auth.signInWithPassword({email:actor.email,password:actor.password});
    assert.equal(login.error, null, "Fixture login failed");
    const call = (path, body, origin = base) => fetch(`${base}/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { origin, "content-type":"application/json", cookie:[...jar].map(([k,v]) => `${k}=${v}`).join("; ") },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    Object.assign(sessions.at(-1), {call});
    if (actor.role !== "operator") {
      assert.equal((await call("tours")).status, 403);
      assert.equal((await call("salidas?mine=true")).status, 403);
      assert.equal((await call("salidas", {})).status, 403);
      continue;
    }
    const list = await call("tours");
    assert.equal(list.status, 200, "Apply T08 migration before this test");
    const name = `T08 fixture ${actor.name}`;
    let tour = (await list.json()).tours.find(t => t.name_es === name);
    if (!tour) {
      const created = await call("tours", {destination_slug:"demo-taquile",name_es:name,name_en:`Demo ${name}`,duration_minutes:120});
      assert.equal(created.status, 201);
      tour = (await created.json()).tour;
    }
    const boat = (await (await call("embarcaciones")).json()).boats.find(b => b.name === `T06 fixture ${actor.name}`);
    assert.ok(boat, "Run T06 fixtures first");
    Object.assign(sessions.at(-1), {tour,boat});
  }
  const [a,b] = sessions.filter(s => s.tour);
  assert.ok(a && b, "Two operators required");
  for (const [actor,published] of [[a,true],[b,false]]) {
    const body = {tour_id:actor.tour.id,boat_id:actor.boat.id,starts_at:new Date(Date.now()+7*86400000).toISOString(),capacity:actor.boat.capacity,charges,published};
    const own = await actor.call("salidas?mine=true");
    assert.equal(own.status, 200);
    let departure = (await own.json()).departures.find(d => d.tour_id === actor.tour.id && d.published === published && Date.parse(d.starts_at)>Date.now());
    if (!departure) {
      const created = await actor.call("salidas", body);
      assert.equal(created.status, 201, "Published fixture needs the T07 approved permit");
      departure = (await created.json()).departure;
    }
    assert.equal(departure.total_cents, 1500);
    actor.departure = departure;
    assert.equal((await actor.call("salidas", {...body,capacity:actor.boat.capacity+1})).status, 400);
    assert.equal((await actor.call("salidas", {...body,starts_at:"2000-01-01T00:00:00Z"})).status, 400);
    assert.equal((await actor.call("salidas", {...body,total_cents:1})).status, 400);
    assert.equal((await actor.call("salidas", body, "https://other.example")).status, 403);
    const other = actor === a ? b : a;
    assert.equal((await actor.call("salidas", {...body,boat_id:other.boat.id})).status, 404);
    assert.equal((await actor.call("salidas", {...body,tour_id:other.tour.id})).status, 404);
    assert.deepEqual((await actor.db.from("tours").select("id").eq("id",other.tour.id)).data, []);
  }
  for (const lang of ["es","en"]) {
    const response = await fetch(`${base}/api/salidas?lang=${lang}`);
    assert.equal(response.status, 200);
    const rows = (await response.json()).departures;
    const row = rows.find(d => d.id === a.departure.id);
    assert.ok(row);
    assert.ok(!rows.some(d => d.id === b.departure.id));
    assert.equal(row.price_per_passenger_cents, 1500);
    assert.equal(row.currency, "PEN");
    assert.equal(row.tour, lang === "es" ? a.tour.name_es : a.tour.name_en);
    assert.match(row.external_costs_notice, lang === "es" ? /balsa/ : /raft/);
    assert.ok(!("owner_id" in row));
    assert.ok(!JSON.stringify(row).includes("object_path"));
  }
  assert.deepEqual((await a.db.from("departures").select("id").eq("id",b.departure.id)).data, []);
  assert.equal((await fetch(`${base}/api/salidas?lang=fr`)).status, 400);
  assert.equal((await fetch(`${base}/api/salidas?mine=true`)).status, 401);
  console.log("PASS T08: repeatable demo tours/departures, cents exclude extras, bilingual public listing, private drafts, ownership/capacity/schedule/CSRF checked; sessions closed on exit.");
} finally {
  for (const {db} of sessions) await db.auth.signOut({scope:"local"});
}
