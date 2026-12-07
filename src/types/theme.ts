export type FontSizeScale = "small" | "normal" | "large";

export type SeasonalDecorationEffect =
  | "none"
  | "christmas"
  | "halloween"
  | "tournament"
  | "newyear"
  | "valentine"
  | "mothersday"
  | "fathersday"
  | "colombia";

export const SEASONAL_DECORATION_OPTIONS: {
  value: SeasonalDecorationEffect;
  label: string;
  shortTag: string;
  description: string;
}[] = [
  {
    value: "none",
    label: "Sin decoración estacional (Limpio)",
    shortTag: "Estándar",
    description: "Solo paleta de colores, tipografía y atmósfera base."
  },
  {
    value: "christmas",
    label: "Navidad (Nieve, luces festivas y gorro navideño)",
    shortTag: "Navidad",
    description: "Copos de nieve cayendo, destellos dorados, cintillo festivo y gorro sobre el escudo."
  },
  {
    value: "halloween",
    label: "Halloween (Telarañas, murciélagos, luna y neblina)",
    shortTag: "Halloween",
    description: "Telarañas en esquinas, murciélagos en vuelo, luna llena, calabazas y brasas."
  },
  {
    value: "tournament",
    label: "Temporada de Torneo (Reflectores de coliseo, chispas y copa)",
    shortTag: "Torneo",
    description: "Coliseo nocturno, haces de reflectores de campeonato, cintillo dorado-carmesí, chispas de victoria y medallón de trofeo."
  },
  {
    value: "valentine",
    label: "San Valentín (Pétalos carmesí, corazones y destellos oro rosa)",
    shortTag: "San Valentín",
    description: "Pétalos y corazones traslúcidos flotantes, destellos oro rosa y atmósfera romántica editorial."
  },
  {
    value: "mothersday",
    label: "Día de la Madre (Rosas, pétalos champaña y brillos perlados)",
    shortTag: "Día de la Madre",
    description: "Marco floral de rosas y peonías, pétalos suaves cayendo y destellos dorados champaña."
  },
  {
    value: "fathersday",
    label: "Día del Padre (Rayos bronce dorado y destellos de gala)",
    shortTag: "Día del Padre",
    description: "Haces metálicos en bronce dorado sobre azul marino nocturno, estrella dorada y escudo heráldico."
  },
  {
    value: "colombia",
    label: "Independencia de Colombia (Cinta tricolor, confeti y destellos)",
    shortTag: "20 de Julio",
    description: "Cinta tricolor nacional animada (amarillo, azul y rojo), confeti festivo y destellos de celebración."
  },
  {
    value: "newyear",
    label: "Año Nuevo (Destellos y confeti dorado)",
    shortTag: "Año Nuevo",
    description: "Brillos dorados festivos y confeti flotante de celebración."
  }
];

export interface ThemeSchedule {
  startDate?: string; // Formato YYYY-MM-DD
  endDate?: string;   // Formato YYYY-MM-DD
  autoScheduleEnabled?: boolean; // Solo activa automáticamente por fecha si el admin lo habilita explícitamente
}

export interface ThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
}

export interface ThemeTypography {
  headingFont: string;
  bodyFont: string;
  fontSizeScale: FontSizeScale;
}

export interface ThemeAssets {
  logoUrl: string;
  heroBannerUrl: string;
  backgroundPatternUrl: string;
  badgeOrDecorationUrl: string;
}

export interface SiteContentHero {
  brandTitle: string;
  brandAccent: string;
  brandHashtag: string;
  topBanner: string;
  mainTitle: string;
  mainTitleHighlight: string;
  slogan: string;
  primaryCta: string;
  secondaryCta: string;
  tertiaryCta: string;
  stat1Value: string;
  stat1Label: string;
  stat2Value: string;
  stat2Label: string;
  stat3Value: string;
  stat3Label: string;
  tournamentsEyebrow: string;
  tournamentsTitle: string;
  tournamentsCta: string;
  agendaEyebrow: string;
  agendaTitle: string;
}

export interface SiteContentInfo {
  eyebrow: string;
  title: string;
  subtitle: string;
  pillar1Title: string;
  pillar1Desc: string;
  pillar2Title: string;
  pillar2Desc: string;
  pillar3Title: string;
  pillar3Desc: string;
  servicesTitle: string;
  servicesIntro: string;
  service1Label: string;
  service1Text: string;
  service2Label: string;
  service2Text: string;
  service3Label: string;
  service3Text: string;
  service4Label: string;
  service4Text: string;
  scheduleSummaryTitle: string;
}

