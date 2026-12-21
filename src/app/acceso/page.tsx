import Link from "next/link";
import { cloudConfig } from "@/lib/supabase";
import { login, signup, confirmEmail, resetPassword } from "./actions";
import { SubmitButton } from "@/app/submit-button";
import { googleClientId } from "@/lib/google-auth";
import { GoogleButton } from "./google-button";

const messagesEs: Record<string, string> = {
  invalid: "Revisa el correo, la contraseña (12–128 caracteres) o el código de seis cifras.",
  failed: "No se pudo completar la operación. Revisa los datos y la confirmación del correo, o inténtalo más tarde.",
  sent: "Si el registro procede, recibirás un enlace de confirmación por correo. Ábrelo y luego inicia sesión aquí. Si ya tienes cuenta, inicia sesión.",
  "reset-sent": "Si existe una cuenta con ese correo, enviamos instrucciones para restablecer la contraseña.",
  out: "Has cerrado la sesión en este dispositivo.",
  unavailable: "El acceso no está disponible en este momento.",
};

const messagesEn: Record<string, string> = {
  invalid: "Check your email, password (12–128 characters) or six-digit code.",
  failed: "Could not complete the operation. Check your credentials and email confirmation, or try again later.",
  sent: "If registration applies, you will receive a confirmation link by email. Open it and then sign in here.",
  "reset-sent": "If an account exists for that email, password reset instructions have been sent.",
  out: "You have signed out on this device.",
  unavailable: "Sign-in is currently unavailable.",
};

export default async function Access({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; lang?: string }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "es";
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const status = sp.status;
  const available = Boolean(cloudConfig());
  const googleId = available ? googleClientId() : null;
  const dict = lang === "es" ? messagesEs : messagesEn;
  const message = status && Object.hasOwn(dict, status) ? dict[status] : null;
  const nextLang = lang === "es" ? "en" : "es";

  return (
    <main id="contenido" className="page-wrap" lang={lang}>
      <div className="top-utility-row">
        <Link className="back-link" href={lang === "en" ? "/?lang=en" : "/"}>
          ← {t("Volver al inicio", "Back to home")}
        </Link>
        <Link className="lang-switch" href={`/acceso?lang=${nextLang}${status ? `&status=${status}` : ""}`} hrefLang={nextLang}>
          {lang === "es" ? "English" : "Español"}
        </Link>
      </div>
      <div className="travel-sheet access-sheet">
        <section className="sheet-body" aria-labelledby="access-title">
          <span className="pilot-badge">{t("CUADERNO TITICACA · ACCESO SEGURO", "CUADERNO TITICACA · SECURE ACCESS")}</span>
          <h1 id="access-title">{t("Abre tu cuaderno.", "Open your notebook.")}</h1>
          <p className="intro">
            {t("Inicia sesión o crea tu cuenta de turista.", "Sign in or create your tourist account.")}
          </p>
          {!available && (
            <p className="notice">
              {t(
                "El acceso estará disponible cuando se complete la configuración del servicio.",
                "Sign-in will be available once service configuration is complete."
              )}
            </p>
          )}
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          {googleId && <GoogleButton clientId={googleId} />}
          <form action={login}>
            <input type="hidden" name="lang" value={lang} />
            <fieldset disabled={!available}>
              <legend className="sr-only">{t("Datos de acceso", "Access credentials")}</legend>
              <label htmlFor="email">{t("Correo electrónico", "Email address")}</label>
              <input id="email" name="email" type="email" autoComplete="email" maxLength={254} required />
              <label htmlFor="password">{t("Contraseña (12–128 caracteres)", "Password (12–128 characters)")}</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                minLength={12}
                maxLength={128}
                required
              />
              <div className="buttons">
                <SubmitButton>{t("Iniciar sesión", "Sign in")}</SubmitButton>
                <SubmitButton className="button-secondary" formAction={signup}>
                  {t("Crear cuenta de turista", "Create tourist account")}
                </SubmitButton>
              </div>
            </fieldset>
          </form>

          <details>
            <summary>{t("¿Olvidaste la clave?", "Forgot your password?")}</summary>
            <form action={resetPassword}>
              <input type="hidden" name="lang" value={lang} />
              <fieldset disabled={!available}>
                <legend>{t("Recuperar acceso", "Reset password")}</legend>
                <p className="small-print">
                  {t(
                    "Ingresa tu correo para recibir un enlace de recuperación de contraseña.",
                    "Enter your email address to receive a password recovery link."
                  )}
                </p>
                <label htmlFor="reset-email">{t("Correo de tu cuenta", "Account email")}</label>
                <input id="reset-email" name="email" type="email" autoComplete="email" maxLength={254} required />
                <SubmitButton className="button-secondary">
                  {t("Enviar enlace de recuperación", "Send recovery link")}
                </SubmitButton>
              </fieldset>
            </form>
          </details>

          <details>
            <summary>{t("Mi correo incluye un código de confirmación", "My email includes a confirmation code")}</summary>
            <form action={confirmEmail}>
              <input type="hidden" name="lang" value={lang} />
              <fieldset disabled={!available}>
                <legend>{t("Confirmar registro", "Confirm registration")}</legend>
                <label htmlFor="confirm-email">{t("Correo del registro", "Registration email")}</label>
                <input id="confirm-email" name="email" type="email" autoComplete="email" maxLength={254} required />
                <label htmlFor="token">{t("Código recibido por correo", "Code received by email")}</label>
                <input
                  id="token"
                  name="token"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  required
                />
                <SubmitButton>{t("Confirmar correo", "Confirm email")}</SubmitButton>
              </fieldset>
            </form>
          </details>
        </section>

        <aside className="sheet-aside">
          <h2>
            {t("Primero, tu cuenta.", "First, your account.")}
            <br />
            {t("Después, el lago.", "Then, the lake.")}
          </h2>
          <p>{t("Accede a tus reservas, tickets QR y reseñas verificadas desde un solo lugar.", "Access your bookings, QR tickets and verified reviews in one place.")}</p>
          <div className="aside-note">
            <h3>{t("¿Es tu primera vez?", "First time here?")}</h3>
            <p>
              {googleId &&
                t("Puedes continuar con Google o registrarte con tu correo. ", "You can continue with Google or sign up with email. ")}
              {t(
                "Para registrarte con contraseña, completa los campos y elige «Crear cuenta de turista». Confirma el enlace o código de 6 dígitos que recibirás por correo y vuelve aquí para iniciar sesión.",
                "To sign up with a password, fill in the fields and choose “Create tourist account”. Confirm the email link or 6-digit code and sign in here."
              )}
            </p>
          </div>
          <p className="small-print">
            {t(
              "Tus sesiones se protegen con cookies seguras y control de acceso por rol.",
              "Your sessions are protected with secure cookies and role-based access control."
            )}
          </p>
        </aside>
      </div>
    </main>
  );
}
