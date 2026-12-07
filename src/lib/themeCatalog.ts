import { db } from "@/lib/firebase";
import { doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import {
  DEFAULT_SITE_CONTENT,
  DEFAULT_THEME_ASSETS,
  CURATED_HEADING_FONTS,
  CURATED_BODY_FONTS,
  type PartialSiteContent,
  type SeasonalDecorationEffect,
  type SiteContent,
  type ThemeConfig,
  type ThemeSchedule
} from "@/types/theme";

export const THEME_CATALOG_COLLECTION = "configuracion";
export const THEME_CATALOG_DOC_ID = "theme_catalog";
const LOCAL_STORAGE_KEY = "soul_theme_catalog_v1";
const LOCAL_UPDATED_AT_KEY = "soul_theme_catalog_updated_at_v1";
const DELETED_SEEDS_KEY = "soul_deleted_seed_themes_v1";
const BROADCAST_CHANNEL_NAME = "soul-theme-catalog";

async function withThemeTimeout<T>(promise: Promise<T>, timeoutMs = 3000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("theme-firestore-timeout")), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function markSeedThemeDeleted(themeId: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.parse(localStorage.getItem(DELETED_SEEDS_KEY) || "[]");
    const set = new Set<string>(Array.isArray(raw) ? raw : []);
    set.add(themeId);
    localStorage.setItem(DELETED_SEEDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function getDeletedSeedThemeIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(DELETED_SEEDS_KEY) || "[]");
    return new Set<string>(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

export const SEED_THEMES: ThemeConfig[] = [
  {
    id: "base-club",
    name: "Base del Club (Mármol Beige)",
    description:
      "Diseño oficial SOUL por defecto sobre fondo de mármol beige cálido con cabecera obsidiana, bloques rojo vino y estilo deportivo de alto impacto.",
    isActive: true,
    isDefault: true,
    decorationEffect: "none",
    schedule: { startDate: "", endDate: "" },
    colors: {
      primary: "#8A0F24",
      secondary: "#140B0D",
      accent: "#E11D48",
      background: "#EDE3D2",
      surface: "#6E1225",
      textPrimary: "#140B0D",
      textSecondary: "#2C1A1D"
    },
    typography: {
      headingFont: "Barlow Condensed",
      bodyFont: "Plus Jakarta Sans",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "",
      backgroundPatternUrl: "/bg-soul-marble-beige.jpg",
      badgeOrDecorationUrl: ""
    }
  },
  {
    id: "navidad-soul",
    name: "Navidad",
    description:
      "Edición navideña de alta gama con fondo editorial de pino y luces, gorro de terciopelo 3D sobre el escudo, medallón barroco, nieve cristalina y banner de voleibol.",
    isActive: false,
    isDefault: false,
    decorationEffect: "christmas",
    schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
    colors: {
      primary: "#14532D",
      secondary: "#8F1426",
      accent: "#F4D06F",
      background: "#06140D",
      surface: "#0F261C",
      textPrimary: "#FFFFFF",
      textSecondary: "#D1E7DD"
    },
    typography: {
      headingFont: "Playfair Display",
      bodyFont: "Poppins",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/themes/navidad-hero.jpg",
      backgroundPatternUrl: "/themes/navidad-backdrop.jpg",
      badgeOrDecorationUrl: "/themes/navidad-badge.jpg"
    }
  },
  {
    id: "torneo-2026",
    name: "Temporada de Torneo",
    description:
      "Diseño competitivo de alta intensidad para temporadas de torneo: coliseo nocturno con reflectores, luces LED carmesí y oro de campeonato, chispas de estadio y medallón de copa oficial.",
    isActive: false,
    isDefault: false,
    decorationEffect: "tournament",
    schedule: { startDate: "", endDate: "" },
    colors: {
      primary: "#991B1B",
      secondary: "#140A0D",
      accent: "#F5B82E",
      background: "#0B0507",
      surface: "#1B0C11",
      textPrimary: "#FFFFFF",
      textSecondary: "#F3D7DC"
    },
    typography: {
      headingFont: "Bebas Neue",
      bodyFont: "Plus Jakarta Sans",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/themes/torneo-hero.jpg",
      backgroundPatternUrl: "/themes/torneo-backdrop.jpg",
      badgeOrDecorationUrl: "/themes/torneo-badge.svg"
    }
  },
  {
    id: "san-valentin-soul",
    name: "San Valentín",
    description:
      "Edición romántica deportiva en rojo rubí terciopelo y oro rosa con pétalos flotantes, bokeh cálido, banner de voleibol con pétalos y medallón de corazón-balón.",
    isActive: false,
    isDefault: false,
    decorationEffect: "valentine",
    schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
    colors: {
      primary: "#9F1239",
      secondary: "#240814",
      accent: "#FDA4AF",
      background: "#11040A",
      surface: "#220A16",
      textPrimary: "#FFFFFF",
      textSecondary: "#FBCFE8"
    },
    typography: {
      headingFont: "Playfair Display",
      bodyFont: "Poppins",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/themes/san-valentin-hero.jpg",
      backgroundPatternUrl: "/themes/san-valentin-backdrop.jpg",
      badgeOrDecorationUrl: "/themes/san-valentin-badge.svg"
    }
  },
  {
    id: "dia-madre-soul",
    name: "Día de la Madre",
    description:
      "Homenaje floral editorial en ciruela real y oro champaña con rosas y peonías naturales, pétalos suaves en movimiento, banner emotivo en cancha y medallón 3D perlado.",
    isActive: false,
    isDefault: false,
    decorationEffect: "mothersday",
    schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
    colors: {
      primary: "#7E225E",
      secondary: "#1F0D1B",
      accent: "#F5C6A5",
      background: "#120711",
      surface: "#231020",
      textPrimary: "#FFFFFF",
      textSecondary: "#F5D0E6"
    },
    typography: {
      headingFont: "Playfair Display",
      bodyFont: "Plus Jakarta Sans",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/themes/dia-madre-hero.jpg",
      backgroundPatternUrl: "/themes/dia-madre-backdrop.jpg",
      badgeOrDecorationUrl: "/themes/dia-madre-badge.jpg"
    }
  },
  {
    id: "dia-padre-soul",
    name: "Día del Padre",
    description:
      "Edición de gala en azul marino nocturno y bronce dorado cepillado con haces arquitectónicos de luz, escena de mentoría en cancha y escudo heráldico 3D con laureles.",
    isActive: false,
    isDefault: false,
    decorationEffect: "fathersday",
    schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
    colors: {
      primary: "#1E3A5F",
      secondary: "#0D1726",
      accent: "#D4A359",
      background: "#070E18",
      surface: "#101E33",
      textPrimary: "#FFFFFF",
      textSecondary: "#CBD5E1"
    },
    typography: {
      headingFont: "Cinzel",
      bodyFont: "Inter",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/themes/dia-padre-hero.jpg",
      backgroundPatternUrl: "/themes/dia-padre-backdrop.jpg",
      badgeOrDecorationUrl: "/themes/dia-padre-badge.jpg"
    }
  },
  {
    id: "independencia-colombia-soul",
    name: "Independencia de Colombia",
    description:
      "Edición patriótica 20 de Julio con cintas de seda tricolor (amarillo, azul y rojo), cinta superior nacional, confeti festivo, banner deportivo tricolor y medallón de orgullo colombiano.",
    isActive: false,
    isDefault: false,
    decorationEffect: "colombia",
    schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
    colors: {
      primary: "#003893",
      secondary: "#7F1022",
      accent: "#FCD116",
      background: "#061128",
      surface: "#0E2044",
      textPrimary: "#FFFFFF",
      textSecondary: "#E2E8F0"
    },
    typography: {
      headingFont: "Oswald",
      bodyFont: "Plus Jakarta Sans",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/themes/independencia-colombia-hero.jpg",
      backgroundPatternUrl: "/themes/independencia-colombia-backdrop.jpg",
      badgeOrDecorationUrl: "/themes/independencia-colombia-badge.svg"
    }
  },
  {
    id: "halloween-soul",
    name: "Halloween",
    description:
      "Atmósfera gótica nocturna con bosque lunar, telarañas detalladas con rocío, sombrero de bruja en terciopelo 3D, medallón de calabaza-balón, murciélagos, neblina y brasas.",
    isActive: false,
    isDefault: false,
    decorationEffect: "halloween",
    schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
    colors: {
      primary: "#6B21A8",
      secondary: "#191124",
      accent: "#F97316",
      background: "#0A0512",
      surface: "#171022",
      textPrimary: "#FFFFFF",
      textSecondary: "#DDD6FE"
    },
    typography: {
      headingFont: "Oswald",
      bodyFont: "DM Sans",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/themes/halloween-hero.jpg",
      backgroundPatternUrl: "/themes/halloween-backdrop.jpg",
      badgeOrDecorationUrl: "/themes/halloween-badge.jpg"
    }
  }
];

function sanitizeHex(value: unknown, fallback: string): string {
  const s = String(value || "").trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(s)) {
    const r = s[1];
    const g = s[2];
    const b = s[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function inferDecorationEffect(raw: Partial<ThemeConfig>): SeasonalDecorationEffect {
  const valid: SeasonalDecorationEffect[] = [
    "none",
    "christmas",
    "halloween",
    "tournament",
    "newyear",
    "valentine",
    "mothersday",
    "fathersday",
    "colombia"
  ];
  if (raw.decorationEffect && valid.includes(raw.decorationEffect)) {
    return raw.decorationEffect;
  }
  const idAndName = `${raw.id || ""} ${raw.name || ""}`.toLowerCase();
  if (idAndName.includes("navidad") || idAndName.includes("christmas")) return "christmas";
  if (idAndName.includes("halloween") || idAndName.includes("bruj")) return "halloween";
  if (idAndName.includes("torneo") || idAndName.includes("copa")) return "tournament";
  if (idAndName.includes("valentin") || idAndName.includes("valentín") || idAndName.includes("amor")) return "valentine";
  if (idAndName.includes("madre") || idAndName.includes("mama") || idAndName.includes("mamá")) return "mothersday";
  if (idAndName.includes("padre") || idAndName.includes("papa") || idAndName.includes("papá")) return "fathersday";
  if (idAndName.includes("colombia") || idAndName.includes("independencia") || idAndName.includes("20 de julio")) {
    return "colombia";
  }
  if (idAndName.includes("año nuevo") || idAndName.includes("ano nuevo") || idAndName.includes("newyear")) {
    return "newyear";
  }
  return "none";
}

function sanitizePartialSiteContent(raw?: PartialSiteContent | null): PartialSiteContent | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const cleaned: PartialSiteContent = {};
  let hasAnyOverride = false;

  (Object.keys(DEFAULT_SITE_CONTENT) as Array<keyof SiteContent>).forEach((sectionKey) => {
    const rawSection = raw[sectionKey] as Record<string, unknown> | undefined;
    if (!rawSection || typeof rawSection !== "object") return;
    const baseSection = DEFAULT_SITE_CONTENT[sectionKey] as unknown as Record<string, string>;
    const cleanSection: Record<string, string> = {};
    let sectionHasValue = false;

    Object.keys(baseSection).forEach((fieldKey) => {
      const val = rawSection[fieldKey];
      if (typeof val === "string") {
        const trimmed = val.trim();
        if (trimmed && trimmed !== baseSection[fieldKey]) {
          cleanSection[fieldKey] = trimmed;
          sectionHasValue = true;
        }
      }
    });

    if (sectionHasValue) {
      cleaned[sectionKey] = cleanSection as any;
      hasAnyOverride = true;
    }
  });

  return hasAnyOverride ? cleaned : undefined;
}

export function normalizeThemeConfig(raw: Partial<ThemeConfig>, fallbackBase = SEED_THEMES[0]): ThemeConfig {
  const scale = raw.typography?.fontSizeScale;
  const validScale = scale === "small" || scale === "large" ? scale : "normal";
  const seedMatch = SEED_THEMES.find((s) => s.id === raw.id);
  const effect = inferDecorationEffect(raw);

  // Enriquecer temas semilla antiguos o que aún apuntaban a los SVG geométricos v1
  const usesLegacySeasonalSvg =
    raw.assets?.backgroundPatternUrl === "/themes/navidad-pattern.svg" ||
    raw.assets?.backgroundPatternUrl === "/themes/halloween-pattern.svg" ||
    raw.assets?.badgeOrDecorationUrl === "/themes/navidad-badge.svg" ||
    raw.assets?.badgeOrDecorationUrl === "/themes/halloween-badge.svg";

  const needsSeasonalAssetUpgrade =
    Boolean(seedMatch) &&
    (raw.id === "navidad-soul" || raw.id === "halloween-soul") &&
    (!raw.decorationEffect || usesLegacySeasonalSvg);

  // Actualizar automáticamente el tema Torneo antiguo (que usaba /bg-soul-official.jpg y /catalogo/spike.jpg sin medallón)
  const needsTournamentUpgrade =
    Boolean(seedMatch) &&
    raw.id === "torneo-2026" &&
    (!raw.assets?.badgeOrDecorationUrl ||
      raw.assets?.backgroundPatternUrl === "/bg-soul-official.jpg" ||
      raw.assets?.heroBannerUrl === "/catalogo/spike.jpg");

  // Migrar automáticamente el antiguo tema base morado/oscuro al nuevo diseño por defecto en Mármol Beige
  const needsBaseBeigeMarbleUpgrade =
    Boolean(seedMatch) &&
    raw.id === "base-club" &&
    (!raw.assets?.backgroundPatternUrl || raw.assets?.backgroundPatternUrl === "") &&
    (String(raw.colors?.background || "").trim().toUpperCase() === "#09060F" ||
      String(raw.colors?.primary || "").trim().toUpperCase() === "#5B1894");

  const shouldUseSeedColorsAndAssets = (needsBaseBeigeMarbleUpgrade || needsTournamentUpgrade) && Boolean(seedMatch);

  return {
    id: String(raw.id || `tema-${Date.now()}`).trim(),
    name:
      shouldUseSeedColorsAndAssets && seedMatch
        ? seedMatch.name
        : String(raw.name || "Diseño sin título").trim(),
    description:
      (needsSeasonalAssetUpgrade || shouldUseSeedColorsAndAssets) && seedMatch
        ? seedMatch.description
        : typeof raw.description === "string" && raw.description.trim()
        ? raw.description
        : seedMatch?.description || "",
    isActive: Boolean(raw.isActive),
    isDefault: Boolean(raw.isDefault),
    decorationEffect: effect,
    schedule: {
      startDate: raw.schedule?.autoScheduleEnabled === true ? raw.schedule?.startDate || "" : "",
      endDate: raw.schedule?.autoScheduleEnabled === true ? raw.schedule?.endDate || "" : "",
      autoScheduleEnabled: raw.schedule?.autoScheduleEnabled === true
    },
    colors:
      shouldUseSeedColorsAndAssets && seedMatch
        ? { ...seedMatch.colors }
        : {
            primary: sanitizeHex(raw.colors?.primary, fallbackBase.colors.primary),
            secondary: sanitizeHex(raw.colors?.secondary, fallbackBase.colors.secondary),
            accent: sanitizeHex(raw.colors?.accent, fallbackBase.colors.accent),
            background: sanitizeHex(raw.colors?.background, fallbackBase.colors.background),
            surface: sanitizeHex(raw.colors?.surface, fallbackBase.colors.surface),
            textPrimary: sanitizeHex(raw.colors?.textPrimary, fallbackBase.colors.textPrimary),
            textSecondary: sanitizeHex(raw.colors?.textSecondary, fallbackBase.colors.textSecondary)
          },
    typography: {
      headingFont: raw.typography?.headingFont || fallbackBase.typography.headingFont,
      bodyFont: raw.typography?.bodyFont || fallbackBase.typography.bodyFont,
      fontSizeScale: validScale
    },
    assets:
      (needsSeasonalAssetUpgrade || shouldUseSeedColorsAndAssets) && seedMatch
        ? { ...seedMatch.assets }
        : {
            logoUrl: typeof raw.assets?.logoUrl === "string" ? raw.assets.logoUrl : DEFAULT_THEME_ASSETS.logoUrl,
            heroBannerUrl: typeof raw.assets?.heroBannerUrl === "string" ? raw.assets.heroBannerUrl : "",
            backgroundPatternUrl:
              typeof raw.assets?.backgroundPatternUrl === "string" ? raw.assets.backgroundPatternUrl : "",
            badgeOrDecorationUrl:
              typeof raw.assets?.badgeOrDecorationUrl === "string" ? raw.assets.badgeOrDecorationUrl : ""
          },
    ...(sanitizePartialSiteContent(raw.content) ? { content: sanitizePartialSiteContent(raw.content) } : {}),
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy
  };
}

/** Garantiza que siempre exista al menos un tema isDefault, exactamente un isActive y las nuevas plantillas semilla */
export function normalizeCatalogList(list: ThemeConfig[]): ThemeConfig[] {
  const cleaned = (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item === "object" && item.id)
    .map((item) => normalizeThemeConfig(item));

  if (cleaned.length === 0) {
    return SEED_THEMES.map((t) => ({ ...t }));
  }

  // Incorporar automáticamente las nuevas temáticas semilla (San Valentín, Madre, Padre, Independencia Colombia)
  // si aún no existen en el catálogo guardado del usuario y no fueron borradas intencionalmente
  const existingIds = new Set(cleaned.map((t) => t.id));
  const deletedSeeds = getDeletedSeedThemeIds();
  SEED_THEMES.forEach((seed) => {
    if (!existingIds.has(seed.id) && !deletedSeeds.has(seed.id)) {
      cleaned.push({ ...seed, isActive: false, isDefault: false });
      existingIds.add(seed.id);
    }
  });

  // Asegurar que exista un tema por defecto
  if (!cleaned.some((t) => t.isDefault)) {
    const baseIdx = cleaned.findIndex((t) => t.id === "base-club");
    cleaned[baseIdx >= 0 ? baseIdx : 0].isDefault = true;
  }

  // Asegurar exactamente un tema activo
  const activeIndex = cleaned.findIndex((t) => t.isActive);
  if (activeIndex === -1) {
    const defIdx = cleaned.findIndex((t) => t.isDefault);
    cleaned[defIdx >= 0 ? defIdx : 0].isActive = true;
  } else {
    cleaned.forEach((t, i) => {
      t.isActive = i === activeIndex;
    });
  }

  return cleaned;
}

export function getLocalThemeCatalog(): ThemeConfig[] {
  if (typeof window === "undefined") return SEED_THEMES;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return SEED_THEMES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return normalizeCatalogList(parsed);
    }
  } catch {
    // Fallback a semilla
  }
  return SEED_THEMES;
}

export function saveLocalThemeCatalog(themes: ThemeConfig[], updatedAtIso?: string): ThemeConfig[] {
  const normalized = normalizeCatalogList(themes);
  const ts = updatedAtIso || new Date().toISOString();
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
      localStorage.setItem(LOCAL_UPDATED_AT_KEY, ts);
      window.dispatchEvent(new Event("soul-theme-catalog-updated"));
    } catch {
      // Ignorar cuota llena
    }
    try {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.postMessage({ type: "themes-updated", themes: normalized, updatedAtIso: ts });
      bc.close();
    } catch {
      // Ignorar si el navegador no soporta BroadcastChannel
    }
  }
  return normalized;
}