export interface SiteContentSchedules {
  badge: string;
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  prepTag: string;
  prepTitle: string;
  prepDesc: string;
  prepCta: string;
}

export interface SiteContentPrices {
  eyebrow: string;
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  prontoPagoLabel: string;
  normalPriceLabel: string;
  enrollmentBadge: string;
  enrollmentTitle: string;
  enrollmentPrimaryCta: string;
  enrollmentSecondaryCta: string;
}

export interface SiteContentPayments {
  badge: string;
  subBadge: string;
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  monthlyTabLabel: string;
  tournamentsTabLabel: string;
}

export interface SiteContentLocation {
  eyebrow: string;
  titlePrefix: string;
  titleHighlight: string;
  cardBadge: string;
  cardTitle: string;
  cardDesc: string;
  venueTitle: string;
  venueAddress: string;
  hoursTitle: string;
  hoursText: string;
  phoneTitle: string;
  phoneDisplay: string;
  mapFooter: string;
}

export interface SiteContentContact {
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  socialsTitlePrefix: string;
  socialsTitleHighlight: string;
  whatsappHandle: string;
  instagramHandle: string;
  tiktokHandle: string;
  courtesyModalBadge: string;
  courtesyModalTitle: string;
  courtesyModalDesc: string;
  footerCopyright: string;
}

export interface SiteContent {
  hero: SiteContentHero;
  info: SiteContentInfo;
  schedules: SiteContentSchedules;
  prices: SiteContentPrices;
  payments: SiteContentPayments;
  location: SiteContentLocation;
  contact: SiteContentContact;
}

export type PartialSiteContent = {
  [K in keyof SiteContent]?: Partial<SiteContent[K]>;
};

