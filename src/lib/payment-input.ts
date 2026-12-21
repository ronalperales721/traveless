export function simulatorEnabled(env: NodeJS.ProcessEnv = process.env) {
  return (env.NODE_ENV === "development" || env.NODE_ENV === "test") && env.VERCEL_ENV !== "production" &&
    env.ENABLE_PAYMENT_SIMULATOR === "true" && !!env.PAYMENT_SIMULATOR_PROJECT_REF &&
    env.NEXT_PUBLIC_SUPABASE_URL === `https://${env.PAYMENT_SIMULATOR_PROJECT_REF}.supabase.co`;
}
export function paymentInput(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 3 ||
    !("reservation_id" in value) || !("event_id" in value) || !("decision" in value)) return null;
  const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (typeof value.reservation_id !== "string" || !uuid.test(value.reservation_id) ||
    typeof value.event_id !== "string" || !uuid.test(value.event_id) || typeof value.decision !== "string" || !["approved","rejected"].includes(value.decision)) return null;
  return {reservation_id:value.reservation_id,event_id:value.event_id,decision:value.decision};
}
