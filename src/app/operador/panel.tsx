"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, requestJSON } from "@/lib/journey";
import {
  type ChargeDraft,
  type DepartureTab,
  type OperatorBoat,
  type OperatorDeparture,
  type OperatorDestination,
  type OperatorPermit,
  type OperatorTour,
  boatHasApprovedPermit,
  buildDeparturePayload,
  canCompleteDeparture,
  centsToPenInput,
  computeReadiness,
  defaultDepartureDateTime,
  departureStatusLabel,
  duplicateDepartureDefaults,
  filterOperatorDepartures,
  formatPen,
  formatPeruDate,
  operatorErrorMessage,
  penToCents,
  peruDateFromIso,
  peruDateTimeToIso,
  peruTimeFromIso,
} from "@/lib/operator-panel";

type Section = "salidas" | "tours" | "flota";

function initialCharges(): ChargeDraft[] {
  return [
    {
      id: "c1",
      kind: "included",
      label_es: "Navegación ida y vuelta",
      label_en: "Round-trip navigation",
      amount_pen: "45.00",
    },
    {
      id: "c2",
      kind: "external",
      label_es: "Balsa de totora (referencial)",
      label_en: "Reed raft (reference)",
      amount_pen: "15.00",
    },
  ];
}

async function readLocalPendingForDeparture(departureId: string): Promise<number> {
  if (typeof indexedDB === "undefined") return 0;
  try {
    return await new Promise<number>((resolve) => {
      const req = indexedDB.open("traveless-boarding-v1", 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("state")) {
          req.result.createObjectStore("state");
        }
      };
      req.onerror = () => resolve(0);
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction("state", "readonly");
          const get = tx.objectStore("state").get("active");
          get.onsuccess = () => {
            const val = get.result as
              | { manifest?: { departure_id?: string }; queue?: unknown[] }
              | undefined;
            const count =
              val?.manifest?.departure_id === departureId && Array.isArray(val.queue)
                ? val.queue.length
                : 0;
            db.close();
            resolve(count);
          };
          get.onerror = () => {
            db.close();
            resolve(0);
          };
        } catch {
          db.close();
          resolve(0);
        }
      };
    });
  } catch {
    return 0;
  }
}