/**
 * Guarda el catálogo en almacenamiento local (inmediato, 0 ms) y sincroniza con Firestore
 * (`configuracion/theme_catalog`) con timeout seguro para jamás congelar la galería.
 */
export async function persistThemeCatalog(
  themes: ThemeConfig[],
  updatedBy?: string
): Promise<{ themes: ThemeConfig[]; syncedToCloud: boolean }> {
  const nowIso = new Date().toISOString();
  const stamped = normalizeCatalogList(themes).map((t) => ({
    ...t,
    updatedAt: t.updatedAt || nowIso,
    updatedBy: t.updatedBy || updatedBy || "Marketing SOUL"
  }));

  saveLocalThemeCatalog(stamped, nowIso);

  try {
    await withThemeTimeout(
      setDoc(
        doc(db, THEME_CATALOG_COLLECTION, THEME_CATALOG_DOC_ID),
        {
          themes: stamped,
          updatedAt: serverTimestamp(),
          updatedAtIso: nowIso,
          updatedBy: updatedBy || "Marketing SOUL"
        },
        { merge: true }
      ),
      3000
    );
    return { themes: stamped, syncedToCloud: true };
  } catch (err) {
    console.warn("Catálogo guardado localmente (Firestore sin escritura directa o lento):", err);
    return { themes: stamped, syncedToCloud: false };
  }
}

