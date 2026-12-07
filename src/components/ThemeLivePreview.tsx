import { useMemo } from "react";
import {
  FONT_SIZE_SCALE_OPTIONS,
  mergeSiteContent,
  type ThemeConfig
} from "@/types/theme";
import {
  SITE_CONTENT_SECTIONS,
  type SiteContentSectionKey
} from "@/lib/siteContentEditorConfig";
import {
  getBodyFontStack,
  getHeadingFontStack,
  isLightHex
} from "@/lib/themeCatalog";
import { SeasonalLogoCrown } from "@/components/SeasonalDecorations";
import {
  Clock,
  CreditCard,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Ticket,
  Trophy
} from "lucide-react";

interface ThemeLivePreviewProps {
  draft: ThemeConfig;
  previewSection: SiteContentSectionKey;
  onSelectPreviewSection?: (section: SiteContentSectionKey) => void;
}

export function ThemeLivePreview({
  draft,
  previewSection,
  onSelectPreviewSection
}: ThemeLivePreviewProps) {
  const content = useMemo(() => mergeSiteContent(draft.content), [draft.content]);
  const headingFont = getHeadingFontStack(draft.typography.headingFont);
  const bodyFont = getBodyFontStack(draft.typography.bodyFont);
  const isLightBg = isLightHex(draft.colors.background);
  const onPrimary = isLightHex(draft.colors.primary) ? "#140C02" : "#FFFFFF";
  const onAccent = isLightHex(draft.colors.accent) ? "#140C02" : "#FFFFFF";
  const onSurface = isLightHex(draft.colors.surface) ? "#140C02" : "#FFFFFF";
  const subtleCardBg = isLightBg ? "rgba(255,255,255,0.78)" : "rgba(255,255,255,0.06)";
  const subtleBorder = isLightBg ? "rgba(20,11,13,0.14)" : "rgba(255,255,255,0.14)";
  const subtleText = isLightBg ? "#3F2A2E" : draft.colors.textSecondary;

  const sectionMeta =
    SITE_CONTENT_SECTIONS.find((s) => s.key === previewSection) || SITE_CONTENT_SECTIONS[0];

  const scaleLabel =
    FONT_SIZE_SCALE_OPTIONS.find((o) => o.value === draft.typography.fontSizeScale)?.label ||
    "Normal";

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden shadow-xl bg-white dark:bg-zinc-950">
      {/* Barra superior del simulador */}
      <div className="px-4 py-2.5 bg-slate-900 text-zinc-200 text-xs font-semibold flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">Vista previa · {sectionMeta.navLabel}</span>
        </span>
        <span className="text-[11px] text-zinc-400 shrink-0">Escala: {scaleLabel}</span>
      </div>

      {/* Selector rápido de vista previa por sección */}
      {onSelectPreviewSection && (
        <div className="px-3 py-2 bg-slate-950/95 border-b border-white/10 flex items-center gap-1 overflow-x-auto">
          {SITE_CONTENT_SECTIONS.map((sec) => {
            const active = sec.key === previewSection;
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => onSelectPreviewSection(sec.key)}
                className={`px-2 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-indigo-500 text-white"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-white/10"
                }`}
              >
                {sec.navLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Lienzo fiel del sitio público */}
      <div
        className="p-4 relative overflow-hidden space-y-3 min-h-[300px]"
        style={{
          backgroundColor: draft.colors.background,
          color: draft.colors.textPrimary,
          fontFamily: bodyFont
        }}
      >
        {draft.assets.backgroundPatternUrl && (
          <div
            className={`absolute inset-0 pointer-events-none ${
              draft.assets.backgroundPatternUrl.toLowerCase().includes("backdrop")
                ? "opacity-75"
                : draft.assets.backgroundPatternUrl.toLowerCase().includes(".svg")
                ? "opacity-45"
                : "opacity-25"
            }`}
            style={{
              backgroundImage: `url('${draft.assets.backgroundPatternUrl}')`,
              backgroundSize: draft.assets.backgroundPatternUrl.toLowerCase().includes(".svg")
                ? "115px 115px"
                : "cover",
              backgroundPosition: "center top",
              backgroundRepeat: draft.assets.backgroundPatternUrl.toLowerCase().includes(".svg")
                ? "repeat"
                : "no-repeat"
            }}
          />
        )}

        {/* Adorno superior en simulador según efecto de temporada */}
        {draft.decorationEffect === "christmas" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-1.5 z-20 shadow-[0_3px_14px_rgba(244,208,111,0.4)]"
            style={{
              background:
                "linear-gradient(90deg, #14532D 0%, #8F1426 28%, #F4D06F 50%, #8F1426 72%, #14532D 100%)"
            }}
          />
        )}
        {draft.decorationEffect === "halloween" && (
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

        {/* Mini Cabecera siempre visible con marca en vivo */}
        <div
          className="relative z-10 flex items-center justify-between gap-2 pb-3 border-b"
          style={{ borderColor: subtleBorder }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={draft.assets.logoUrl || "/logo.png"}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = "/logo.png";
              }}
              alt="Logo preview"
              className="w-8 h-8 rounded-full border object-contain bg-black/40 p-0.5 shrink-0"
              style={{ borderColor: draft.colors.accent }}
            />
            <div className="min-w-0 leading-none">
              <div
                className="text-base font-black italic uppercase tracking-wide truncate"
                style={{ fontFamily: headingFont }}
              >
                <span>{content.hero.brandTitle} </span>
                <span style={{ color: draft.colors.accent }}>{content.hero.brandAccent}</span>
              </div>
              <span className="text-[10px] font-semibold opacity-75 block truncate">
                {content.hero.brandHashtag}
              </span>
            </div>
          </div>

          <div className="flex gap-1.5 shrink-0">
            <span
              className="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase max-w-[100px] truncate"
              style={{
                backgroundColor: draft.colors.accent,
                color: onAccent
              }}
            >
              {content.hero.primaryCta}
            </span>
          </div>
        </div>

        {/* ================================================================
            CONTENIDO CONTEXTUAL SEGÚN LA SECCIÓN SELECCIONADA
            ================================================================ */}
        {previewSection === "hero" && (
          <div className="relative z-10 space-y-4">
            {/* Cintillo superior */}
            <div className="text-center">
              <span
                className="inline-block px-3 py-1 rounded-full text-[10px] font-bold tracking-wide border"
                style={{
                  backgroundColor: subtleCardBg,
                  borderColor: subtleBorder,
                  color: subtleText
                }}
              >
                {content.hero.topBanner}
              </span>
            </div>

            {/* Escudo + Título + Eslogan */}
            <div className="text-center space-y-2 py-1">
              <div
                className={`inline-flex relative ${
                  draft.decorationEffect === "christmas" || draft.decorationEffect === "halloween"
                    ? "mt-5"
                    : ""
                }`}
              >
                <SeasonalLogoCrown effect={draft.decorationEffect} size="mini" />
                <img
                  src={draft.assets.logoUrl || "/logo.png"}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = "/logo.png";
                  }}
                  alt="Logo Hero"
                  className="w-14 h-14 rounded-full border-2 object-contain p-1 bg-black/50"
                  style={{ borderColor: draft.colors.accent }}
                />
                {draft.assets.badgeOrDecorationUrl && (
                  <img
                    src={draft.assets.badgeOrDecorationUrl}
                    alt="Medallón"
                    className="w-7 h-7 rounded-full border object-cover bg-black/80 absolute -bottom-1 -right-2 z-20 shadow-md"
                    style={{ borderColor: draft.colors.accent }}
                  />
                )}
              </div>

              <h3
                className="text-2xl sm:text-3xl font-black uppercase tracking-tight leading-none"
                style={{ fontFamily: headingFont, color: draft.colors.textPrimary }}
              >
                {content.hero.mainTitle}{" "}
                <span className="italic" style={{ color: draft.colors.accent }}>
                  {content.hero.mainTitleHighlight}
                </span>
              </h3>
              <p className="text-xs leading-relaxed max-w-sm mx-auto" style={{ color: subtleText }}>
                {content.hero.slogan}
              </p>

              {/* 3 botones principales */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                <span
                  className="px-3 py-1.5 rounded-full text-[10px] font-extrabold uppercase"
                  style={{ backgroundColor: draft.colors.primary, color: onPrimary }}
                >
                  {content.hero.primaryCta}
                </span>
                <span
                  className="px-3 py-1.5 rounded-full text-[10px] font-extrabold uppercase"
                  style={{ backgroundColor: draft.colors.accent, color: onAccent }}
                >
                  {content.hero.secondaryCta}
                </span>
                <span
                  className="px-3 py-1.5 rounded-full text-[10px] font-bold uppercase border"
                  style={{ borderColor: subtleBorder, backgroundColor: subtleCardBg }}
                >
                  {content.hero.tertiaryCta}
                </span>
              </div>
            </div>

            {/* Banner si existe */}
            {draft.assets.heroBannerUrl && (
              <div
                className="rounded-xl overflow-hidden border"
                style={{ borderColor: draft.colors.accent }}
              >
                <img
                  src={draft.assets.heroBannerUrl}
                  alt="Hero Banner preview"
                  className="w-full h-20 object-cover"
                />
              </div>
            )}

            {/* 3 Indicadores */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { val: content.hero.stat1Value, label: content.hero.stat1Label },
                { val: content.hero.stat2Value, label: content.hero.stat2Label },
                { val: content.hero.stat3Value, label: content.hero.stat3Label }
              ].map((stat, idx) => (
                <div
                  key={idx}
                  className="rounded-xl px-2.5 py-2 text-center border"
                  style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
                >
                  <p
                    className="text-sm font-black uppercase leading-tight truncate"
                    style={{ fontFamily: headingFont, color: draft.colors.primary }}
                  >
                    {stat.val}
                  </p>
                  <p className="text-[10px] leading-tight truncate mt-0.5" style={{ color: subtleText }}>
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>

            {/* Mini encabezado de Torneos y Agenda */}
            <div
              className="rounded-xl p-3 border flex items-center justify-between gap-2"
              style={{
                backgroundColor: draft.colors.surface,
                color: onSurface,
                borderColor: `${draft.colors.accent}66`
              }}
            >
              <div className="min-w-0">
                <p
                  className="text-[9px] font-bold uppercase tracking-wider opacity-80 truncate"
                  style={{ color: isLightHex(draft.colors.surface) ? draft.colors.primary : draft.colors.accent }}
                >
                  {content.hero.tournamentsEyebrow}
                </p>
                <p className="text-sm font-black uppercase truncate" style={{ fontFamily: headingFont }}>
                  {content.hero.tournamentsTitle}
                </p>
              </div>
              <span
                className="px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 inline-flex items-center gap-1"
                style={{ backgroundColor: draft.colors.accent, color: onAccent }}
              >
                <Trophy className="w-3 h-3" />
                <span className="max-w-[110px] truncate">{content.hero.tournamentsCta}</span>
              </span>
            </div>
          </div>
        )}

        {previewSection === "info" && (
          <div className="relative z-10 space-y-3.5">
            <div className="space-y-1">
              <span
                className="text-[10px] font-extrabold uppercase tracking-widest block"
                style={{ color: draft.colors.accent }}
              >
                {content.info.eyebrow}
              </span>
              <h3 className="text-2xl font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.info.title}{" "}
                <span style={{ color: draft.colors.primary }}>{content.hero.brandTitle}</span>
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: subtleText }}>
                {content.info.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { t: content.info.pillar1Title, d: content.info.pillar1Desc },
                { t: content.info.pillar2Title, d: content.info.pillar2Desc },
                { t: content.info.pillar3Title, d: content.info.pillar3Desc }
              ].map((p, idx) => (
                <div
                  key={idx}
                  className="rounded-xl p-2.5 border space-y-1"
                  style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
                >
                  <p className="text-xs font-extrabold leading-tight line-clamp-2" style={{ fontFamily: headingFont }}>
                    {p.t}
                  </p>
                  <p className="text-[10px] leading-snug line-clamp-3" style={{ color: subtleText }}>
                    {p.d}
                  </p>
                </div>
              ))}
            </div>

            <div
              className="rounded-xl p-3.5 border space-y-2"
              style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-black uppercase" style={{ fontFamily: headingFont }}>
                  {content.info.servicesTitle}
                </p>
                <span
                  className="px-2 py-0.5 rounded-full text-[9px] font-bold"
                  style={{ backgroundColor: draft.colors.primary, color: onPrimary }}
                >
                  {content.info.scheduleSummaryTitle}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: subtleText }}>
                {content.info.servicesIntro}
              </p>
              <ul className="space-y-1 text-[11px]">
                {[
                  [content.info.service1Label, content.info.service1Text],
                  [content.info.service2Label, content.info.service2Text],
                  [content.info.service3Label, content.info.service3Text],
                  [content.info.service4Label, content.info.service4Text]
                ].map(([label, text], idx) => (
                  <li key={idx} className="leading-snug">
                    <strong>{label}</strong>{" "}
                    <span style={{ color: subtleText }}>{text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {previewSection === "schedules" && (
          <div className="relative z-10 space-y-4">
            <div className="space-y-1.5">
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border"
                style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
              >
                <Clock className="w-3 h-3" style={{ color: draft.colors.accent }} />
                <span>{content.schedules.badge}</span>
              </span>
              <h3 className="text-2xl font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.schedules.titlePrefix}{" "}
                <span style={{ color: draft.colors.accent }}>{content.schedules.titleHighlight}</span>
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: subtleText }}>
                {content.schedules.subtitle}
              </p>
            </div>

            <div className="space-y-2">
              {["Iniciación Mixta • Mar y Jue 5:00 PM", "Tecnificación • Lun, Mié y Vie 7:00 PM"].map(
                (sample) => (
                  <div
                    key={sample}
                    className="rounded-xl px-3 py-2 border text-[11px] font-semibold flex items-center justify-between"
                    style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
                  >
                    <span>{sample}</span>
                    <span className="text-[10px] font-bold" style={{ color: draft.colors.accent }}>
                      Activo
                    </span>
                  </div>
                )
              )}
            </div>

            {/* Banner de preparación */}
            <div
              className="rounded-2xl p-4 space-y-2 border"
              style={{
                backgroundColor: draft.colors.primary,
                color: onPrimary,
                borderColor: `${draft.colors.accent}88`
              }}
            >
              <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-85">
                {content.schedules.prepTag}
              </p>
              <p className="text-base font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.schedules.prepTitle}
              </p>
              <p className="text-[11px] leading-relaxed opacity-90">{content.schedules.prepDesc}</p>
              <span
                className="inline-block mt-1 px-3 py-1.5 rounded-full text-[10px] font-extrabold uppercase"
                style={{ backgroundColor: draft.colors.accent, color: onAccent }}
              >
                {content.schedules.prepCta}
              </span>
            </div>
          </div>
        )}

        {previewSection === "prices" && (
          <div className="relative z-10 space-y-3.5">
            <div className="space-y-1">
              <span
                className="text-[10px] font-extrabold uppercase tracking-widest block"
                style={{ color: draft.colors.accent }}
              >
                {content.prices.eyebrow}
              </span>
              <h3 className="text-2xl font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.prices.titlePrefix}{" "}
                <span style={{ color: draft.colors.accent }}>{content.prices.titleHighlight}</span>
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: subtleText }}>
                {content.prices.subtitle}
              </p>
            </div>

            {/* Tarjeta ejemplo de plan con etiquetas editables */}
            <div
              className="rounded-xl p-3.5 border space-y-2"
              style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-black uppercase" style={{ fontFamily: headingFont }}>
                  Plan 12 Clases / Mes
                </span>
                <Ticket className="w-4 h-4" style={{ color: draft.colors.accent }} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div
                  className="rounded-lg p-2 border"
                  style={{ borderColor: `${draft.colors.accent}80` }}
                >
                  <p className="text-[10px] font-bold uppercase" style={{ color: draft.colors.accent }}>
                    {content.prices.prontoPagoLabel}
                  </p>
                  <p className="text-base font-black">$100.000</p>
                </div>
                <div className="rounded-lg p-2 border" style={{ borderColor: subtleBorder }}>
                  <p className="text-[10px] font-bold uppercase" style={{ color: subtleText }}>
                    {content.prices.normalPriceLabel}
                  </p>
                  <p className="text-base font-black">$115.000</p>
                </div>
              </div>
            </div>

            {/* Banner de inscripción */}
            <div
              className="rounded-2xl p-4 space-y-2.5 border"
              style={{
                backgroundColor: draft.colors.surface,
                color: onSurface,
                borderColor: `${draft.colors.accent}88`
              }}
            >
              <span
                className="text-[10px] font-extrabold uppercase tracking-wider block"
                style={{ color: isLightHex(draft.colors.surface) ? draft.colors.primary : draft.colors.accent }}
              >
                {content.prices.enrollmentBadge}
              </span>
              <p className="text-sm font-black uppercase leading-snug" style={{ fontFamily: headingFont }}>
                {content.prices.enrollmentTitle}
              </p>
              <div className="flex flex-wrap gap-2">
                <span
                  className="px-3 py-1 rounded-full text-[10px] font-extrabold uppercase"
                  style={{ backgroundColor: draft.colors.accent, color: onAccent }}
                >
                  {content.prices.enrollmentPrimaryCta}
                </span>
                <span
                  className="px-3 py-1 rounded-full text-[10px] font-bold uppercase border"
                  style={{ borderColor: "currentColor" }}
                >
                  {content.prices.enrollmentSecondaryCta}
                </span>
              </div>
            </div>
          </div>
        )}

        {previewSection === "payments" && (
          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase"
                style={{ backgroundColor: draft.colors.primary, color: onPrimary }}
              >
                <CreditCard className="w-3 h-3" />
                <span>{content.payments.badge}</span>
              </span>
              <span
                className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border"
                style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder, color: subtleText }}
              >
                {content.payments.subBadge}
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="text-2xl font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.payments.titlePrefix}{" "}
                <span style={{ color: draft.colors.accent }}>{content.payments.titleHighlight}</span>
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: subtleText }}>
                {content.payments.subtitle}
              </p>
            </div>

            {/* Pestañas de pagos */}
            <div
              className="p-1.5 rounded-xl border grid grid-cols-2 gap-1.5"
              style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
            >
              <div
                className="py-2 px-3 rounded-lg text-center text-xs font-extrabold uppercase"
                style={{ backgroundColor: draft.colors.primary, color: onPrimary }}
              >
                {content.payments.monthlyTabLabel}
              </div>
              <div
                className="py-2 px-3 rounded-lg text-center text-xs font-bold uppercase opacity-80"
                style={{ color: draft.colors.textPrimary }}
              >
                {content.payments.tournamentsTabLabel}
              </div>
            </div>

            <div
              className="rounded-xl p-3 border text-[11px] opacity-80"
              style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
            >
              Campo de consulta por documento y pasarela Wompi se mantienen intactos debajo de estas pestañas.
            </div>
          </div>
        )}

        {previewSection === "location" && (
          <div className="relative z-10 space-y-3.5">
            <div className="space-y-1">
              <span
                className="text-[10px] font-extrabold uppercase tracking-widest block"
                style={{ color: draft.colors.accent }}
              >
                {content.location.eyebrow}
              </span>
              <h3 className="text-2xl font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.location.titlePrefix}{" "}
                <span style={{ color: draft.colors.accent }}>{content.location.titleHighlight}</span>
              </h3>
            </div>

            <div
              className="rounded-2xl p-4 border space-y-3"
              style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
            >
              <div>
                <span
                  className="text-[10px] font-extrabold uppercase tracking-wider"
                  style={{ color: draft.colors.primary }}
                >
                  {content.location.cardBadge}
                </span>
                <p className="text-base font-black uppercase leading-tight mt-0.5" style={{ fontFamily: headingFont }}>
                  {content.location.cardTitle}
                </p>
                <p className="text-[11px] leading-relaxed mt-1" style={{ color: subtleText }}>
                  {content.location.cardDesc}
                </p>
              </div>

              <div className="space-y-2 text-[11px] pt-1 border-t" style={{ borderColor: subtleBorder }}>
                <div className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: draft.colors.accent }} />
                  <div>
                    <p className="font-bold">{content.location.venueTitle}</p>
                    <p style={{ color: subtleText }}>{content.location.venueAddress}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: draft.colors.accent }} />
                  <div>
                    <p className="font-bold">{content.location.hoursTitle}</p>
                    <p style={{ color: subtleText }}>{content.location.hoursText}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Phone className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: draft.colors.accent }} />
                  <div>
                    <p className="font-bold">{content.location.phoneTitle}</p>
                    <p style={{ color: subtleText }}>{content.location.phoneDisplay}</p>
                  </div>
                </div>
              </div>
            </div>

            <div
              className="rounded-xl px-3 py-2 border text-[11px] font-semibold flex items-center gap-2"
              style={{
                backgroundColor: draft.colors.secondary,
                color: isLightHex(draft.colors.secondary) ? "#140C02" : "#FFFFFF",
                borderColor: `${draft.colors.accent}55`
              }}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: draft.colors.accent }} />
              <span className="truncate">{content.location.mapFooter}</span>
            </div>
          </div>
        )}

        {previewSection === "contact" && (
          <div className="relative z-10 space-y-3.5">
            <div className="text-center space-y-1">
              <h3 className="text-2xl font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.contact.titlePrefix}{" "}
                <span style={{ color: draft.colors.accent }}>{content.contact.titleHighlight}</span>
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: subtleText }}>
                {content.contact.subtitle}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-black uppercase text-center" style={{ fontFamily: headingFont }}>
                {content.contact.socialsTitlePrefix}{" "}
                <span style={{ color: draft.colors.accent }}>{content.contact.socialsTitleHighlight}</span>
              </p>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                {[
                  { label: "WhatsApp", val: content.contact.whatsappHandle },
                  { label: "Instagram", val: content.contact.instagramHandle },
                  { label: "TikTok", val: content.contact.tiktokHandle }
                ].map((net) => (
                  <div
                    key={net.label}
                    className="rounded-xl p-2 border"
                    style={{ backgroundColor: subtleCardBg, borderColor: subtleBorder }}
                  >
                    <p className="text-[9px] font-bold uppercase opacity-75">{net.label}</p>
                    <p className="text-[10px] font-extrabold truncate mt-0.5">{net.val}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Mini preview del modal de cortesía */}
            <div
              className="rounded-xl p-3 border space-y-1"
              style={{ backgroundColor: subtleCardBg, borderColor: `${draft.colors.accent}70` }}
            >
              <span
                className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider"
                style={{ color: draft.colors.accent }}
              >
                <MessageCircle className="w-3 h-3" />
                <span>{content.contact.courtesyModalBadge}</span>
              </span>
              <p className="text-sm font-black uppercase leading-tight" style={{ fontFamily: headingFont }}>
                {content.contact.courtesyModalTitle}
              </p>
              <p className="text-[11px] leading-snug" style={{ color: subtleText }}>
                {content.contact.courtesyModalDesc}
              </p>
            </div>

            {/* Pie de página */}
            <div
              className="pt-2.5 border-t text-center text-[10px]"
              style={{ borderColor: subtleBorder, color: subtleText }}
            >
              {content.contact.footerCopyright}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
