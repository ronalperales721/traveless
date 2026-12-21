// Explicit Cloud test; never included in the offline npm test command.
// Requires .env.local, .env.test.local and a running Next.js production server.
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const base = process.env.TEST_APP_URL || "http://127.0.0.1:3001";
const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;
assert.ok(email && password, "Configure private TEST_EMAIL and TEST_PASSWORD");
const jar = new Map();
async function request(path, options = {}) {
  const response = await fetch(base + path, {
    ...options, redirect: "manual", signal: AbortSignal.timeout(20000),
    headers: { origin: base, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...options.headers },
  });
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(";");
    const split = pair.indexOf("=");
    const name = pair.slice(0, split), value = pair.slice(split + 1);
    if (value) jar.set(name, value); else jar.delete(name);
    assert.match(cookie, /httponly/i);
    assert.match(cookie, /samesite=lax/i);
    assert.match(cookie, /; secure/i);
  }
  return response;
}
function action(html, index) {
  const names = [...html.matchAll(/name="(\$ACTION_ID_[^"]+)"/g)].map(m => m[1]);
  assert.ok(names[index], "Expected rendered server action");
  return names[index];
}
async function submit(path, name, values) {
  const body = new FormData();
  body.set(name, "");
  for (const [key, value] of Object.entries(values)) body.set(key, value);
  return request(path, { method: "POST", body });
}
const access = await (await request("/acceso")).text();
if (process.argv.includes("--signup")) {
  const response = await submit("/acceso", action(access, 1), { email, password, role: "administrator" });
  assert.equal(response.headers.get("location"), "/acceso?status=sent", "Signup not accepted");
  console.log("Signup accepted. Confirm the email link before running the session checks.");
} else {
  assert.equal((await request("/cuenta")).status, 307);
  const bad = await submit("/acceso", action(access, 0), { email, password: password + "incorrect" });
  assert.equal(bad.headers.get("location"), "/acceso?status=failed");
  const login = await submit("/acceso", action(access, 0), { email, password });
  assert.equal(login.headers.get("location"), "/cuenta", "Confirm email before testing login");
  const account = await request("/cuenta");
  assert.equal(account.status, 200);
  assert.match(account.headers.get("cache-control"), /no-store/);
  const html = await account.text();
  assert.ok(html.includes(email));
  assert.ok(!html.includes("Asignar rol"), "Test account must remain tourist");
  const validCookies = new Map(jar);
  for (const name of jar.keys()) {
    if (name.includes("auth-token")) jar.set(name, "base64-" + Buffer.from(JSON.stringify({ access_token: "invalid", refresh_token: "invalid", expires_at: 0 })).toString("base64url"));
  }
  assert.equal((await request("/cuenta")).status, 307, "Forged cookie must not authenticate");
  jar.clear();
  for (const [name, value] of validCookies) jar.set(name, value);
  const logout = await submit("/cuenta", action(html, 0), {});
  assert.equal(logout.headers.get("location"), "/acceso?status=out");
  assert.equal((await request("/cuenta")).status, 307);

  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.equal(error, null);
  try {
    const own = await client.from("profiles").select("id,role");
    assert.equal(own.error, null);
    assert.deepEqual(own.data, [{ id: data.user.id, role: "tourist" }]);
    assert.equal((await client.from("profiles").update({ role: "administrator" }).eq("id", data.user.id)).error?.code, "42501");
    assert.equal((await client.auth.updateUser({ data: { role: "administrator" } })).error, null);
    assert.equal((await client.from("profiles").select("role").single()).data?.role, "tourist");
    assert.equal((await client.rpc("set_profile_role", { target_id: data.user.id, new_role: "administrator" })).error?.code, "42501");
    assert.equal((await client.auth.refreshSession()).error, null);
    assert.equal((await client.auth.getUser()).error, null);
  } finally {
    const { data: current } = await client.auth.getSession();
    assert.equal((await client.auth.signOut()).error, null);
    if (current.session) assert.ok((await client.auth.refreshSession({ refresh_token: current.session.refresh_token })).error, "Signed-out session must not refresh");
  }
  console.log("PASS: HTTP login/logout, missing/forged session, wrong password, secure cookies, Cloud profile, metadata isolation, denied role escalation, session refresh.");
}
