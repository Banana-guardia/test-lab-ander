import { useMemo, useState } from "react";
import { type PartialSiteContent } from "@/types/theme";
import {
  SITE_CONTENT_SECTIONS,
  countAllCustomizedFields,
  countCustomizedSectionFields,
  getDefaultFieldValue,
  getDraftFieldValue,
  isFieldCustomized,
  type SiteContentFieldDescriptor,
  type SiteContentSectionKey
} from "@/lib/siteContentEditorConfig";
import { Button } from "@/components/ui/button";
import {
  Clock,
  CreditCard,
  FileText,
  Home,
  Info,
  MapPin,
  MessageCircle,
  RotateCcw,
  Search,
  Tag,
  X
} from "lucide-react";

interface SiteContentEditorPanelProps {
  content: PartialSiteContent | undefined;
  activeSection: SiteContentSectionKey;
  onActiveSectionChange: (section: SiteContentSectionKey) => void;
  onChangeField: (section: SiteContentSectionKey, fieldKey: string, value: string) => void;
  onResetField: (section: SiteContentSectionKey, fieldKey: string) => void;
  onResetSection: (section: SiteContentSectionKey) => void;
  onResetAll: () => void;
}

const SECTION_ICONS: Record<SiteContentSectionKey, typeof Home> = {
  hero: Home,
  info: Info,
  schedules: Clock,
  prices: Tag,
  payments: CreditCard,
  location: MapPin,
  contact: MessageCircle
};