export function subscribeThemeCatalog(onUpdate: (themes: ThemeConfig[]) => void): () => void {
  // Emitir de inmediato la caché local o semilla
  onUpdate(getLocalThemeCatalog());

  let unsubFs: (() => void) | null = null;
  try {
    unsubFs = onSnapshot(
      doc(db, THEME_CATALOG_COLLECTION, THEME_CATALOG_DOC_ID),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data?.themes) && data.themes.length > 0) {
            const remoteIso = typeof data?.updatedAtIso === "string" ? data.updatedAtIso : "";
            let localIso = "";
            try {
              localIso = localStorage.getItem(LOCAL_UPDATED_AT_KEY) || "";
            } catch {}
            // Nunca permitir que una copia vieja de Firestore sobreescriba un cambio local más reciente
            if (localIso && (!remoteIso || remoteIso < localIso)) {
              return;
            }
            const normalized = normalizeCatalogList(data.themes as ThemeConfig[]);
            try {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
              if (remoteIso) localStorage.setItem(LOCAL_UPDATED_AT_KEY, remoteIso);
            } catch {}
            onUpdate(normalized);
          }
        }
      },
      () => {
        // Silencioso si Firestore no permite lectura todavía
      }
    );
  } catch {}

  const handleLocal = () => onUpdate(getLocalThemeCatalog());
  window.addEventListener("soul-theme-catalog-updated", handleLocal);
  window.addEventListener("storage", handleLocal);

  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bc.onmessage = (evt) => {
      if (evt.data?.type === "themes-updated" && Array.isArray(evt.data.themes)) {
        onUpdate(normalizeCatalogList(evt.data.themes));
      } else {
        handleLocal();
      }
    };
  } catch {}

  return () => {
    if (unsubFs) unsubFs();
    window.removeEventListener("soul-theme-catalog-updated", handleLocal);
    window.removeEventListener("storage", handleLocal);
    if (bc) bc.close();
  };
}