export const DEFAULT_SITE_CONTENT: SiteContent = {
  hero: {
    brandTitle: "SOUL",
    brandAccent: "VOLEY",
    brandHashtag: "#estilosoul",
    topBanner: "Voleibol de Piso • Parque del Country Sur • Bogotá",
    mainTitle: "CLUB DE VOLEIBOL",
    mainTitleHighlight: "SOUL",
    slogan: "“Libertad para ser tu mejor versión.”",
    primaryCta: "Inscríbete",
    secondaryCta: "Agenda tu cortesía",
    tertiaryCta: "El Club",
    stat1Value: "06 DÍAS",
    stat1Label: "Entreno semanal",
    stat2Value: "04 NIVELES",
    stat2Label: "Base a Selección",
    stat3Value: "GRATIS",
    stat3Label: "1ª Clase cortesía",
    tournamentsEyebrow: "Competencias Abiertas",
    tournamentsTitle: "Torneos Activos",
    tournamentsCta: "Ir a Pagar Torneos",
    agendaEyebrow: "Agenda Deportiva • SOUL 2026",
    agendaTitle: "Categorías y Próximos Eventos"
  },
  info: {
    eyebrow: "ADN Competitivo del Club",
    title: "Conoce la propuesta de",
    subtitle:
      "Entrenamientos estructurados por edad y nivel, planes flexibles y primera clase de cortesía gratuita en Bogotá.",
    pillar1Title: "Disciplina en Cancha",
    pillar1Desc: "Superación y constancia técnica en cada sesión de entrenamiento y juego.",
    pillar2Title: "Pertenencia de Equipo",
    pillar2Desc: "Unión, comunicación y orgullo de familia deportiva dentro y fuera del campo.",
    pillar3Title: "Desarrollo Integral",
    pillar3Desc: "Preparación técnica, física y competitiva desde edades tempranas hasta selección.",
    servicesTitle: "Propuesta y Servicios",
    servicesIntro:
      "En el Club de Voleibol SOUL trabajamos fundamentos técnicos, preparación física específica y sistema de juego para ligas y torneos.",
    service1Label: "Categorías disponibles:",
    service1Text:
      "Iniciación Mixta, Fundamentación U15 / Sub-18, Tecnificación Femenina y Masculina, Juvenil U17, Sub-21 y Mayores.",
    service2Label: "Inscripción oficial:",
    service2Text: "$120.000 (incluye uniforme y afiliación anual).",
    service3Label: "Planes mensuales:",
    service3Text: "Desde $80.000 pronto pago (8, 12 y 16 clases por ciclo).",
    service4Label: "Clase de cortesía gratuita:",
    service4Text: "Evaluación inicial sin costo para ubicarte en el grupo ideal.",
    scheduleSummaryTitle: "Resumen de Horarios"
  },
  schedules: {
    badge: "Parque del Country Sur • Bogotá",
    titlePrefix: "Horarios de",
    titleHighlight: "Entrenamiento",
    subtitle: "Jornadas semanales clasificadas por nivel y categoría oficial en voleibol de piso.",
    prepTag: "Sede Activa // Parque del Country Sur",
    prepTitle: "Prepárate para entrenar al 100% en cancha",
    prepDesc:
      "Llega 10 minutos antes con ropa deportiva, tenis de agarre, hidratación y rodilleras recomendadas.",
    prepCta: "Reservar prueba"
  },
  prices: {
    eyebrow: "Tarifas y Membresías 2026",
    titlePrefix: "Lista de",
    titleHighlight: "Precios",
    subtitle:
      "Planes adaptados a tu frecuencia de entrenamiento y objetivos competitivos en voleibol de piso.",
    prontoPagoLabel: "Pronto Pago",
    normalPriceLabel: "Precio Normal",
    enrollmentBadge: "Matrícula & Uniforme Oficial",
    enrollmentTitle: "INSCRIPCIÓN: $120.000 (INCLUYE UNIFORME Y AFILIACIÓN ANUAL)",
    enrollmentPrimaryCta: "Inscríbete ahora",
    enrollmentSecondaryCta: "Agenda tu cortesía"
  },
  payments: {
    badge: "Portal de Pagos",
    subBadge: "Verificación por Documento Completo",
    titlePrefix: "Portal de Pagos",
    titleHighlight: "Oficial",
    subtitle:
      "Consulta tu estado de cuenta con tu número de documento completo, paga tu mensualidad o inscríbete a los torneos activos.",
    monthlyTabLabel: "Mensualidades",
    tournamentsTabLabel: "Torneos"
  },
  location: {
    eyebrow: "Dónde Entrenamos",
    titlePrefix: "Ubicación y",
    titleHighlight: "Mapa de Canchas",
    cardBadge: "Sede Oficial • Cancha",
    cardTitle: "Entrena con nosotros en Bogotá",
    cardDesc:
      "Contamos con canchas reglamentarias de voleibol de piso con acceso rápido y zonas de parqueo para deportistas y familias.",
    venueTitle: "Sede Principal • Parque del Country Sur",
    venueAddress:
      "Carrera 10C con Calle 31 Sur (cerca a estación TransMilenio Country Sur), Bogotá D.C., Colombia",
    hoursTitle: "Horarios de Atención y Cancha",
    hoursText: "Lun a Vie: 4:00 PM – 10:00 PM • Sáb y Dom: 7:00 AM – 12:00 PM",
    phoneTitle: "Línea Directa y WhatsApp",
    phoneDisplay: "+57 305 435 3865",
    mapFooter: "Parque del Country Sur — Bogotá D.C., Colombia"
  },
  contact: {
    titlePrefix: "Únete al equipo",
    titleHighlight: "SOUL",
    subtitle: "Conéctate directamente con nuestras redes oficiales o reserva tu cupo hoy mismo.",
    socialsTitlePrefix: "Nuestras",
    socialsTitleHighlight: "Redes Oficiales",
    whatsappHandle: "305 435 3865",
    instagramHandle: "@soulvolleyball_",
    tiktokHandle: "@clubsoulvolleyball",
    courtesyModalBadge: "Primera Clase Gratuita",
    courtesyModalTitle: "Agenda tu cortesía en SOUL",
    courtesyModalDesc:
      "Déjanos tus datos para reservar tu cupo en cancha o confírmalo de inmediato por WhatsApp.",
    footerCopyright: "Club de Voleibol SOUL © 2026. Todos los derechos reservados. Voleibol de Piso."
  }
};