function normalizeSearchText(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function SiteContentEditorPanel({
  content,
  activeSection,
  onActiveSectionChange,
  onChangeField,
  onResetField,
  onResetSection,
  onResetAll
}: SiteContentEditorPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const normalizedQuery = normalizeSearchText(searchQuery.trim());
  const totalCustomized = useMemo(() => countAllCustomizedFields(content), [content]);

  const currentSectionDescriptor = useMemo(
    () =>
      SITE_CONTENT_SECTIONS.find((s) => s.key === activeSection) || SITE_CONTENT_SECTIONS[0],
    [activeSection]
  );

  const currentSectionModifiedCount = useMemo(
    () => countCustomizedSectionFields(content, activeSection),
    [content, activeSection]
  );

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return [];
    const results: Array<{
      sectionKey: SiteContentSectionKey;
      sectionLabel: string;
      groupTitle: string;
      field: SiteContentFieldDescriptor;
    }> = [];

    SITE_CONTENT_SECTIONS.forEach((sec) => {
      sec.groups.forEach((group) => {
        group.fields.forEach((field) => {
          const currentVal = getDraftFieldValue(content, sec.key, field.key);
          const defaultVal = getDefaultFieldValue(sec.key, field.key);
          const haystack = normalizeSearchText(
            `${sec.navLabel} ${sec.title} ${group.title} ${field.label} ${field.hint} ${currentVal} ${defaultVal}`
          );
          if (haystack.includes(normalizedQuery)) {
            results.push({
              sectionKey: sec.key,
              sectionLabel: sec.navLabel,
              groupTitle: group.title,
              field
            });
          }
        });
      });
    });

    return results;
  }, [content, normalizedQuery]);

  const renderFieldInput = (
    sectionKey: SiteContentSectionKey,
    field: SiteContentFieldDescriptor,
    badgeSectionLabel?: string
  ) => {
    const value = getDraftFieldValue(content, sectionKey, field.key);
    const defaultValue = getDefaultFieldValue(sectionKey, field.key);
    const modified = isFieldCustomized(content, sectionKey, field.key);
    const inputId = `site-text-${sectionKey}-${field.key}`;

    return (
      <div
        key={`${sectionKey}-${field.key}`}
        className={`rounded-xl bg-white dark:bg-zinc-900/90 border p-4 transition-colors ${
          modified
            ? "border-indigo-300/90 dark:border-indigo-500/40 shadow-[0_1px_8px_rgba(79,70,229,0.06)]"
            : "border-slate-200/80 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
        } ${field.halfWidth && !badgeSectionLabel ? "" : "sm:col-span-2"}`}
      >
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <label
            htmlFor={inputId}
            className="text-sm font-semibold text-slate-800 dark:text-zinc-100 leading-snug cursor-pointer"
          >
            {field.label}
          </label>
          <div className="flex items-center gap-1.5 shrink-0">
            {badgeSectionLabel && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300">
                {badgeSectionLabel}
              </span>
            )}
            {modified && (
              <>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                  Editado
                </span>
                <button
                  type="button"
                  onClick={() => onResetField(sectionKey, field.key)}
                  title="Restaurar este texto al original del club"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:text-zinc-400 dark:hover:text-indigo-300 dark:hover:bg-indigo-500/10 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Original</span>
                </button>
              </>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed mb-2.5">
          {field.hint}
        </p>

        {field.multiline ? (
          <textarea
            id={inputId}
            rows={field.rows || 3}
            value={value}
            placeholder={defaultValue}
            onFocus={() => {
              if (activeSection !== sectionKey) onActiveSectionChange(sectionKey);
            }}
            onChange={(e) => onChangeField(sectionKey, field.key, e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 leading-relaxed focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all resize-y"
          />
        ) : (
          <input
            id={inputId}
            type="text"
            value={value}
            placeholder={defaultValue}
            onFocus={() => {
              if (activeSection !== sectionKey) onActiveSectionChange(sectionKey);
            }}
            onChange={(e) => onChangeField(sectionKey, field.key, e.target.value)}
            className="w-full h-11 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-950/70 px-3.5 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Barra superior amigable: buscador + resumen de cambios */}
      <div className="rounded-2xl bg-slate-50/80 dark:bg-zinc-900/60 border border-slate-200/80 dark:border-zinc-800 p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Editor libre de textos por sección
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Elige una sección de la página pública o busca cualquier frase; la vista previa de la derecha cambia al instante.
              </p>
            </div>
          </div>

          {totalCustomized > 0 && (
            <div className="shrink-0 flex items-center gap-2">
              {confirmResetAll ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-300/80 dark:border-amber-500/30">
                  <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                    ¿Restaurar los {totalCustomized}?
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onResetAll();
                      setConfirmResetAll(false);
                    }}
                    className="h-6 px-2 text-[11px] bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    Sí
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmResetAll(false)}
                    className="h-6 px-1.5 text-[11px]"
                  >
                    No
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmResetAll(true)}
                  className="h-8 text-xs gap-1.5 text-slate-600 dark:text-zinc-300"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar todos ({totalCustomized})</span>
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Buscador rápido de cualquier texto */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar texto por palabra o sección (ej. inscripción, teléfono, eslogan, horarios...)"
            aria-label="Buscar texto de la página pública"
            className="w-full h-10 pl-10 pr-9 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Selector visual cómodo de las 7 secciones de la página pública */}
        {!normalizedQuery && (
          <div className="flex flex-wrap gap-2 pt-0.5" role="tablist" aria-label="Secciones de texto">
            {SITE_CONTENT_SECTIONS.map((sec) => {
              const Icon = SECTION_ICONS[sec.key];
              const isSelected = activeSection === sec.key;
              const modCount = countCustomizedSectionFields(content, sec.key);
              return (
                <button
                  key={sec.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onActiveSectionChange(sec.key)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                    isSelected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-indigo-300 dark:hover:border-indigo-500/50 hover:bg-indigo-50/40 dark:hover:bg-indigo-500/10"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{sec.navLabel}</span>
                  {modCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                        isSelected
                          ? "bg-white/25 text-white"
                          : "bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                      }`}
                    >
                      {modCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Modo Búsqueda vs Modo Sección Seleccionada */}
      {normalizedQuery ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
              {searchResults.length === 0
                ? `No encontramos campos que coincidan con "${searchQuery}".`
                : `${searchResults.length} ${
                    searchResults.length === 1 ? "campo encontrado" : "campos encontrados"
                  } en la página pública`}
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Ver por secciones
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="grid grid-cols-1 gap-3.5">
              {searchResults.map((item) =>
                renderFieldInput(item.sectionKey, item.field, item.sectionLabel)
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Cabecera limpia de la sección activa */}
          <div className="flex flex-wrap items-start justify-between gap-3 px-1">
            <div className="space-y-1 max-w-xl">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-zinc-100">
                {currentSectionDescriptor.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 leading-relaxed">
                {currentSectionDescriptor.description}
              </p>
            </div>
            {currentSectionModifiedCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onResetSection(activeSection)}
                className="h-8 text-xs gap-1.5 text-slate-600 dark:text-zinc-300 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar sección ({currentSectionModifiedCount})</span>
              </Button>
            )}
          </div>

          {/* Grupos espaciados y descansados a la vista */}
          <div className="space-y-5">
            {currentSectionDescriptor.groups.map((group) => (
              <div
                key={group.title}
                className="rounded-2xl bg-slate-50/75 dark:bg-zinc-900/50 border border-slate-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-4"
              >
                <div className="space-y-0.5">
                  <h4 className="text-sm font-bold text-slate-800 dark:text-zinc-100">
                    {group.title}
                  </h4>
                  {group.description && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">{group.description}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {group.fields.map((field) => renderFieldInput(activeSection, field))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
