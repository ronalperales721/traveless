"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type Journey,
  type Lang,
  ApiError,
  bookingCode,
  bookingStatus,
  errorMessage,
  formatCountdown,
  money,
  requestJSON,
  tripDate,
} from "@/lib/journey";
import { JourneyNav, Fare } from "../../../viajes/journey-parts";

export function PaymentReviewClient({
  reservationId,
  lang,
  identity,
  simulator,
  stripeTest,
}: {
  reservationId: string;
  lang: Lang;
  identity: string;
  simulator: boolean;
  stripeTest: boolean;
}) {
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const router = useRouter();
  const lock = useRef(false);

  const [journey, setJourney] = useState<Journey | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [copiedUuid, setCopiedUuid] = useState(false);

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    requestJSON<{ journeys: Journey[] }>(`/api/mis-viajes?lang=${lang}`, undefined, controller.signal)
      .then((data) => {
        if (!live) return;
        const found = data.journeys.find((j) => j.id === reservationId) ?? null;
        setJourney(found);
        setNow(Date.now());
        if (!found) {
          setError(t("No encontramos esta reserva en tu cuenta.", "We could not find this booking in your account."));
        }
      })
      .catch((e) => {
        if (live) setError(errorMessage(e, lang));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      live = false;
      controller.abort();
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservationId, lang, identity]);

  async function copyUuid(raw: string) {
    try {
      await navigator.clipboard.writeText(raw);
      setCopiedUuid(true);
      setTimeout(() => setCopiedUuid(false), 2000);
    } catch {
      setCopiedUuid(false);
    }
  }

  async function processPayment(decision: "approved" | "rejected") {
    if (lock.current || !journey) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    setFailed(false);
    const key = `traveless-payment:${identity}:${journey.id}`;
    try {
      const raw = sessionStorage.getItem(key);
      const event = raw
        ? JSON.parse(raw)
        : { reservation_id: journey.id, event_id: crypto.randomUUID(), decision };
      if (event.decision !== decision) {
        setFailed(true);
        setNotice(
          t(
            "Reintenta primero la operación anterior: el resultado aún no está confirmado.",
            "Retry the previous action first: its result is not confirmed yet."
          )
        );
        return;
      }
      sessionStorage.setItem(key, JSON.stringify(event));
      const result = await requestJSON<{ payment: { decision: string }; ticket: { code: string } | null }>(
        "/api/pagos/simular",
        event
      );
      if (!result.payment || (decision === "approved" && !result.ticket?.code)) {
        throw new Error("Incomplete result");
      }
      sessionStorage.removeItem(key);
      router.push(
        `/mis-viajes/${journey.id}/resultado?lang=${lang}&source=checkout&decision=${decision}`
      );
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        sessionStorage.removeItem(key);
      }
      setFailed(true);
      setNotice(errorMessage(e, lang));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function startCardCheckout() {
    if (lock.current || !journey) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    setFailed(false);
    try {
      const result = await requestJSON<{ url: string }>("/api/checkout/stripe", {
        reservation_id: journey.id,
      });
      const url = new URL(result.url);
      if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com") {
        throw new Error("Invalid checkout");
      }
      window.location.assign(url.href);
    } catch (e) {
      setFailed(true);
      setNotice(errorMessage(e, lang));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const nextLang: Lang = lang === "es" ? "en" : "es";
  const status = journey ? bookingStatus(journey.status, journey.expires_at, now) : "";
  const countdown = journey
    ? formatCountdown(journey.expires_at, now)
    : { expired: false, remainingSeconds: 0, text: "--:--" };
  const urgentClock = !countdown.expired && countdown.remainingSeconds > 0 && countdown.remainingSeconds <= 180;

  return (
    <main id="contenido" className="page-wrap journey-page" lang={lang}>
      <JourneyNav
        lang={lang}
        current="mis-viajes"
        langHref={`/mis-viajes/${reservationId}/pagar?lang=${nextLang}`}
      />
      <Link className="back-link" href={`/mis-viajes?lang=${lang}`}>
        ← {t("Volver a Mis reservas", "Back to My bookings")}
      </Link>

      <div className="journey-heading">
        <span className="pilot-badge">
          {t("PAGO SEGURO · EXPEDIENTE OFICIAL", "SECURE CHECKOUT · OFFICIAL RECORD")}
        </span>
        <h1>{t("Confirma tu pago.", "Confirm your payment.")}</h1>
        <p>
          {t(
            "Revisa tu expediente, el desglose oficial y el tiempo restante de retención antes de confirmar.",
            "Review your booking code, fare breakdown and remaining hold time before confirming."
          )}
        </p>
      </div>

      {loading ? (
        <p role="status">{t("Cargando expediente de reserva…", "Loading reservation details…")}</p>
      ) : error || !journey ? (
        <div role="alert" className="notice">
          <p>{error || t("Reserva no encontrada.", "Booking not found.")}</p>
          <Link className="button button-secondary" href={`/mis-viajes?lang=${lang}`}>
            {t("Ir a Mis reservas", "Go to My bookings")}
          </Link>
        </div>
      ) : (
        <div className="journey-columns payment-columns">
          <section className="booking-leaf" aria-labelledby="expediente-title">
            <div className="expediente-header">
              <div>
                <span className="small-print">{t("EXPEDIENTE DE RESERVA", "BOOKING RECORD")}</span>
                <h2 id="expediente-title">{bookingCode(journey.id)}</h2>
              </div>
              <button
                type="button"
                className="button-secondary chip-btn"
                onClick={() => void copyUuid(journey.id)}
              >
                {copiedUuid ? t("UUID copiado", "UUID copied") : t("Copiar UUID", "Copy UUID")}
              </button>
            </div>

            {status === "pending" && (
              <div className={`countdown-box ${urgentClock ? "urgent" : ""}`} aria-live="off">
                <div>
                  <span className="small-print">
                    {t("TIEMPO RESTANTE DE RETENCIÓN", "REMAINING SEAT HOLD")}
                  </span>
                  <strong className="countdown-clock">{countdown.text}</strong>
                </div>
                <p className="small-print">
                  {t("Vence el", "Expires at")} {tripDate(journey.expires_at, lang)}.{" "}
                  {t("Reloj orientativo; el servidor decide la vigencia.", "Indicative clock; the server decides validity.")}
                </p>
              </div>
            )}

            {status === "confirmed" && (
              <div className="notice">
                <p>
                  {t(
                    "Esta reserva ya está confirmada y tiene ticket emitido.",
                    "This booking is already confirmed with an issued ticket."
                  )}
                </p>
                <Link className="button" href={`/mis-viajes/${journey.id}/resultado?lang=${lang}`}>
                  {t("Ver ticket QR", "View QR ticket")}
                </Link>
              </div>
            )}

            {(status === "expired" || status === "rejected") && (
              <div role="alert">
                <p>
                  {status === "expired"
                    ? t(
                        "La ventana de 15 minutos venció y los cupos fueron liberados automáticamente. Si realizaste un pago tardío, el servidor gestiona el reembolso sin emitir ticket.",
                        "The 15-minute window expired and seats were automatically released. Late payments are refunded without issuing a ticket."
                      )
                    : t(
                        "Esta reserva fue cancelada y sus cupos fueron liberados.",
                        "This booking was cancelled and its seats were released."
                      )}
                </p>
                <Link className="button button-secondary" href={`/viajes?lang=${lang}`}>
                  {t("Explorar nuevas salidas", "Explore new departures")}
                </Link>
              </div>
            )}

            <dl className="profile-fields">
              <div>
                <dt>{t("Destino y recorrido", "Destination & tour")}</dt>
                <dd>
                  {journey.destination} — {journey.tour}
                </dd>
              </div>
              <div>
                <dt>{t("Salida (hora de Perú)", "Departure (Peru time)")}</dt>
                <dd>{tripDate(journey.starts_at, lang)}</dd>
              </div>
              <div>
                <dt>{t("Grupo reservado", "Reserved group")}</dt>
                <dd>
                  {journey.passengers} {t("pasajeros", "passengers")} ·{" "}
                  {money(journey.unit_price_cents, lang)} {t("c/u", "each")}
                </dd>
              </div>
            </dl>

            <h3>{t("Desglose oficial de cargos", "Official charge breakdown")}</h3>
            <Fare charges={journey.charges} lang={lang} passengers={journey.passengers} />
            <p className="fare-total">
              <span>{t("Total a pagar ahora", "Total to pay now")}</span>
              <strong>{money(journey.total_cents, lang)}</strong>
            </p>
            <p className="small-print">
              {t(
                "Los cargos externos u opcionales son referencias por persona y no se cobran en esta pantalla.",
                "External or optional charges are per-person references and are not collected here."
              )}
            </p>
          </section>

          <aside className="booking-leaf payment-side" aria-labelledby="protocol-title">
            <h2 id="protocol-title">
              {t("Primero, el pago. Después, tu ticket.", "First, payment. Then, your ticket.")}
            </h2>
            <ol className="ledger-steps">
              <li>
                <strong>{t("01 · Realiza el pago", "01 · Complete payment")}</strong>
                <p>
                  {t(
                    "Confirma el pago en línea dentro de los 15 minutos de retención de cupos.",
                    "Complete your online payment within the 15-minute seat hold window."
                  )}
                </p>
              </li>
              <li>
                <strong>{t("02 · Confirmación del servidor", "02 · Server confirmation")}</strong>
                <p>
                  {t(
                    "Traveless verifica la transacción en el servidor y asegura tus asientos de forma definitiva.",
                    "Traveless verifies the transaction on the server and secures your seats."
                  )}
                </p>
              </li>
              <li>
                <strong>{t("03 · Emisión de ticket QR colectivo", "03 · Collective QR ticket issuance")}</strong>
                <p>
                  {t(
                    "Se genera un único QR sin datos personales válido para todo tu grupo, incluso sin cobertura en el muelle.",
                    "A single QR without personal data is issued for your entire group, valid even offline at the pier."
                  )}
                </p>
              </li>
            </ol>

            {status === "pending" && (
              <div className="payment-actions-box">
                {stripeTest && (
                  <button type="button" disabled={busy} onClick={() => void startCardCheckout()}>
                    {busy ? t("Abriendo pasarela…", "Opening checkout…") : t("Pagar con tarjeta", "Pay with card")}
                  </button>
                )}
                {simulator && (
                  <div className="action-row">
                    <button type="button" disabled={busy} onClick={() => void processPayment("approved")}>
                      {busy ? t("Procesando…", "Processing…") : t("Confirmar pago", "Confirm payment")}
                    </button>
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={busy}
                      onClick={() => void processPayment("rejected")}
                    >
                      {t("Cancelar reserva", "Cancel booking")}
                    </button>
                  </div>
                )}
                {!stripeTest && !simulator && (
                  <p className="notice">
                    {t(
                      "La pasarela de pago no está habilitada en este momento.",
                      "Online payment checkout is currently unavailable."
                    )}
                  </p>
                )}
                {notice && (
                  <p role={failed ? "alert" : "status"} aria-live="polite">
                    {notice}
                  </p>
                )}
              </div>
            )}

            <section className="test-cards-box" aria-labelledby="guarantee-title">
              <h3 id="guarantee-title">
                {t("Garantía de reserva y transparencia", "Booking guarantee & transparency")}
              </h3>
              <ul className="ledger-bullets">
                <li>
                  {t(
                    "Tarifa congelada en soles (PEN) al momento de reservar.",
                    "Fare locked in Peruvian Soles (PEN) when your booking is created."
                  )}
                </li>
                <li>
                  {t(
                    "Reembolso automático si un pago se procesa después de vencer la reserva.",
                    "Automatic refund if a payment completes after the 15-minute expiration."
                  )}
                </li>
                <li>
                  {t(
                    "Soporte para tarjetas de crédito/débito; Yape y Plin próximamente.",
                    "Credit/debit card checkout supported; Yape and Plin coming soon."
                  )}
                </li>
              </ul>
            </section>
          </aside>
        </div>
      )}
    </main>
  );
}
