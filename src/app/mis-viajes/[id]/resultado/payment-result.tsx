"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  type Journey,
  type Lang,
  bookingCode,
  bookingStatus,
  errorMessage,
  money,
  requestJSON,
  tripDate,
} from "@/lib/journey";
import { JourneyNav } from "../../../viajes/journey-parts";
import { Ticket } from "../../bookings";

const MAX_ATTEMPTS = 5;

export function PaymentResultClient({
  reservationId,
  lang,
  source,
  returnState,
}: {
  reservationId: string;
  lang: Lang;
  source: string;
  returnState: string;
}) {
  const t = (es: string, en: string) => (lang === "es" ? es : en);

  const [journey, setJourney] = useState<Journey | null>(null);
  const [attempt, setAttempt] = useState(1);
  const [polling, setPolling] = useState(returnState !== "cancelled");
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [trigger, setTrigger] = useState(0);

  useEffect(() => {
    let live = true;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const controller = new AbortController();

    async function poll(step: number) {
      if (!live) return;
      setAttempt(step);
      try {
        const data = await requestJSON<{ journeys: Journey[] }>(
          `/api/mis-viajes?lang=${lang}`,
          undefined,
          controller.signal
        );
        if (!live) return;
        const found = data.journeys.find((j) => j.id === reservationId) ?? null;
        const currentNow = Date.now();
        setJourney(found);
        setNow(currentNow);
        setError(found ? "" : t("No encontramos esta reserva en tu cuenta.", "Booking not found in your account."));
        if (!found) {
          setPolling(false);
          return;
        }
        const st = bookingStatus(found.status, found.expires_at, currentNow);
        if (st === "confirmed" || st === "rejected" || st === "expired" || returnState === "cancelled") {
          setPolling(false);
          return;
        }
        if (step < MAX_ATTEMPTS) {
          timeoutId = setTimeout(() => void poll(step + 1), 2000);
        } else {
          setPolling(false);
        }
      } catch (e) {
        if (!live) return;
        setError(errorMessage(e, lang));
        setPolling(false);
      }
    }

    void poll(1);

    return () => {
      live = false;
      controller.abort();
      if (timeoutId) clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservationId, lang, returnState, trigger]);

  const status = journey ? bookingStatus(journey.status, journey.expires_at, now) : "";
  const visualState: "confirming" | "confirmed" | "not_confirmed_yet" | "cancelled" | "expired" =
    status === "confirmed"
      ? "confirmed"
      : status === "expired"
      ? "expired"
      : status === "rejected" || returnState === "cancelled"
      ? "cancelled"
      : polling
      ? "confirming"
      : "not_confirmed_yet";

  const step1Done = visualState !== "cancelled";
  const step2Done = visualState === "confirmed";
  const step3Done = visualState === "confirmed" && !!journey?.ticket_code;
  const nextLang: Lang = lang === "es" ? "en" : "es";

  return (
    <main id="contenido" className="page-wrap journey-page" lang={lang}>
      <JourneyNav
        lang={lang}
        current="mis-viajes"
        langHref={`/mis-viajes/${reservationId}/resultado?lang=${nextLang}${source ? `&source=${source}` : ""}${returnState ? `&state=${returnState}` : ""}`}
      />

      <div className="journey-heading">
        <span className="pilot-badge">
          {t("VERIFICACIÓN DEL SERVIDOR · RESULTADO DE PAGO", "SERVER VERIFICATION · PAYMENT RESULT")}
        </span>
        <h1>
          {visualState === "confirmed"
            ? t("Reserva confirmada.", "Booking confirmed.")
            : visualState === "confirming"
            ? t("Confirmando tu pago…", "Confirming your payment…")
            : visualState === "cancelled"
            ? t("Sin pago confirmado.", "Payment not completed.")
            : visualState === "expired"
            ? t("Reserva vencida.", "Booking expired.")
            : t("Aún sin confirmación del servidor.", "Not confirmed by server yet.")}
        </h1>
        {journey && (
          <p>
            {t("Expediente", "Record")} <strong>{bookingCode(journey.id)}</strong> · {journey.destination} —{" "}
            {journey.tour}
          </p>
        )}
      </div>

      <ol className="result-stepper" aria-label={t("Etapas de confirmación", "Confirmation stages")}>
        <li className={step1Done ? "done" : "failed"}>
          <span>01</span>
          <strong>{t("Pago enviado", "Payment submitted")}</strong>
        </li>
        <li className={step2Done ? "done" : visualState === "confirming" ? "active" : ""}>
          <span>02</span>
          <strong>{t("Confirmación del servidor", "Server confirmation")}</strong>
        </li>
        <li className={step3Done ? "done" : ""}>
          <span>03</span>
          <strong>{t("Ticket QR emitido", "QR ticket issued")}</strong>
        </li>
      </ol>

      {error && (
        <div role="alert" className="notice">
          <p>{error}</p>
        </div>
      )}

      <section className="booking-leaf result-card" aria-live="polite">
        {visualState === "confirming" && (
          <>
            <h2>{t("Consultando confirmación oficial…", "Checking official confirmation…")}</h2>
            <p>
              {t(
                "El servidor confirma tu pago antes de emitir el ticket. No cierres esta ventana.",
                "The server confirms your payment before issuing the ticket. Keep this window open."
              )}
            </p>
            <div className="progress-wrap">
              <div
                className="progress-track"
                role="progressbar"
                aria-valuemin={1}
                aria-valuemax={MAX_ATTEMPTS}
                aria-valuenow={attempt}
              >
                <div className="progress-fill" style={{ width: `${(attempt / MAX_ATTEMPTS) * 100}%` }} />
              </div>
              <span className="small-print">
                {t("Intento", "Attempt")} {attempt} / {MAX_ATTEMPTS}
              </span>
            </div>
          </>
        )}

        {visualState === "confirmed" && journey && (
          <>
            <p className="status-mark">{t("PAGO VERIFICADO POR EL SERVIDOR", "SERVER-VERIFIED PAYMENT")}</p>
            <p>
              <strong>{tripDate(journey.starts_at, lang)}</strong> · {journey.passengers}{" "}
              {t("pasajeros", "passengers")} · <strong>{money(journey.total_cents, lang)}</strong>
            </p>
            {journey.ticket_code && <Ticket code={journey.ticket_code} lang={lang} />}
            <div className="action-row operator-gap">
              <Link className="button" href={`/mis-viajes?lang=${lang}#${journey.id}`}>
                {t("Ver en Mis reservas", "View in My bookings")}
              </Link>
              <Link className="button button-secondary" href={`/viajes?lang=${lang}`}>
                {t("Explorar más salidas", "Explore more departures")}
              </Link>
            </div>
          </>
        )}

        {visualState === "not_confirmed_yet" && (
          <>
            <h2>{t("Confirmación todavía pendiente", "Confirmation still pending")}</h2>
            <p>
              {t(
                "Completamos 5 consultas automáticas sin recibir aún la confirmación final del webhook. Esto puede ocurrir si la pasarela tarda unos segundos o si no finalizaste el formulario de pago.",
                "We completed 5 automatic checks without receiving final webhook confirmation yet. This can happen if the gateway is delayed or checkout was left unfinished."
              )}
            </p>
            <div className="action-row">
              <button
                type="button"
                onClick={() => {
                  setAttempt(1);
                  setPolling(true);
                  setTrigger((x) => x + 1);
                }}
              >
                {t("Volver a comprobar ahora", "Check again now")}
              </button>
              <Link className="button button-secondary" href={`/mis-viajes/${reservationId}/pagar?lang=${lang}`}>
                {t("Volver a revisión de pago", "Return to payment review")}
              </Link>
              <Link className="button button-secondary" href={`/mis-viajes?lang=${lang}`}>
                {t("Ir a Mis reservas", "Go to My bookings")}
              </Link>
            </div>
          </>
        )}

        {visualState === "cancelled" && (
          <>
            <h2>{t("Pago cancelado o rechazado", "Payment cancelled or declined")}</h2>
            <p>
              {status === "rejected"
                ? t(
                    "El pago fue rechazado y tus cupos se liberaron automáticamente. No se emitió ticket.",
                    "The payment was declined and your seats were automatically released. No ticket was issued."
                  )
                : t(
                    "Regresaste sin completar el pago. Si tu reserva aún está dentro de los 15 minutos, puedes reintentarlo desde la pantalla de pago.",
                    "You returned without completing payment. If your booking is still within the 15-minute window, you can retry from the payment screen."
                  )}
            </p>
            <div className="action-row">
              {status === "pending" && (
                <Link className="button" href={`/mis-viajes/${reservationId}/pagar?lang=${lang}`}>
                  {t("Reintentar pago", "Retry payment")}
                </Link>
              )}
              <Link className="button button-secondary" href={`/viajes?lang=${lang}`}>
                {t("Explorar salidas", "Explore departures")}
              </Link>
              <Link className="button button-secondary" href={`/mis-viajes?lang=${lang}`}>
                {t("Mis reservas", "My bookings")}
              </Link>
            </div>
          </>
        )}

        {visualState === "expired" && (
          <>
            <h2>{t("Reserva vencida (15 minutos agotados)", "Booking expired (15 minutes elapsed)")}</h2>
            <p>
              {t(
                "El plazo de retención expiró y los cupos fueron liberados. Si un pago llegó tarde, el servidor procesa el reembolso automático sin emitir ticket.",
                "The hold period elapsed and seats were released. If a payment arrived late, the server triggers an automatic refund without issuing a ticket."
              )}
            </p>
            <div className="action-row">
              <Link className="button" href={`/viajes?lang=${lang}`}>
                {t("Elegir otra salida", "Choose another departure")}
              </Link>
              <Link className="button button-secondary" href={`/mis-viajes?lang=${lang}`}>
                {t("Ver historial", "View history")}
              </Link>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
