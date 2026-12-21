function emailFrom(form: FormData) {
  const value = form.get("email");
  if (typeof value !== "string") return null;
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function credentials(form: FormData) {
  const email = emailFrom(form);
  const password = form.get("password");
  if (!email || typeof password !== "string" || password.length < 12 || password.length > 128) return null;
  return { email, password };
}

export function confirmation(form: FormData) {
  const email = emailFrom(form);
  const token = form.get("token");
  if (!email || typeof token !== "string" || !/^\d{6}$/.test(token)) return null;
  return { email, token };
}

export function recoveryEmail(form: FormData) {
  const email = emailFrom(form);
  return email ? { email } : null;
}
