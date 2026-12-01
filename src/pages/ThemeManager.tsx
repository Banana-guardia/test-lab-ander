import { useEffect, useMemo, useRef, useState } from "react";
import { useSiteTheme } from "@/context/ThemeContext";
import {
  CLUB_ASSET_PRESETS,
  CURATED_BODY_FONTS,
  CURATED_HEADING_FONTS,
  FONT_SIZE_SCALE_OPTIONS,
  SEASONAL_DECORATION_OPTIONS,
  type FontSizeScale,
  type SeasonalDecorationEffect,
  type ThemeAssets,
  type ThemeColors,
  type ThemeConfig
} from "@/types/theme";
import { SeasonalLogoCrown } from "@/components/SeasonalDecorations";
import {
  SEED_THEMES,
  buildGoogleFontsHref,
  getBodyFontStack,
  getHeadingFontStack,
  isLightHex,
  isScheduleCurrentlyActive,
  uploadThemeAssetFile
} from "@/lib/themeCatalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Palette,
  Plus,
  CheckCircle2,
  Eye,
  Pencil,
  Copy,
  Trash2,
  RotateCcw,
  Sparkles,
  Calendar,
  Type,
  Image as ImageIcon,
  Upload,
  ExternalLink,
  X,
  Save,
  ShieldCheck,
  AlertTriangle,
  Ticket
} from "lucide-react";

interface ToastState {
  id: number;
  type: "success" | "info" | "error";
  title: string;
  description?: string;
}

const COLOR_FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
  { key: "primary", label: "Color Principal", hint: "Tarjetas destacadas, botones y luces ambientales" },
  { key: "secondary", label: "Color Secundario", hint: "Tarjetas oscuras y degradados de contraste" },
  { key: "accent", label: "Color de Acento", hint: "Botones superiores, badges de precio y detalles clave" },
  { key: "background", label: "Fondo General", hint: "Lienzo principal detrás de todo el sitio" },
  { key: "surface", label: "Superficies / Tarjetas", hint: "Paneles, inputs y contenedores internos" },
  { key: "textPrimary", label: "Texto Principal", hint: "Títulos grandes y lectura principal" },
  { key: "textSecondary", label: "Texto Secundario", hint: "Subtítulos, descripciones y etiquetas de apoyo" }
];

const ASSET_SLOTS: {
  key: keyof ThemeAssets;
  label: string;
  description: string;
  placeholder: string;
}[] = [
  {
    key: "logoUrl",
    label: "Logo del Club",
    description: "Se muestra en la barra superior, Hero y secciones (fallback automático: /logo.png).",
    placeholder: "/logo.png o https://..."
  },
  {
    key: "heroBannerUrl",
    label: "Banner de Campaña (Hero)",
    description: "Imagen panorámica destacada en el inicio para campañas como Navidad o Torneo.",
    placeholder: "/catalogo/spike.jpg o https://..."
  },
  {
    key: "backgroundPatternUrl",
    label: "Patrón o Textura de Fondo",
    description: "Textura sutil detrás de la atmósfera del sitio (ej. mármol beige, mármol vino, copos, arena).",
    placeholder: "/bg-soul-marble-beige.jpg o https://..."
  },
  {
    key: "badgeOrDecorationUrl",
    label: "Insignia o Decoración",
    description: "Sello decorativo opcional junto al escudo principal (ej. gorro navideño, trofeo, medalla).",
    placeholder: "https://... o sube un PNG/SVG"
  }
];

function createBlankDraft(baseTheme: ThemeConfig): ThemeConfig {
  return {
    ...baseTheme,
    id: `diseno-${Date.now().toString().slice(-6)}`,
    name: "Nuevo Diseño de Campaña",
    description: "Personaliza colores, tipografía e imágenes para una fecha o campaña especial.",
    isActive: false,
    isDefault: false,
    decorationEffect: "none",
    schedule: { startDate: "", endDate: "", autoScheduleEnabled: false },
    colors: { ...baseTheme.colors },
    typography: { ...baseTheme.typography },
    assets: { ...baseTheme.assets }
  };
}

