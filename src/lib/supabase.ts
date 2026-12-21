import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function cloudConfig() {
  // Read at server runtime, including after a build made without Cloud configuration.
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  // The prototype uses hosted projects only; never silently fall back to localhost.
  if (!url || !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) || !key?.startsWith("sb_publishable_")) return null;
  return { url, key };
}

export const sessionCookies = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
};

export async function supabaseServer(writable = false) {
  const config = cloudConfig();
  if (!config) return null;
  const jar = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: sessionCookies,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        // Proxy persists refreshes during rendering; Actions explicitly allow writes.
        if (writable) values.forEach(({ name, value, options }) => jar.set(name, value, options));
      },
    },
  });
}
