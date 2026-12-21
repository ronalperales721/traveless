export type DestinationGalleryItem = {
  src: string;
  alt_es: string;
  alt_en: string;
  credit: string;
  license: string;
};

export type DestinationMeta = {
  slug: string;
  altitude_m: number;
  culture_es: string;
  culture_en: string;
  highlights_es: string[];
  highlights_en: string[];
  meeting_point_es: string;
  meeting_point_en: string;
  gallery: DestinationGalleryItem[];
};

const fallbackGallery: DestinationGalleryItem[] = [
  {
    src: "/images/titicaca/lago-inicio.webp",
    alt_es: "Panorama del lago Titicaca con Taquile en el horizonte",
    alt_en: "Panorama of Lake Titicaca with Taquile on the horizon",
    credit: "Ingo Mehling (Wikimedia Commons)",
    license: "CC BY-SA 4.0",
  },
  {
    src: "/images/titicaca/lago-cierre.webp",
    alt_es: "Vista abierta de las aguas azules del lago Titicaca",
    alt_en: "Open view of the deep blue waters of Lake Titicaca",
    credit: "Leonora (Ellie) Enking (Wikimedia Commons)",
    license: "CC BY-SA 2.0",
  },
];

export const DESTINATIONS_META: Record<string, DestinationMeta> = {
  "demo-taquile": {
    slug: "demo-taquile",
    altitude_m: 3950,
    culture_es: "Comunidad quechua · Patrimonio Cultural Inmaterial UNESCO",
    culture_en: "Quechua community · UNESCO Intangible Cultural Heritage",
    highlights_es: [
      "Arte textil comunitario tejido por varones (chullos y fajas calendario)",
      "Senderos de piedra y andenes prehispánicos con vistas a la Cordillera Real",
      "Almuerzo tradicional comunitario (cargo opcional en isla)",
    ],
    highlights_en: [
      "Community textile art knitted by men (chullos and calendar belts)",
      "Stone paths and pre-Hispanic terraces overlooking the Cordillera Real",
      "Traditional community lunch (optional charge on the island)",
    ],
    meeting_point_es: "Puerto Lacustre de Puno — Muelle Principal (presentarse 20 min antes)",
    meeting_point_en: "Puno Lake Port — Main Pier (arrive 20 min before departure)",
    gallery: [
      {
        src: "/images/titicaca/taquile.webp",
        alt_es: "Paisaje de la isla Taquile y sus terrazas de piedra junto al Titicaca",
        alt_en: "Landscape of Taquile Island and stone terraces beside Lake Titicaca",
        credit: "Pierre André Leclercq (Wikimedia Commons)",
        license: "CC BY-SA 4.0",
      },
      ...fallbackGallery,
    ],
  },
  "demo-amantani": {
    slug: "demo-amantani",
    altitude_m: 4150,
    culture_es: "Comunidad quechua · Apus Pachatata y Pachamama",
    culture_en: "Quechua community · Pachatata & Pachamama peaks",
    highlights_es: [
      "Caminata suave hacia los centros ceremoniales Pachatata y Pachamama",
      "Hospitalidad comunitaria con gastronomía andina (quinua, oca, té de muña)",
      "Atardecer panorámico y cielo nocturno sin contaminación lumínica",
    ],
    highlights_en: [
      "Guided walk toward the ceremonial summits Pachatata and Pachamama",
      "Community hospitality with Andean dishes (quinoa, oca, muña herbal tea)",
      "Panoramic sunset and starlit night sky away from city light",
    ],
    meeting_point_es: "Puerto Lacustre de Puno — Muelle Principal (presentarse 25 min antes)",
    meeting_point_en: "Puno Lake Port — Main Pier (arrive 25 min before departure)",
    gallery: [
      {
        src: "/images/titicaca/amantani.webp",
        alt_es: "Vista de la isla Amantaní sobre las aguas del lago Titicaca",
        alt_en: "View of Amantani Island across the waters of Lake Titicaca",
        credit: "Bcasterline (English Wikipedia)",
        license: "Dominio público",
      },
      ...fallbackGallery,
    ],
  },
  "demo-llachon": {
    slug: "demo-llachon",
    altitude_m: 3840,
    culture_es: "Comunidad quechua · Península de Capachica",
    culture_en: "Quechua community · Capachica Peninsula",
    highlights_es: [
      "Senderos ribereños tranquilos lejos de las rutas saturadas",
      "Mirador hacia Taquile, Amantaní y la cordillera boliviana",
      "Conversatorio sobre navegación tradicional a vela y agricultura lacustre",
    ],
    highlights_en: [
      "Quiet lakeside trails away from crowded routes",
      "Viewpoints toward Taquile, Amantani and the Bolivian range",
      "Stories of traditional lake sailing and terraced agriculture",
    ],
    meeting_point_es: "Puerto Lacustre de Puno — Muelle Capachica (presentarse 20 min antes)",
    meeting_point_en: "Puno Lake Port — Capachica Pier (arrive 20 min before departure)",
    gallery: [
      {
        src: "/images/titicaca/lago-cierre.webp",
        alt_es: "Orillas y paisaje abierto de la península frente al lago Titicaca",
        alt_en: "Shores and open panorama of the peninsula on Lake Titicaca",
        credit: "Leonora (Ellie) Enking (Wikimedia Commons)",
        license: "CC BY-SA 2.0",
      },
      {
        src: "/images/titicaca/lago-inicio.webp",
        alt_es: "Horizonte del lago Titicaca desde la zona de Capachica",
        alt_en: "Lake Titicaca horizon from the Capachica area",
        credit: "Ingo Mehling (Wikimedia Commons)",
        license: "CC BY-SA 4.0",
      },
    ],
  },
  "demo-uros": {
    slug: "demo-uros",
    altitude_m: 3812,
    culture_es: "Comunidad ancestral Uros · Cultura Aimara y totora viva",
    culture_en: "Ancestral Uros community · Aymara & living totora reed heritage",
    highlights_es: [
      "Recorrido interpretativo sobre construcción y mantenimiento de islas flotantes de totora",
      "Encuentro directo con familias artesanas y pesca tradicional del lago",
      "Paseo opcional en balsa típica de totora (cargo externo referencial)",
    ],
    highlights_en: [
      "Guided insight into floating totora island construction and upkeep",
      "Direct encounter with artisan families and traditional lake fishing",
      "Optional traditional totora reed raft ride (external reference charge)",
    ],
    meeting_point_es: "Puerto Lacustre de Puno — Muelle Uros (presentarse 15 min antes)",
    meeting_point_en: "Puno Lake Port — Uros Pier (arrive 15 min before departure)",
    gallery: [
      {
        src: "/images/titicaca/uros.webp",
        alt_es: "Viviendas de totora sobre una isla flotante de los Uros en el Titicaca",
        alt_en: "Totora reed homes on a floating Uros island in Lake Titicaca",
        credit: "TeshTesh (Wikimedia Commons)",
        license: "CC BY-SA 4.0",
      },
      ...fallbackGallery,
    ],
  },
};

