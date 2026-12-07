import {
  DEFAULT_SITE_CONTENT,
  type PartialSiteContent,
  type SiteContent
} from "@/types/theme";

export type SiteContentSectionKey = keyof SiteContent;

export interface SiteContentFieldDescriptor {
  key: string;
  label: string;
  hint: string;
  multiline?: boolean;
  rows?: number;
  halfWidth?: boolean;
}

export interface SiteContentFieldGroup {
  title: string;
  description?: string;
  fields: SiteContentFieldDescriptor[];
}

export interface SiteContentSectionDescriptor {
  key: SiteContentSectionKey;
  navLabel: string;
  title: string;
  description: string;
  groups: SiteContentFieldGroup[];
}

export const SITE_CONTENT_SECTIONS: SiteContentSectionDescriptor[] = [
  {
    key: "hero",
    navLabel: "Inicio",
    title: "Portada y Marca Principal",
    description:
      "Textos visibles al entrar a la página: nombre en la barra superior, titular gigante, eslogan, botones, métricas y encabezados de torneos.",
    groups: [
      {
        title: "Marca y cintillo superior",
        description: "Identidad del club en la cabecera y primera línea informativa.",
        fields: [
          {
            key: "brandTitle",
            label: "Nombre principal de marca",
            hint: "Primera palabra junto al escudo en el menú superior.",
            halfWidth: true
          },
          {
            key: "brandAccent",
            label: "Segunda palabra destacada",
            hint: "Palabra resaltada junto al nombre en la cabecera.",
            halfWidth: true
          },
          {
            key: "brandHashtag",
            label: "Hashtag o lema corto",
            hint: "Aparece bajo el logo y en el titular de bienvenida."
          },
          {
            key: "topBanner",
            label: "Cintillo informativo superior",
            hint: "Franja de ubicación y modalidad arriba del título principal (en temas de temporada, si la dejas sin editar se usa el saludo festivo)."
          }
        ]
      },
      {
        title: "Titular de bienvenida y eslogan",
        fields: [
          {
            key: "mainTitle",
            label: "Título principal (primera parte)",
            hint: "Texto grande de apertura en la portada.",
            halfWidth: true
          },
          {
            key: "mainTitleHighlight",
            label: "Palabra resaltada del título",
            hint: "Se muestra en color de acento o estilo cursiva de impacto.",
            halfWidth: true
          },
          {
            key: "slogan",
            label: "Eslogan o frase motivacional",
            hint: "Frase debajo del título principal en la portada.",
            multiline: true,
            rows: 2
          }
        ]
      },
      {
        title: "Botones principales de la portada",
        fields: [
          {
            key: "primaryCta",
            label: "Botón principal",
            hint: "Abre el formulario de inscripción oficial.",
            halfWidth: true
          },
          {
            key: "secondaryCta",
            label: "Botón de cortesía",
            hint: "Abre la ventana para agendar la primera clase gratuita.",
            halfWidth: true
          },
          {
            key: "tertiaryCta",
            label: "Botón informativo secundario",
            hint: "Lleva directamente a la sección Información del club."
          }
        ]
      },
      {
        title: "Tarjetas de indicadores destacados",
        description: "Los 3 datos rápidos que resumen la experiencia del club en portada.",
        fields: [
          {
            key: "stat1Value",
            label: "Indicador 1 — Valor",
            hint: "Ejemplo: 06 DÍAS",
            halfWidth: true
          },
          {
            key: "stat1Label",
            label: "Indicador 1 — Etiqueta",
            hint: "Descripción corta debajo del primer dato.",
            halfWidth: true
          },
          {
            key: "stat2Value",
            label: "Indicador 2 — Valor",
            hint: "Ejemplo: 04 NIVELES",
            halfWidth: true
          },
          {
            key: "stat2Label",
            label: "Indicador 2 — Etiqueta",
            hint: "Descripción corta debajo del segundo dato.",
            halfWidth: true
          },
          {
            key: "stat3Value",
            label: "Indicador 3 — Valor",
            hint: "Ejemplo: GRATIS",
            halfWidth: true
          },
          {
            key: "stat3Label",
            label: "Indicador 3 — Etiqueta",
            hint: "Descripción corta debajo del tercer dato.",
            halfWidth: true
          }
        ]
      },
      {
        title: "Bloques de Torneos y Agenda en portada",
        fields: [
          {
            key: "tournamentsEyebrow",
            label: "Etiqueta de torneos activos",
            hint: "Texto pequeño sobre el título de torneos.",
            halfWidth: true
          },
          {
            key: "tournamentsTitle",
            label: "Título de torneos activos",
            hint: "Encabezado de las tarjetas de torneos.",
            halfWidth: true
          },
          {
            key: "tournamentsCta",
            label: "Botón hacia pagos de torneos",
            hint: "Texto del botón para ir al portal de torneos."
          },
          {
            key: "agendaEyebrow",
            label: "Etiqueta de agenda (temas de temporada)",
            hint: "Subtítulo superior de la cartelera en diseños temáticos.",
            halfWidth: true
          },
          {
            key: "agendaTitle",
            label: "Título de agenda (temas de temporada)",
            hint: "Título de la cartelera de categorías y eventos.",
            halfWidth: true
          }
        ]
      }
    ]
  },
  {
    key: "info",
    navLabel: "Información",
    title: "Información del Club y Propuesta",
    description:
      "Presentación institucional, los 3 pilares de formación, lista de servicios clave y resumen de horarios.",
    groups: [
      {
        title: "Encabezado de Información",
        fields: [
          {
            key: "eyebrow",
            label: "Etiqueta superior",
            hint: "Texto breve encima del título de sección.",
            halfWidth: true
          },
          {
            key: "title",
            label: "Título de la sección",
            hint: "Aparece acompañado del nombre de la marca.",
            halfWidth: true
          },
          {
            key: "subtitle",
            label: "Descripción introductoria",
            hint: "Resumen de la propuesta deportiva debajo del título.",
            multiline: true,
            rows: 3
          }
        ]
      },
      {
        title: "3 Pilares del Club",
        description: "Las 3 tarjetas principales que explican los valores deportivos.",
        fields: [
          {
            key: "pillar1Title",
            label: "Pilar 1 — Título",
            hint: "Primera tarjeta de valores."
          },
          {
            key: "pillar1Desc",
            label: "Pilar 1 — Descripción",
            hint: "Texto explicativo de la primera tarjeta.",
            multiline: true,
            rows: 2
          },
          {
            key: "pillar2Title",
            label: "Pilar 2 — Título",
            hint: "Segunda tarjeta de valores."
          },
          {
            key: "pillar2Desc",
            label: "Pilar 2 — Descripción",
            hint: "Texto explicativo de la segunda tarjeta.",
            multiline: true,
            rows: 2
          },
          {
            key: "pillar3Title",
            label: "Pilar 3 — Título",
            hint: "Tercera tarjeta de valores."
          },
          {
            key: "pillar3Desc",
            label: "Pilar 3 — Descripción",
            hint: "Texto explicativo de la tercera tarjeta.",
            multiline: true,
            rows: 2
          }
        ]
      },
      {
        title: "Bloque de Propuesta y Servicios",
        fields: [
          {
            key: "servicesTitle",
            label: "Título del bloque de servicios",
            hint: "Encabezado de la tarjeta izquierda.",
            halfWidth: true
          },
          {
            key: "scheduleSummaryTitle",
            label: "Título del resumen de horarios",
            hint: "Encabezado de la tarjeta lateral de horarios rápidos.",
            halfWidth: true
          },
          {
            key: "servicesIntro",
            label: "Párrafo introductorio de servicios",
            hint: "Explica el enfoque técnico y formativo del club.",
            multiline: true,
            rows: 3
          },
          {
            key: "service1Label",
            label: "Punto 1 — Título en negrita",
            hint: "Ejemplo: Categorías disponibles:"
          },
          {
            key: "service1Text",
            label: "Punto 1 — Detalle",
            hint: "Texto descriptivo del primer punto.",
            multiline: true,
            rows: 2
          },
          {
            key: "service2Label",
            label: "Punto 2 — Título en negrita",
            hint: "Ejemplo: Inscripción oficial:",
            halfWidth: true
          },
          {
            key: "service2Text",
            label: "Punto 2 — Detalle",
            hint: "Texto descriptivo del segundo punto.",
            halfWidth: true
          },
          {
            key: "service3Label",
            label: "Punto 3 — Título en negrita",
            hint: "Ejemplo: Planes mensuales:",
            halfWidth: true
          },
          {
            key: "service3Text",
            label: "Punto 3 — Detalle",
            hint: "Texto descriptivo del tercer punto.",
            halfWidth: true
          },
          {
            key: "service4Label",
            label: "Punto 4 — Título en negrita",
            hint: "Ejemplo: Clase de cortesía gratuita:",
            halfWidth: true
          },
          {
            key: "service4Text",
            label: "Punto 4 — Detalle",
            hint: "Texto descriptivo del cuarto punto.",
            halfWidth: true
          }
        ]
      }
    ]
  },
  {
    key: "schedules",
    navLabel: "Horarios",
    title: "Horarios de Entrenamiento",
    description:
      "Textos de cabecera de la sección de horarios y la franja de recomendaciones antes de entrenar.",
    groups: [
      {
        title: "Encabezado de Horarios",
        fields: [
          {
            key: "badge",
            label: "Etiqueta de sede",
            hint: "Pequeña insignia sobre el título de horarios."
          },
          {
            key: "titlePrefix",
            label: "Título (primera parte)",
            hint: "Ejemplo: Horarios de",
            halfWidth: true
          },
          {
            key: "titleHighlight",
            label: "Título (palabra destacada)",
            hint: "Ejemplo: Entrenamiento",
            halfWidth: true
          },
          {
            key: "subtitle",
            label: "Subtítulo descriptivo",
            hint: "Explicación breve debajo del título de horarios.",
            multiline: true,
            rows: 2
          }
        ]
      },
      {
        title: "Aviso de preparación en cancha",
        fields: [
          {
            key: "prepTag",
            label: "Etiqueta del aviso",
            hint: "Texto superior de la tarjeta de recomendaciones.",
            halfWidth: true
          },
          {
            key: "prepCta",
            label: "Texto del botón del aviso",
            hint: "Botón que abre la solicitud de clase de cortesía.",
            halfWidth: true
          },
          {
            key: "prepTitle",
            label: "Título del aviso",
            hint: "Mensaje principal para los deportistas.",
            multiline: false
          },
          {
            key: "prepDesc",
            label: "Recomendaciones para entrenar",
            hint: "Indumentaria, puntualidad e hidratación sugerida.",
            multiline: true,
            rows: 3
          }
        ]
      }
    ]
  },
  {
    key: "prices",
    navLabel: "Precios",
    title: "Planes, Tarifas y Matrícula",
    description:
      "Encabezados de la lista de precios, etiquetas de pronto pago y banner de inscripción oficial.",
    groups: [
      {
        title: "Encabezado de la sección Precios",
        fields: [
          {
            key: "eyebrow",
            label: "Etiqueta superior",
            hint: "Texto pequeño sobre el título de precios."
          },
          {
            key: "titlePrefix",
            label: "Título (primera parte)",
            hint: "Ejemplo: Lista de",
            halfWidth: true
          },
          {
            key: "titleHighlight",
            label: "Título (palabra destacada)",
            hint: "Ejemplo: Precios",
            halfWidth: true
          },
          {
            key: "subtitle",
            label: "Subtítulo de tarifas",
            hint: "Mensaje explicativo sobre los planes disponibles.",
            multiline: true,
            rows: 2
          }
        ]
      },
      {
        title: "Etiquetas dentro de las tarjetas de planes",
        fields: [
          {
            key: "prontoPagoLabel",
            label: "Etiqueta de tarifa con descuento",
            hint: "Texto mostrado junto al valor preferencial (ej. Pronto Pago).",
            halfWidth: true
          },
          {
            key: "normalPriceLabel",
            label: "Etiqueta de tarifa regular",
            hint: "Texto mostrado junto al valor normal (ej. Precio Normal).",
            halfWidth: true
          }
        ]
      },
      {
        title: "Banner de matrícula e inscripción",
        fields: [
          {
            key: "enrollmentBadge",
            label: "Etiqueta del banner",
            hint: "Texto pequeño superior del recuadro de inscripción."
          },
          {
            key: "enrollmentTitle",
            label: "Texto principal de inscripción",
            hint: "Valor de matrícula y beneficios incluidos.",
            multiline: true,
            rows: 2
          },
          {
            key: "enrollmentPrimaryCta",
            label: "Botón principal del banner",
            hint: "Lleva al formulario de inscripción.",
            halfWidth: true
          },
          {
            key: "enrollmentSecondaryCta",
            label: "Botón secundario del banner",
            hint: "Abre el modal de clase de cortesía.",
            halfWidth: true
          }
        ]
      }
    ]
  },
  {
    key: "payments",
    navLabel: "Pagos",
    title: "Portal de Pagos",
    description:
      "Textos de bienvenida del portal de pagos en línea y nombres de las pestañas de mensualidades y torneos.",
    groups: [
      {
        title: "Encabezado del Portal de Pagos",
        fields: [
          {
            key: "badge",
            label: "Insignia principal",
            hint: "Primera etiqueta sobre el título del portal.",
            halfWidth: true
          },
          {
            key: "subBadge",
            label: "Insignia informativa de verificación",
            hint: "Indicación de cómo consultar el estado de cuenta.",
            halfWidth: true
          },
          {
            key: "titlePrefix",
            label: "Título (primera parte)",
            hint: "Ejemplo: Portal de Pagos",
            halfWidth: true
          },
          {
            key: "titleHighlight",
            label: "Título (palabra destacada)",
            hint: "Ejemplo: Oficial",
            halfWidth: true
          },
          {
            key: "subtitle",
            label: "Instrucción principal para deportistas y acudientes",
            hint: "Explica cómo verificar el documento y realizar pagos.",
            multiline: true,
            rows: 3
          }
        ]
      },
      {
        title: "Nombres de pestañas",
        fields: [
          {
            key: "monthlyTabLabel",
            label: "Pestaña 1 (Mensualidades)",
            hint: "Etiqueta del botón de pago de mensualidad.",
            halfWidth: true
          },
          {
            key: "tournamentsTabLabel",
            label: "Pestaña 2 (Torneos)",
            hint: "Etiqueta del botón de inscripción a torneos.",
            halfWidth: true
          }
        ]
      }
    ]
  },
  {
    key: "location",
    navLabel: "Ubicación",
    title: "Ubicación y Sede de Entrenamiento",
    description:
      "Dirección de las canchas, horarios de atención presencial, teléfono directo y texto del mapa.",
    groups: [
      {
        title: "Encabezado de Ubicación",
        fields: [
          {
            key: "eyebrow",
            label: "Etiqueta superior",
            hint: "Ejemplo: Dónde Entrenamos"
          },
          {
            key: "titlePrefix",
            label: "Título (primera parte)",
            hint: "Ejemplo: Ubicación y",
            halfWidth: true
          },
          {
            key: "titleHighlight",
            label: "Título (palabra destacada)",
            hint: "Ejemplo: Mapa de Canchas",
            halfWidth: true
          }
        ]
      },
      {
        title: "Presentación de la sede",
        fields: [
          {
            key: "cardBadge",
            label: "Etiqueta de la tarjeta de sede",
            hint: "Ejemplo: Sede Oficial • Cancha",
            halfWidth: true
          },
          {
            key: "cardTitle",
            label: "Título de la tarjeta de sede",
            hint: "Ejemplo: Entrena con nosotros en Bogotá",
            halfWidth: true
          },
          {
            key: "cardDesc",
            label: "Descripción de las instalaciones",
            hint: "Información sobre canchas, acceso y parqueadero.",
            multiline: true,
            rows: 3
          }
        ]
      },
      {
        title: "Datos de dirección, horarios y línea directa",
        fields: [
          {
            key: "venueTitle",
            label: "Nombre de la sede",
            hint: "Título de la fila de dirección."
          },
          {
            key: "venueAddress",
            label: "Dirección completa",
            hint: "Referencia exacta y punto cercano.",
            multiline: true,
            rows: 2
          },
          {
            key: "hoursTitle",
            label: "Título del bloque de horarios de atención",
            hint: "Ejemplo: Horarios de Atención y Cancha",
            halfWidth: true
          },
          {
            key: "hoursText",
            label: "Franja horaria de atención",
            hint: "Días y horas en las que funciona la sede.",
            halfWidth: true
          },
          {
            key: "phoneTitle",
            label: "Título del bloque de teléfono",
            hint: "Ejemplo: Línea Directa y WhatsApp",
            halfWidth: true
          },
          {
            key: "phoneDisplay",
            label: "Número telefónico visible",
            hint: "Teléfono con indicativo visible para llamadas o WhatsApp.",
            halfWidth: true
          },
          {
            key: "mapFooter",
            label: "Pie del mapa interactivo",
            hint: "Texto en la franja inferior del mapa de Google Maps."
          }
        ]
      }
    ]
  },
  {
    key: "contact",
    navLabel: "Contacto",
    title: "Contacto, Redes, Cortesía y Pie de Página",
    description:
      "Textos de contacto, usuarios de WhatsApp/Instagram/TikTok, ventana de clase de cortesía y aviso legal del pie de página.",
    groups: [
      {
        title: "Encabezado de Contacto y Redes",
        fields: [
          {
            key: "titlePrefix",
            label: "Título principal (primera parte)",
            hint: "Ejemplo: Únete al equipo",
            halfWidth: true
          },
          {
            key: "titleHighlight",
            label: "Título principal (palabra destacada)",
            hint: "Ejemplo: SOUL",
            halfWidth: true
          },
          {
            key: "subtitle",
            label: "Subtítulo de invitación",
            hint: "Texto debajo del título de contacto.",
            multiline: true,
            rows: 2
          },
          {
            key: "socialsTitlePrefix",
            label: "Título de redes (primera parte)",
            hint: "Ejemplo: Nuestras",
            halfWidth: true
          },
          {
            key: "socialsTitleHighlight",
            label: "Título de redes (destacado)",
            hint: "Ejemplo: Redes Oficiales",
            halfWidth: true
          }
        ]
      },
      {
        title: "Usuarios y línea oficial",
        fields: [
          {
            key: "whatsappHandle",
            label: "Número visible en tarjeta de WhatsApp",
            hint: "También actualiza el número al que enlaza la tarjeta de WhatsApp.",
            halfWidth: true
          },
          {
            key: "instagramHandle",
            label: "Usuario de Instagram",
            hint: "Ejemplo: @soulvolleyball_",
            halfWidth: true
          },
          {
            key: "tiktokHandle",
            label: "Usuario de TikTok",
            hint: "Ejemplo: @clubsoulvolleyball"
          }
        ]
      },
      {
        title: "Ventana emergente de Clase de Cortesía",
        fields: [
          {
            key: "courtesyModalBadge",
            label: "Etiqueta superior de la ventana",
            hint: "Ejemplo: Primera Clase Gratuita",
            halfWidth: true
          },
          {
            key: "courtesyModalTitle",
            label: "Título de la ventana",
            hint: "Ejemplo: Agenda tu cortesía en SOUL",
            halfWidth: true
          },
          {
            key: "courtesyModalDesc",
            label: "Mensaje de instrucción",
            hint: "Explica brevemente cómo reservar la clase gratuita.",
            multiline: true,
            rows: 2
          }
        ]
      },
      {
        title: "Pie de página",
        fields: [
          {
            key: "footerCopyright",
            label: "Texto de derechos de autor / pie de página",
            hint: "Se muestra al final de la página pública."
          }
        ]
      }
    ]
  }
];

