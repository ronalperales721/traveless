import Link from "next/link";
import { HomeCarousel } from "./home-carousel";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const lang = (await searchParams).lang === "en" ? "en" : "es";
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const nextLang = lang === "es" ? "en" : "es";

  return (
    <main id="contenido" className="page-wrap" lang={lang}>
      <div className="top-utility-row home-utility-row">
        <span className="pilot-badge">
          {t("CUADERNO TITICACA · LAGO TITICACA", "CUADERNO TITICACA · LAKE TITICACA")}
        </span>
        <Link className="lang-switch" href={`/?lang=${nextLang}`} hrefLang={nextLang}>
          {lang === "es" ? "English" : "Español"}
        </Link>
      </div>

      <section className="travel-sheet home-sheet" aria-label="Traveless">
        <HomeCarousel lang={lang} />
        <div className="sheet-body home-entry">
          <h2>{t("Empieza por aquí.", "Start here.")}</h2>
          <p>
            {t(
              "Consulta las salidas a Uros, Taquile, Amantaní y Llachón, revisa sus cargos y reserva tus cupos al instante.",
              "Browse departures to Uros, Taquile, Amantani and Llachon, inspect charges and book your seats in minutes."
            )}
          </p>
          <Link className="button" href={`/viajes?lang=${lang}`}>
            {t("Explorar salidas", "Explore departures")}
          </Link>
          <div className="availability">
            <Link href={`/mis-viajes?lang=${lang}`}>
              {t("Ver mis reservas y tickets", "View my bookings & tickets")}
            </Link>
            <p>{t("Tu próximo viaje empieza en una página.", "Your next journey starts on one page.")}</p>
          </div>
          <div className="future-note">
            <h3>{t("Viaja con tarifa clara y QR sin conexión", "Clear fares & offline QR boarding")}</h3>
            <p>
              {t(
                "Embarcaciones con permiso DICAPI verificado, cargos transparentes y ticket QR colectivo para todo tu grupo.",
                "DICAPI-verified vessels, transparent charges and one collective QR ticket for your whole group."
              )}
            </p>
            <Link href={`/acceso?lang=${lang}`}>
              {t("Crear cuenta o iniciar sesión", "Create account or sign in")}
            </Link>
          </div>
        </div>
      </section>

      <section className="journey-note" aria-labelledby="journey-title">
        <h2 id="journey-title">
          {t("La primera página", "The first page")}
          <br />
          {t("es tuya.", "is yours.")}
        </h2>
        <ol className="steps">
          <li>
            <strong>{t("Elige cómo entrar", "Choose how to sign in")}</strong>
            <span>
              {t(
                "Continúa con Google o utiliza tu correo y una contraseña.",
                "Continue with Google or use your email and password."
              )}
            </span>
          </li>
          <li>
            <strong>{t("Confirma tu identidad", "Confirm your identity")}</strong>
            <span>
              {t(
                "Con Google, autoriza el acceso. Con correo, abre el enlace o ingresa tu código de 6 cifras.",
                "With Google, authorize access. With email, open the link or enter your 6-digit code."
              )}
            </span>
          </li>
          <li>
            <strong>{t("Reserva y embarca con QR", "Book & board with QR")}</strong>
            <span>
              {t(
                "Reserva hasta 8 cupos, confirma el pago en 15 minutos y recibe un ticket QR colectivo válido sin conexión.",
                "Reserve up to 8 seats, confirm payment within 15 minutes and receive a collective offline-ready QR ticket."
              )}
            </span>
          </li>
        </ol>
      </section>
    </main>
  );
}
