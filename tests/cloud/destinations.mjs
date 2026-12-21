import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3002";
const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } });
const slugs = ["demo-amantani", "demo-llachon", "demo-taquile"];

try {
  const direct = await client.from("destinations").select("slug,published,name_es,name_en");
  assert.equal(direct.error, null, "Apply the T05 migration and seed first");
  assert.ok(direct.data.every(row => row.published), "Anonymous draft exposure");
  assert.deepEqual(direct.data.filter(row => slugs.includes(row.slug)).map(row => row.slug).sort(), slugs);
  const forbidden = await client.from("destinations").update({ published: false }).eq("slug", "demo-taquile");
  assert.equal(forbidden.error?.code, "42501", "Anonymous write must fail");
  for (const lang of ["es", "en"]) {
    const response = await fetch(`${base}/api/destinos?lang=${lang}`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.lang, lang);
    const fixtures = payload.destinations.filter(row => slugs.includes(row.slug));
    assert.deepEqual(fixtures.map(row => row.slug), slugs);
    for (const row of fixtures) {
      assert.equal(row.name, direct.data.find(item => item.slug === row.slug)[`name_${lang}`]);
      assert.ok(row.description && row.image_alt);
      assert.deepEqual(Object.keys(row).sort(), ["description", "image_alt", "image_path", "name", "slug"]);
      const asset = await fetch(new URL(row.image_path, base));
      assert.equal(asset.status, 200);
      assert.match(asset.headers.get("content-type"), /image\/svg\+xml/);
    }
  }
  assert.equal((await fetch(`${base}/api/destinos?lang=es%2Cpublished`)).status, 400);
  assert.equal((await fetch(`${base}/api/destinos`, { method: "POST" })).status, 405);
  console.log("PASS T05: anonymous Cloud catalog, es/en API, local images, denied anonymous update, invalid locale and POST rejected.");
} catch (error) {
  console.error(error.code === "ERR_ASSERTION" ? error.message.split("\n")[0] : "Catalog check failed; verify Cloud configuration and the application server.");
  process.exitCode = 1;
}
