import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout } from "node:timers/promises";
import test from "node:test";

test("production server renders Traveless and returns 404 for an unknown route", { timeout: 30_000 }, async (t) => {
  // Use an ephemeral port; wait for Next's URL so an unrelated server cannot satisfy this test.
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0"], {
    env: { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", GOOGLE_CLIENT_ID:"" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let output = "";
  let spawnError;
  server.on("error", (error) => { spawnError = error; });
  server.stdout.on("data", (chunk) => { output += chunk; });
  server.stderr.on("data", (chunk) => { output += chunk; });
  t.after(async () => {
    if (server.exitCode === null && !spawnError) {
      const closed = once(server, "close");
      server.kill();
      await closed;
    }
  });

  for (let attempt = 0; attempt < 100; attempt++) {
    assert.ifError(spawnError);
    assert.equal(server.exitCode, null, `Server exited. Run npm run build first.\n${output}`);
    const url = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (url && /Ready in/.test(output)) {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /<html lang="es"/);
      assert.match(html, /<h1 id="home-title">El lago,/);
      assert.match(html, /Embarcaciones con permiso DICAPI verificado/);
      const missing = await fetch(`${url}/not-a-route`, { signal: AbortSignal.timeout(5_000) });
      assert.equal(missing.status, 404);
      const access = await fetch(`${url}/acceso`);
      assert.equal(access.status, 200);
      assert.match(await access.text(), /<fieldset disabled=""/);
      assert.equal((await fetch(`${url}/api/auth/google`,{method:"POST",headers:{origin:url,"content-type":"application/json"},body:"{}"})).status,503);
      assert.equal((await fetch(`${url}/api/auth/google`,{method:"POST",headers:{origin:"https://other.example","content-type":"application/json"},body:"{}"})).status,403);
      const privatePage = await fetch(`${url}/cuenta`, { redirect: "manual" });
      assert.equal(privatePage.status, 307);
      assert.equal(privatePage.headers.get("location"), "/acceso?status=unavailable");
      assert.match(privatePage.headers.get("cache-control"), /no-store/);
      const unsupported = await fetch(`${url}/api/destinos?lang=fr`);
      assert.equal(unsupported.status, 400);
      for (const lang of ["es", "en"]) {
        const catalog = await fetch(`${url}/api/destinos?lang=${lang}`);
        assert.equal(catalog.status, 503, "missing Cloud config must not pretend an empty catalog");
        assert.deepEqual(await catalog.json(), { error: "Catalog unavailable" });
      }
      assert.equal((await fetch(`${url}/api/destinos`, { method: "POST" })).status, 405);
      assert.equal((await fetch(`${url}/api/embarcaciones`)).status, 503);
      const invalidOrigin = await fetch(`${url}/api/embarcaciones`, { method: "POST", headers: { origin: "https://other.example", "content-type": "application/json" }, body: "{}" });
      assert.equal(invalidOrigin.status, 403);
      const unavailableBoats = await fetch(`${url}/api/embarcaciones`, { method: "POST", headers: { origin: url, "content-type": "application/json" }, body: "{}" });
      assert.equal(unavailableBoats.status, 503);
      assert.equal((await fetch(`${url}/api/permisos`)).status, 503);
      assert.equal((await fetch(`${url}/api/tours`)).status, 503);
      assert.equal((await fetch(`${url}/api/reservas`)).status, 503);
      assert.equal((await fetch(`${url}/api/tickets`)).status, 503);
      assert.equal((await fetch(`${url}/api/embarque-sesion`)).status, 503);
      assert.equal((await fetch(`${url}/api/resenas`)).status,503);
      assert.equal((await fetch(`${url}/api/mis-viajes`)).status,503);
      assert.equal((await fetch(`${url}/api/mis-viajes?lang=fr`)).status,400);
      const explore=await fetch(`${url}/viajes?lang=en`);assert.equal(explore.status,200);
      assert.match(await explore.text(),/Choose your lake departure/);
      const bookings=await fetch(`${url}/mis-viajes`,{redirect:'manual'});assert.equal(bookings.status,307);
      assert.match(bookings.headers.get('cache-control'),/no-store/);
      const operatorPage=await fetch(`${url}/operador`,{redirect:'manual'});assert.equal(operatorPage.status,307);
      assert.equal(operatorPage.headers.get('location'),'/acceso?status=unavailable');
      assert.match(operatorPage.headers.get('cache-control'),/no-store/);
      const sampleId='12345678-1234-1234-1234-123456789012';
      const detailPage=await fetch(`${url}/viajes/${sampleId}`);assert.equal(detailPage.status,200);
      assert.match(detailPage.headers.get('cache-control'),/no-store/);
      const payReview=await fetch(`${url}/mis-viajes/${sampleId}/pagar`,{redirect:'manual'});assert.equal(payReview.status,307);
      assert.match(payReview.headers.get('cache-control'),/no-store/);
      const payResult=await fetch(`${url}/mis-viajes/${sampleId}/resultado`,{redirect:'manual'});assert.equal(payResult.status,307);
      assert.match(payResult.headers.get('cache-control'),/no-store/);
      const pwaManifest=await fetch(`${url}/manifest.json`);assert.equal(pwaManifest.status,200);
      const qrFallback=await fetch(`${url}/vendor/jsqr.js`);assert.equal(qrFallback.status,200);
      for(const [path,body] of [['salidas/completar',{departure_id:'12345678-1234-1234-1234-123456789012'}],
        ['resenas',{reservation_id:'12345678-1234-1234-1234-123456789012',rating:5,comment:'Demo'}]]) {
        const send=origin=>fetch(`${url}/api/${path}`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
        assert.equal((await send(url)).status,503);
        assert.equal((await send('https://foreign.example')).status,403);
      }
      const boardingScreen=await fetch(`${url}/embarque.html`);
      assert.equal(boardingScreen.status,200);
      assert.match(await boardingScreen.text(),/Cuaderno de embarque/);
      const boardingWorker=await fetch(`${url}/embarque-sw.js`);
      assert.equal(boardingWorker.status,200);
      assert.match(boardingWorker.headers.get('content-type'),/javascript/);
      assert.equal((await fetch(`${url}/api/manifiesto?departure_id=bad`)).status,400);
      assert.equal((await fetch(`${url}/api/manifiesto?departure_id=12345678-1234-1234-1234-123456789012`)).status,503);
      assert.equal((await fetch(`${url}/api/embarques`,{method:"POST",headers:{origin:url,"content-type":"application/json"},body:"{}"})).status,400);
      assert.equal((await fetch(`${url}/api/pagos/simular`,{method:"POST"})).status, 404);
      assert.equal((await fetch(`${url}/api/checkout/stripe`,{method:"POST"})).status,404);
      assert.equal((await fetch(`${url}/api/webhook/stripe`,{method:"POST"})).status,404);
      assert.equal((await fetch(`${url}/api/salidas`)).status, 503);
      assert.equal((await fetch(`${url}/api/salidas?lang=fr`)).status, 400);
      assert.equal((await fetch(`${url}/api/salidas?id=bad`)).status, 400);
      assert.equal((await fetch(`${url}/api/salidas?id=12345678-1234-1234-1234-123456789012`)).status, 503);
      for (const route of ["tours", "salidas", "reservas", "embarques"]) {
        assert.equal((await fetch(`${url}/api/${route}`, { method: "POST", headers: { origin: "https://other.example", "content-type": "application/json" }, body: "{}" })).status, 403);
      }
      assert.equal((await fetch(`${url}/api/permisos`, { method: "POST", headers: { origin: "https://other.example" } })).status, 403);
      assert.equal((await fetch(`${url}/api/permisos`, { method: "PATCH", headers: { origin: "https://other.example" } })).status, 403);
      return;
    }
    await setTimeout(100);
  }
  assert.fail(`Server did not become ready.\n${output}`);
});