export function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isScheduleCurrentlyActive(schedule?: ThemeSchedule, todayIso = getTodayLocalIso()): boolean {
  if (!schedule || schedule.autoScheduleEnabled !== true) return false;
  const start = (schedule.startDate || "").trim();
  const end = (schedule.endDate || "").trim();
  if (!start && !end) return false;
  if (start && todayIso < start) return false;
  if (end && todayIso > end) return false;
  return true;
}

export interface ResolvedThemeResult {
  theme: ThemeConfig;
  source: "preview" | "scheduled" | "active" | "default";
}

export function resolveEffectiveTheme(
  themes: ThemeConfig[],
  previewThemeId?: string | null
): ResolvedThemeResult {
  const list = normalizeCatalogList(themes);

  if (previewThemeId) {
    const previewMatch = list.find((t) => t.id === previewThemeId);
    if (previewMatch) {
      return { theme: previewMatch, source: "preview" };
    }
  }

  const scheduledMatch = list.find((t) => isScheduleCurrentlyActive(t.schedule));
  if (scheduledMatch) {
    return { theme: scheduledMatch, source: "scheduled" };
  }

  const activeMatch = list.find((t) => t.isActive);
  if (activeMatch) {
    return { theme: activeMatch, source: "active" };
  }

  const defaultMatch = list.find((t) => t.isDefault) || list[0];
  return { theme: defaultMatch, source: "default" };
}