export function getDefaultFieldValue(section: SiteContentSectionKey, fieldKey: string): string {
  const sec = DEFAULT_SITE_CONTENT[section] as unknown as Record<string, string>;
  return sec[fieldKey] ?? "";
}

export function getDraftFieldValue(
  content: PartialSiteContent | undefined,
  section: SiteContentSectionKey,
  fieldKey: string
): string {
  const sec = content?.[section] as Record<string, string | undefined> | undefined;
  const raw = sec?.[fieldKey];
  if (typeof raw === "string") return raw;
  return getDefaultFieldValue(section, fieldKey);
}

export function isFieldCustomized(
  content: PartialSiteContent | undefined,
  section: SiteContentSectionKey,
  fieldKey: string
): boolean {
  const sec = content?.[section] as Record<string, string | undefined> | undefined;
  const raw = sec?.[fieldKey];
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return trimmed !== getDefaultFieldValue(section, fieldKey).trim();
}

export function countCustomizedSectionFields(
  content: PartialSiteContent | undefined,
  section: SiteContentSectionKey
): number {
  const defaults = DEFAULT_SITE_CONTENT[section] as unknown as Record<string, string>;
  return Object.keys(defaults).reduce(
    (acc, key) => acc + (isFieldCustomized(content, section, key) ? 1 : 0),
    0
  );
}

export function countAllCustomizedFields(content: PartialSiteContent | undefined): number {
  if (!content) return 0;
  return SITE_CONTENT_SECTIONS.reduce(
    (acc, sec) => acc + countCustomizedSectionFields(content, sec.key),
    0
  );
}

export function clonePartialSiteContent(
  content: PartialSiteContent | undefined
): PartialSiteContent | undefined {
  if (!content) return undefined;
  const out: PartialSiteContent = {};
  (Object.keys(content) as SiteContentSectionKey[]).forEach((sec) => {
    const val = content[sec];
    if (val && typeof val === "object") {
      (out as Record<string, unknown>)[sec] = { ...val };
    }
  });
  return Object.keys(out).length > 0 ? out : undefined;
}
