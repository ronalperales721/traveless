import { sameOrigin } from "@/lib/request-origin";
import { cookies } from "next/headers";
import { cloudConfig, sessionCookies, supabaseServer } from "@/lib/supabase";
import { boundedBody } from "@/lib/permit-input";
import { googleChallenge, googleClientId, googleCredential, googleNonceCookie, googleNonceSeconds } from "@/lib/google-auth";

const reply = (body: unknown, status = 200) => Response.json(body, {status, headers: {"Cache-Control":"private, no-store"}});

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({error:"Invalid origin"},403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply({error:"JSON required"},415);
  if (!googleClientId() || !cloudConfig()) return reply({error:"Google unavailable"},503);
  let body: unknown;
  try {
    const bytes = await boundedBody(request,16384);
    if (!bytes) return reply({error:"Body too large"},413);
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return reply({error:"Invalid JSON"},400); }
  const jar = await cookies();
  if (body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0) {
    const challenge = googleChallenge();
    jar.set(googleNonceCookie,challenge.nonce,{...sessionCookies,maxAge:googleNonceSeconds});
    return reply({nonce:challenge.hash});
  }
  const credential = googleCredential(body,jar.get(googleNonceCookie)?.value);
  jar.set(googleNonceCookie,"",{...sessionCookies,maxAge:0});
  if (!credential) return reply({error:"Restart Google sign-in"},400);
  const db = await supabaseServer(true);
  if (!db) return reply({error:"Google unavailable"},503);
  try {
    const {error} = await db.auth.signInWithIdToken(credential);
    if (error) return reply({error:"Google sign-in failed"},401);
  } catch { return reply({error:"Google unavailable"},503); }
  return reply({ok:true});
}
