"use client";

import { useEffect, useState } from "react";
import { ApiError, requestJSON } from "@/lib/journey";

type AdminPermit = {
  id: string;
  boat_id: string;
  owner_id?: string;
  boat_name?: string;
  boat_kind?: "normal" | "fast";
  boat_capacity?: number;
  expires_on: string;
  mime_type: string;
  byte_size: number;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
};

export function AdminPermitsPanel({ lang }: { lang: "es" | "en" }) {
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const [permits, setPermits] = useState<AdminPermit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    requestJSON<{ permits: AdminPermit[] }>("/api/permisos", undefined, controller.signal)
      .then((res) => {
        if (!live) return;
        setPermits(res.permits ?? []);
        setError("");
      })
      .catch((e) => {
        if (!live) return;
        const st = e instanceof ApiError ? e.status : 0;
        setError(
          st === 403
            ? t("Se requiere rol de administrador.", "Administrator role required.")
            : t("No se pudieron cargar los permisos DICAPI.", "Could not load DICAPI permits.")
        );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, lang]);

  async function openDocument(permitId: string) {
    setBusyId(permitId);
    setNotice("");
    setError("");
    try {
      const res = await requestJSON<{ url: string }>(`/api/permisos?id=${encodeURIComponent(permitId)}`);
      if (res.url) {
        window.open(res.url, "_blank", "noopener,noreferrer");
      }
    } catch {
      setError(t("No se pudo generar el enlace temporal de descarga.", "Could not generate temporary download URL."));
    } finally {
      setBusyId("");
    }
  }

  async function decide(permitId: string, status: "approved" | "rejected") {
    setBusyId(permitId);
    setNotice("");
    setError("");
    try {
      await requestJSON(
        `/api/permisos?id=${encodeURIComponent(permitId)}`,
        { status },
        undefined,
        "PATCH"
      );
      setNotice(
        status === "approved"
          ? t("Permiso DICAPI aprobado. La embarcación ya puede publicar salidas.", "DICAPI permit approved. The vessel can now publish departures.")
          : t("Permiso DICAPI rechazado.", "DICAPI permit rejected.")
      );
      setVersion((v) => v + 1);
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0;
      setError(
        st === 409
          ? t("El permiso no cumple requisitos de vigencia o integridad del archivo.", "The permit failed validity or file integrity checks.")
          : t("No se pudo registrar la decisión.", "Could not record the decision.")
      );
    } finally {
      setBusyId("");
    }
  }

  const pendingCount = permits.filter((p) => p.status === "pending").length;
  const statusText: Record<AdminPermit["status"], string> = {
    pending: t("Pendiente", "Pending"),
    approved: t("Aprobado", "Approved"),
    rejected: t("Rechazado", "Rejected"),
  };

  return (
    <section className="admin-section" aria-labelledby="admin-permits-title">
      <div className="expediente-header">
        <div>
          <h2 id="admin-permits-title">
            {t("Revisión de permisos DICAPI", "DICAPI permit review")} ({pendingCount}{" "}
            {t("pendientes", "pending")})
          </h2>
          <p>
            {t(
              "Aprueba o rechaza los documentos de habilitación náutica subidos por operadores. Los archivos se almacenan en bucket privado y se abren con enlace firmado temporal (60 s).",
              "Approve or reject nautical permits uploaded by operators. Files live in a private bucket and open via 60-second signed links."
            )}
          </p>
        </div>
        <button
          type="button"
          className="button-secondary chip-btn"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setVersion((v) => v + 1);
          }}
        >
          {t("Actualizar", "Refresh")}
        </button>
      </div>

      {notice && (
        <p role="status" aria-live="polite">
          {notice}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p role="status">{t("Consultando permisos…", "Loading permits…")}</p>
      ) : permits.length === 0 ? (
        <p className="notice">{t("No hay permisos registrados todavía.", "No permits submitted yet.")}</p>
      ) : (
        <div className="operator-list">
          {permits.map((p) => (
            <article key={p.id} className="reservation-leaf operator-card">
              <div className="reservation-heading">
                <h3>{p.boat_name ?? `${t("Embarcación", "Vessel")} ${p.boat_id.slice(0, 8)}`}</h3>
                <span className={`status-mark ${p.status === "pending" ? "urgent-mark" : ""}`}>
                  {statusText[p.status]}
                </span>
              </div>
              <p className="small-print">
                {t("Vence el", "Expires on")} <strong>{p.expires_on}</strong> · {p.mime_type} ·{" "}
                {Math.max(1, Math.round(p.byte_size / 1024))} KB
                {p.boat_capacity ? ` · ${p.boat_capacity} ${t("cupos", "seats")}` : ""}
              </p>
              <p className="small-print">
                {t("ID permiso:", "Permit ID:")} <code>{p.id}</code>
              </p>
              <div className="action-row">
                <button
                  type="button"
                  className="button-secondary"
                  disabled={busyId === p.id}
                  onClick={() => void openDocument(p.id)}
                >
                  {t("Ver documento firmado", "View signed document")}
                </button>
                {p.status !== "approved" && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void decide(p.id, "approved")}
                  >
                    {busyId === p.id ? t("Procesando…", "Working…") : t("Aprobar permiso", "Approve permit")}
                  </button>
                )}
                {p.status !== "rejected" && (
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={busyId === p.id}
                    onClick={() => void decide(p.id, "rejected")}
                  >
                    {t("Rechazar", "Reject")}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
