import Link from 'next/link';
import { type Charge, type Lang, formatChargeAmount } from '@/lib/journey';

export function JourneyNav({
  lang,
  current,
  langHref,
}: {
  lang: Lang;
  current: "viajes" | "mis-viajes";
  langHref?: string;
}) {
  const nextLang: Lang = lang === "es" ? "en" : "es";
  const toggleTarget = langHref ?? `/${current}?lang=${nextLang}`;
  return (
    <div className="journey-nav">
      <nav aria-label={lang === "es" ? "Tu viaje" : "Your journey"}>
        <Link
          href={`/viajes?lang=${lang}`}
          aria-current={current === "viajes" ? "page" : undefined}
        >
          {lang === "es" ? "Explorar salidas" : "Explore departures"}
        </Link>
        <Link
          href={`/mis-viajes?lang=${lang}`}
          aria-current={current === "mis-viajes" ? "page" : undefined}
        >
          {lang === "es" ? "Mis reservas" : "My bookings"}
        </Link>
        <Link href={`/cuenta?lang=${lang}`}>
          {lang === "es" ? "Mi cuenta" : "My account"}
        </Link>
      </nav>
      <Link href={toggleTarget} hrefLang={nextLang} className="lang-switch">
        {lang === "es" ? "English" : "Español"}
      </Link>
    </div>
  );
}

export function Fare({
  charges,
  lang,
  passengers = 1,
}: {
  charges: Charge[];
  lang: Lang;
  passengers?: number;
}) {
  return (
    <dl className="fare-lines">
      {charges.map((charge, index) => (
        <div key={index}>
          <dt>
            {lang === "es" ? charge.label_es : charge.label_en}{" "}
            <span>
              (
              {charge.kind === "included"
                ? lang === "es"
                  ? "incluido"
                  : "included"
                : charge.kind === "external"
                ? lang === "es"
                  ? "externo"
                  : "external"
                : lang === "es"
                ? "opcional"
                : "optional"}
              )
            </span>
          </dt>
          <dd>
            {formatChargeAmount(
              charge.amount_cents,
              lang,
              charge.kind === "included" ? passengers : 1
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function FareGrouped({
  charges,
  lang,
  passengers = 1,
}: {
  charges: Charge[];
  lang: Lang;
  passengers?: number;
}) {
  const included = charges.filter((c) => c.kind === "included");
  const external = charges.filter((c) => c.kind === "external");
  const optional = charges.filter((c) => c.kind === "optional");

  const blocks = [
    {
      key: "included",
      title: lang === "es" ? "01 · Incluidos en tu tarifa" : "01 · Included in your fare",
      note:
        lang === "es"
          ? "Se cobran dentro del total de la reserva."
          : "Collected within your reservation total.",
      items: included,
      mult: passengers,
    },
    {
      key: "external",
      title:
        lang === "es"
          ? "02 · Cargos externos (no cobrados aquí)"
          : "02 · External charges (not collected here)",
      note:
        lang === "es"
          ? "Referencia por persona; se abonan directamente en el muelle o comunidad."
          : "Per-person reference; paid directly at the pier or community.",
      items: external,
      mult: 1,
    },
    {
      key: "optional",
      title:
        lang === "es"
          ? "03 · Servicios opcionales en destino"
          : "03 · Optional services at destination",
      note:
        lang === "es"
          ? "Opcionales por persona; tú decides en la isla si los tomas."
          : "Optional per person; decide on site whether to add them.",
      items: optional,
      mult: 1,
    },
  ];

  return (
    <div className="fare-groups">
      {blocks.map((block) => (
        <section key={block.key} className="fare-group-card">
          <h4>{block.title}</h4>
          <p className="small-print">{block.note}</p>
          {block.items.length === 0 ? (
            <p className="small-print muted-text">
              {lang === "es"
                ? "Sin conceptos registrados en esta categoría."
                : "No items listed in this category."}
            </p>
          ) : (
            <dl className="fare-lines">
              {block.items.map((charge, idx) => (
                <div key={idx}>
                  <dt>{lang === "es" ? charge.label_es : charge.label_en}</dt>
                  <dd>{formatChargeAmount(charge.amount_cents, lang, block.mult)}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      ))}
    </div>
  );
}