export default function ThemeManager() {
  const {
    themes,
    activeTheme,
    effectiveSource,
    activateTheme,
    saveTheme,
    duplicateTheme,
    deleteTheme,
    resetToDefaultTheme
  } = useSiteTheme();

  const [editingDraft, setEditingDraft] = useState<ThemeConfig | null>(null);
  const [isNewDraft, setIsNewDraft] = useState(false);
  const [activateOnSave, setActivateOnSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<keyof ThemeAssets | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const scrollToEditor = () => {
    setTimeout(() => {
      editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const showToast = (type: ToastState["type"], title: string, description?: string) => {
    const id = Date.now();
    setToast({ id, type, title, description });
    setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 4500);
  };

  // Cargar las fuentes curadas para que el desplegable y la vista previa del editor muestren cada tipografía real
  useEffect(() => {
    const linkId = "soul-theme-manager-preview-fonts";
    if (document.getElementById(linkId)) return;
    const allSpecs = new Set<string>();
    CURATED_HEADING_FONTS.forEach((f) => allSpecs.add(f.googleSpec));
    CURATED_BODY_FONTS.forEach((f) => allSpecs.add(f.googleSpec));
    const href = `https://fonts.googleapis.com/css2?${Array.from(allSpecs)
      .map((s) => `family=${s}`)
      .join("&")}&display=swap`;
    const link = document.createElement("link");
    link.id = linkId;
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }, []);

  // También asegurar la fuente seleccionada en el borrador actual
  useEffect(() => {
    if (!editingDraft) return;
    const href = buildGoogleFontsHref(
      editingDraft.typography.headingFont,
      editingDraft.typography.bodyFont
    );
    if (!href) return;
    const id = "soul-theme-editor-active-font";
    let el = document.getElementById(id) as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement("link");
      el.id = id;
      el.rel = "stylesheet";
      document.head.appendChild(el);
    }
    if (el.href !== href) el.href = href;
  }, [editingDraft?.typography.headingFont, editingDraft?.typography.bodyFont]);

  const baseTheme = useMemo(
    () => themes.find((t) => t.isDefault) || SEED_THEMES[0],
    [themes]
  );

  const handleActivate = async (theme: ThemeConfig) => {
    setActivatingId(theme.id);
    try {
      const { syncedToCloud } = await activateTheme(theme.id);
      showToast(
        "success",
        `Diseño "${theme.name}" activado`,
        syncedToCloud
          ? "Los cambios ya están publicados en el sitio web y sincronizados en la nube."
          : "Publicado en vivo localmente. Al iniciar sesión con permisos en Firestore se sincronizará a la nube."
      );
    } finally {
      setActivatingId(null);
    }
  };

  const handleOpenCreate = () => {
    setIsNewDraft(true);
    setActivateOnSave(false);
    setEditingDraft(createBlankDraft(baseTheme));
    scrollToEditor();
  };

  const handleOpenEdit = (theme: ThemeConfig) => {
    setIsNewDraft(false);
    setActivateOnSave(theme.isActive);
    setEditingDraft({
      ...theme,
      schedule: { ...(theme.schedule || {}) },
      colors: { ...theme.colors },
      typography: { ...theme.typography },
      assets: { ...theme.assets }
    });
    scrollToEditor();
  };

  const handleDuplicate = async (theme: ThemeConfig) => {
    const res = await duplicateTheme(theme.id);
    if (res) {
      showToast(
        "success",
        `Diseño duplicado: "${res.duplicated.name}"`,
        "Ahora puedes editar la copia sin afectar el diseño original."
      );
    }
  };

  const handleDelete = async (theme: ThemeConfig) => {
    setConfirmDeleteId(null);
    await deleteTheme(theme.id);
    showToast("info", `Diseño "${theme.name}" eliminado`, "El catálogo fue actualizado.");
  };

  const handleResetToBase = async () => {
    setConfirmReset(false);
    setEditingDraft(null);
    const { syncedToCloud } = await resetToDefaultTheme();
    showToast(
      "success",
      "Sitio restablecido al Diseño Base",
      syncedToCloud
        ? "Se restauró la paleta, tipografía y assets oficiales del club."
        : "Se restauró localmente el diseño base oficial del club."
    );
  };

  const handleSaveDraft = async (openPreviewAfter = false) => {
    if (!editingDraft) return;
    if (!editingDraft.name.trim()) {
      showToast("error", "Falta el nombre del diseño", "Escribe un nombre claro (ej. Navidad 2026).");
      return;
    }
    if (
      editingDraft.schedule?.startDate &&
      editingDraft.schedule?.endDate &&
      editingDraft.schedule.startDate > editingDraft.schedule.endDate
    ) {
      showToast(
        "error",
        "Rango de fechas inválido",
        "La fecha de inicio no puede ser posterior a la fecha de fin."
      );
      return;
    }

    // Abrir la pestaña de vista previa de forma síncrona dentro del clic para evitar bloqueadores de popups
    const previewWin = openPreviewAfter ? window.open("about:blank", "_blank") : null;

    setSaving(true);
    try {
      const toSave: ThemeConfig = {
        ...editingDraft,
        name: editingDraft.name.trim(),
        isActive: activateOnSave ? true : editingDraft.isActive
      };
      const { savedTheme, syncedToCloud } = await saveTheme(toSave);
      showToast(
        "success",
        isNewDraft ? `Diseño "${savedTheme.name}" creado` : `Diseño "${savedTheme.name}" guardado`,
        activateOnSave
          ? syncedToCloud
            ? "Guardado y activado en vivo para todos los visitantes."
            : "Guardado y activado en vivo localmente."
          : "Cambios guardados en el catálogo. Puedes previsualizarlo antes de activarlo."
      );
      setEditingDraft(null);
      setIsNewDraft(false);
      if (openPreviewAfter) {
        const previewUrl = `/?previewTheme=${encodeURIComponent(savedTheme.id)}`;
        if (previewWin && !previewWin.closed) {
          previewWin.opener = null;
          previewWin.location.href = previewUrl;
        } else {
          window.open(previewUrl, "_blank", "noopener,noreferrer");
        }
      }
    } catch (err) {
      if (previewWin && !previewWin.closed) {
        previewWin.close();
      }
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleAssetUpload = async (slot: keyof ThemeAssets, file: File | null) => {
    if (!file || !editingDraft) return;
    if (!file.type.startsWith("image/")) {
      showToast("error", "Archivo no válido", "Selecciona una imagen PNG, JPG, WebP o SVG.");
      return;
    }
    setUploadingSlot(slot);
    try {
      const { url, storedOnServer } = await uploadThemeAssetFile(file);
      setEditingDraft((prev) =>
        prev ? { ...prev, assets: { ...prev.assets, [slot]: url } } : prev
      );
      showToast(
        "success",
        "Imagen cargada correctamente",
        storedOnServer
          ? `Guardada en el servidor como ${url}`
          : "Imagen optimizada lista para guardar en este diseño."
      );
    } catch (err: any) {
      showToast("error", "No se pudo subir la imagen", err?.message || "Intenta con otra imagen o pega una URL.");
    } finally {
      setUploadingSlot(null);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Notificación Toast flotante */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[100] max-w-md rounded-2xl border px-4 py-3.5 shadow-2xl flex items-start gap-3 animate-in fade-in slide-in-from-bottom-3 ${
            toast.type === "success"
              ? "bg-emerald-950 text-emerald-50 border-emerald-500/50"
              : toast.type === "error"
              ? "bg-rose-950 text-rose-50 border-rose-500/50"
              : "bg-slate-900 text-slate-50 border-indigo-400/50"
          }`}
        >
          {toast.type === "error" ? (
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold leading-snug">{toast.title}</p>
            {toast.description && (
              <p className="text-xs opacity-85 mt-0.5 leading-relaxed">{toast.description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-70 hover:opacity-100 p-0.5"
            aria-label="Cerrar notificación"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cabecera principal */}
      <div className="agy-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/20 text-xs font-semibold">
              <Palette className="w-3.5 h-3.5" />
              <span>Theme Manager • Sin Código</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/20 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>
                En vivo: <strong>{activeTheme.name}</strong>
                {effectiveSource === "scheduled" ? " (programado por fecha)" : ""}
              </span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-zinc-100">
            Catálogo de Diseños y Temas
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-2xl">
            Cambia colores, tipografías, escala de texto e imágenes de campaña (Temporada de Torneo, San Valentín, Día de la Madre, Día del Padre, Independencia de Colombia, Navidad y Halloween) en un clic y pruébalos en vivo antes de publicarlos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs sm:text-sm font-semibold transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Ver sitio en vivo</span>
          </a>

          {confirmReset ? (
            <div className="inline-flex items-center gap-1.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 px-2.5 py-1.5 rounded-lg">
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                ¿Restaurar base?
              </span>
              <Button
                type="button"
                size="sm"
                onClick={handleResetToBase}
                className="h-7 px-2.5 text-xs bg-amber-600 hover:bg-amber-700 text-white"
              >
                Sí, restablecer
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setConfirmReset(false)}
                className="h-7 px-2 text-xs"
              >
                No
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmReset(true)}
              className="gap-1.5 text-xs sm:text-sm"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restablecer al diseño base</span>
            </Button>
          )}

          <Button
            type="button"
            onClick={handleOpenCreate}
            className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 text-xs sm:text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Crear nuevo diseño</span>
          </Button>
        </div>
      </div>

      {/* =====================================================================
          EDITOR VISUAL SIN CÓDIGO (cuando se está editando o creando un tema)
          ===================================================================== */}
      {editingDraft && (
        <div ref={editorRef} className="agy-card border-2 border-indigo-500/40 overflow-hidden scroll-mt-4">
          <div className="px-5 sm:px-6 py-4 bg-slate-50 dark:bg-zinc-800/70 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                <Pencil className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-zinc-100">
                  {isNewDraft ? "Crear nuevo diseño" : `Editando: ${editingDraft.name}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Personaliza cada ajuste y observa el resultado en tiempo real antes de guardar.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingDraft(null);
                setIsNewDraft(false);
              }}
              className="gap-1"
            >
              <X className="w-4 h-4" />
              <span>Cerrar editor</span>
            </Button>
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Columna Izquierda: Controles sin código */}
            <div className="xl:col-span-7 space-y-6">
              {/* 1. Identidad y Programación por Fechas */}
              <div className="p-4 sm:p-5 rounded-xl bg-slate-50/80 dark:bg-zinc-900/60 border border-slate-200/80 dark:border-zinc-800 space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  <Calendar className="w-4 h-4 text-indigo-500" />
                  <span>1. Nombre, decoración de temporada y fechas</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      Nombre del diseño *
                    </label>
                    <Input
                      value={editingDraft.name}
                      onChange={(e) => setEditingDraft({ ...editingDraft, name: e.target.value })}
                      placeholder="Ej. Navidad 2026, Torneo Copa Élite..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      Descripción breve
                    </label>
                    <Input
                      value={editingDraft.description || ""}
                      onChange={(e) => setEditingDraft({ ...editingDraft, description: e.target.value })}
                      placeholder="Ej. Campaña especial de diciembre"
                    />
                  </div>
                </div>

                {/* Decoración especial animada de temporada */}
                <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-2">
                  <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <span>Decoración especial de temporada (animaciones y adornos)</span>
                    </span>
                  </label>
                  <select
                    value={editingDraft.decorationEffect || "none"}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        decorationEffect: e.target.value as SeasonalDecorationEffect
                      })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm font-medium text-slate-900 dark:text-zinc-100"
                  >
                    {SEASONAL_DECORATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {SEASONAL_DECORATION_OPTIONS.find(
                      (o) => o.value === (editingDraft.decorationEffect || "none")
                    )?.description}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      Fecha de inicio automática (opcional)
                    </label>
                    <Input
                      type="date"
                      value={editingDraft.schedule?.startDate || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditingDraft({
                          ...editingDraft,
                          schedule: {
                            ...editingDraft.schedule,
                            startDate: val,
                            autoScheduleEnabled: Boolean(val || editingDraft.schedule?.endDate)
                          }
                        });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      Fecha de fin automática (opcional)
                    </label>
                    <div className="flex gap-2">
                      <Input
                        type="date"
                        value={editingDraft.schedule?.endDate || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingDraft({
                            ...editingDraft,
                            schedule: {
                              ...editingDraft.schedule,
                              endDate: val,
                              autoScheduleEnabled: Boolean(editingDraft.schedule?.startDate || val)
                            }
                          });
                        }}
                      />
                      {(editingDraft.schedule?.startDate || editingDraft.schedule?.endDate) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setEditingDraft({
                              ...editingDraft,
                              schedule: { startDate: "", endDate: "", autoScheduleEnabled: false }
                            })
                          }
                          title="Quitar programación"
                        >
                          Limpiar
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
                {(editingDraft.schedule?.startDate || editingDraft.schedule?.endDate) && (
                  <label className="flex items-center gap-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(editingDraft.schedule?.autoScheduleEnabled)}
                      onChange={(e) =>
                        setEditingDraft({
                          ...editingDraft,
                          schedule: {
                            ...editingDraft.schedule,
                            autoScheduleEnabled: e.target.checked
                          }
                        })
                      }
                      className="w-4 h-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Activar automáticamente este diseño dentro del rango de fechas</span>
                  </label>
                )}
              </div>

              {/* 2. Paleta de Colores */}
              <div className="p-4 sm:p-5 rounded-xl bg-slate-50/80 dark:bg-zinc-900/60 border border-slate-200/80 dark:border-zinc-800 space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  <Palette className="w-4 h-4 text-indigo-500" />
                  <span>2. Paleta de colores</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {COLOR_FIELDS.map((field) => {
                    const value = editingDraft.colors[field.key];
                    return (
                      <div
                        key={field.key}
                        className="flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800"
                      >
                        <input
                          type="color"
                          value={value}
                          onChange={(e) =>
                            setEditingDraft({
                              ...editingDraft,
                              colors: { ...editingDraft.colors, [field.key]: e.target.value.toUpperCase() }
                            })
                          }
                          aria-label={field.label}
                          className="w-11 h-11 rounded-lg border border-slate-300 dark:border-zinc-700 cursor-pointer bg-transparent shrink-0 p-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate">
                              {field.label}
                            </span>
                            <input
                              type="text"
                              value={value}
                              onChange={(e) =>
                                setEditingDraft({
                                  ...editingDraft,
                                  colors: { ...editingDraft.colors, [field.key]: e.target.value }
                                })
                              }
                              className="w-20 text-[11px] font-mono font-semibold text-right bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200"
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                            {field.hint}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Tipografía y Escala de Tamaño */}
              <div className="p-4 sm:p-5 rounded-xl bg-slate-50/80 dark:bg-zinc-900/60 border border-slate-200/80 dark:border-zinc-800 space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  <Type className="w-4 h-4 text-indigo-500" />
                  <span>3. Tipografía y escala de tamaño segura</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      Fuente de Títulos
                    </label>
                    <select
                      value={editingDraft.typography.headingFont}
                      onChange={(e) =>
                        setEditingDraft({
                          ...editingDraft,
                          typography: { ...editingDraft.typography, headingFont: e.target.value }
                        })
                      }
                      className="w-full h-10 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm text-slate-900 dark:text-zinc-100"
                    >
                      {CURATED_HEADING_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block mb-1">
                        Vista previa de títulos
                      </span>
                      <p
                        className="text-2xl font-extrabold uppercase tracking-wide text-slate-900 dark:text-zinc-100 leading-tight"
                        style={{ fontFamily: getHeadingFontStack(editingDraft.typography.headingFont) }}
                      >
                        CLUB DE VOLEIBOL SOUL
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      Fuente de Textos y Párrafos
                    </label>
                    <select
                      value={editingDraft.typography.bodyFont}
                      onChange={(e) =>
                        setEditingDraft({
                          ...editingDraft,
                          typography: { ...editingDraft.typography, bodyFont: e.target.value }
                        })
                      }
                      className="w-full h-10 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm text-slate-900 dark:text-zinc-100"
                    >
                      {CURATED_BODY_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block mb-1">
                        Vista previa de párrafos
                      </span>
                      <p
                        className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed"
                        style={{ fontFamily: getBodyFontStack(editingDraft.typography.bodyFont) }}
                      >
                        Entrenamientos en Parque del Country Sur con primera clase de cortesía gratuita.
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-2">
                    Tamaño general de letra (escala controlada para proteger el diseño)
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {FONT_SIZE_SCALE_OPTIONS.map((opt) => {
                      const selected = editingDraft.typography.fontSizeScale === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            setEditingDraft({
                              ...editingDraft,
                              typography: {
                                ...editingDraft.typography,
                                fontSizeScale: opt.value as FontSizeScale
                              }
                            })
                          }
                          className={`p-3 rounded-xl border text-left transition-all ${
                            selected
                              ? "bg-indigo-50 dark:bg-indigo-500/15 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500"
                              : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-300"
                          }`}
                        >
                          <p className="text-sm font-bold">{opt.label}</p>
                          <p className="text-[11px] opacity-75 mt-0.5">{opt.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 4. Imágenes y Assets Intercambiables */}
              <div className="p-4 sm:p-5 rounded-xl bg-slate-50/80 dark:bg-zinc-900/60 border border-slate-200/80 dark:border-zinc-800 space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  <ImageIcon className="w-4 h-4 text-indigo-500" />
                  <span>4. Imágenes intercambiables del tema</span>
                </div>

                <div className="space-y-4">
                  {ASSET_SLOTS.map((slot) => {
                    const currentUrl = editingDraft.assets[slot.key] || "";
                    const presets = CLUB_ASSET_PRESETS.filter((p) => p.slotHint === slot.key);
                    return (
                      <div
                        key={slot.key}
                        className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                              {slot.label}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-zinc-400">
                              {slot.description}
                            </p>
                          </div>
                          {currentUrl && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setEditingDraft({
                                  ...editingDraft,
                                  assets: {
                                    ...editingDraft.assets,
                                    [slot.key]: slot.key === "logoUrl" ? "/logo.png" : ""
                                  }
                                })
                              }
                              className="text-xs text-rose-600 hover:text-rose-700 h-7 px-2"
                            >
                              Quitar
                            </Button>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                          <div className="w-20 h-16 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-950 overflow-hidden flex items-center justify-center shrink-0">
                            {currentUrl ? (
                              <img
                                src={currentUrl}
                                alt={slot.label}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="w-5 h-5 text-slate-400" />
                            )}
                          </div>

                          <div className="flex-1 flex flex-col sm:flex-row gap-2">
                            <Input
                              value={currentUrl}
                              onChange={(e) =>
                                setEditingDraft({
                                  ...editingDraft,
                                  assets: { ...editingDraft.assets, [slot.key]: e.target.value }
                                })
                              }
                              placeholder={slot.placeholder}
                              className="text-xs"
                            />
                            <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 text-xs font-semibold cursor-pointer shrink-0">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{uploadingSlot === slot.key ? "Subiendo..." : "Subir archivo"}</span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={uploadingSlot === slot.key}
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0] || null;
                                  handleAssetUpload(slot.key, f);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </div>
                        </div>

                        {presets.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mr-1">
                              Banco del club:
                            </span>
                            {presets.map((preset) => (
                              <button
                                key={preset.url}
                                type="button"
                                onClick={() =>
                                  setEditingDraft({
                                    ...editingDraft,
                                    assets: { ...editingDraft.assets, [slot.key]: preset.url }
                                  })
                                }
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                  currentUrl === preset.url
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:border-indigo-400"
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Columna Derecha: Vista Previa en Vivo Interactiva del Borrador */}
            <div className="xl:col-span-5">
              <div className="sticky top-6 space-y-4">
                <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden shadow-xl">
                  <div className="px-4 py-2.5 bg-slate-900 text-zinc-200 text-xs font-semibold flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>Vista previa instantánea</span>
                    </span>
                    <span className="text-[11px] opacity-75">
                      Escala:{" "}
                      {FONT_SIZE_SCALE_OPTIONS.find((o) => o.value === editingDraft.typography.fontSizeScale)?.label}
                    </span>
                  </div>

                  {/* Simulador fiel del sitio público */}
                  <div
                    className="p-5 relative overflow-hidden space-y-5"
                    style={{
                      backgroundColor: editingDraft.colors.background,
                      color: editingDraft.colors.textPrimary,
                      fontFamily: getBodyFontStack(editingDraft.typography.bodyFont)
                    }}
                  >
                    {editingDraft.assets.backgroundPatternUrl && (
                      <div
                        className={`absolute inset-0 pointer-events-none ${
                          editingDraft.assets.backgroundPatternUrl.toLowerCase().includes("backdrop")
                            ? "opacity-75"
                            : editingDraft.assets.backgroundPatternUrl.toLowerCase().includes(".svg")
                            ? "opacity-45"
                            : "opacity-25"
                        }`}
                        style={{
                          backgroundImage: `url('${editingDraft.assets.backgroundPatternUrl}')`,
                          backgroundSize: editingDraft.assets.backgroundPatternUrl
                            .toLowerCase()
                            .includes(".svg")
                            ? "115px 115px"
                            : "cover",
                          backgroundPosition: "center top",
                          backgroundRepeat: editingDraft.assets.backgroundPatternUrl
                            .toLowerCase()
                            .includes(".svg")
                            ? "repeat"
                            : "no-repeat"
                        }}
                      />
                    )}

                    {/* Adorno superior en simulador según efecto de temporada */}
                    {editingDraft.decorationEffect === "christmas" && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 inset-x-0 h-1.5 z-20 shadow-[0_3px_14px_rgba(244,208,111,0.4)]"
                        style={{
                          background:
                            "linear-gradient(90deg, #14532D 0%, #8F1426 28%, #F4D06F 50%, #8F1426 72%, #14532D 100%)"
                        }}
                      />
                    )}
                    {editingDraft.decorationEffect === "halloween" && (
                      <>
                        <img
                          src="/themes/halloween-web-corner.png"
                          alt=""
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 left-0 w-24 h-24 object-contain opacity-90 z-20"
                        />
                        <img
                          src="/themes/halloween-web-corner.png"
                          alt=""
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 right-0 w-24 h-24 object-contain opacity-90 -scale-x-100 z-20"
                        />
                      </>
                    )}

                    {/* Mini Barra Superior Dorada/Acento */}
                    <div className="relative z-10 flex items-center justify-between gap-2 pb-3 border-b border-white/15">
                      <div className="flex items-center gap-2">
                        <img
                          src={editingDraft.assets.logoUrl || "/logo.png"}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/logo.png";
                          }}
                          alt="Logo preview"
                          className="w-8 h-8 rounded-full border object-contain bg-black/40 p-0.5"
                          style={{ borderColor: editingDraft.colors.accent }}
                        />
                        <span
                          className="text-lg font-black italic uppercase tracking-wide"
                          style={{
                            fontFamily: getHeadingFontStack(editingDraft.typography.headingFont),
                            color: editingDraft.colors.accent
                          }}
                        >
                          SOUL
                        </span>
                      </div>
                      <div className="flex gap-1.5">
                        <span
                          className="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase"
                          style={{
                            backgroundColor: editingDraft.colors.accent,
                            color: isLightHex(editingDraft.colors.accent) ? "#140C02" : "#FFFFFF"
                          }}
                        >
                          Inicio
                        </span>
                        <span
                          className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border"
                          style={{
                            borderColor: editingDraft.colors.accent,
                            color: editingDraft.colors.accent
                          }}
                        >
                          Horarios
                        </span>
                      </div>
                    </div>

                    {/* Mini Hero */}
                    <div className="relative z-10 text-center space-y-2 py-2">
                      <div
                        className={`inline-flex relative ${
                          editingDraft.decorationEffect === "christmas" ||
                          editingDraft.decorationEffect === "halloween"
                            ? "mt-6"
                            : ""
                        }`}
                      >
                        <SeasonalLogoCrown effect={editingDraft.decorationEffect} size="mini" />
                        <img
                          src={editingDraft.assets.logoUrl || "/logo.png"}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/logo.png";
                          }}
                          alt="Logo Hero"
                          className="w-16 h-16 rounded-full border-2 object-contain p-1 bg-black/50"
                          style={{ borderColor: editingDraft.colors.accent }}
                        />
                        {editingDraft.assets.badgeOrDecorationUrl && (
                          <img
                            src={editingDraft.assets.badgeOrDecorationUrl}
                            alt="Medallón"
                            className="w-8 h-8 rounded-full border object-cover bg-black/80 absolute -bottom-1 -right-2 z-20 shadow-md"
                            style={{ borderColor: editingDraft.colors.accent }}
                          />
                        )}
                      </div>
                      <h3
                        className="text-3xl font-black uppercase tracking-tight leading-none"
                        style={{
                          fontFamily: getHeadingFontStack(editingDraft.typography.headingFont),
                          color: editingDraft.colors.textPrimary
                        }}
                      >
                        CLUB DE VOLEIBOL{" "}
                        <span className="italic" style={{ color: editingDraft.colors.accent }}>
                          SOUL
                        </span>
                      </h3>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: editingDraft.colors.textSecondary }}
                      >
                        “Libertad para ser tu mejor versión.” — {editingDraft.name}
                      </p>
                    </div>

                    {/* Mini Hero Banner si existe */}
                    {editingDraft.assets.heroBannerUrl && (
                      <div
                        className="relative z-10 rounded-2xl overflow-hidden border"
                        style={{ borderColor: editingDraft.colors.accent }}
                      >
                        <img
                          src={editingDraft.assets.heroBannerUrl}
                          alt="Hero Banner preview"
                          className="w-full h-24 object-cover"
                        />
                      </div>
                    )}

                    {/* Mini 3 Variantes de Tarjetas Píldora */}
                    <div className="relative z-10 space-y-2.5">
                      {[
                        {
                          bg: editingDraft.colors.primary,
                          text: isLightHex(editingDraft.colors.primary) ? "#140C02" : "#FFFFFF",
                          badgeBg: editingDraft.colors.accent,
                          badgeText: isLightHex(editingDraft.colors.accent) ? "#140C02" : "#FFFFFF",
                          day: "15",
                          title: "FUNDAMENTACIÓN",
                          price: "GRATIS"
                        },
                        {
                          bg: editingDraft.colors.surface,
                          text: editingDraft.colors.textPrimary,
                          badgeBg: editingDraft.colors.primary,
                          badgeText: isLightHex(editingDraft.colors.primary) ? "#140C02" : "#FFFFFF",
                          day: "19",
                          title: "TECNIFICACIÓN",
                          price: "$95.000"
                        },
                        {
                          bg: editingDraft.colors.accent,
                          text: isLightHex(editingDraft.colors.accent) ? "#140C02" : "#FFFFFF",
                          badgeBg: "#120F0B",
                          badgeText: editingDraft.colors.accent,
                          day: "25",
                          title: "TORNEO SOUL",
                          price: "$45.000"
                        }
                      ].map((row) => (
                        <div
                          key={row.title}
                          className="rounded-full px-3 py-2 flex items-center justify-between gap-2 border"
                          style={{
                            backgroundColor: row.bg,
                            color: row.text,
                            borderColor: `${editingDraft.colors.accent}88`
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className="w-9 h-9 rounded-full flex flex-col items-center justify-center bg-black/60 text-white border text-[10px] font-black shrink-0 leading-none"
                              style={{ borderColor: editingDraft.colors.accent }}
                            >
                              <span>{row.day}</span>
                            </div>
                            <span
                              className="font-extrabold uppercase text-sm truncate"
                              style={{ fontFamily: getHeadingFontStack(editingDraft.typography.headingFont) }}
                            >
                              {row.title}
                            </span>
                          </div>
                          <span
                            className="px-3 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                            style={{ backgroundColor: row.badgeBg, color: row.badgeText }}
                          >
                            <Ticket className="w-3 h-3" />
                            <span>{row.price}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Acciones de Guardado */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-3">
                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activateOnSave}
                      onChange={(e) => setActivateOnSave(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Activar este diseño inmediatamente al guardar</span>
                  </label>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <Button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveDraft(false)}
                      className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 font-semibold"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? "Guardando..." : "Guardar diseño"}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving}
                      onClick={() => handleSaveDraft(true)}
                      className="gap-1.5 font-semibold"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Guardar y previsualizar</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          CATÁLOGO VISUAL DE TEMAS DISPONIBLES
          ===================================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {themes.map((theme) => {
          const isCurrentlyLive = activeTheme.id === theme.id;
          const isScheduledNow = isScheduleCurrentlyActive(theme.schedule);
          const hasSchedule = Boolean(
            theme.schedule?.autoScheduleEnabled &&
              (theme.schedule?.startDate || theme.schedule?.endDate)
          );
          const scaleLabel =
            FONT_SIZE_SCALE_OPTIONS.find((s) => s.value === theme.typography.fontSizeScale)?.label ||
            "Normal";

          return (
            <div
              key={theme.id}
              className={`agy-card overflow-hidden flex flex-col justify-between transition-all ${
                isCurrentlyLive
                  ? "ring-2 ring-emerald-500 border-emerald-500/60"
                  : "hover:border-indigo-400/60"
              }`}
            >
              <div>
                {/* Cabecera Visual Miniatura con los colores reales del tema */}
                <div
                  className="p-4 relative overflow-hidden border-b border-slate-200/70 dark:border-zinc-800"
                  style={{
                    backgroundColor: theme.colors.background,
                    color: theme.colors.textPrimary
                  }}
                >
                  {theme.assets.backgroundPatternUrl && (
                    <div
                      className={`absolute inset-0 pointer-events-none ${
                        theme.assets.backgroundPatternUrl.toLowerCase().includes("backdrop")
                          ? "opacity-70"
                          : theme.assets.backgroundPatternUrl.toLowerCase().includes(".svg")
                          ? "opacity-40"
                          : "opacity-25"
                      }`}
                      style={{
                        backgroundImage: `url('${theme.assets.backgroundPatternUrl}')`,
                        backgroundSize: theme.assets.backgroundPatternUrl
                          .toLowerCase()
                          .includes(".svg")
                          ? "96px 96px"
                          : "cover",
                        backgroundPosition: "center top",
                        backgroundRepeat: theme.assets.backgroundPatternUrl
                          .toLowerCase()
                          .includes(".svg")
                          ? "repeat"
                          : "no-repeat"
                      }}
                    />
                  )}

                  <div className="relative z-10 flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <img
                          src={theme.assets.logoUrl || "/logo.png"}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/logo.png";
                          }}
                          alt={theme.name}
                          className="w-10 h-10 rounded-full border-2 object-contain bg-black/50 p-0.5"
                          style={{ borderColor: theme.colors.accent }}
                        />
                        {theme.assets.badgeOrDecorationUrl && (
                          <img
                            src={theme.assets.badgeOrDecorationUrl}
                            alt=""
                            className="w-6 h-6 rounded-full border object-cover bg-black/80 absolute -bottom-1 -right-1.5 shadow"
                            style={{ borderColor: theme.colors.accent }}
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3
                          className="text-xl font-black uppercase tracking-wide truncate leading-none"
                          style={{ fontFamily: getHeadingFontStack(theme.typography.headingFont) }}
                        >
                          {theme.name}
                        </h3>
                        <p
                          className="text-[11px] truncate mt-1"
                          style={{ color: theme.colors.textSecondary }}
                        >
                          {theme.typography.headingFont} + {theme.typography.bodyFont}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {isCurrentlyLive && (
                        <Badge className="bg-emerald-500 text-white border-0 text-[10px] font-bold uppercase tracking-wider">
                          {isScheduledNow ? "Activo (Fecha)" : "Activo"}
                        </Badge>
                      )}
                      {theme.decorationEffect && theme.decorationEffect !== "none" && (
                        <Badge className="bg-black/55 text-white border border-white/25 text-[10px] font-semibold">
                          <Sparkles className="w-2.5 h-2.5 mr-1 text-amber-300" />
                          {SEASONAL_DECORATION_OPTIONS.find((o) => o.value === theme.decorationEffect)?.shortTag ||
                            "Especial"}
                        </Badge>
                      )}
                      {theme.isDefault && (
                        <Badge
                          className={`text-[10px] font-semibold ${
                            isLightHex(theme.colors.background)
                              ? "bg-[#140B0D]/85 text-white border border-[#140B0D]"
                              : "bg-white/15 text-white border border-white/25"
                          }`}
                        >
                          <ShieldCheck className="w-3 h-3 mr-1" />
                          Base
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Mini tira de píldoras de muestra */}
                  <div className="relative z-10 grid grid-cols-3 gap-1.5 pt-1">
                    <div
                      className="h-7 rounded-full border flex items-center justify-center text-[10px] font-extrabold uppercase"
                      style={{
                        backgroundColor: theme.colors.primary,
                        color: isLightHex(theme.colors.primary) ? "#140C02" : "#FFFFFF",
                        borderColor: `${theme.colors.accent}80`
                      }}
                    >
                      Principal
                    </div>
                    <div
                      className="h-7 rounded-full border flex items-center justify-center text-[10px] font-extrabold uppercase"
                      style={{
                        backgroundColor: theme.colors.surface,
                        color: theme.colors.textPrimary,
                        borderColor: `${theme.colors.accent}80`
                      }}
                    >
                      Superficie
                    </div>
                    <div
                      className="h-7 rounded-full flex items-center justify-center text-[10px] font-extrabold uppercase"
                      style={{
                        backgroundColor: theme.colors.accent,
                        color: isLightHex(theme.colors.accent) ? "#140C02" : "#FFFFFF"
                      }}
                    >
                      Acento
                    </div>
                  </div>
                </div>

                {/* Cuerpo informativo de la tarjeta */}
                <div className="p-4 space-y-3">
                  {theme.description && (
                    <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                      {theme.description}
                    </p>
                  )}

                  {/* Paleta en miniatura */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          theme.colors.primary,
                          theme.colors.secondary,
                          theme.colors.accent,
                          theme.colors.background,
                          theme.colors.surface
                        ] as string[]
                      ).map((hex, i) => (
                        <span
                          key={`${hex}-${i}`}
                          title={hex}
                          className="w-5 h-5 rounded-full border border-slate-300 dark:border-zinc-700 shadow-xs"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                      Letra: <strong className="text-slate-700 dark:text-zinc-200">{scaleLabel}</strong>
                    </span>
                  </div>

                  {/* Indicador de programación por fechas */}
                  {hasSchedule && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 px-2.5 py-1.5 rounded-lg">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Programado: {theme.schedule?.startDate || "Inicio abierto"} →{" "}
                        {theme.schedule?.endDate || "Sin fin"}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Botonera de 1 clic */}
              <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-zinc-800/80 space-y-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isCurrentlyLive || activatingId === theme.id}
                    onClick={() => handleActivate(theme)}
                    className={`flex-1 gap-1.5 text-xs font-bold ${
                      isCurrentlyLive
                        ? "bg-emerald-600/90 text-white opacity-90 cursor-default"
                        : "bg-indigo-600 hover:bg-indigo-700 text-white"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {activatingId === theme.id
                        ? "Activando..."
                        : isCurrentlyLive
                        ? "Activo en el sitio"
                        : "Activar ahora"}
                    </span>
                  </Button>

                  <a
                    href={`/?previewTheme=${encodeURIComponent(theme.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold transition-colors"
                    title="Abrir vista previa en una nueva pestaña sin afectar a los visitantes"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Vista previa</span>
                  </a>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleOpenEdit(theme)}
                      className="h-8 px-2.5 text-xs gap-1 text-slate-700 dark:text-zinc-300"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDuplicate(theme)}
                      className="h-8 px-2.5 text-xs gap-1 text-slate-700 dark:text-zinc-300"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Duplicar</span>
                    </Button>
                  </div>

                  {!theme.isDefault && (
                    confirmDeleteId === theme.id ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleDelete(theme)}
                          className="h-7 px-2 text-[11px] bg-rose-600 hover:bg-rose-700 text-white"
                        >
                          Confirmar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 px-1.5 text-[11px]"
                        >
                          No
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(theme.id)}
                        className="h-8 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                        title="Eliminar diseño"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
