import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cloudConfig, sessionCookies } from "@/lib/supabase";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const cloud = cloudConfig();
  if (cloud) {
    const supabase = createServerClient(cloud.url, cloud.key, {
      cookieOptions: sessionCookies,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values, headers) {
          values.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          values.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
        },
      },
    });
    await supabase.auth.getClaims();
  }
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Referrer-Policy", "no-referrer");
  if (request.nextUrl.pathname === "/acceso" && process.env.GOOGLE_CLIENT_ID) {
    response.headers.set(
      "Referrer-Policy",
      request.nextUrl.protocol === "http:"
        ? "no-referrer-when-downgrade"
        : "strict-origin-when-cross-origin"
    );
    response.headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  }
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}

export const config = {
  matcher: [
    "/acceso",
    "/cuenta",
    "/viajes",
    "/viajes/:path*",
    "/mis-viajes",
    "/mis-viajes/:path*",
    "/operador",
  ],
};