/** Convierte #RRGGBB en "R G B" para poder usar variables CSS con opacidad: rgb(var(--color-primary-rgb) / 0.35) */
export function hexToRgbString(hex: string): string {
  const clean = sanitizeHex(hex, "#5B1894").replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

/** Determina si un color hex es claro (para elegir texto oscuro o blanco con contraste seguro) */
export function isLightHex(hex: string): boolean {
  const clean = sanitizeHex(hex, "#000000").replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.56;
}

/** Construye la URL de Google Fonts para las fuentes seleccionadas del tema */
export function buildGoogleFontsHref(headingFont: string, bodyFont: string): string | null {
  const specs = new Set<string>();
  const hOpt = CURATED_HEADING_FONTS.find((f) => f.id === headingFont);
  const bOpt = CURATED_BODY_FONTS.find((f) => f.id === bodyFont);
  if (hOpt) specs.add(hOpt.googleSpec);
  if (bOpt) specs.add(bOpt.googleSpec);
  if (specs.size === 0) return null;
  const families = Array.from(specs)
    .map((s) => `family=${s}`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

export function getHeadingFontStack(fontId: string): string {
  return (
    CURATED_HEADING_FONTS.find((f) => f.id === fontId)?.cssFamily ||
    "'Barlow Condensed', 'Oswald', sans-serif"
  );
}

export function getBodyFontStack(fontId: string): string {
  return (
    CURATED_BODY_FONTS.find((f) => f.id === fontId)?.cssFamily ||
    "'Plus Jakarta Sans', system-ui, sans-serif"
  );
}

/** Comprime ligeramente una imagen en canvas para carga rápida y respaldo seguro */
function compressImageToDataUrl(file: File, maxDimension = 1400, quality = 0.84): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer el archivo seleccionado."));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || "");
      // Mantener SVG o PNG pequeños sin pérdida de transparencia
      if (file.type === "image/svg+xml" || (file.type === "image/png" && file.size < 350_000)) {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const targetMime = file.type === "image/png" ? "image/png" : "image/jpeg";
        resolve(canvas.toDataURL(targetMime, quality));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Sube una imagen al endpoint local (`/api/themes/upload` -> `public/uploads/themes/...`)
 * y, si no está disponible el servidor local, usa la imagen optimizada en Data URL como respaldo.
 */
export async function uploadThemeAssetFile(file: File): Promise<{ url: string; storedOnServer: boolean }> {
  const dataUrl = await compressImageToDataUrl(file);
  try {
    const res = await fetch("/api/themes/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        dataUrl
      })
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.ok && typeof json.url === "string") {
        return { url: json.url, storedOnServer: true };
      }
    }
  } catch {
    // Fallback a Data URL optimizada
  }
  return { url: dataUrl, storedOnServer: false };
}