export function OperatorPanel({
  identity,
  lang = "es",
}: {
  identity: string;
  lang?: "es" | "en";
}) {
  const t = (es: string, en: string) => (lang === "es" ? es : en);
  const nextLang = lang === "es" ? "en" : "es";

  const [section, setSection] = useState<Section>("salidas");
  const [depTab, setDepTab] = useState<DepartureTab>("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(0);

  const [destinations, setDestinations] = useState<OperatorDestination[]>([]);
  const [boats, setBoats] = useState<OperatorBoat[]>([]);
  const [permits, setPermits] = useState<OperatorPermit[]>([]);
  const [tours, setTours] = useState<OperatorTour[]>([]);
  const [departures, setDepartures] = useState<OperatorDeparture[]>([]);

  // Departure form state (also supports editing unreserved drafts/departures)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [depTourId, setDepTourId] = useState("");
  const [depBoatId, setDepBoatId] = useState("");
  const [depDate, setDepDate] = useState("");
  const [depTime, setDepTime] = useState("08:00");
  const [depCapacity, setDepCapacity] = useState(10);
  const [depPublished, setDepPublished] = useState(true);
  const [charges, setCharges] = useState<ChargeDraft[]>(initialCharges);
  const [depBusy, setDepBusy] = useState(false);
  const [depNotice, setDepNotice] = useState("");
  const [depError, setDepError] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [completingId, setCompletingId] = useState("");

  // RF-25 Completion confirmation dialog state
  const [confirmModal, setConfirmModal] = useState<{
    departure: OperatorDeparture;
    localPendingCount: number;
  } | null>(null);

  // Tour form state
  const [tourDest, setTourDest] = useState("");
  const [tourNameEs, setTourNameEs] = useState("");
  const [tourNameEn, setTourNameEn] = useState("");
  const [tourDuration, setTourDuration] = useState(240);
  const [tourBusy, setTourBusy] = useState(false);
  const [tourNotice, setTourNotice] = useState("");
  const [tourError, setTourError] = useState("");

  // Boat form state
  const [boatName, setBoatName] = useState("");
  const [boatKind, setBoatKind] = useState<"normal" | "fast">("normal");
  const [boatCapacity, setBoatCapacity] = useState(12);
  const [boatJackets, setBoatJackets] = useState(14);
  const [boatOxygen, setBoatOxygen] = useState(true);
  const [boatRadio, setBoatRadio] = useState(true);
  const [boatBusy, setBoatBusy] = useState(false);
  const [boatNotice, setBoatNotice] = useState("");
  const [boatError, setBoatError] = useState("");

  // Permit upload state
  const [permitBoatId, setPermitBoatId] = useState("");
  const [permitExpires, setPermitExpires] = useState("2029-12-31");
  const [permitFile, setPermitFile] = useState<File | null>(null);
  const [permitBusy, setPermitBusy] = useState(false);
  const [permitNotice, setPermitNotice] = useState("");
  const [permitError, setPermitError] = useState("");
  const permitInputRef = useRef<HTMLInputElement>(null);
  const chargeCounter = useRef(3);

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    Promise.all([
      requestJSON<{ destinations: OperatorDestination[] }>(`/api/destinos?lang=${lang}`, undefined, controller.signal),
      requestJSON<{ boats: OperatorBoat[] }>("/api/embarcaciones", undefined, controller.signal),
      requestJSON<{ permits: OperatorPermit[] }>("/api/permisos", undefined, controller.signal),
      requestJSON<{ tours: OperatorTour[] }>("/api/tours", undefined, controller.signal),
      requestJSON<{ departures: OperatorDeparture[] }>("/api/salidas?mine=true", undefined, controller.signal),
    ])
      .then(([destRes, boatRes, permitRes, tourRes, depRes]) => {
        if (!live) return;
        const nextDests = destRes.destinations ?? [];
        const nextBoats = boatRes.boats ?? [];
        const nextPermits = permitRes.permits ?? [];
        const nextTours = tourRes.tours ?? [];
        const nextDeps = depRes.departures ?? [];
        const currentNow = Date.now();
        const defDt = defaultDepartureDateTime(currentNow);

        setDestinations(nextDests);
        setBoats(nextBoats);
        setPermits(nextPermits);
        setTours(nextTours);
        setDepartures(nextDeps);
        setNow(currentNow);
        setLoadError("");

        setDepDate((prev) => prev || defDt.date);
        setDepTourId((prev) => (prev && nextTours.some((x) => x.id === prev) ? prev : nextTours[0]?.id ?? ""));
        setDepBoatId((prev) => {
          if (prev && nextBoats.some((b) => b.id === prev)) return prev;
          const first = nextBoats[0];
          if (first) setDepCapacity((c) => Math.min(Math.max(c, 1), first.capacity));
          return first?.id ?? "";
        });
        setTourDest((prev) => (prev && nextDests.some((d) => d.slug === prev) ? prev : nextDests[0]?.slug ?? ""));
        setPermitBoatId((prev) => (prev && nextBoats.some((b) => b.id === prev) ? prev : nextBoats[0]?.id ?? ""));
      })
      .catch((error) => {
        if (!live) return;
        const status = error instanceof ApiError ? error.status : 0;
        setLoadError(operatorErrorMessage(status));
      })
      .finally(() => {
        if (live) setLoading(false);
      });

    return () => {
      live = false;
      controller.abort();
    };
  }, [identity, version, lang]);

  const selectedBoat = boats.find((b) => b.id === depBoatId) ?? null;
  const selectedTour = tours.find((x) => x.id === depTourId) ?? null;

  const estimatedIncludedCents = charges.reduce((sum, row) => {
    if (row.kind !== "included") return sum;
    const cents = penToCents(row.amount_pen);
    return cents !== null ? sum + cents : sum;
  }, 0);

  const todayPeru = now ? (peruDateFromIso(new Date(now).toISOString()) ?? depDate) : depDate || "2026-01-01";
  const selectedStartIso = peruDateTimeToIso(depDate, depTime);
  const requiredPermitDate = (() => {
    if (!selectedStartIso) return todayPeru;
    const endMs = Date.parse(selectedStartIso) + (selectedTour?.duration_minutes ?? 60) * 60_000;
    const endDate = peruDateFromIso(new Date(endMs).toISOString());
    if (!endDate) return todayPeru;
    return endDate > todayPeru ? endDate : todayPeru;
  })();

  const selectedBoatPermitOk = selectedBoat
    ? boatHasApprovedPermit(selectedBoat.id, permits, requiredPermitDate)
    : false;

  const readiness = computeReadiness(boats, permits, tours, destinations, todayPeru);
  const tourById = new Map(tours.map((x) => [x.id, x]));
  const boatById = new Map(boats.map((b) => [b.id, b]));
  const destBySlug = new Map(destinations.map((d) => [d.slug, d]));

  const toCompleteList = filterOperatorDepartures(departures, "to_complete", now);
  const visibleDepartures = filterOperatorDepartures(departures, depTab, now);

  const depTabs: [DepartureTab, string, number][] = [
    ["to_complete", t("Por completar", "To complete"), toCompleteList.length],
    ["upcoming", t("Próximas", "Upcoming"), filterOperatorDepartures(departures, "upcoming", now).length],
    ["drafts", t("Borradores", "Drafts"), filterOperatorDepartures(departures, "drafts", now).length],
    ["completed", t("Completadas", "Completed"), filterOperatorDepartures(departures, "completed", now).length],
    ["all", t("Todas", "All"), departures.length],
  ];

  function refreshAll() {
    setLoading(true);
    setVersion((v) => v + 1);
  }

  function handleBoatSelection(newBoatId: string) {
    setDepBoatId(newBoatId);
    const nextBoat = boats.find((b) => b.id === newBoatId);
    if (nextBoat && depCapacity > nextBoat.capacity) {
      setDepCapacity(nextBoat.capacity);
    }
  }

  function updateCharge(id: string, patch: Partial<ChargeDraft>) {
    setCharges((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function addChargeRow() {
    if (charges.length >= 20) return;
    const id = `c${chargeCounter.current++}`;
    setCharges((prev) => [...prev, { id, kind: "optional", label_es: "", label_en: "", amount_pen: "" }]);
  }

  function removeChargeRow(id: string) {
    if (charges.length <= 1) return;
    setCharges((prev) => prev.filter((row) => row.id !== id));
  }

  function resetDepartureForm() {
    setEditingId(null);
    const defDt = defaultDepartureDateTime(now || Date.now());
    setDepDate(defDt.date);
    setDepTime(defDt.time);
    setDepPublished(true);
    setCharges(initialCharges());
  }

  function handleDuplicateDeparture(dep: OperatorDeparture) {
    const dup = duplicateDepartureDefaults(dep, now || Date.now());
    setEditingId(null);
    setDepTourId(dup.tourId);
    setDepBoatId(dup.boatId);
    setDepDate(dup.date);
    setDepTime(dup.time);
    setDepCapacity(dup.capacity);
    setDepPublished(dup.published);
    setCharges(dup.charges);
    setDepError("");
    setDepNotice(
      t(
        "Formulario precargado a partir de la salida seleccionada. Ajusta la fecha y pulsa Publicar o Guardar borrador.",
        "Form prefilled from the selected departure. Adjust the date and click Publish or Save draft."
      )
    );
    document.getElementById("new-departure-title")?.scrollIntoView({ block: "start" });
  }

  function handleEditDeparture(dep: OperatorDeparture) {
    setEditingId(dep.id);
    setDepTourId(dep.tour_id);
    setDepBoatId(dep.boat_id);
    setDepDate(peruDateFromIso(dep.starts_at) ?? defaultDepartureDateTime(now || Date.now()).date);
    setDepTime(peruTimeFromIso(dep.starts_at));
    setDepCapacity(dep.capacity);
    setDepPublished(dep.published);
    setCharges(
      dep.charges.map((ch, idx) => ({
        id: `edit-${idx + 1}`,
        kind: ch.kind,
        label_es: ch.label_es,
        label_en: ch.label_en,
        amount_pen: centsToPenInput(ch.amount_cents),
      }))
    );
    setDepError("");
    setDepNotice(
      t(
        "Editando salida sin reservas. Puedes modificar horarios, tarifas o publicarla.",
        "Editing unreserved departure. You can update schedule, fares or publish it."
      )
    );
    document.getElementById("new-departure-title")?.scrollIntoView({ block: "start" });
  }

  async function handleSaveDeparture(event: React.FormEvent) {
    event.preventDefault();
    if (depBusy) return;
    setDepError("");
    setDepNotice("");

    if (selectedBoat && depCapacity > selectedBoat.capacity) {
      setDepError(
        t(
          `La capacidad no puede superar los ${selectedBoat.capacity} cupos de ${selectedBoat.name}.`,
          `Capacity cannot exceed ${selectedBoat.capacity} seats on ${selectedBoat.name}.`
        )
      );
      return;
    }
    if (depPublished && selectedBoat && !selectedBoatPermitOk) {
      setDepError(
        t(
          "Esta embarcación no tiene un permiso aprobado vigente para esa fecha. Desmarca «Publicar» para guardarla como borrador o elige otra embarcación.",
          "This vessel lacks an approved permit valid for that date. Uncheck Publish to save as draft or choose another vessel."
        )
      );
      return;
    }

    const built = buildDeparturePayload({
      tourId: depTourId,
      boatId: depBoatId,
      date: depDate,
      time: depTime,
      capacity: depCapacity,
      published: depPublished,
      charges,
    });
    if (!built.ok) {
      setDepError(built.error);
      return;
    }

    setDepBusy(true);
    try {
      if (editingId) {
        const res = await requestJSON<{ departure: OperatorDeparture }>(
          `/api/salidas?id=${encodeURIComponent(editingId)}`,
          built.payload,
          undefined,
          "PATCH"
        );
        if (!res.departure?.id) throw new Error("Missing departure");
        setEditingId(null);
        setDepNotice(
          res.departure.published
            ? t("Salida actualizada y publicada en el catálogo público.", "Departure updated and published.")
            : t("Borrador actualizado.", "Draft updated.")
        );
      } else {
        const res = await requestJSON<{ departure: OperatorDeparture }>("/api/salidas", built.payload);
        if (!res.departure?.id) throw new Error("Missing departure");
        setDepNotice(
          res.departure.published
            ? t("Salida publicada correctamente. Ya está visible en Explorar salidas.", "Departure published successfully.")
            : t("Salida guardada como borrador privado.", "Departure saved as private draft.")
        );
      }
      setVersion((v) => v + 1);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setDepError(
        operatorErrorMessage(
          status,
          t(
            "No se pudo guardar la salida. Verifica fecha futura, capacidad válida, ausencia de reservas (al editar) y permiso DICAPI vigente.",
            "Could not save departure. Check future date, valid capacity, no reservations (when editing) and active DICAPI permit."
          )
        )
      );
    } finally {
      setDepBusy(false);
    }
  }

  async function requestCompleteModal(dep: OperatorDeparture) {
    const localPendingCount = await readLocalPendingForDeparture(dep.id);
    setConfirmModal({ departure: dep, localPendingCount });
  }

  async function confirmCompleteDeparture() {
    if (!confirmModal || completingId) return;
    const departureId = confirmModal.departure.id;
    setCompletingId(departureId);
    setDepError("");
    setDepNotice("");
    try {
      await requestJSON("/api/salidas/completar", { departure_id: departureId });
      setConfirmModal(null);
      setDepNotice(
        t(
          "Salida marcada como completada. Los turistas embarcados ya pueden reseñar.",
          "Departure marked as completed. Boarded tourists can now submit reviews."
        )
      );
      setVersion((v) => v + 1);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setDepError(
        operatorErrorMessage(
          status,
          t(
            "Solo puedes completar la salida después de su hora de finalización.",
            "You can only complete a departure after its scheduled end time."
          )
        )
      );
    } finally {
      setCompletingId("");
    }
  }

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
    } catch {
      setCopiedId("");
    }
  }

  async function handleCreateTour(event: React.FormEvent) {
    event.preventDefault();
    if (tourBusy) return;
    setTourError("");
    setTourNotice("");

    const es = tourNameEs.trim();
    const en = tourNameEn.trim() || es;
    if (!tourDest) {
      setTourError(t("Selecciona un destino.", "Select a destination."));
      return;
    }
    if (!es || es.length > 120 || en.length > 120) {
      setTourError(t("Escribe un nombre de tour de entre 1 y 120 caracteres.", "Enter a tour name between 1 and 120 characters."));
      return;
    }
    if (!Number.isInteger(tourDuration) || tourDuration < 1 || tourDuration > 10080) {
      setTourError(t("La duración debe estar entre 1 y 10 080 minutos.", "Duration must be between 1 and 10,080 minutes."));
      return;
    }

    setTourBusy(true);
    try {
      const res = await requestJSON<{ tour: OperatorTour }>("/api/tours", {
        destination_slug: tourDest,
        name_es: es,
        name_en: en,
        duration_minutes: tourDuration,
      });
      setTourNameEs("");
      setTourNameEn("");
      setTourNotice(t("Tour creado. Ya puedes seleccionarlo al crear una salida.", "Tour created. You can now select it when scheduling a departure."));
      if (res.tour?.id) setDepTourId(res.tour.id);
      setVersion((v) => v + 1);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setTourError(operatorErrorMessage(status, t("Revisa el destino, el nombre y la duración del tour.", "Check destination, name and duration.")));
    } finally {
      setTourBusy(false);
    }
  }

  async function handleCreateBoat(event: React.FormEvent) {
    event.preventDefault();
    if (boatBusy) return;
    setBoatError("");
    setBoatNotice("");

    const name = boatName.trim();
    if (!name || name.length > 120) {
      setBoatError(t("Indica el nombre de la embarcación (máx. 120 caracteres).", "Enter vessel name (max 120 chars)."));
      return;
    }
    if (!Number.isInteger(boatCapacity) || boatCapacity < 1) {
      setBoatError(t("La capacidad debe ser un número entero mayor que cero.", "Capacity must be a positive integer."));
      return;
    }
    if (!Number.isInteger(boatJackets) || boatJackets < 0) {
      setBoatError(t("El número de chalecos debe ser cero o mayor.", "Life jackets must be zero or more."));
      return;
    }

    setBoatBusy(true);
    try {
      const res = await requestJSON<{ boat: OperatorBoat }>("/api/embarcaciones", {
        name,
        capacity: boatCapacity,
        kind: boatKind,
        life_jackets: boatJackets,
        oxygen: boatOxygen,
        radio: boatRadio,
      });
      setBoatName("");
      setBoatNotice(
        t(
          "Embarcación registrada. Sube su permiso DICAPI y solicita aprobación del administrador antes de publicar salidas.",
          "Vessel registered. Upload its DICAPI permit and request admin approval before publishing departures."
        )
      );
      if (res.boat?.id) setPermitBoatId(res.boat.id);
      setVersion((v) => v + 1);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setBoatError(operatorErrorMessage(status, t("Revisa los datos de la embarcación.", "Check vessel details.")));
    } finally {
      setBoatBusy(false);
    }
  }

  async function handleUploadPermit(event: React.FormEvent) {
    event.preventDefault();
    if (permitBusy) return;
    setPermitError("");
    setPermitNotice("");

    if (!permitBoatId) {
      setPermitError(t("Selecciona una embarcación.", "Select a vessel."));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(permitExpires)) {
      setPermitError(t("Indica una fecha de vencimiento válida.", "Enter a valid expiry date."));
      return;
    }
    if (!permitFile) {
      setPermitError(t("Selecciona un archivo PDF, PNG o JPEG.", "Select a PDF, PNG or JPEG file."));
      return;
    }
    const allowed = ["application/pdf", "image/png", "image/jpeg"];
    if (!allowed.includes(permitFile.type)) {
      setPermitError(t("Solo se permiten archivos PDF, PNG o JPEG.", "Only PDF, PNG or JPEG files are allowed."));
      return;
    }
    if (permitFile.size > 5 * 1024 * 1024) {
      setPermitError(t("El archivo supera el límite de 5 MiB.", "File exceeds 5 MiB limit."));
      return;
    }

    setPermitBusy(true);
    try {
      const bytes = await permitFile.arrayBuffer();
      const response = await fetch(
        `/api/permisos?boat_id=${encodeURIComponent(permitBoatId)}&expires_on=${encodeURIComponent(permitExpires)}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": permitFile.type },
          body: bytes,
        }
      );
      if (!response.ok) throw new ApiError(response.status);
      setPermitFile(null);
      if (permitInputRef.current) permitInputRef.current.value = "";
      setPermitNotice(
        t(
          "Permiso subido en estado pendiente. Un administrador puede aprobarlo desde su panel en /cuenta.",
          "Permit uploaded as pending. An administrator can approve it from /cuenta."
        )
      );
      setVersion((v) => v + 1);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setPermitError(operatorErrorMessage(status, t("Verifica que el archivo sea PDF/PNG/JPEG válido.", "Verify valid PDF/PNG/JPEG file.")));
    } finally {
      setPermitBusy(false);
    }
  }

  const permitStatusLabels: Record<OperatorPermit["status"], string> = {
    approved: t("Aprobado", "Approved"),
    pending: t("Pendiente de revisión", "Pending review"),
    rejected: t("Rechazado", "Rejected"),
  };

  return (
    <main id="contenido" className="page-wrap journey-page" lang={lang}>
      <div className="journey-nav">
        <nav aria-label={t("Gestión del operador", "Operator workspace")}>
          <Link href={lang === "en" ? "/operador?lang=en" : "/operador"} aria-current="page">
            {t("Cuaderno de salidas", "Departure log")}
          </Link>
          <a href={lang === "en" ? "/embarque.html?lang=en" : "/embarque.html"}>
            {t("Cuaderno de embarque", "Boarding notebook")}
          </a>
          <Link href={lang === "en" ? "/viajes?lang=en" : "/viajes"}>
            {t("Catálogo público", "Public catalog")}
          </Link>
          <Link href={lang === "en" ? "/cuenta?lang=en" : "/cuenta"}>
            {t("Mi cuenta", "My account")}
          </Link>
        </nav>
        <div className="action-row">
          <Link className="lang-switch" href={`/operador?lang=${nextLang}`} hrefLang={nextLang}>
            {lang === "es" ? "English" : "Español"}
          </Link>
          <button className="button-secondary chip-btn" type="button" disabled={loading} onClick={refreshAll}>
            {loading ? t("Actualizando…", "Refreshing…") : t("Actualizar", "Refresh")}
          </button>
        </div>
      </div>

      <div className="journey-heading">
        <span className="pilot-badge">
          {t("OPERADOR DE MUELLE · CUADERNO DE SALIDAS", "PIER OPERATOR · DEPARTURE LOG")}
        </span>
        <h1>{t("Tus salidas y flota.", "Your departures & fleet.")}</h1>
        <p>
          {t(
            "Publica salidas con tarifas explícitas en soles (Perú UTC-5), duplica horarios frecuentes, controla ocupación y completa viajes cerrados.",
            "Publish departures with explicit PEN fares (Peru UTC-5), duplicate schedules, monitor occupancy and close completed trips."
          )}
        </p>
      </div>

      {/* RF-21: Franja Antes de publicar */}
      {!loading && !loadError && (
        <section className="readiness-strip" aria-label={t("Antes de publicar", "Before publishing")}>
          <div className="readiness-header">
            <strong>{t("ANTES DE PUBLICAR", "BEFORE PUBLISHING")}</strong>
            <span className="small-print">
              {t("Verificación de requisitos obligatorios para el catálogo público", "Required readiness checks for public listing")}
            </span>
          </div>
          <div className="readiness-grid">
            <div className={`readiness-item ${readiness.permitReady ? "ready" : "pending"}`}>
              <span className="readiness-pill">{readiness.permitReady ? t("LISTO", "READY") : t("PENDIENTE", "PENDING")}</span>
              <strong>{t("Permiso DICAPI y equipamiento", "DICAPI permit & safety gear")}</strong>
              <p className="small-print">
                {readiness.readyBoatCount} {t("embarcación(es) con permiso aprobado vigente", "vessel(s) with active approved permit")}
              </p>
            </div>
            <div className={`readiness-item ${readiness.tourReady ? "ready" : "pending"}`}>
              <span className="readiness-pill">{readiness.tourReady ? t("LISTO", "READY") : t("PENDIENTE", "PENDING")}</span>
              <strong>{t("Tour validado", "Configured tour")}</strong>
              <p className="small-print">
                {tours.length} {t("ruta(s) registrada(s) en tu catálogo", "route(s) registered in your catalog")}
              </p>
            </div>
            <div className={`readiness-item ${readiness.destinationReady ? "ready" : "pending"}`}>
              <span className="readiness-pill">{readiness.destinationReady ? t("LISTO", "READY") : t("PENDIENTE", "PENDING")}</span>
              <strong>{t("Destinos publicados", "Published destinations")}</strong>
              <p className="small-print">
                {destinations.length} {t("destino(s) del lago Titicaca activos", "active Lake Titicaca destination(s)")}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* RF-22: Alerta de salidas terminadas pendientes de completar */}
      {!loading && !loadError && toCompleteList.length > 0 && (
        <div role="alert" className="operator-gap">
          <p>
            <strong>
              {t(
                `Tienes ${toCompleteList.length} salida(s) terminada(s) pendiente(s) de completar.`,
                `You have ${toCompleteList.length} ended departure(s) pending completion.`
              )}
            </strong>{" "}
            {t(
              "Sincroniza primero tus embarques en /embarque.html y luego ciérralas para habilitar las reseñas verificadas.",
              "Sync boardings in /embarque.html first, then close them to enable verified reviews."
            )}
          </p>
          <button
            type="button"
            className="button-secondary chip-btn"
            onClick={() => {
              setSection("salidas");
              setDepTab("to_complete");
            }}
          >
            {t("Ver salidas por completar", "View departures to complete")}
          </button>
        </div>
      )}

      <div className="booking-filters" role="group" aria-label={t("Secciones del panel de operador", "Operator sections")}>
        <button type="button" className="button-secondary" aria-pressed={section === "salidas"} onClick={() => setSection("salidas")}>
          {t("Salidas", "Departures")} ({departures.length})
        </button>
        <button type="button" className="button-secondary" aria-pressed={section === "tours"} onClick={() => setSection("tours")}>
          {t("Tours", "Tours")} ({tours.length})
        </button>
        <button type="button" className="button-secondary" aria-pressed={section === "flota"} onClick={() => setSection("flota")}>
          {t("Embarcaciones y permisos", "Vessels & permits")} ({boats.length})
        </button>
      </div>

      {loading && <p role="status" className="operator-gap">{t("Cargando tus datos de operador…", "Loading operator data…")}</p>}
      {loadError && (
        <div role="alert" className="operator-gap">
          <p>{loadError}</p>
          <button type="button" onClick={refreshAll}>{t("Reintentar", "Retry")}</button>
        </div>
      )}

      {!loading && !loadError && section === "salidas" && (
        <div className="journey-columns operator-columns">
          <section className="booking-leaf" aria-labelledby="new-departure-title">
            <div className="expediente-header">
              <h2 id="new-departure-title">
                {editingId ? t("Editar salida (sin reservas)", "Edit departure (unreserved)") : t("Nueva salida", "New departure")}
              </h2>
              {editingId && (
                <button type="button" className="button-secondary chip-btn" onClick={resetDepartureForm}>
                  {t("Cancelar edición", "Cancel edit")}
                </button>
              )}
            </div>

            {tours.length === 0 || boats.length === 0 ? (
              <div className="notice">
                <p>
                  {tours.length === 0
                    ? t("Primero crea al menos un tour antes de programar una salida.", "Create at least one tour before scheduling a departure.")
                    : t("Primero registra una embarcación antes de programar una salida.", "Register a vessel before scheduling a departure.")}
                </p>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => setSection(tours.length === 0 ? "tours" : "flota")}
                >
                  {tours.length === 0 ? t("Ir a Tours", "Go to Tours") : t("Ir a Embarcaciones", "Go to Vessels")}
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSaveDeparture(e)}>
                <label htmlFor="dep-tour">{t("Tour", "Tour")}</label>
                <select id="dep-tour" value={depTourId} disabled={depBusy} onChange={(e) => setDepTourId(e.target.value)} required>
                  {tours.map((tour) => {
                    const dest = destBySlug.get(tour.destination_slug)?.name ?? tour.destination_slug;
                    return (
                      <option key={tour.id} value={tour.id}>
                        {lang === "es" ? tour.name_es : tour.name_en} — {dest} ({tour.duration_minutes} min)
                      </option>
                    );
                  })}
                </select>

                <label htmlFor="dep-boat">{t("Embarcación", "Vessel")}</label>
                <select id="dep-boat" value={depBoatId} disabled={depBusy} onChange={(e) => handleBoatSelection(e.target.value)} required>
                  {boats.map((boat) => {
                    const ok = boatHasApprovedPermit(boat.id, permits, requiredPermitDate);
                    return (
                      <option key={boat.id} value={boat.id}>
                        {boat.name} ({boat.kind === "fast" ? t("rápida", "fast") : t("normal", "normal")}, máx. {boat.capacity} {t("cupos", "seats")}
                        {ok ? t(" · permiso aprobado", " · approved permit") : t(" · sin permiso aprobado", " · no approved permit")})
                      </option>
                    );
                  })}
                </select>

                <div className="operator-row">
                  <div>
                    <label htmlFor="dep-date">{t("Fecha de salida (Perú)", "Departure date (Peru)")}</label>
                    <input id="dep-date" type="date" value={depDate} disabled={depBusy} onChange={(e) => setDepDate(e.target.value)} required />
                  </div>
                  <div>
                    <label htmlFor="dep-time">{t("Hora de salida (UTC-5)", "Departure time (UTC-5)")}</label>
                    <input id="dep-time" type="time" value={depTime} disabled={depBusy} onChange={(e) => setDepTime(e.target.value)} required />
                  </div>
                </div>

                <label htmlFor="dep-capacity">
                  {t("Capacidad de cupos", "Seat capacity")}{" "}
                  {selectedBoat ? `(${t("máximo", "max")} ${selectedBoat.capacity})` : ""}
                </label>
                <input
                  id="dep-capacity"
                  type="number"
                  min={1}
                  max={selectedBoat?.capacity ?? 100}
                  value={depCapacity}
                  disabled={depBusy}
                  onChange={(e) => setDepCapacity(Number(e.target.value))}
                  required
                />

                <fieldset className="operator-charges">
                  <legend>{t("Desglose de tarifa por pasajero", "Fare breakdown per passenger")}</legend>
                  <p className="small-print">
                    {t(
                      "Los conceptos incluidos suman el precio que paga el turista. Los cargos externos u opcionales se muestran aparte y pueden quedar sin monto fijo.",
                      "Included lines sum the tourist fare. External or optional lines are shown separately and may remain without a fixed amount."
                    )}
                  </p>
                  {charges.map((row, idx) => (
                    <div key={row.id} className="charge-card">
                      <div className="operator-row">
                        <div>
                          <label htmlFor={`kind-${row.id}`}>{t("Tipo", "Type")} (#{idx + 1})</label>
                          <select
                            id={`kind-${row.id}`}
                            value={row.kind}
                            disabled={depBusy}
                            onChange={(e) => updateCharge(row.id, { kind: e.target.value as ChargeDraft["kind"] })}
                          >
                            <option value="included">{t("Incluido en el precio", "Included in fare")}</option>
                            <option value="external">{t("Externo (no cobrado aquí)", "External (not collected here)")}</option>
                            <option value="optional">{t("Opcional", "Optional")}</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`amount-${row.id}`}>
                            {t("Importe S/", "Amount PEN")} {row.kind === "included" ? t("(requerido)", "(required)") : t("(opcional)", "(optional)")}
                          </label>
                          <input
                            id={`amount-${row.id}`}
                            type="text"
                            inputMode="decimal"
                            placeholder={row.kind === "included" ? "45.00" : "15.00"}
                            value={row.amount_pen}
                            disabled={depBusy}
                            onChange={(e) => updateCharge(row.id, { amount_pen: e.target.value })}
                          />
                        </div>
                      </div>
                      <label htmlFor={`es-${row.id}`}>{t("Concepto en español", "Label in Spanish")}</label>
                      <input
                        id={`es-${row.id}`}
                        type="text"
                        maxLength={200}
                        placeholder="Ej. Navegación ida y vuelta"
                        value={row.label_es}
                        disabled={depBusy}
                        onChange={(e) => updateCharge(row.id, { label_es: e.target.value })}
                        required
                      />
                      <label htmlFor={`en-${row.id}`}>{t("Concepto en inglés (opcional)", "Label in English (optional)")}</label>
                      <input
                        id={`en-${row.id}`}
                        type="text"
                        maxLength={200}
                        placeholder={t("Si se deja vacío, usa el texto en español", "Defaults to Spanish if blank")}
                        value={row.label_en}
                        disabled={depBusy}
                        onChange={(e) => updateCharge(row.id, { label_en: e.target.value })}
                      />
                      {charges.length > 1 && (
                        <button
                          type="button"
                          className="button-secondary"
                          disabled={depBusy}
                          onClick={() => removeChargeRow(row.id)}
                        >
                          {t("Quitar concepto", "Remove item")}
                        </button>
                      )}
                    </div>
                  ))}
                  {charges.length < 20 && (
                    <button type="button" className="button-secondary" disabled={depBusy} onClick={addChargeRow}>
                      + {t("Agregar otro concepto", "Add another item")}
                    </button>
                  )}
                </fieldset>

                <p className="fare-total">
                  {t("Total incluido por pasajero", "Included total per passenger")}{" "}
                  <strong>{formatPen(estimatedIncludedCents, lang)}</strong>
                </p>

                <label className="operator-check" htmlFor="dep-published">
                  <input
                    id="dep-published"
                    type="checkbox"
                    checked={depPublished}
                    disabled={depBusy}
                    onChange={(e) => setDepPublished(e.target.checked)}
                  />
                  <span>{t("Publicar inmediatamente en el catálogo público", "Publish immediately to public catalog")}</span>
                </label>

                {depPublished && selectedBoat && !selectedBoatPermitOk && (
                  <p className="notice" role="alert">
                    {selectedBoat.name}{" "}
                    {t(
                      `no tiene un permiso aprobado vigente para ${requiredPermitDate}. Puedes guardarla como borrador o aprobar su permiso primero.`,
                      `has no approved permit valid for ${requiredPermitDate}. Save as draft or approve its permit first.`
                    )}
                  </p>
                )}

                {depError && <p role="alert">{depError}</p>}
                {depNotice && <p role="status" aria-live="polite">{depNotice}</p>}

                <button type="submit" disabled={depBusy} aria-busy={depBusy}>
                  {depBusy
                    ? t("Un momento…", "One moment…")
                    : editingId
                    ? t("Guardar cambios", "Save changes")
                    : depPublished
                    ? t("Publicar salida", "Publish departure")
                    : t("Guardar borrador", "Save draft")}
                </button>
              </form>
            )}
          </section>

          <section aria-labelledby="my-departures-title">
            <h2 id="my-departures-title">
              {t("Mis salidas", "My departures")} ({visibleDepartures.length})
            </h2>

            {/* RF-22: 5 pestañas de filtro */}
            <div className="chip-group operator-dep-tabs" role="group" aria-label={t("Filtrar mis salidas", "Filter departures")}>
              {depTabs.map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  className="button-secondary chip-btn"
                  aria-pressed={depTab === key}
                  onClick={() => setDepTab(key)}
                >
                  {label} ({count})
                </button>
              ))}
            </div>

            {visibleDepartures.length === 0 ? (
              <p className="notice">
                {t(
                  "No hay salidas en esta vista. Cambia de pestaña o crea una salida con el formulario.",
                  "No departures in this view. Switch tabs or create one using the form."
                )}
              </p>
            ) : (
              <div className="operator-list">
                {visibleDepartures.map((dep) => {
                  const tour = tourById.get(dep.tour_id);
                  const boat = boatById.get(dep.boat_id);
                  const dest = tour ? destBySlug.get(tour.destination_slug)?.name ?? tour.destination_slug : "";
                  const statusLabel = departureStatusLabel(dep, now, lang);
                  const completable = canCompleteDeparture(dep, now);
                  const locked = !!dep.has_reservations || !!dep.completed_at;
                  const reservedSeats = dep.reserved_seats ?? 0;

                  return (
                    <article key={dep.id} className="reservation-leaf operator-card">
                      <div className="reservation-heading">
                        <h3>{tour ? (lang === "es" ? tour.name_es : tour.name_en) : "Tour"}</h3>
                        <span className="status-mark">{statusLabel}</span>
                      </div>
                      {dest && (
                        <p className="small-print">
                          {dest} · {boat?.name ?? t("Embarcación", "Vessel")}
                        </p>
                      )}
                      <p>
                        <strong>{t("Salida:", "Departure:")}</strong> {formatPeruDate(dep.starts_at, lang)}
                        <br />
                        <strong>{t("Fin previsto:", "Scheduled end:")}</strong> {formatPeruDate(dep.ends_at, lang)} ·{" "}
                        {t("Perú", "Peru")}
                        <br />
                        <strong>{t("Ocupación:", "Occupancy:")}</strong>{" "}
                        {dep.reserved_seats !== undefined
                          ? `${reservedSeats} / ${dep.capacity} ${t("cupos reservados", "seats held")}`
                          : `${dep.capacity} ${t("cupos", "seats")}`}{" "}
                        · <strong>{t("Tarifa:", "Fare:")}</strong> {formatPen(dep.total_cents, lang)}
                      </p>

                      {dep.has_reservations && !dep.completed_at && (
                        <p className="lock-banner">
                          <strong>{t("EDICIÓN BLOQUEADA (CON RESERVAS)", "EDITING LOCKED (HAS BOOKINGS)")}</strong> —{" "}
                          {t(
                            "Inmutable según RN-02 para proteger el contrato tarifario de los turistas.",
                            "Immutable per RN-02 to protect tourist fare snapshots."
                          )}
                        </p>
                      )}

                      <div className="action-row">
                        <button
                          type="button"
                          className="button-secondary chip-btn"
                          onClick={() => void handleCopyId(dep.id)}
                        >
                          {copiedId === dep.id
                            ? t("UUID copiado", "UUID copied")
                            : t("Copiar UUID", "Copy UUID")}
                        </button>
                        <button
                          type="button"
                          className="button-secondary chip-btn"
                          onClick={() => handleDuplicateDeparture(dep)}
                        >
                          {t("Duplicar", "Duplicate")}
                        </button>
                        {!locked && (
                          <button
                            type="button"
                            className="button-secondary chip-btn"
                            onClick={() => handleEditDeparture(dep)}
                          >
                            {dep.published ? t("Editar", "Edit") : t("Editar / Publicar", "Edit / Publish")}
                          </button>
                        )}
                        {dep.published && !dep.completed_at && (
                          <button
                            type="button"
                            className={completable ? "" : "button-secondary"}
                            disabled={!completable || completingId === dep.id}
                            aria-busy={completingId === dep.id}
                            title={
                              completable
                                ? t("Cerrar viaje y habilitar reseñas", "Close trip & enable reviews")
                                : t("Disponible cuando pase la hora de finalización", "Available after scheduled end time")
                            }
                            onClick={() => void requestCompleteModal(dep)}
                          >
                            {completingId === dep.id
                              ? t("Un momento…", "Working…")
                              : completable
                              ? t("Completar salida", "Complete departure")
                              : t("Completar (pendiente fin)", "Complete (after end)")}
                          </button>
                        )}
                      </div>
                      <details>
                        <summary>{t("Ver UUID y desglose de tarifa", "View UUID & fare breakdown")}</summary>
                        <p className="small-print">{t("Identificador para /embarque.html:", "ID for /embarque.html:")}</p>
                        <p><code>{dep.id}</code></p>
                        <dl className="fare-lines">
                          {dep.charges.map((ch, idx) => (
                            <div key={idx}>
                              <dt>
                                {lang === "es" ? ch.label_es : ch.label_en}{" "}
                                <span>
                                  ({ch.kind === "included" ? t("incluido", "included") : ch.kind === "external" ? t("externo", "external") : t("opcional", "optional")})
                                </span>
                              </dt>
                              <dd>{formatPen(ch.amount_cents, lang)}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {!loading && !loadError && section === "tours" && (
        <div className="journey-columns operator-columns">
          <section className="booking-leaf" aria-labelledby="new-tour-title">
            <h2 id="new-tour-title">{t("Nuevo tour", "New tour")}</h2>
            <form onSubmit={(e) => void handleCreateTour(e)}>
              <label htmlFor="tour-dest">{t("Destino publicado", "Published destination")}</label>
              <select id="tour-dest" value={tourDest} disabled={tourBusy} onChange={(e) => setTourDest(e.target.value)} required>
                {destinations.map((d) => (
                  <option key={d.slug} value={d.slug}>{d.name}</option>
                ))}
              </select>

              <label htmlFor="tour-es">{t("Nombre del tour (español)", "Tour name (Spanish)")}</label>
              <input
                id="tour-es"
                type="text"
                maxLength={120}
                placeholder="Ej. Travesía al amanecer en Taquile"
                value={tourNameEs}
                disabled={tourBusy}
                onChange={(e) => setTourNameEs(e.target.value)}
                required
              />

              <label htmlFor="tour-en">{t("Nombre en inglés (opcional)", "Tour name in English (optional)")}</label>
              <input
                id="tour-en"
                type="text"
                maxLength={120}
                placeholder={t("Si se deja vacío, usa el nombre en español", "Defaults to Spanish if blank")}
                value={tourNameEn}
                disabled={tourBusy}
                onChange={(e) => setTourNameEn(e.target.value)}
              />

              <label htmlFor="tour-duration">{t("Duración en minutos", "Duration in minutes")}</label>
              <input
                id="tour-duration"
                type="number"
                min={1}
                max={10080}
                value={tourDuration}
                disabled={tourBusy}
                onChange={(e) => setTourDuration(Number(e.target.value))}
                required
              />

              {tourError && <p role="alert">{tourError}</p>}
              {tourNotice && <p role="status" aria-live="polite">{tourNotice}</p>}

              <button type="submit" disabled={tourBusy} aria-busy={tourBusy}>
                {tourBusy ? t("Un momento…", "One moment…") : t("Crear tour", "Create tour")}
              </button>
            </form>
          </section>

          <section aria-labelledby="my-tours-title">
            <h2 id="my-tours-title">{t("Mis tours", "My tours")} ({tours.length})</h2>
            {tours.length === 0 ? (
              <p className="notice">{t("Todavía no has creado tours.", "You have not created any tours yet.")}</p>
            ) : (
              <div className="operator-list">
                {tours.map((tour) => (
                  <article key={tour.id} className="reservation-leaf operator-card">
                    <h3>{lang === "es" ? tour.name_es : tour.name_en}</h3>
                    <p className="small-print">
                      {destBySlug.get(tour.destination_slug)?.name ?? tour.destination_slug} · {tour.duration_minutes}{" "}
                      {t("minutos", "minutes")}
                    </p>
                    {tour.name_en !== tour.name_es && (
                      <p className="small-print">{lang === "es" ? `EN: ${tour.name_en}` : `ES: ${tour.name_es}`}</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {!loading && !loadError && section === "flota" && (
        <div className="journey-columns operator-columns">
          <section className="booking-leaf" aria-labelledby="new-boat-title">
            <h2 id="new-boat-title">{t("Registrar embarcación", "Register vessel")}</h2>
            <form onSubmit={(e) => void handleCreateBoat(e)}>
              <label htmlFor="boat-name">{t("Nombre de la embarcación", "Vessel name")}</label>
              <input
                id="boat-name"
                type="text"
                maxLength={120}
                placeholder="Ej. Lancha Isla del Sol"
                value={boatName}
                disabled={boatBusy}
                onChange={(e) => setBoatName(e.target.value)}
                required
              />

              <div className="operator-row">
                <div>
                  <label htmlFor="boat-kind">{t("Tipo", "Type")}</label>
                  <select id="boat-kind" value={boatKind} disabled={boatBusy} onChange={(e) => setBoatKind(e.target.value as "normal" | "fast")}>
                    <option value="normal">{t("Normal", "Standard")}</option>
                    <option value="fast">{t("Rápida", "Fast")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="boat-cap">{t("Capacidad de pasajeros", "Passenger capacity")}</label>
                  <input
                    id="boat-cap"
                    type="number"
                    min={1}
                    max={500}
                    value={boatCapacity}
                    disabled={boatBusy}
                    onChange={(e) => setBoatCapacity(Number(e.target.value))}
                    required
                  />
                </div>
              </div>

              <label htmlFor="boat-jackets">{t("Chalecos salvavidas declarados", "Declared life jackets")}</label>
              <input
                id="boat-jackets"
                type="number"
                min={0}
                max={1000}
                value={boatJackets}
                disabled={boatBusy}
                onChange={(e) => setBoatJackets(Number(e.target.value))}
                required
              />

              <label className="operator-check" htmlFor="boat-oxygen">
                <input id="boat-oxygen" type="checkbox" checked={boatOxygen} disabled={boatBusy} onChange={(e) => setBoatOxygen(e.target.checked)} />
                <span>{t("Declara oxígeno a bordo", "Declares oxygen on board")}</span>
              </label>

              <label className="operator-check" htmlFor="boat-radio">
                <input id="boat-radio" type="checkbox" checked={boatRadio} disabled={boatBusy} onChange={(e) => setBoatRadio(e.target.checked)} />
                <span>{t("Declara radio VHF de comunicación", "Declares VHF marine radio")}</span>
              </label>

              <p className="small-print">
                {t(
                  "El equipamiento se registra como declaración del operador, no como inspección física.",
                  "Safety gear is recorded as operator declaration, not physical inspection."
                )}
              </p>

              {boatError && <p role="alert">{boatError}</p>}
              {boatNotice && <p role="status" aria-live="polite">{boatNotice}</p>}

              <button type="submit" disabled={boatBusy} aria-busy={boatBusy}>
                {boatBusy ? t("Un momento…", "One moment…") : t("Registrar embarcación", "Register vessel")}
              </button>
            </form>

            {boats.length > 0 && (
              <details className="operator-permit-box" open>
                <summary>{t("Subir permiso privado DICAPI para una embarcación", "Upload private DICAPI permit")}</summary>
                <form onSubmit={(e) => void handleUploadPermit(e)}>
                  <label htmlFor="permit-boat">{t("Embarcación", "Vessel")}</label>
                  <select id="permit-boat" value={permitBoatId} disabled={permitBusy} onChange={(e) => setPermitBoatId(e.target.value)} required>
                    {boats.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>

                  <label htmlFor="permit-expires">{t("Fecha de vencimiento del permiso", "Permit expiry date")}</label>
                  <input
                    id="permit-expires"
                    type="date"
                    value={permitExpires}
                    disabled={permitBusy}
                    onChange={(e) => setPermitExpires(e.target.value)}
                    required
                  />

                  <label htmlFor="permit-file">{t("Documento (PDF, PNG o JPEG · máx. 5 MiB)", "Document (PDF, PNG or JPEG · max 5 MiB)")}</label>
                  <input
                    ref={permitInputRef}
                    id="permit-file"
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    disabled={permitBusy}
                    onChange={(e) => setPermitFile(e.target.files?.[0] ?? null)}
                    required
                  />

                  {permitError && <p role="alert">{permitError}</p>}
                  {permitNotice && <p role="status" aria-live="polite">{permitNotice}</p>}

                  <button type="submit" className="button-secondary" disabled={permitBusy} aria-busy={permitBusy}>
                    {permitBusy ? t("Subiendo…", "Uploading…") : t("Subir permiso", "Upload permit")}
                  </button>
                </form>
              </details>
            )}
          </section>

          <section aria-labelledby="my-boats-title">
            <h2 id="my-boats-title">{t("Mis embarcaciones", "My vessels")} ({boats.length})</h2>
            {boats.length === 0 ? (
              <p className="notice">{t("Todavía no has registrado embarcaciones.", "You have not registered any vessels yet.")}</p>
            ) : (
              <div className="operator-list">
                {boats.map((boat) => {
                  const boatPermits = permits.filter((p) => p.boat_id === boat.id);
                  return (
                    <article key={boat.id} className="reservation-leaf operator-card">
                      <div className="reservation-heading">
                        <h3>{boat.name}</h3>
                        <span className="status-mark">
                          {boat.kind === "fast" ? t("Rápida", "Fast") : t("Normal", "Standard")} · {boat.capacity}{" "}
                          {t("cupos", "seats")}
                        </span>
                      </div>
                      <p className="small-print">
                        {t("Chalecos:", "Life jackets:")} {boat.life_jackets} · {t("Oxígeno:", "Oxygen:")}{" "}
                        {boat.oxygen ? t("Sí", "Yes") : "No"} · {t("Radio:", "Radio:")}{" "}
                        {boat.radio ? t("Sí", "Yes") : "No"}
                      </p>
                      {boatPermits.length === 0 ? (
                        <p className="small-print">{t("Sin permisos registrados todavía.", "No permits uploaded yet.")}</p>
                      ) : (
                        <ul className="operator-permits">
                          {boatPermits.map((p) => (
                            <li key={p.id}>
                              <strong>{permitStatusLabels[p.status]}</strong> · {t("vence", "expires")} {p.expires_on}
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* RF-25 / RN-10 / CA-05: Accessible alertdialog before completing a departure */}
      {confirmModal && (
        <div className="modal-backdrop">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="complete-dialog-title"
            aria-describedby="complete-dialog-desc"
            className="modal-sheet"
          >
            <h2 id="complete-dialog-title">
              {t("¿Confirmar cierre de salida?", "Confirm departure completion?")}
            </h2>
            <p id="complete-dialog-desc">
              {t(
                "Esta acción marca el viaje como completado en el servidor y habilita las reseñas verificadas de los turistas embarcados. No se puede deshacer.",
                "This marks the trip as completed on the server and enables verified reviews for boarded tourists. This cannot be undone."
              )}
            </p>
            {confirmModal.localPendingCount > 0 ? (
              <div role="alert" className="notice">
                <p>
                  <strong>
                    {t(
                      `Atención: este dispositivo aún tiene ${confirmModal.localPendingCount} embarque(s) sin sincronizar para esta salida.`,
                      `Warning: this device still has ${confirmModal.localPendingCount} unsynced boarding(s) for this departure.`
                    )}
                  </strong>{" "}
                  {t(
                    "Te recomendamos sincronizar primero en el Cuaderno de embarque antes de cerrar el viaje.",
                    "Sync in the Boarding notebook first before closing the trip."
                  )}
                </p>
                <a className="button button-secondary" href={`/embarque.html?lang=${lang}`}>
                  {t("Ir a sincronizar embarques", "Go sync boardings")}
                </a>
              </div>
            ) : (
              <p className="small-print">
                {t(
                  "No se detectaron embarques pendientes en este dispositivo para esta salida.",
                  "No unsynced boardings detected on this device for this departure."
                )}
              </p>
            )}
            <div className="action-row operator-gap">
              <button
                type="button"
                disabled={!!completingId}
                onClick={() => void confirmCompleteDeparture()}
              >
                {completingId
                  ? t("Completando…", "Completing…")
                  : t("Sí, marcar viaje completado", "Yes, mark trip completed")}
              </button>
              <button
                type="button"
                className="button-secondary"
                disabled={!!completingId}
                onClick={() => setConfirmModal(null)}
              >
                {t("Cancelar", "Cancel")}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
