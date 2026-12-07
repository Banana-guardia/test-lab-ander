import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  DEFAULT_THEME_ASSETS,
  FONT_SIZE_SCALE_OPTIONS,
  mergeSiteContent,
  type SiteContent,
  type ThemeAssets,
  type ThemeConfig
} from "@/types/theme";
import {
  SEED_THEMES,
  buildGoogleFontsHref,
  getBodyFontStack,
  getHeadingFontStack,
  getLocalThemeCatalog,
  hexToRgbString,
  isLightHex,
  markSeedThemeDeleted,
  normalizeThemeConfig,
  persistThemeCatalog,
  resolveEffectiveTheme,
  subscribeThemeCatalog
} from "@/lib/themeCatalog";
import { useAuthStore } from "@/store/authStore";

interface ThemeContextValue {
  themes: ThemeConfig[];
  activeTheme: ThemeConfig;
  siteContent: SiteContent;
  effectiveSource: "preview" | "scheduled" | "active" | "default";
  isPreviewMode: boolean;
  previewThemeId: string | null;
  clearPreview: () => void;
  activateTheme: (themeId: string) => Promise<{ syncedToCloud: boolean }>;
  saveTheme: (
    theme: ThemeConfig,
    options?: { applyContentToAllThemes?: boolean }
  ) => Promise<{ savedTheme: ThemeConfig; syncedToCloud: boolean }>;
  duplicateTheme: (themeId: string) => Promise<{ duplicated: ThemeConfig; syncedToCloud: boolean } | null>;
  deleteTheme: (themeId: string) => Promise<{ syncedToCloud: boolean }>;
  resetToDefaultTheme: () => Promise<{ syncedToCloud: boolean }>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const DYNAMIC_FONTS_LINK_ID = "soul-dynamic-google-fonts";

function isPublicThemedPath(pathname: string): boolean {
  const clean = pathname.toLowerCase();
  return (
    clean === "/" ||
    clean.startsWith("/estilosoul") ||
    clean.startsWith("/pagos") ||
    clean.startsWith("/inscripcion")
  );
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const [themes, setThemes] = useState<ThemeConfig[]>(() => getLocalThemeCatalog());

  // Suscripción en tiempo real a Firestore + localStorage + BroadcastChannel
  useEffect(() => {
    const unsub = subscribeThemeCatalog((nextThemes) => {
      setThemes(nextThemes);
    });
    return () => unsub();
  }, []);

  // Leer ?previewTheme=ID_DEL_TEMA desde la URL
  const previewThemeId = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const raw = params.get("previewTheme");
    return raw ? raw.trim() : null;
  }, [location.search]);

  const resolved = useMemo(
    () => resolveEffectiveTheme(themes, previewThemeId),
    [themes, previewThemeId]
  );

  const activeTheme = resolved.theme;
  const siteContent = useMemo(() => mergeSiteContent(activeTheme.content), [activeTheme.content]);
  const effectiveSource = resolved.source;
  const isPreviewMode = effectiveSource === "preview";

  // 1. Inyectar variables CSS en :root cada vez que cambie el tema activo o en vista previa
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const { colors, typography } = activeTheme;

    const scaleMultiplier =
      FONT_SIZE_SCALE_OPTIONS.find((opt) => opt.value === typography.fontSizeScale)?.multiplier ?? 1;

    root.style.setProperty("--color-primary", colors.primary);
    root.style.setProperty("--color-primary-rgb", hexToRgbString(colors.primary));
    root.style.setProperty("--color-secondary", colors.secondary);
    root.style.setProperty("--color-secondary-rgb", hexToRgbString(colors.secondary));
    root.style.setProperty("--color-accent", colors.accent);
    root.style.setProperty("--color-accent-rgb", hexToRgbString(colors.accent));
    root.style.setProperty("--color-background", colors.background);
    root.style.setProperty("--color-background-rgb", hexToRgbString(colors.background));
    root.style.setProperty("--color-surface", colors.surface);
    root.style.setProperty("--color-surface-rgb", hexToRgbString(colors.surface));
    root.style.setProperty("--color-text-primary", colors.textPrimary);
    root.style.setProperty("--color-text-primary-rgb", hexToRgbString(colors.textPrimary));
    root.style.setProperty("--color-text-secondary", colors.textSecondary);
    root.style.setProperty("--color-text-secondary-rgb", hexToRgbString(colors.textSecondary));

    root.style.setProperty("--color-on-accent", isLightHex(colors.accent) ? "#140C02" : "#FFFFFF");
    root.style.setProperty("--color-on-primary", isLightHex(colors.primary) ? "#140C02" : "#FFFFFF");

    root.style.setProperty("--font-heading", getHeadingFontStack(typography.headingFont));
    root.style.setProperty("--font-body", getBodyFontStack(typography.bodyFont));
    root.style.setProperty("--font-size-scale", String(scaleMultiplier));

    if (isPublicThemedPath(location.pathname)) {
      root.setAttribute("data-site-themed", "true");
    } else {
      root.removeAttribute("data-site-themed");
    }

    return () => {
      if (!isPublicThemedPath(window.location.pathname)) {
        root.removeAttribute("data-site-themed");
      }
    };
  }, [activeTheme, location.pathname]);

  // 2. Cargar dinámicamente Google Fonts para las tipografías del tema vigente
  useEffect(() => {
    if (typeof document === "undefined") return;
    const href = buildGoogleFontsHref(
      activeTheme.typography.headingFont,
      activeTheme.typography.bodyFont
    );
    if (!href) return;

    let linkEl = document.getElementById(DYNAMIC_FONTS_LINK_ID) as HTMLLinkElement | null;
    if (!linkEl) {
      linkEl = document.createElement("link");
      linkEl.id = DYNAMIC_FONTS_LINK_ID;
      linkEl.rel = "stylesheet";
      document.head.appendChild(linkEl);
    }
    if (linkEl.href !== href) {
      linkEl.href = href;
    }
  }, [activeTheme.typography.headingFont, activeTheme.typography.bodyFont]);

  const actorName = user?.displayName || user?.email || "Marketing SOUL";

  const clearPreview = useCallback(() => {
    const params = new URLSearchParams(location.search);
    params.delete("previewTheme");
    const nextSearch = params.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : "",
        hash: location.hash
      },
      { replace: true }
    );
  }, [location.hash, location.pathname, location.search, navigate]);

  const activateTheme = useCallback(
    async (themeId: string) => {
      const next = themes.map((t) => {
        const isTarget = t.id === themeId;
        // Pausar cualquier programación automática en otros temas para que la activación manual SIEMPRE gane inmediatamente
        const nextSchedule =
          !isTarget && t.schedule?.autoScheduleEnabled
            ? { ...t.schedule, autoScheduleEnabled: false }
            : t.schedule;
        return {
          ...t,
          isActive: isTarget,
          schedule: nextSchedule,
          updatedAt: isTarget ? new Date().toISOString() : t.updatedAt,
          updatedBy: isTarget ? actorName : t.updatedBy
        };
      });
      setThemes(next);
      const { syncedToCloud } = await persistThemeCatalog(next, actorName);
      return { syncedToCloud };
    },
    [actorName, themes]
  );

  const saveTheme = useCallback(
    async (incoming: ThemeConfig, options?: { applyContentToAllThemes?: boolean }) => {
      const clean = normalizeThemeConfig({
        ...incoming,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName
      });
      const exists = themes.some((t) => t.id === clean.id);
      let next = exists
        ? themes.map((t) => (t.id === clean.id ? clean : t))
        : [...themes, clean];

      if (options?.applyContentToAllThemes) {
        next = next.map((t) =>
          t.id === clean.id
            ? t
            : normalizeThemeConfig({
                ...t,
                content: clean.content,
                updatedAt: new Date().toISOString(),
                updatedBy: actorName
              })
        );
      }

      if (clean.isActive) {
        next = next.map((t) => ({
          ...t,
          isActive: t.id === clean.id,
          schedule:
            t.id !== clean.id && t.schedule?.autoScheduleEnabled
              ? { ...t.schedule, autoScheduleEnabled: false }
              : t.schedule
        }));
      }
      setThemes(next);
      const { syncedToCloud } = await persistThemeCatalog(next, actorName);
      return { savedTheme: clean, syncedToCloud };
    },
    [actorName, themes]
  );

  const duplicateTheme = useCallback(
    async (themeId: string) => {
      const source = themes.find((t) => t.id === themeId);
      if (!source) return null;
      const slug = source.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 24);
      const duplicated: ThemeConfig = normalizeThemeConfig({
        ...source,
        id: `${slug || "tema"}-${Date.now().toString().slice(-5)}`,
        name: `${source.name} (Copia)`,
        isActive: false,
        isDefault: false,
        schedule: { startDate: "", endDate: "" },
        updatedAt: new Date().toISOString(),
        updatedBy: actorName
      });
      const next = [...themes, duplicated];
      setThemes(next);
      const { syncedToCloud } = await persistThemeCatalog(next, actorName);
      return { duplicated, syncedToCloud };
    },
    [actorName, themes]
  );

  const deleteTheme = useCallback(
    async (themeId: string) => {
      const target = themes.find((t) => t.id === themeId);
      if (!target || target.isDefault) {
        return { syncedToCloud: false };
      }
      markSeedThemeDeleted(themeId);
      const next = themes.filter((t) => t.id !== themeId);
      setThemes(next);
      const { syncedToCloud } = await persistThemeCatalog(next, actorName);
      return { syncedToCloud };
    },
    [actorName, themes]
  );

  const resetToDefaultTheme = useCallback(async () => {
    const baseSeed = SEED_THEMES[0];
    const hasBase = themes.some((t) => t.isDefault || t.id === baseSeed.id);
    const next = hasBase
      ? themes.map((t) => {
          const isBase = Boolean(t.isDefault || t.id === baseSeed.id);
          return isBase
            ? {
                ...baseSeed,
                id: t.id,
                isDefault: true,
                isActive: true,
                schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
                updatedAt: new Date().toISOString(),
                updatedBy: actorName
              }
            : {
                ...t,
                isActive: false,
                schedule: t.schedule
                  ? { ...t.schedule, autoScheduleEnabled: false }
                  : { startDate: "", endDate: "", autoScheduleEnabled: false }
              };
        })
      : [
          { ...baseSeed, isActive: true, isDefault: true },
          ...themes.map((t) => ({
            ...t,
            isActive: false,
            schedule: t.schedule
              ? { ...t.schedule, autoScheduleEnabled: false }
              : { startDate: "", endDate: "", autoScheduleEnabled: false }
          }))
        ];

    setThemes(next);
    const { syncedToCloud } = await persistThemeCatalog(next, actorName);
    return { syncedToCloud };
  }, [actorName, themes]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themes,
      activeTheme,
      siteContent,
      effectiveSource,
      isPreviewMode,
      previewThemeId,
      clearPreview,
      activateTheme,
      saveTheme,
      duplicateTheme,
      deleteTheme,
      resetToDefaultTheme
    }),
    [
      themes,
      activeTheme,
      siteContent,
      effectiveSource,
      isPreviewMode,
      previewThemeId,
      clearPreview,
      activateTheme,
      saveTheme,
      duplicateTheme,
      deleteTheme,
      resetToDefaultTheme
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useSiteTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useSiteTheme debe utilizarse dentro de un <ThemeProvider>");
  }
  return ctx;
}

/**
 * Hook utilitario que devuelve los textos editables completos del tema activo
 * con respaldo automático a los textos oficiales del club.
 */
export function useSiteContent(): SiteContent {
  const { siteContent } = useSiteTheme();
  return siteContent;
}

/**
 * Hook utilitario que devuelve los assets (imágenes) del tema activo
 * garantizando siempre fallbacks seguros a las imágenes por defecto del club.
 */
export function useThemeAssets(): ThemeAssets {
  const { activeTheme } = useSiteTheme();
  return useMemo(
    () => ({
      logoUrl: activeTheme.assets.logoUrl?.trim() || DEFAULT_THEME_ASSETS.logoUrl,
      heroBannerUrl: activeTheme.assets.heroBannerUrl?.trim() || DEFAULT_THEME_ASSETS.heroBannerUrl,
      backgroundPatternUrl:
        activeTheme.assets.backgroundPatternUrl?.trim() || DEFAULT_THEME_ASSETS.backgroundPatternUrl,
      badgeOrDecorationUrl:
        activeTheme.assets.badgeOrDecorationUrl?.trim() || DEFAULT_THEME_ASSETS.badgeOrDecorationUrl
    }),
    [activeTheme.assets]
  );
}