export function mergeSiteContent(partial?: PartialSiteContent | null): SiteContent {
  const mergeSection = <K extends keyof SiteContent>(key: K): SiteContent[K] => {
    const base = DEFAULT_SITE_CONTENT[key];
    const over = partial?.[key];
    if (!over || typeof over !== "object") return { ...base };
    const result: Record<string, string> = { ...base };
    (Object.keys(base) as Array<keyof SiteContent[K]>).forEach((field) => {
      const val = over[field];
      if (typeof val === "string" && val.trim().length > 0) {
        result[field as string] = val;
      }
    });
    return result as unknown as SiteContent[K];
  };

  return {
    hero: mergeSection("hero"),
    info: mergeSection("info"),
    schedules: mergeSection("schedules"),
    prices: mergeSection("prices"),
    payments: mergeSection("payments"),
    location: mergeSection("location"),
    contact: mergeSection("contact")
  };
}

export interface ThemeConfig {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  isDefault?: boolean;
  decorationEffect?: SeasonalDecorationEffect;
  schedule?: ThemeSchedule;
  colors: ThemeColors;
  typography: ThemeTypography;
  assets: ThemeAssets;
  content?: PartialSiteContent;
  updatedAt?: string;
  updatedBy?: string;
}

export interface FontOption {
  id: string;
  label: string;
  cssFamily: string;
  googleSpec: string;
  sample: string;
}

export const CURATED_HEADING_FONTS: FontOption[] = [
  {
    id: "Barlow Condensed",
    label: "Barlow Condensed (Deportiva Impacto)",
    cssFamily: "'Barlow Condensed', 'Oswald', sans-serif",
    googleSpec: "Barlow+Condensed:ital,wght@0,700;0,800;1,700;1,900",
    sample: "CLUB DE VOLEIBOL SOUL"
  },
  {
    id: "Bebas Neue",
    label: "Bebas Neue (Estadio / Torneo)",
    cssFamily: "'Bebas Neue', 'Oswald', sans-serif",
    googleSpec: "Bebas+Neue",
    sample: "TEMPORADA DE CAMPEONES"
  },
  {
    id: "Oswald",
    label: "Oswald (Atlética Condensada)",
    cssFamily: "'Oswald', sans-serif",
    googleSpec: "Oswald:wght@500;600;700",
    sample: "ENTRENA SIN LÍMITES"
  },
  {
    id: "Montserrat",
    label: "Montserrat (Moderna Geométrica)",
    cssFamily: "'Montserrat', sans-serif",
    googleSpec: "Montserrat:ital,wght@0,700;0,800;1,800",
    sample: "ENERGÍA EN CANCHA"
  },
  {
    id: "Playfair Display",
    label: "Playfair Display (Editorial / Festiva)",
    cssFamily: "'Playfair Display', Georgia, serif",
    googleSpec: "Playfair+Display:ital,wght@0,700;0,800;1,700",
    sample: "Celebración Especial SOUL"
  },
  {
    id: "Cinzel",
    label: "Cinzel (Gala / Aniversario)",
    cssFamily: "'Cinzel', Georgia, serif",
    googleSpec: "Cinzel:wght@700;900",
    sample: "ANIVERSARIO OFICIAL"
  },
  {
    id: "Outfit",
    label: "Outfit (Limpia Contemporánea)",
    cssFamily: "'Outfit', sans-serif",
    googleSpec: "Outfit:wght@700;800;900",
    sample: "VOLEIBOL DE ALTO NIVEL"
  },
  {
    id: "Anton",
    label: "Anton (Póster Ultra Fuerte)",
    cssFamily: "'Anton', Impact, sans-serif",
    googleSpec: "Anton",
    sample: "DOMINA LA RED"
  }
];

export const CURATED_BODY_FONTS: FontOption[] = [
  {
    id: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans (Base del Club)",
    cssFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    googleSpec: "Plus+Jakarta+Sans:wght@400;500;600;700;800",
    sample: "Formación profesional y horarios por categoría."
  },
  {
    id: "Inter",
    label: "Inter (Ultra Legible)",
    cssFamily: "'Inter', system-ui, sans-serif",
    googleSpec: "Inter:wght@400;500;600;700;800",
    sample: "Lectura limpia en celular, tablet y escritorio."
  },
  {
    id: "Poppins",
    label: "Poppins (Amigable / Festiva)",
    cssFamily: "'Poppins', system-ui, sans-serif",
    googleSpec: "Poppins:wght@400;500;600;700;800",
    sample: "Vive la experiencia del voleibol con tu familia."
  },
  {
    id: "DM Sans",
    label: "DM Sans (Editorial Moderna)",
    cssFamily: "'DM Sans', system-ui, sans-serif",
    googleSpec: "DM+Sans:wght@400;500;700",
    sample: "Entrenamientos en Parque del Country Sur, Bogotá."
  },
  {
    id: "Lato",
    label: "Lato (Clásica Equilibrada)",
    cssFamily: "'Lato', system-ui, sans-serif",
    googleSpec: "Lato:wght@400;700;900",
    sample: "Inscripciones abiertas y clase de cortesía gratuita."
  },
  {
    id: "Montserrat",
    label: "Montserrat (Corporativa Deportiva)",
    cssFamily: "'Montserrat', system-ui, sans-serif",
    googleSpec: "Montserrat:wght@400;500;600;700",
    sample: "Disciplina, técnica y trabajo en equipo."
  }
];