export function inferDestinationSlug(nameOrSlug: string): string {
  const normalized = nameOrSlug
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (normalized.includes("uros")) return "demo-uros";
  if (normalized.includes("taquile")) return "demo-taquile";
  if (normalized.includes("amantani")) return "demo-amantani";
  if (normalized.includes("llachon")) return "demo-llachon";
  return "demo-taquile";
}

export function destinationMetaFor(slugOrName: string): DestinationMeta {
  const key = DESTINATIONS_META[slugOrName] ? slugOrName : inferDestinationSlug(slugOrName);
  return DESTINATIONS_META[key] ?? DESTINATIONS_META["demo-taquile"];
}

export function resolveDestinationImage(imagePath: string | undefined, slugOrName: string): string {
  if (imagePath && !imagePath.endsWith("/demo.svg")) return imagePath;
  return destinationMetaFor(slugOrName).gallery[0].src;
}

export const TRIP_FAQ = {
  es: [
    {
      q: "¿Qué debo considerar por la altitud (soroche) y el clima del lago?",
      a: "El lago Titicaca está a 3 812 m s. n. m. Recomendamos hidratarte bien, caminar a ritmo pausado, llevar bloqueador solar, gorro, lentes de sol y una prenda abrigadora cortaviento: incluso con sol intenso, la brisa lacustre enfría rápido al atardecer.",
    },
    {
      q: "¿Los cargos externos u opcionales se cobran en esta plataforma?",
      a: "No. Traveless separa los cargos incluidos en tu pasaje de los gastos externos u opcionales (como paseos en balsa de totora, ingresos comunales o almuerzos). Esos montos se muestran solo como referencia transparente para evitar sorpresas en el muelle.",
    },
    {
      q: "¿Cuánto dura mi reserva antes de pagar y cuántos pasajeros puedo incluir?",
      a: "Cada reserva bloquea tus cupos por 15 minutos reales controlados por el servidor y admite entre 1 y 8 pasajeros por solicitud. Si vence el plazo sin confirmación de pago, los cupos se liberan automáticamente.",
    },
    {
      q: "¿Cómo funciona el embarque si no hay señal de internet en el muelle o en las islas?",
      a: "Al confirmarse el pago recibirás un ticket QR colectivo (un solo código para todo tu grupo, sin datos personales). El operador descarga previamente el manifiesto en su cuaderno offline y valida tu embarque incluso sin cobertura celular.",
    },
  ],
  en: [
    {
      q: "What should I prepare for high altitude and lake weather?",
      a: "Lake Titicaca sits at 3,812 m (12,507 ft). Stay hydrated, walk at a steady pace, bring high-SPF sunscreen, sunglasses, a sun hat, and a windproof warm layer: even on sunny days, lake winds cool rapidly in the afternoon.",
    },
    {
      q: "Are external or optional charges collected on this platform?",
      a: "No. Traveless separates included fare items from external or optional expenses (such as totora reed raft rides, community entry fees, or meals). Reference amounts are shown upfront so there are no surprises at the pier.",
    },
    {
      q: "How long are seats held before payment and how many passengers fit in one booking?",
      a: "Each booking holds your seats for 15 server-enforced minutes and supports 1 to 8 passengers per booking. If payment is not confirmed before expiration, seats are released automatically.",
    },
    {
      q: "How does boarding work if there is no mobile signal at the pier or islands?",
      a: "Once payment is confirmed, you receive one collective QR ticket for your entire group (containing zero personal data). The operator pre-downloads the manifest to an offline boarding notebook and scans your ticket even without cellular coverage.",
    },
  ],
} as const;
