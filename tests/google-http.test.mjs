import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout } from "node:timers/promises";
import test from "node:test";

test("Google HTTP challenge rejects missing nonce, CSRF and oversized credentials", {timeout:30000}, async t => {
  // Fake configuration exercises local guards without exchanging identities with Cloud.
  const server = spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","0"],{
    env:{...process.env,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",NEXT_PUBLIC_SUPABASE_URL:"https://test.supabase.co",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_test",GOOGLE_CLIENT_ID:"123-test.apps.googleusercontent.com",ENABLE_PAYMENT_SIMULATOR:"true",PAYMENT_SIMULATOR_PROJECT_REF:"test"},
    stdio:["ignore","pipe","pipe"],windowsHide:true,
  });
  let output = "";
  let spawnError;
  server.on("error",error => {spawnError=error;});
  server.stdout.on("data",chunk => {output+=chunk;});
  server.stderr.on("data",chunk => {output+=chunk;});
  t.after(async () => {
    if (server.exitCode === null && !spawnError) { const closed=once(server,"close"); server.kill(); await closed; }
  });
  for (let attempt=0;attempt<100;attempt++) {
    assert.ifError(spawnError);
    assert.equal(server.exitCode,null,output);
    const url=output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (url && /Ready in/.test(output)) {
      assert.equal((await fetch(`${url}/api/pagos/simular`,{method:"POST"})).status,404,"Production must deny simulation even with its flag enabled");
      const post=(body,headers={}) => fetch(`${url}/api/auth/google`,{method:"POST",headers:{origin:url,"content-type":"application/json",...headers},body:JSON.stringify(body)});
      const response=await post({});
      assert.equal(response.status,200);
      assert.match(response.headers.get("cache-control"),/no-store/);
      const cookie=response.headers.get("set-cookie");
      for (const pattern of [/HttpOnly/i,/Secure/i,/SameSite=lax/i,/Max-Age=600/i]) assert.match(cookie,pattern);
      const raw=decodeURIComponent(cookie.match(/traveless-google-nonce=([^;]+)/)[1]);
      assert.deepEqual(await response.json(),{nonce:createHash("sha256").update(raw).digest("hex")});
      assert.equal((await post({},{origin:"https://other.example"})).status,403);
      assert.equal((await post({},{origin:""})).status,403);
      assert.equal((await post({},{"content-type":"text/plain"})).status,415);
      assert.equal((await post({credential:"x".repeat(17000)})).status,413);
      const missing=await post({credential:"header.payload.signature"});
      assert.equal(missing.status,400);
      assert.match(missing.headers.get("set-cookie"),/Max-Age=0/);
      assert.equal((await post({credential:"header.payload.signature",role:"administrator"},{cookie:`traveless-google-nonce=${encodeURIComponent(raw)}`})).status,400);
      // Keep HTTP expiry well beyond the boundary; the unit test covers the exact millisecond.
      const expired=`${Date.now()-660000}.${"a".repeat(64)}`;
      assert.equal((await post({credential:"header.payload.signature"},{cookie:`traveless-google-nonce=${expired}`})).status,400);
      return;
    }
    await setTimeout(100);
  }
  assert.fail(`Server not ready: ${output}`);
});