export const FONT_SIZE_SCALE_OPTIONS: {
  value: FontSizeScale;
  label: string;
  multiplier: number;
  description: string;
}[] = [
  { value: "small", label: "Pequeño", multiplier: 0.92, description: "Más compacto para pantallas densas" },
  { value: "normal", label: "Normal", multiplier: 1, description: "Equilibrio recomendado (estándar)" },
  { value: "large", label: "Grande", multiplier: 1.09, description: "Lectura más amplia y destacada" }
];

export const DEFAULT_THEME_ASSETS: ThemeAssets = {
  logoUrl: "/logo.png",
  heroBannerUrl: "",
  backgroundPatternUrl: "/bg-soul-marble-beige.jpg",
  badgeOrDecorationUrl: ""
};

export const CLUB_ASSET_PRESETS: { label: string; url: string; slotHint: keyof ThemeAssets }[] = [
  { label: "Escudo Oficial SOUL", url: "/logo.png", slotHint: "logoUrl" },
  { label: "Banner Temporada de Torneo", url: "/themes/torneo-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Banner San Valentín Voleibol", url: "/themes/san-valentin-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Banner Día de la Madre", url: "/themes/dia-madre-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Banner Día del Padre", url: "/themes/dia-padre-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Banner Independencia de Colombia", url: "/themes/independencia-colombia-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Banner Navidad Voleibol", url: "/themes/navidad-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Banner Halloween Voleibol", url: "/themes/halloween-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Remate en Cancha (Hero)", url: "/catalogo/spike.jpg", slotHint: "heroBannerUrl" },
  { label: "Defensa de Piso", url: "/catalogo/defense.jpg", slotHint: "heroBannerUrl" },
  { label: "Bloqueo en Red", url: "/catalogo/block.jpg", slotHint: "heroBannerUrl" },
  { label: "Saque Profesional", url: "/catalogo/serve.jpg", slotHint: "heroBannerUrl" },
  { label: "Mármol Beige Oficial (Por Defecto)", url: "/bg-soul-marble-beige.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Mármol Vino Oficial", url: "/bg-soul-official.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Coliseo Temporada de Torneo", url: "/themes/torneo-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Editorial San Valentín", url: "/themes/san-valentin-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Floral Día de la Madre", url: "/themes/dia-madre-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Gala Día del Padre", url: "/themes/dia-padre-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Tricolor Independencia Colombia", url: "/themes/independencia-colombia-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Editorial Navidad (Pino y Luces)", url: "/themes/navidad-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Editorial Halloween (Bosque y Luna)", url: "/themes/halloween-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Textura Combate Oscura", url: "/catalogo/bg-combate.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Medallón Copa Temporada de Torneo", url: "/themes/torneo-badge.svg", slotHint: "badgeOrDecorationUrl" },
  { label: "Medallón San Valentín", url: "/themes/san-valentin-badge.svg", slotHint: "badgeOrDecorationUrl" },
  { label: "Medallón 3D Día de la Madre", url: "/themes/dia-madre-badge.jpg", slotHint: "badgeOrDecorationUrl" },
  { label: "Medallón 3D Día del Padre", url: "/themes/dia-padre-badge.jpg", slotHint: "badgeOrDecorationUrl" },
  { label: "Medallón Tricolor Colombia", url: "/themes/independencia-colombia-badge.svg", slotHint: "badgeOrDecorationUrl" },
  { label: "Medallón 3D Navidad", url: "/themes/navidad-badge.jpg", slotHint: "badgeOrDecorationUrl" },
  { label: "Medallón 3D Halloween", url: "/themes/halloween-badge.jpg", slotHint: "badgeOrDecorationUrl" }
];
