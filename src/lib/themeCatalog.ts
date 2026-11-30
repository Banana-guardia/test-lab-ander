import { db } from "@/lib/firebase";
import { doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import {
  DEFAULT_THEME_ASSETS,
  CURATED_HEADING_FONTS,
  CURATED_BODY_FONTS,
  type SeasonalDecorationEffect,
  type ThemeConfig,
  type ThemeSchedule
} from "@/types/theme";

export const THEME_CATALOG_COLLECTION = "configuracion";
export const THEME_CATALOG_DOC_ID = "theme_catalog";
const LOCAL_STORAGE_KEY = "soul_theme_catalog_v1";
const BROADCAST_CHANNEL_NAME = "soul-theme-catalog";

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
      "Edición navideña de alta gama con fondo editorial de pino y luces, guirnalda realista, gorro de terciopelo 3D sobre el escudo, medallón barroco, nieve cristalina y banner de voleibol.",
    isActive: false,
    isDefault: false,
    decorationEffect: "christmas",
    schedule: { startDate: "2026-12-01", endDate: "2026-12-31" },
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
    name: "Torneo",
    description:
      "Modo competitivo de alto voltaje en rojo carmesí, obsidiana, oro de campeonato y reflectores de estadio.",
    isActive: false,
    isDefault: false,
    decorationEffect: "tournament",
    schedule: { startDate: "", endDate: "" },
    colors: {
      primary: "#8A0F24",
      secondary: "#140B0D",
      accent: "#F5B82E",
      background: "#0E0507",
      surface: "#1E0A0F",
      textPrimary: "#FFFFFF",
      textSecondary: "#E7D5D9"
    },
    typography: {
      headingFont: "Bebas Neue",
      bodyFont: "Plus Jakarta Sans",
      fontSizeScale: "normal"
    },
    assets: {
      logoUrl: "/logo.png",
      heroBannerUrl: "/catalogo/spike.jpg",
      backgroundPatternUrl: "/bg-soul-official.jpg",
      badgeOrDecorationUrl: ""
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
    schedule: { startDate: "2026-10-15", endDate: "2026-11-02" },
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
  const valid: SeasonalDecorationEffect[] = ["none", "christmas", "halloween", "tournament", "newyear"];
  if (raw.decorationEffect && valid.includes(raw.decorationEffect)) {
    return raw.decorationEffect;
  }
  const idAndName = `${raw.id || ""} ${raw.name || ""}`.toLowerCase();
  if (idAndName.includes("navidad") || idAndName.includes("christmas")) return "christmas";
  if (idAndName.includes("halloween") || idAndName.includes("bruj")) return "halloween";
  if (idAndName.includes("torneo") || idAndName.includes("copa")) return "tournament";
  if (idAndName.includes("año nuevo") || idAndName.includes("ano nuevo") || idAndName.includes("newyear")) {
    return "newyear";
  }
  return "none";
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

  // Migrar automáticamente el antiguo tema base morado/oscuro al nuevo diseño por defecto en Mármol Beige
  const needsBaseBeigeMarbleUpgrade =
    Boolean(seedMatch) &&
    raw.id === "base-club" &&
    (!raw.assets?.backgroundPatternUrl || raw.assets?.backgroundPatternUrl === "") &&
    (String(raw.colors?.background || "").trim().toUpperCase() === "#09060F" ||
      String(raw.colors?.primary || "").trim().toUpperCase() === "#5B1894");

  const shouldUseSeedColorsAndAssets = needsBaseBeigeMarbleUpgrade && Boolean(seedMatch);

  return {
    id: String(raw.id || `tema-${Date.now()}`).trim(),
    name:
      shouldUseSeedColorsAndAssets && seedMatch
        ? seedMatch.name
        : String(raw.name || "Diseño sin título").trim(),
    description:
      (needsSeasonalAssetUpgrade || shouldUseSeedColorsAndAssets) && seedMatch
        ? seedMatch.description
        : typeof raw.description === "string"
        ? raw.description
        : "",
    isActive: Boolean(raw.isActive),
    isDefault: Boolean(raw.isDefault),
    decorationEffect: effect,
    schedule: {
      startDate: raw.schedule?.startDate || "",
      endDate: raw.schedule?.endDate || ""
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
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy
  };
}

/** Garantiza que siempre exista al menos un tema isDefault y exactamente un isActive */
export function normalizeCatalogList(list: ThemeConfig[]): ThemeConfig[] {
  const cleaned = (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item === "object" && item.id)
    .map((item) => normalizeThemeConfig(item));

  if (cleaned.length === 0) {
    return SEED_THEMES.map((t) => ({ ...t }));
  }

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

export function saveLocalThemeCatalog(themes: ThemeConfig[]): ThemeConfig[] {
  const normalized = normalizeCatalogList(themes);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new Event("soul-theme-catalog-updated"));
    } catch {
      // Ignorar cuota llena
    }
    try {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.postMessage({ type: "themes-updated", themes: normalized });
      bc.close();
    } catch {
      // Ignorar si el navegador no soporta BroadcastChannel
    }
  }
  return normalized;
}

/**
 * Guarda el catálogo en almacenamiento local (inmediato) y sincroniza con Firestore
 * (`configuracion/theme_catalog`) para persistencia compartida.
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

  saveLocalThemeCatalog(stamped);

  try {
    await setDoc(
      doc(db, THEME_CATALOG_COLLECTION, THEME_CATALOG_DOC_ID),
      {
        themes: stamped,
        updatedAt: serverTimestamp(),
        updatedAtIso: nowIso,
        updatedBy: updatedBy || "Marketing SOUL"
      },
      { merge: true }
    );
    return { themes: stamped, syncedToCloud: true };
  } catch (err) {
    console.warn("Catálogo guardado localmente (Firestore sin escritura directa):", err);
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
            const normalized = normalizeCatalogList(data.themes as ThemeConfig[]);
            try {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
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
  if (!schedule) return false;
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
