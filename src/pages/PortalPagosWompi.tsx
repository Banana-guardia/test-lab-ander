import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { db, sendPortalPaymentNotification } from "@/lib/firebase";
import { collection, onSnapshot, doc, serverTimestamp, addDoc } from "firebase/firestore";
import { PLANES_PAGO } from "@/lib/plans";
import {
  subscribeTournaments,
  isAthleteAssignedToTournament,
  type ClubTournament
} from "@/lib/tournamentsStore";
import {
  MIN_DOCUMENT_DIGITS,
  evaluatePaymentEligibility,
  findPendingPaymentNotificationForAthlete,
  lookupPublicAthleteByDocument,
  normalizeDocumentInput,
  type PendingPaymentValidationInfo,
  type PublicAthleteLookupItem
} from "@/lib/athleteLookup";
import { formatCurrency } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  CreditCard,
  ExternalLink,
  Search,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  MessageSquare,
  Check,
  Users,
  Calendar,
  Phone,
  Flame,
  Award,
  HeartHandshake,
  Trophy,
  MapPin,
  ArrowRight,
  Clock,
  Info,
  X,
  Navigation,
  Ticket,
  Sparkles,
  ShieldCheck
} from "lucide-react";
import { useSiteContent, useSiteTheme, useThemeAssets } from "@/context/ThemeContext";
import {
  SeasonalBackdrop,
  SeasonalLogoCrown,
  SeasonalTopFrame,
  getSeasonalHeroTagline
} from "@/components/SeasonalDecorations";
import { PublicAthleteNoveltyModal } from "@/components/PublicAthleteNoveltyModal";

export interface AthletePaymentRecord {
  id: string;
  name: string;
  documento: string;
  email: string;
  phone: string;
  plan: string;
  group: string;
  category: string;
  financialStatus: "Al día" | "Pago parcial" | "En mora";
  estadoPago: string;
  valorPendiente: number;
  valorAbonado: number;
  lastPaymentDate?: string;
  lastPaymentReference?: string;
}

export type PublicTournamentItem = ClubTournament;

interface ScheduleItem {
  levelTag: string;
  time: string;
  category: string;
}

interface DaySchedule {
  day: string;
  shortRange: string;
  items: ScheduleItem[];
}

const SCHEDULES: DaySchedule[] = [
  {
    day: "LUNES",
    shortRange: "4:00 PM – 8:00 PM",
    items: [
      { levelTag: "Iniciación", time: "4:00 PM – 5:30 PM", category: "INICIACIÓN MIXTA" },
      { levelTag: "Base", time: "5:30 PM – 7:00 PM", category: "FUNDAMENTACIÓN U15" },
      { levelTag: "Avanzado", time: "7:00 PM – 8:00 PM", category: "ESPECIALIZACIÓN" }
    ]
  },
  {
    day: "MARTES",
    shortRange: "5:00 PM – 10:00 PM",
    items: [
      { levelTag: "Femenino", time: "5:00 PM – 7:00 PM", category: "INFANTIL FEMENINO U15" },
      { levelTag: "Masculino", time: "7:00 PM – 8:30 PM", category: "TECNIFICACIÓN MASCULINA" },
      { levelTag: "Mayores", time: "8:30 PM – 10:00 PM", category: "MAYORES MASCULINOS" }
    ]
  },
  {
    day: "MIÉRCOLES",
    shortRange: "4:00 PM – 10:00 PM",
    items: [
      { levelTag: "Iniciación", time: "4:00 PM – 5:30 PM", category: "INICIACIÓN MIXTA" },
      { levelTag: "Femenino", time: "5:00 PM – 7:00 PM", category: "TECNIFICACIÓN FEMENINA" },
      { levelTag: "Base", time: "5:30 PM – 7:00 PM", category: "FUNDAMENTACIÓN U15" },
      { levelTag: "Juvenil", time: "6:30 PM – 8:30 PM", category: "MENORES Y JUVENIL FEMENINO U17" },
      { levelTag: "Mayores", time: "8:00 PM – 10:00 PM", category: "SUB-21 Y MAYORES FEMENINO" }
    ]
  },
  {
    day: "JUEVES",
    shortRange: "5:00 PM – 10:00 PM",
    items: [
      { levelTag: "Femenino", time: "5:00 PM – 7:00 PM", category: "INFANTIL FEMENINO U15" },
      { levelTag: "Masculino", time: "7:00 PM – 8:30 PM", category: "TECNIFICACIÓN MASCULINA" },
      { levelTag: "Mayores", time: "8:30 PM – 10:00 PM", category: "MAYORES MASCULINOS" }
    ]
  },
  {
    day: "VIERNES",
    shortRange: "5:00 PM – 10:00 PM",
    items: [
      { levelTag: "Femenino", time: "5:00 PM – 7:00 PM", category: "TECNIFICACIÓN FEMENINA" },
      { levelTag: "Juvenil", time: "6:30 PM – 8:30 PM", category: "MENORES Y JUVENIL FEMENINO U17" },
      { levelTag: "Mayores", time: "8:00 PM – 10:00 PM", category: "SUB-21 Y MAYORES FEMENINO" }
    ]
  },
  {
    day: "SÁBADO Y DOMINGO",
    shortRange: "7:00 AM – 12:00 PM",
    items: [
      { levelTag: "Base", time: "7:00 AM – 9:00 AM", category: "FUNDAMENTACIÓN SUB-18" },
      { levelTag: "Mixto", time: "9:00 AM – 10:30 AM", category: "FUNDAMENTACIÓN 2 MIXTA" },
      { levelTag: "Iniciación", time: "10:30 AM – 12:00 PM", category: "INICIACIÓN 2" }
    ]
  }
];

const PRICE_LIST = [
  {
    id: "basico",
    name: "Plan Básico",
    tag: "1 mes",
    classes: "8 clases",
    prontoPago: 95000,
    normal: 120000,
    athletesText: "1 deportista",
    isOnlinePayment: true
  },
  {
    id: "alfa",
    name: "Plan Alfa",
    tag: "1 mes",
    classes: "12 clases",
    prontoPago: 135000,
    normal: 150000,
    athletesText: "1 deportista",
    isOnlinePayment: false
  },
  {
    id: "beta",
    name: "Plan Beta",
    tag: "1 mes",
    classes: "16 clases",
    prontoPago: 155000,
    normal: 180000,
    athletesText: "1 deportista",
    isOnlinePayment: false
  },
  {
    id: "family",
    name: "Plan Family",
    tag: "1 mes",
    classes: "8 clases",
    prontoPago: 80000,
    normal: 120000,
    athletesText: "2 o más deportistas",
    isOnlinePayment: false,
    note: "Precio por cada deportista"
  },
  {
    id: "plus",
    name: "Plan Plus",
    tag: "2 meses",
    classes: "16 clases",
    prontoPago: 170000,
    normal: 200000,
    athletesText: "1 deportista",
    isOnlinePayment: false
  }
];

export type SpaceKey = "hero" | "informacion" | "horarios" | "precios" | "pagos" | "ubicacion" | "contacto";

const VALID_SPACES: SpaceKey[] = [
  "hero",
  "informacion",
  "horarios",
  "precios",
  "pagos",
  "ubicacion",
  "contacto"
];

const SPACES_NAV: { id: SpaceKey; label: string; shortLabel: string }[] = [
  { id: "hero", label: "Inicio", shortLabel: "Inicio" },
  { id: "informacion", label: "Información", shortLabel: "Info" },
  { id: "horarios", label: "Horarios", shortLabel: "Horarios" },
  { id: "precios", label: "Precios", shortLabel: "Precios" },
  { id: "pagos", label: "Pagos", shortLabel: "Pagos" },
  { id: "ubicacion", label: "Ubicación", shortLabel: "Mapa" },
  { id: "contacto", label: "Contacto", shortLabel: "Redes" }
];

const WHATSAPP_CLUB_NUMBER = "573054353865";
const WHATSAPP_DISPLAY = "305 435 3865";

/** Palabra de marca "SOUL" siempre estilizada en cursiva (italic) */
function SoulWord({ className = "" }: { className?: string }) {
  return (
    <span className={`italic font-sport font-black tracking-wide inline-block ${className}`}>
      SOUL
    </span>
  );
}

type PillVariant = "purple" | "black" | "gold";

interface PillCardProps {
  variant: PillVariant;
  weekday: string;
  dayNumber: string;
  month: string;
  title: string;
  modality: string;
  ageOrDetail: string;
  location?: string;
  priceLabel: string;
  onAction: () => void;
}

/** Tarjeta horizontal en formato píldora (3 variantes alternadas: Morado, Negro/Dorado y Dorado Metálico) */
function PillEventCard({
  variant,
  weekday,
  dayNumber,
  month,
  title,
  modality,
  ageOrDetail,
  location,
  priceLabel,
  onAction
}: PillCardProps) {
  const styles =
    variant === "purple"
      ? {
        card: "soul-pill-purple border border-[color:rgb(var(--color-primary-rgb)/0.55)] hover:border-[var(--color-accent)] text-[var(--color-on-primary)] shadow-[0_14px_38px_rgba(0,0,0,0.55)] hover:shadow-[0_18px_46px_rgb(var(--color-primary-rgb)/0.45)]",
        circle: "bg-black/45 border-2 border-[var(--color-accent)] text-white shadow-[inset_0_0_18px_rgb(var(--color-accent-rgb)/0.2)]",
        weekday: "text-[var(--color-accent)]",
        number: "text-white",
        month: "text-white/80",
        title: "text-[var(--color-on-primary)]",
        metaText: "text-[var(--color-on-primary)]/90",
        metaIcon: "text-[var(--color-accent)]",
        priceBtn:
          "soul-gold-gradient text-[var(--color-on-accent)] border border-white/40 shadow-[0_6px_22px_rgb(var(--color-accent-rgb)/0.4)]"
      }
      : variant === "black"
        ? {
          card: "soul-pill-black border border-[color:rgb(var(--color-accent-rgb)/0.6)] hover:border-[var(--color-accent)] text-[var(--color-text-primary)] shadow-[0_14px_38px_rgba(0,0,0,0.68)] hover:shadow-[0_18px_44px_rgb(var(--color-accent-rgb)/0.28)]",
          circle: "bg-black/65 border-2 border-[var(--color-accent)] text-white shadow-[inset_0_0_16px_rgb(var(--color-accent-rgb)/0.18)]",
          weekday: "text-[var(--color-accent)]",
          number: "text-white",
          month: "text-[var(--color-text-secondary)]",
          title: "text-[var(--color-text-primary)]",
          metaText: "text-[var(--color-text-secondary)]",
          metaIcon: "text-[var(--color-accent)]",
          priceBtn:
            "soul-pill-purple text-[var(--color-on-primary)] border border-[color:rgb(var(--color-accent-rgb)/0.7)] shadow-[0_6px_22px_rgb(var(--color-primary-rgb)/0.45)]"
        }
        : {
          card: "soul-pill-gold border border-white/55 hover:border-white text-[var(--color-on-accent)] shadow-[0_14px_38px_rgba(0,0,0,0.52)] hover:shadow-[0_18px_44px_rgb(var(--color-accent-rgb)/0.42)]",
          circle: "bg-[#140E05] border-2 border-white/70 text-[var(--color-accent)] shadow-[inset_0_0_16px_rgb(var(--color-accent-rgb)/0.22)]",
          weekday: "text-[var(--color-accent)]",
          number: "text-white",
          month: "text-[var(--color-accent)]/90",
          title: "text-[var(--color-on-accent)]",
          metaText: "text-[var(--color-on-accent)]/85",
          metaIcon: "text-[var(--color-on-accent)]",
          priceBtn:
            "bg-[#120F0B] hover:bg-[#231D15] text-[var(--color-accent)] border border-[#120F0B] shadow-[0_6px_20px_rgba(0,0,0,0.38)]"
        };

  return (
    <div
      className={`group relative rounded-[30px] sm:rounded-full px-4 py-4 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row items-center justify-between gap-4 sm:gap-5 transition-all duration-300 hover:-translate-y-1 ${styles.card}`}
    >
      {/* Izquierda: Insignia circular de fecha */}
      <div
        className={`w-20 h-20 sm:w-[86px] sm:h-[86px] rounded-full flex flex-col items-center justify-center shrink-0 leading-none ${styles.circle}`}
      >
        <span className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.16em] ${styles.weekday}`}>
          {weekday}
        </span>
        <span className={`font-sport font-black text-3xl sm:text-[34px] leading-none my-0.5 ${styles.number}`}>
          {dayNumber}
        </span>
        <span className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.16em] ${styles.month}`}>
          {month}
        </span>
      </div>

      {/* Centro: Título en negrita/mayúsculas + fila con iconos y datos clave */}
      <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5 px-1">
        <h3
          className={`font-sport font-black uppercase tracking-wide text-2xl sm:text-[28px] leading-[1.02] ${styles.title}`}
        >
          {title}
        </h3>
        <div
          className={`flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs sm:text-sm font-semibold ${styles.metaText}`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Flame className={`w-3.5 h-3.5 shrink-0 ${styles.metaIcon}`} />
            <span>{modality}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className={`w-3.5 h-3.5 shrink-0 ${styles.metaIcon}`} />
            <span>{ageOrDetail}</span>
          </span>
          {location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className={`w-3.5 h-3.5 shrink-0 ${styles.metaIcon}`} />
              <span>{location}</span>
            </span>
          )}
        </div>
      </div>

      {/* Derecha: Botón / etiqueta píldora de alto contraste para el precio */}
      <button
        type="button"
        onClick={onAction}
        className={`w-full sm:w-auto shrink-0 rounded-full px-6 py-3 sm:py-3.5 font-extrabold text-base sm:text-lg tracking-wide inline-flex items-center justify-center gap-2 transition-all duration-200 hover:scale-[1.03] active:scale-[0.99] ${styles.priceBtn}`}
      >
        <Ticket className="w-4 h-4 shrink-0" />
        <span>{priceLabel}</span>
      </button>
    </div>
  );
}

/** Marca oficial "estilosoul" escrita siempre en letra cursiva elegante y legible */
function EstiloSoul({
  withHash = false,
  text,
  className = ""
}: {
  withHash?: boolean;
  text?: string;
  className?: string;
}) {
  const raw = (text || "").trim();
  const display = raw || (withHash ? "#estilosoul" : "estilosoul");
  return (
    <span className={`font-estilosoul inline-block normal-case ${className}`}>
      {display}
    </span>
  );
}

/** Íconos SVG planos y limpios para redes sociales (WhatsApp, Instagram y TikTok) */
function WhatsAppIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.14.11-1.84-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.6-.37.8-.37.2 0 .4 0 .58.01.19.01.44-.07.69.53.25.61.86 2.1.94 2.25.08.15.13.33.02.53-.1.2-.15.33-.3.5-.15.17-.32.39-.45.52-.15.15-.31.31-.13.61.18.3.79 1.3 1.7 2.11 1.17 1.04 2.15 1.37 2.45 1.52.3.15.48.13.66-.08.18-.2.76-.89.96-1.19.2-.3.4-.25.68-.15.28.1 1.77.84 2.07.99.3.15.5.22.58.35.07.12.07.72-.17 1.4z" />
    </svg>
  );
}

function InstagramIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5zm9.5 1.45a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z" />
    </svg>
  );
}

function TikTokIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.04-.1z" />
    </svg>
  );
}

const SOCIAL_LINKS = [
  {
    name: "WhatsApp",
    handle: WHATSAPP_DISPLAY,
    href: `https://wa.me/${WHATSAPP_CLUB_NUMBER}?text=${encodeURIComponent(
      "Hola estilosoul, quiero recibir información sobre inscripciones y clases de voleibol."
    )}`,
    icon: WhatsAppIcon
  },
  {
    name: "Instagram",
    handle: "@soulvolleyball_",
    href: "https://www.instagram.com/soulvolleyball_?utm_source=ig_web_button_share_sheet&fqnt=ZDNlZDc0MzIxNw==",
    icon: InstagramIcon
  },
  {
    name: "TikTok",
    handle: "@clubsoulvolleyball",
    href: "https://www.tiktok.com/@clubsoulvolleyball?is_from_webapp=1&sender_device=pc",
    icon: TikTokIcon
  }
];

function resolveInitialSpace(forcedInitialSpace?: SpaceKey): SpaceKey {
  if (typeof window === "undefined") return forcedInitialSpace || "hero";
  const pathLower = window.location.pathname.toLowerCase();
  // Acceso directo garantizado cuando se entra por /pagos o /portal-pagos
  if (
    forcedInitialSpace === "pagos" ||
    pathLower === "/pagos" ||
    pathLower.startsWith("/pagos/") ||
    pathLower.includes("portal-pagos")
  ) {
    return "pagos";
  }
  const hash = window.location.hash.replace("#", "").toLowerCase();
  if (VALID_SPACES.includes(hash as SpaceKey)) {
    return hash as SpaceKey;
  }
  return forcedInitialSpace || "hero";
}

export default function PortalPagosWompi({ initialSpace }: { initialSpace?: SpaceKey } = {}) {
  const location = useLocation();
  const { activeTheme, isPreviewMode, clearPreview, activateTheme } = useSiteTheme();
  const themeAssets = useThemeAssets();
  const siteContent = useSiteContent();

  const resolvedWhatsappDigits = useMemo(() => {
    const rawDigits = (siteContent.contact.whatsappHandle || "").replace(/\D/g, "");
    if (!rawDigits) return WHATSAPP_CLUB_NUMBER;
    if (rawDigits.length === 10 && rawDigits.startsWith("3")) return `57${rawDigits}`;
    return rawDigits;
  }, [siteContent.contact.whatsappHandle]);

  const socialLinks = useMemo(() => {
    const igHandle = siteContent.contact.instagramHandle.trim() || "@soulvolleyball_";
    const igUser = igHandle.replace(/^@+/, "");
    const ttHandle = siteContent.contact.tiktokHandle.trim() || "@clubsoulvolleyball";
    const ttUser = ttHandle.replace(/^@+/, "");

    return [
      {
        name: "WhatsApp",
        handle: siteContent.contact.whatsappHandle,
        href: `https://wa.me/${resolvedWhatsappDigits}?text=${encodeURIComponent(
          "Hola estilosoul, quiero recibir información sobre inscripciones y clases de voleibol."
        )}`,
        icon: WhatsAppIcon
      },
      {
        name: "Instagram",
        handle: igHandle,
        href:
          igUser.toLowerCase() === "soulvolleyball_"
            ? SOCIAL_LINKS[1].href
            : `https://www.instagram.com/${encodeURIComponent(igUser)}`,
        icon: InstagramIcon
      },
      {
        name: "TikTok",
        handle: ttHandle,
        href:
          ttUser.toLowerCase() === "clubsoulvolleyball"
            ? SOCIAL_LINKS[2].href
            : `https://www.tiktok.com/@${encodeURIComponent(ttUser)}`,
        icon: TikTokIcon
      }
    ];
  }, [
    resolvedWhatsappDigits,
    siteContent.contact.instagramHandle,
    siteContent.contact.tiktokHandle,
    siteContent.contact.whatsappHandle
  ]);

  const dynamicHeroTopBanner = useMemo(() => {
    if (activeTheme.content?.hero?.topBanner?.trim()) {
      return siteContent.hero.topBanner;
    }
    return getSeasonalHeroTagline(activeTheme.decorationEffect, activeTheme.name);
  }, [
    activeTheme.content?.hero?.topBanner,
    activeTheme.decorationEffect,
    activeTheme.name,
    siteContent.hero.topBanner
  ]);
  const [activeSpace, setActiveSpace] = useState<SpaceKey>(() => resolveInitialSpace(initialSpace));
  const [paymentSubTab, setPaymentSubTab] = useState<"mensualidades" | "torneos">(() => {
    if (typeof window === "undefined") return "mensualidades";
    const params = new URLSearchParams(window.location.search);
    return params.get("tab") === "torneos" || Boolean(params.get("torneo")) ? "torneos" : "mensualidades";
  });
  const [highlightedTournamentId, setHighlightedTournamentId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("torneo");
  });

  // Verificación privada por número de documento completo del deportista (jamás lista ni sugiere otros afiliados)
  const [documentInput, setDocumentInput] = useState<string>("");
  const [verifiedDocument, setVerifiedDocument] = useState<string>("");
  const [searchingAthletes, setSearchingAthletes] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [selectedAthlete, setSelectedAthlete] = useState<PublicAthleteLookupItem | null>(null);
  const [pendingValidation, setPendingValidation] = useState<PendingPaymentValidationInfo | null>(null);

  const [tournaments, setTournaments] = useState<PublicTournamentItem[]>([]);
  const [, setCustomPlanesLinks] = useState<Record<string, string>>(PLANES_PAGO);

  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error" | "info";
    title: string;
    description: string;
  } | null>(null);

  const COURTESY_TRAINING_TIME_OPTIONS = [
    { value: "0 a 6 meses", label: "0 a 6 meses — Fundamentación", nivel: "Fundamentación" },
    { value: "6 meses a 1 año", label: "6 meses a 1 año — Tecnificación", nivel: "Tecnificación" },
    { value: "1 año a 1.5 años", label: "1 año a 1.5 años — Perfeccionamiento", nivel: "Perfeccionamiento" },
    { value: "1.5 a 2 años", label: "1.5 a 2 años — Selección Juvenil", nivel: "Selección Juvenil" }
  ] as const;

  // Modal de Agendar Clase de Cortesía
  const [courtesyModalOpen, setCourtesyModalOpen] = useState<boolean>(false);
  // Modal de Reporte de Novedades / Solicitud de Retiro y Carta de Libertad
  const [noveltyModalOpen, setNoveltyModalOpen] = useState<boolean>(false);
  const [courtesySaving, setCourtesySaving] = useState<boolean>(false);
  const [courtesySaved, setCourtesySaved] = useState<boolean>(false);
  const [courtesyForm, setCourtesyForm] = useState({
    nombre: "",
    telefono: "",
    edad: "",
    tiempoEntrenando: "0 a 6 meses",
    nivel: "Fundamentación",
    diaPreferido: "Lunes / Miércoles (Tarde)"
  });

  const navigateToSpace = (space: SpaceKey) => {
    setActiveSpace(space);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${space}`);
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  };

  useEffect(() => {
    const pathLower = location.pathname.toLowerCase();
    if (
      initialSpace === "pagos" ||
      pathLower === "/pagos" ||
      pathLower.startsWith("/pagos/") ||
      pathLower.includes("portal-pagos")
    ) {
      setActiveSpace("pagos");
    }
  }, [initialSpace, location.pathname]);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace("#", "").toLowerCase();
      if (VALID_SPACES.includes(hash as SpaceKey)) {
        setActiveSpace(hash as SpaceKey);
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  // 1. Cargar configuración de Firestore (`configuracion/planes_pago`) en tiempo real
  useEffect(() => {
    const unsubConfig = onSnapshot(
      doc(db, "configuracion", "planes_pago"),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as Record<string, string>;
          setCustomPlanesLinks((prev) => ({ ...prev, ...data }));
        }
      },
      (err) => {
        console.warn("Nota: No se encontró configuracion/planes_pago en Firestore, usando constantes locales:", err);
      }
    );
    return () => unsubConfig();
  }, []);

  // 1b. Sincronizar en tiempo real ÚNICAMENTE los torneos activos desde Admin (Firestore + LocalStorage + BroadcastChannel)
  useEffect(() => {
    return subscribeTournaments((all) => {
      setTournaments(all.filter((t) => t.active));
    });
  }, []);

  // 1c. Abrir directamente la pestaña de Torneos si llegan desde un enlace de cobro (/pagos?tab=torneos&torneo=ID)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get("tab");
    const torneoParam = params.get("torneo");
    if (tabParam === "torneos" || torneoParam) {
      setActiveSpace("pagos");
      setPaymentSubTab("torneos");
      if (torneoParam) setHighlightedTournamentId(torneoParam);
    }
  }, [location.search]);

  // Ordenar torneos activos priorizando el torneo enlazado y los torneos donde el deportista verificado está convocado
  const orderedTournaments = useMemo(() => {
    return [...tournaments].sort((a, b) => {
      if (highlightedTournamentId) {
        if (a.id === highlightedTournamentId && b.id !== highlightedTournamentId) return -1;
        if (b.id === highlightedTournamentId && a.id !== highlightedTournamentId) return 1;
      }
      if (selectedAthlete) {
        const aAssigned = isAthleteAssignedToTournament(a, selectedAthlete);
        const bAssigned = isAthleteAssignedToTournament(b, selectedAthlete);
        if (aAssigned && !bAssigned) return -1;
        if (!aAssigned && bAssigned) return 1;
      }
      return 0;
    });
  }, [tournaments, highlightedTournamentId, selectedAthlete]);

  const openTournamentPaymentSection = (tournamentId?: string) => {
    if (tournamentId) setHighlightedTournamentId(tournamentId);
    setPaymentSubTab("torneos");
    navigateToSpace("pagos");
  };

  // 2. Consulta estricta y privada por NÚMERO DE DOCUMENTO COMPLETO del deportista
  const handleLookupByDocument = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanDoc = normalizeDocumentInput(documentInput);

    if (cleanDoc.length < MIN_DOCUMENT_DIGITS) {
      setSelectedAthlete(null);
      setVerifiedDocument("");
      setLookupError(
        `Ingresa el número de documento completo del deportista (mínimo ${MIN_DOCUMENT_DIGITS} dígitos, sin puntos ni espacios).`
      );
      return;
    }

    setSearchingAthletes(true);
    setLookupError(null);
    setStatusMessage(null);
    try {
      const match = await lookupPublicAthleteByDocument(cleanDoc);
      if (match) {
        setSelectedAthlete(match);
        setVerifiedDocument(cleanDoc);
        setLookupError(null);
      } else {
        setSelectedAthlete(null);
        setVerifiedDocument("");
        setLookupError(
          "No encontramos ningún deportista registrado con ese número de documento completo. Verifica los dígitos (sin puntos ni espacios) o contáctanos por WhatsApp."
        );
      }
    } catch {
      setSelectedAthlete(null);
      setVerifiedDocument("");
      setLookupError("No fue posible consultar tu documento en este momento. Inténtalo nuevamente.");
    } finally {
      setSearchingAthletes(false);
    }
  };

  const handleClearDocumentLookup = () => {
    setDocumentInput("");
    setVerifiedDocument("");
    setSelectedAthlete(null);
    setLookupError(null);
    setStatusMessage(null);
  };

  // Regla única de elegibilidad y monto seguro (Al día -> bloqueado, En mora -> SIN Pronto Pago)
  const paymentEligibility = useMemo(
    () => evaluatePaymentEligibility(selectedAthlete),
    [selectedAthlete]
  );

  const currentPlanInfo = paymentEligibility.planInfo;
  const totalAmount: number = paymentEligibility.payableAmount;

  const OFFICIAL_NEQUI_WOMPI_URL = "https://checkout.nequi.wompi.co/l/VPOS_1Bc0Ii";

  const [paymentModalData, setPaymentModalData] = useState<{
    open: boolean;
    amount: number;
    conceptLabel: string;
    targetUrl: string;
    copiedAgain: boolean;
    notificationRef?: string;
  } | null>(null);

  const copyPlainAmountToClipboard = async (rawAmount: number): Promise<boolean> => {
    const plainDigits = String(Math.round(Number(rawAmount) || 0)).replace(/[^0-9]/g, "");
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(plainDigits);
        return true;
      }
    } catch {
      // Fallback para navegadores móviles
    }

    try {
      const textArea = document.createElement("textarea");
      textArea.value = plainDigits;
      textArea.setAttribute("readonly", "");
      textArea.style.position = "fixed";
      textArea.style.top = "-9999px";
      textArea.style.left = "-9999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      textArea.setSelectionRange(0, plainDigits.length);
      document.execCommand("copy");
      document.body.removeChild(textArea);
      return true;
    } catch (err) {
      console.warn("No se pudo copiar automáticamente al portapapeles:", err);
      return false;
    }
  };

  const handleOpenWompi = async (
    customAmount?: number,
    customLabel?: string,
    customUrl?: string,
    tournamentMeta?: { id: string; name: string }
  ) => {
    const isMonthlyPayment = typeof customAmount !== "number";
    const cleanVerifiedDoc = normalizeDocumentInput(verifiedDocument);

    // Validación estricta: exigir el número de documento completo del deportista antes de cualquier pago
    if (!selectedAthlete || cleanVerifiedDoc.length < MIN_DOCUMENT_DIGITS) {
      setStatusMessage({
        type: "error",
        title: "Número de documento completo requerido",
        description:
          "Para realizar cualquier pago (mensualidad o torneo), primero ingresa y consulta el número de documento completo del deportista."
      });
      return;
    }

    // Validación estricta de torneos: el pago solo se permite si el torneo está actualmente ACTIVO
    if (tournamentMeta) {
      const stillActive = tournaments.some((t) => t.id === tournamentMeta.id && t.active);
      if (!stillActive) {
        setStatusMessage({
          type: "error",
          title: "Torneo no disponible para pago",
          description:
            "Este torneo ya no se encuentra activo. Solo es posible pagar inscripciones de torneos activos."
        });
        return;
      }
    }

    // Validación estricta de negocio: bloquear pagos de mensualidad si está Al día o monto <= 0
    if (isMonthlyPayment && (!paymentEligibility.canPayMonthly || totalAmount <= 0)) {
      setStatusMessage({
        type: "info",
        title: "No tienes mensualidades pendientes por pagar",
        description:
          "Tu estado de cuenta figura Al día. Si deseas confirmar una fecha de corte o abono futuro, contáctanos por WhatsApp."
      });
      return;
    }

    const amountToCopy = isMonthlyPayment ? paymentEligibility.payableAmount : customAmount;
    const baseLabel =
      tournamentMeta
        ? `Inscripción Torneo: ${tournamentMeta.name}`
        : customLabel ||
          `${selectedAthlete.plan} — ${selectedAthlete.financialStatus} (${paymentEligibility.canUseProntoPago ? "Pronto Pago" : "Tarifa Plena / Saldo Pendiente"
          })`;
    const label = `${baseLabel} • Doc. ${cleanVerifiedDoc}`;
    const targetUrl = customUrl || OFFICIAL_NEQUI_WOMPI_URL;

    const openedWindow = window.open(targetUrl, "_blank");
    if (openedWindow) {
      openedWindow.opener = null;
    }

    await copyPlainAmountToClipboard(amountToCopy);

    let notificationRef: string | undefined;
    try {
      const res = await sendPortalPaymentNotification({
        athleteName: selectedAthlete.name,
        athleteId: selectedAthlete.id,
        athleteDocument: cleanVerifiedDoc,
        amount: amountToCopy,
        concept: label,
        paymentMethod: "Nequi / Wompi (Por revisar)",
        source: tournamentMeta ? "portal_pagos_torneo" : "portal_pagos_wompi",
        tournamentId: tournamentMeta?.id,
        tournamentName: tournamentMeta?.name
      });
      notificationRef = res.reference;
      setPendingValidation({
        reference: res.reference,
        date: res.dateLabel,
        amount: amountToCopy,
        concept: label
      });
    } catch (err) {
      console.warn("Aviso al enviar notificación de pago:", err);
    }

    setPaymentModalData({
      open: true,
      amount: amountToCopy,
      conceptLabel: label,
      targetUrl,
      copiedAgain: false,
      notificationRef
    });
  };

  // Sincronizar si el deportista seleccionado tiene un pago pendiente por revisión de Tesorería
  useEffect(() => {
    if (!selectedAthlete || selectedAthlete.financialStatus === "Al día") {
      setPendingValidation(null);
      return;
    }
    setPendingValidation(
      findPendingPaymentNotificationForAthlete(selectedAthlete.id, selectedAthlete.name)
    );
  }, [selectedAthlete]);

  // Botón claro de WhatsApp dirigido siempre a la tesorería oficial del Club SOUL (jamás al teléfono del estudiante)
  const handleContactClubWhatsApp = () => {
    if (!selectedAthlete) return;
    const docTag = verifiedDocument ? ` — Doc. ${verifiedDocument}` : "";
    const msg = paymentEligibility.isUpToDate
      ? `Hola Club SOUL, soy ${selectedAthlete.name}${docTag} (Plan ${selectedAthlete.plan}). Consulté mi cuenta en el Portal de Pagos y aparezco "Al día"; quisiera realizar una consulta sobre mi estado o paz y salvo.`
      : `Hola Club SOUL, soy ${selectedAthlete.name}${docTag} (Plan ${selectedAthlete.plan}, estado: ${selectedAthlete.financialStatus}). Adjunto comprobante / consulto el pago de mi saldo pendiente por ${formatCurrency(
        paymentEligibility.payableAmount
      )} COP para su verificación.`;

    const opened = window.open(
      `https://wa.me/${WHATSAPP_CLUB_NUMBER}?text=${encodeURIComponent(msg)}`,
      "_blank"
    );
    if (opened) opened.opener = null;
  };

  // Guardar solicitud de Clase de Cortesía en su colección independiente (`clases_cortesia`)
  const handleSubmitCourtesy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courtesyForm.nombre.trim() || !courtesyForm.telefono.trim()) return;

    setCourtesySaving(true);
    const createdIso = new Date().toISOString();
    const localId = `cortesia-${Date.now()}`;
    const baseData = {
      nombre: courtesyForm.nombre.trim(),
      telefono: courtesyForm.telefono.trim(),
      edad: courtesyForm.edad ? Number(courtesyForm.edad) : null,
      tiempoEntrenando: courtesyForm.tiempoEntrenando,
      nivel: courtesyForm.nivel,
      diaPreferido: courtesyForm.diaPreferido,
      sede: "Parque del Country Sur",
      estado: "Pendiente",
      origen: "landing_estilosoul",
      fecha_creacion_iso: createdIso
    };

    let savedId = localId;
    try {
      const docRef = await addDoc(collection(db, "clases_cortesia"), {
        ...baseData,
        fecha_creacion: serverTimestamp()
      });
      savedId = docRef.id;
    } catch (err) {
      console.warn("Guardando clase de cortesía en respaldo local:", err);
    }

    const recordForLocal = { ...baseData, id: savedId, fecha_creacion: createdIso };
    try {
      const existing = JSON.parse(localStorage.getItem("soul_local_clases_cortesia") || "[]");
      const deduped = existing.filter((r: any) => r?.id !== savedId);
      deduped.unshift(recordForLocal);
      localStorage.setItem("soul_local_clases_cortesia", JSON.stringify(deduped));
      window.dispatchEvent(new Event("soul-cortesias-updated"));
    } catch {
      // ignore storage errors
    }

    try {
      const bc = new BroadcastChannel("soul-clases-cortesia");
      bc.postMessage({ type: "new-cortesia", cortesia: recordForLocal });
      bc.close();
    } catch {
      // ignore BroadcastChannel errors
    }

    setCourtesySaving(false);
    setCourtesySaved(true);
  };

  const courtesyWhatsAppHref = useMemo(() => {
    const msg = [
      "Hola #estilosoul, quiero agendar mi clase de cortesía gratuita.",
      courtesyForm.nombre ? `Nombre: ${courtesyForm.nombre}` : "",
      courtesyForm.edad ? `Edad: ${courtesyForm.edad} años` : "",
      `Tiempo entrenando: ${courtesyForm.tiempoEntrenando} (${courtesyForm.nivel})`,
      `Horario preferido: ${courtesyForm.diaPreferido}`
    ]
      .filter(Boolean)
      .join("\n");
    return `https://wa.me/${WHATSAPP_CLUB_NUMBER}?text=${encodeURIComponent(msg)}`;
  }, [courtesyForm]);

  /** Bloque reutilizable de Redes Sociales oficiales (WhatsApp, Instagram y TikTok) */
  const renderSocialLinksGrid = () => (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 w-full">
      {socialLinks.map((social, idx) => {
        const Icon = social.icon;
        const variantClass =
          idx % 3 === 0
            ? "soul-pill-purple border border-purple-300/35 hover:border-[var(--color-accent)] text-white"
            : idx % 3 === 1
              ? "soul-pill-black border border-[color:rgb(var(--color-accent-rgb)/0.6)] hover:border-[#FAE495] text-white"
              : "soul-pill-gold border border-[#FFF3C4]/80 hover:border-white text-[#140C02]";
        const isGold = idx % 3 === 2;
        return (
          <a
            key={social.name}
            href={social.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center gap-4 px-5 py-4 rounded-full shadow-[0_12px_30px_rgba(0,0,0,0.45)] transition-all duration-300 hover:-translate-y-1 group ${variantClass}`}
          >
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 border ${isGold
                ? "bg-[#140E05] text-[var(--color-accent)] border-[#FFF3C4]/60"
                : "bg-[#120D1B]/80 text-[var(--color-accent)] border-[color:rgb(var(--color-accent-rgb)/0.5)]"
                }`}
            >
              <Icon className="w-5 h-5" />
            </div>
            <div className="text-left min-w-0">
              <span className="block font-sport font-black uppercase text-xl tracking-wide leading-none">
                {social.name}
              </span>
              <span
                className={`block text-xs sm:text-sm font-semibold truncate mt-1 ${isGold ? "text-[#2A1B05]" : "text-zinc-300"
                  }`}
              >
                {social.handle}
              </span>
            </div>
          </a>
        );
      })}
    </div>
  );

  /** Bloque reutilizable de Ubicación y Mapa */
  const renderLocationBlock = () => (
    <div
      id="ubicacion-club"
      className="rounded-[32px] soul-pill-black text-white border border-[color:rgb(var(--color-accent-rgb)/0.55)] shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden grid grid-cols-1 lg:grid-cols-12"
    >
      {/* Datos de Ubicación */}
      <div className="lg:col-span-5 p-7 sm:p-10 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-[color:rgb(var(--color-accent-rgb)/0.3)] text-left">
        <div className="space-y-5">
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-purple-950/80 border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] text-xs font-extrabold uppercase tracking-widest">
            <MapPin className="w-3.5 h-3.5" />
            <span>{siteContent.location.cardBadge}</span>
          </span>

          <h3 className="font-sport font-black uppercase text-4xl sm:text-5xl text-white tracking-tight leading-[0.95]">
            {siteContent.location.cardTitle}
          </h3>

          <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
            {siteContent.location.cardDesc}
          </p>

          <div className="space-y-3.5 pt-2">
            <div className="flex items-start gap-4 p-4 rounded-2xl bg-[#1A1426]/80 border border-purple-400/25">
              <MapPin className="w-5 h-5 text-[var(--color-accent)] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-base text-white">
                  {siteContent.location.venueTitle}
                </p>
                <p className="text-sm text-zinc-300 mt-0.5">
                  {siteContent.location.venueAddress}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 p-4 rounded-2xl bg-[#1A1426]/80 border border-purple-400/25">
              <Clock className="w-5 h-5 text-[var(--color-accent)] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-base text-white">{siteContent.location.hoursTitle}</p>
                <p className="text-sm text-zinc-300 mt-0.5">
                  {siteContent.location.hoursText}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 p-4 rounded-2xl bg-[#1A1426]/80 border border-purple-400/25">
              <Phone className="w-5 h-5 text-[var(--color-accent)] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-base text-white">{siteContent.location.phoneTitle}</p>
                <p className="text-sm text-zinc-300 mt-0.5">{siteContent.location.phoneDisplay}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <a
            href="https://www.google.com/maps/search/?api=1&query=Parque+Country+Sur+Bogota+Colombia"
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/80 font-extrabold text-base shadow-[0_6px_20px_rgba(212,175,55,0.35)] transition-transform hover:-translate-y-0.5"
          >
            <Navigation className="w-4 h-4" />
            <span>Abrir Google Maps</span>
          </a>

          <a
            href={`https://wa.me/${resolvedWhatsappDigits}?text=${encodeURIComponent(
              "Hola estilosoul, ¿me compartes la ubicación exacta de la cancha para hoy?"
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-purple-950/80 border border-[color:rgb(var(--color-accent-rgb)/0.6)] text-[var(--color-accent)] hover:bg-purple-900 font-bold text-base transition-colors"
          >
            <span>Cómo llegar</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>

      {/* Mapa Interactivo Embebido */}
      <div className="lg:col-span-7 flex flex-col bg-[#120E1A] min-h-[360px] lg:min-h-[460px]">
        <iframe
          title="Mapa de Ubicación Club de Voleibol SOUL - Parque del Country Sur, Bogotá"
          src="https://maps.google.com/maps?q=Parque%20Country%20Sur%20Bogota%20Colombia&t=&z=16&ie=UTF8&iwloc=&output=embed"
          className="w-full flex-1 min-h-[340px] border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
        <div className="px-6 py-4 bg-[#0D0A14] border-t border-[color:rgb(var(--color-accent-rgb)/0.3)] flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-300">
          <span className="font-semibold text-white">
            {siteContent.location.mapFooter}
          </span>
          <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-xl text-[var(--color-accent)]" />
        </div>
      </div>
    </div>
  );

  /** Diseño normal por defecto del club: Estética deportiva SOUL sobre Mármol Beige
   *  (Si el administrador personalizó los colores del tema base en Galería de Diseños,
   *  cambia automáticamente al motor dinámico CSS para reflejar sus colores en vivo). */
  const hasDefaultBeigePalette =
    activeTheme.colors.background.toUpperCase() === "#EDE3D2" &&
    activeTheme.colors.primary.toUpperCase() === "#8A0F24" &&
    activeTheme.colors.accent.toUpperCase() === "#E11D48";

  const isBeigeMarbleDefault =
    (activeTheme.id === "base-club" || Boolean(activeTheme.isDefault)) &&
    (activeTheme.decorationEffect || "none") === "none" &&
    hasDefaultBeigePalette;

  if (isBeigeMarbleDefault) {
    const beigeBgUrl = themeAssets.backgroundPatternUrl?.trim() || "/bg-soul-marble-beige.jpg";
    const usesLegacyRedMarbleFile = beigeBgUrl.toLowerCase().includes("bg-soul-official");

    const renderBeigeSocialLinksGrid = () => (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 w-full">
        {socialLinks.map((social) => {
          const Icon = social.icon;
          return (
            <a
              key={social.name}
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-4 px-5 py-4 rounded-none bg-[#6E1225] border-2 border-[#140B0D] text-[#FFFFFF] hover:bg-[#140B0D] hover:border-[#8A0F24] sport-btn-shadow group"
            >
              <div className="w-12 h-12 rounded-none bg-[#140B0D] border border-[#8A0F24] text-[#FFFFFF] group-hover:bg-[#8A0F24] flex items-center justify-center shrink-0 transition-colors">
                <Icon className="w-6 h-6" />
              </div>
              <div className="text-left min-w-0">
                <span className="block font-sport font-black italic uppercase text-2xl tracking-wide leading-none">
                  {social.name}
                </span>
                <span className="block text-sm text-[#DDD4C4] font-semibold truncate mt-1">
                  {social.handle}
                </span>
              </div>
            </a>
          );
        })}
      </div>
    );

    const renderBeigeLocationBlock = () => (
      <div
        id="ubicacion-club"
        className="rounded-none bg-[#6E1225] text-[#F5F2EB] border-[3px] border-[#140B0D] sport-card-shadow overflow-hidden grid grid-cols-1 lg:grid-cols-12"
      >
        <div className="lg:col-span-5 p-7 sm:p-10 flex flex-col justify-between gap-6 border-b-[3px] lg:border-b-0 lg:border-r-[3px] border-[#140B0D] text-left">
          <div className="space-y-5">
            <span className="inline-block -skew-x-12 px-4 py-1.5 bg-[#140B0D] border-l-4 border-[#D91E3E] text-[#FFFFFF] font-sport font-extrabold text-sm uppercase tracking-widest">
              <span className="inline-block skew-x-12">{siteContent.location.cardBadge}</span>
            </span>

            <h3 className="font-sport font-black italic uppercase text-4xl sm:text-5xl text-[#FFFFFF] tracking-tight leading-[0.95]">
              {siteContent.location.cardTitle}
            </h3>

            <p className="text-base sm:text-lg text-[#E5E0D8] leading-relaxed">
              {siteContent.location.cardDesc}
            </p>

            <div className="space-y-3.5 pt-2">
              <div className="flex items-start gap-4 p-4 rounded-none bg-[#140B0D]/80 border-l-4 border-[#D91E3E]">
                <MapPin className="w-6 h-6 text-[#FFFFFF] shrink-0 mt-0.5" />
                <div>
                  <p className="font-sport font-extrabold uppercase tracking-wide text-lg text-[#FFFFFF]">
                    {siteContent.location.venueTitle}
                  </p>
                  <p className="text-sm sm:text-base text-[#DDD4C4] mt-0.5">
                    {siteContent.location.venueAddress}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-none bg-[#140B0D]/80 border-l-4 border-[#D91E3E]">
                <Clock className="w-6 h-6 text-[#FFFFFF] shrink-0 mt-0.5" />
                <div>
                  <p className="font-sport font-extrabold uppercase tracking-wide text-lg text-[#FFFFFF]">
                    {siteContent.location.hoursTitle}
                  </p>
                  <p className="text-sm sm:text-base text-[#DDD4C4] mt-0.5">
                    {siteContent.location.hoursText}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-none bg-[#140B0D]/80 border-l-4 border-[#D91E3E]">
                <Phone className="w-6 h-6 text-[#FFFFFF] shrink-0 mt-0.5" />
                <div>
                  <p className="font-sport font-extrabold uppercase tracking-wide text-lg text-[#FFFFFF]">
                    {siteContent.location.phoneTitle}
                  </p>
                  <p className="text-sm sm:text-base text-[#DDD4C4] mt-0.5">{siteContent.location.phoneDisplay}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <a
              href="https://www.google.com/maps/search/?api=1&query=Parque+Country+Sur+Bogota+Colombia"
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-none bg-[#FBF7F0] text-[#140B0D] border-2 border-[#140B0D] hover:bg-[#140B0D] hover:text-[#FFFFFF] font-sport font-black italic uppercase tracking-wider text-xl sport-btn-shadow"
            >
              <Navigation className="w-5 h-5" />
              <span>Abrir Google Maps</span>
            </a>

            <a
              href={`https://wa.me/${resolvedWhatsappDigits}?text=${encodeURIComponent(
                "Hola estilosoul, ¿me compartes la ubicación exacta de la cancha para hoy?"
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-none bg-[#140B0D] border-2 border-[#FBF7F0]/40 text-[#FFFFFF] hover:bg-[#8A0F24] font-sport font-black italic uppercase tracking-wider text-xl transition-colors"
            >
              <span>Cómo llegar</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col bg-[#6C1427]/90 min-h-[360px] lg:min-h-[460px]">
          <iframe
            title="Mapa de Ubicación Club de Voleibol SOUL - Parque del Country Sur, Bogotá"
            src="https://maps.google.com/maps?q=Parque%20Country%20Sur%20Bogota%20Colombia&t=&z=16&ie=UTF8&iwloc=&output=embed"
            className="w-full flex-1 min-h-[340px] border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          <div className="px-6 py-4 bg-[#4D0C1A] border-t border-[#963146]/65 flex flex-wrap items-center justify-between gap-2 text-sm text-[#DDD4C4]">
            <span className="font-semibold text-[#F5F2EB]">
              {siteContent.location.mapFooter}
            </span>
            <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-xl text-[#DDD4C4]" />
          </div>
        </div>
      </div>
    );

    return (
      <div
        data-theme-effect="none"
        data-soul-default="beige-marble"
        className="font-landing w-full min-h-screen flex flex-col bg-[#EDE3D2] text-[#231417] selection:bg-[#7A1328] selection:text-[#FFFFFF] relative overflow-x-hidden"
      >
        {/* Fondo Mármol Beige Oficial por Defecto */}
        <div
          className="fixed inset-0 pointer-events-none z-0"
          style={
            usesLegacyRedMarbleFile
              ? {
                backgroundImage: `url('${beigeBgUrl}')`,
                backgroundSize: "cover",
                backgroundPosition: "center center",
                backgroundRepeat: "no-repeat",
                filter: "grayscale(1) invert(1) contrast(1.55) brightness(1.06)",
                mixBlendMode: "multiply",
                opacity: 0.42
              }
              : {
                backgroundImage: `url('${beigeBgUrl}')`,
                backgroundSize: "cover",
                backgroundPosition: "center center",
                backgroundRepeat: "no-repeat",
                opacity: 0.94
              }
          }
        />
        <div className="fixed inset-0 pointer-events-none z-0 bg-[#EDE3D2]/15" />

        {/* BARRA DE MODO VISTA PREVIA POR URL (?previewTheme=ID) */}
        {isPreviewMode && (
          <div className="relative z-[60] px-4 py-2.5 border-b-2 border-[#140B0D] bg-[#8A0F24] text-white text-xs sm:text-sm font-bold flex flex-wrap items-center justify-center gap-3 shadow-lg">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                Modo Vista Previa activo: <strong>{activeTheme.name}</strong> (aún no publicado para visitantes)
              </span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await activateTheme(activeTheme.id);
                  clearPreview();
                }}
                className="px-3 py-1 rounded-none bg-[#140B0D] text-white hover:bg-zinc-800 text-xs font-extrabold uppercase tracking-wider transition-colors"
              >
                Activar ahora
              </button>
              <Link
                to="/admin/disenos"
                className="px-3 py-1 rounded-none bg-[#FBF7F0] text-[#140B0D] hover:bg-white text-xs font-extrabold uppercase tracking-wider transition-colors"
              >
                Volver al catálogo
              </Link>
              <button
                type="button"
                onClick={clearPreview}
                className="px-2.5 py-1 rounded-none border border-white/40 hover:bg-black/20 text-xs font-bold transition-colors"
              >
                Salir
              </button>
            </div>
          </div>
        )}

        {/* BARRA DE NAVEGACIÓN SUPERIOR — COMPACTA EN UNA SOLA FILA (OBSIDIANA + ROJO) */}
        <header className="sticky top-0 z-50 bg-[#140B0D] border-b-2 border-[#8A0F24] text-[#FFFFFF] shadow-[0_6px_22px_rgba(20,11,13,0.42)]">
          {/* Franja superior delgada: Acceso directo al Login del Staff / Admin */}
          <div className="border-b border-[#8A0F24]/35 bg-[#0D0608]">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-0.5 flex items-center justify-start">
              <Link
                to="/login"
                className="group inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-none bg-[#220F14] border border-[#8A0F24]/70 text-[10px] sm:text-[11px] font-semibold text-[#F5EFE6] hover:bg-[#8A0F24] hover:border-[#FBF7F0]/40 transition-colors"
              >
                <ShieldCheck className="w-3 h-3 text-[#E11D48] group-hover:text-white shrink-0" />
                <span className="opacity-90">¿Eres parte del staff?</span>
                <span className="font-extrabold uppercase tracking-wider text-[#F5EFE6] group-hover:underline underline-offset-2">
                  Inicia sesión
                </span>
              </Link>
            </div>
          </div>

          <div className="h-1 w-full sport-stripes" />

          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 sm:py-2 flex flex-col lg:flex-row items-center justify-between gap-2 lg:gap-3">
            {/* Logo e Identidad compacto */}
            <button
              type="button"
              onClick={() => navigateToSpace("hero")}
              className="flex items-center gap-2.5 text-left shrink-0"
            >
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-[#8A0F24] p-0.5 bg-[#2A070F] overflow-hidden shrink-0">
                <img
                  src={themeAssets.logoUrl}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = "/logo.png";
                  }}
                  alt="Club SOUL"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
              <div>
                <span className="font-sport font-black italic text-xl sm:text-2xl tracking-wider uppercase text-[#FFFFFF] block leading-none">
                  {siteContent.hero.brandTitle}{" "}
                  <span className="text-[#E11D48]">{siteContent.hero.brandAccent}</span>
                </span>
                <span className="block text-[#DDD4C4]">
                  <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-sm sm:text-base leading-none" />
                </span>
              </div>
            </button>

            {/* Navegación Principal — Una sola línea limpia en escritorio */}
            <nav
              aria-label="Navegación principal"
              className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-1 bg-[#220F14] px-2 py-1 border border-[#8A0F24]/60"
            >
              {SPACES_NAV.map((item) => {
                const isActive = activeSpace === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToSpace(item.id)}
                    className={`px-2.5 xl:px-3 py-1 font-sport font-extrabold uppercase tracking-wide text-sm xl:text-[15px] whitespace-nowrap transition-colors ${isActive
                      ? "-skew-x-12 bg-[#8A0F24] text-[#FFFFFF] border border-[#FFFFFF]/30"
                      : "text-[#E5E0D8] hover:text-[#FFFFFF] hover:bg-[#3A121C]"
                      }`}
                  >
                    <span className={`inline-block ${isActive ? "skew-x-12" : ""}`}>
                      <span className="hidden sm:inline">{item.label}</span>
                      <span className="sm:hidden">{item.shortLabel}</span>
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* CTA Rápidos en Cabecera */}
            <div className="hidden xl:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCourtesySaved(false);
                  setCourtesyModalOpen(true);
                }}
                className="px-3.5 py-1 -skew-x-12 border-2 border-[#FFFFFF]/70 bg-transparent text-[#FFFFFF] hover:bg-[#FFFFFF] hover:text-[#140B0D] font-sport font-black uppercase tracking-wider text-sm whitespace-nowrap transition-colors"
              >
                <span className="inline-block skew-x-12">Cortesía</span>
              </button>
              <Link
                to="/inscripcion"
                className="px-4 py-1 -skew-x-12 bg-[#8A0F24] border-2 border-[#8A0F24] text-[#FFFFFF] hover:bg-[#A8132D] font-sport font-black uppercase tracking-wider text-sm whitespace-nowrap transition-colors"
              >
                <span className="inline-block skew-x-12">{siteContent.hero.primaryCta}</span>
              </Link>
            </div>
          </div>
        </header>

        {/* CONTENIDO PRINCIPAL */}
        <main className="flex-1 flex flex-col relative z-10">
          {/* ESPACIO 1 — INICIO / HERO DEPORTIVO SOBRE MÁRMOL BEIGE */}
          {activeSpace === "hero" && (
            <section
              id="hero"
              className="flex-1 min-h-[calc(100vh-116px)] py-10 sm:py-14 px-4 sm:px-8 flex flex-col justify-center items-center text-center"
            >
              <div className="max-w-4xl mx-auto w-full flex flex-col items-center">
                {/* Cinta Superior Deportiva */}
                <div className="inline-flex items-center -skew-x-12 px-5 py-2 bg-[#140B0D] border-l-[5px] border-[#8A0F24] text-[#FFFFFF] mb-7">
                  <span className="inline-flex items-center gap-2 skew-x-12 font-sport font-extrabold text-sm sm:text-base tracking-widest uppercase">
                    <Flame className="w-4 h-4 text-[#E11D48] shrink-0" />
                    <span>{siteContent.hero.topBanner}</span>
                  </span>
                </div>

                {/* Emblema Oficial del Club como Protagonista */}
                <div className="mb-7 relative inline-flex items-center justify-center">
                  <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full border-[4px] border-[#140B0D] p-2.5 bg-[#6E1225] sport-card-shadow-red flex items-center justify-center">
                    <img
                      src={themeAssets.logoUrl}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = "/logo.png";
                      }}
                      alt="Emblema Oficial Club de Voleibol SOUL"
                      className="w-full h-full object-contain rounded-full"
                    />
                  </div>
                </div>

                {/* Título Principal Agresivo de Alto Impacto */}
                <h1 className="font-sport font-black italic uppercase text-5xl sm:text-7xl lg:text-8xl text-[#140B0D] tracking-tight leading-[0.9]">
                  {siteContent.hero.mainTitle}{" "}
                  <span className="text-[#8A0F24]">{siteContent.hero.mainTitleHighlight}</span>
                </h1>

                {/* Firma Oficial en Cursiva */}
                <div className="mt-3">
                  <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-4xl sm:text-5xl text-[#8A0F24] leading-none" />
                </div>

                {/* Frase Deportiva Limpia */}
                <p className="font-sport font-extrabold uppercase tracking-wider text-xl sm:text-2xl text-[#140B0D] mt-5 max-w-2xl">
                  {siteContent.hero.slogan}
                </p>

                {/* Franja Corta de Impacto */}
                <div className="w-28 h-2 sport-stripes border border-[#140B0D] mt-5" />

                {/* LLAMADOS A LA ACCIÓN PRINCIPALES (CTA) */}
                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-4 w-full sm:w-auto mt-8">
                  <Link
                    to="/inscripcion"
                    className="inline-flex items-center justify-center gap-2.5 px-9 py-3.5 rounded-none bg-[#8A0F24] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#A8132D] font-sport font-black italic text-2xl tracking-wider uppercase sport-btn-shadow"
                  >
                    <span>{siteContent.hero.primaryCta}</span>
                    <ArrowRight className="w-5 h-5" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      setCourtesySaved(false);
                      setCourtesyModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-2.5 px-9 py-3.5 rounded-none bg-[#140B0D] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#2E1017] font-sport font-black italic text-2xl tracking-wider uppercase sport-btn-shadow"
                  >
                    <Calendar className="w-5 h-5 text-[#E11D48]" />
                    <span>{siteContent.hero.secondaryCta}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateToSpace("informacion")}
                    className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-none bg-[#FBF7F0] text-[#140B0D] border-2 border-[#140B0D] hover:bg-[#8A0F24] hover:text-[#FFFFFF] font-sport font-black italic text-2xl tracking-wider uppercase sport-btn-shadow"
                  >
                    <Info className="w-5 h-5" />
                    <span>{siteContent.hero.tertiaryCta}</span>
                  </button>
                </div>

                {/* Banner Opcional si Marketing agregó heroBannerUrl */}
                {themeAssets.heroBannerUrl && (
                  <div className="w-full max-w-3xl mt-10 rounded-none overflow-hidden border-[3px] border-[#140B0D] sport-card-shadow relative">
                    <img
                      src={themeAssets.heroBannerUrl}
                      alt={`Banner ${activeTheme.name}`}
                      className="w-full h-52 sm:h-64 object-cover object-center"
                    />
                  </div>
                )}

                {/* Barra Compacta de 3 Indicadores Deportivos */}
                <div className="grid grid-cols-3 gap-3.5 sm:gap-5 w-full max-w-2xl mt-10">
                  <div className="py-3.5 px-3 rounded-none bg-[#6E1225] text-[#FFFFFF] border-2 border-[#140B0D] sport-card-shadow">
                    <p className="font-sport font-black italic text-3xl sm:text-4xl leading-none">
                      {siteContent.hero.stat1Value}
                    </p>
                    <p className="font-sport font-bold text-xs sm:text-sm text-[#DDD4C4] uppercase tracking-wider mt-1">
                      {siteContent.hero.stat1Label}
                    </p>
                  </div>
                  <div className="py-3.5 px-3 rounded-none bg-[#140B0D] text-[#FFFFFF] border-2 border-[#140B0D] sport-card-shadow-red">
                    <p className="font-sport font-black italic text-3xl sm:text-4xl text-[#E11D48] leading-none">
                      {siteContent.hero.stat2Value}
                    </p>
                    <p className="font-sport font-bold text-xs sm:text-sm text-[#DDD4C4] uppercase tracking-wider mt-1">
                      {siteContent.hero.stat2Label}
                    </p>
                  </div>
                  <div className="py-3.5 px-3 rounded-none bg-[#6E1225] text-[#FFFFFF] border-2 border-[#140B0D] sport-card-shadow">
                    <p className="font-sport font-black italic text-3xl sm:text-4xl leading-none">
                      {siteContent.hero.stat3Value}
                    </p>
                    <p className="font-sport font-bold text-xs sm:text-sm text-[#DDD4C4] uppercase tracking-wider mt-1">
                      {siteContent.hero.stat3Label}
                    </p>
                  </div>
                </div>

                {/* TORNEOS ACTIVOS DEL CLUB VISIBLES EN LA PÁGINA PÚBLICA */}
                {tournaments.length > 0 && (
                  <div className="w-full max-w-5xl mt-12 text-left space-y-5" data-public-tournaments-section="true">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b-[3px] border-[#140B0D] pb-4">
                      <div>
                        <span className="inline-block -skew-x-12 px-3.5 py-1 bg-[#140B0D] border-l-4 border-[#E11D48] text-[#FFFFFF] font-sport font-extrabold text-xs uppercase tracking-widest mb-2">
                          <span className="inline-block skew-x-12">{siteContent.hero.tournamentsEyebrow}</span>
                        </span>
                        <h2 className="font-sport font-black italic uppercase text-3xl sm:text-5xl text-[#140B0D] leading-none">
                          {siteContent.hero.tournamentsTitle} ({tournaments.length})
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => openTournamentPaymentSection()}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-none bg-[#140B0D] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#8A0F24] font-sport font-black italic uppercase text-lg tracking-wider sport-btn-shadow self-start sm:self-auto"
                      >
                        <Trophy className="w-4 h-4 text-[#F5B82E]" />
                        <span>{siteContent.hero.tournamentsCta}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {tournaments.map((torneo) => (
                        <div
                          key={torneo.id}
                          className="bg-[#6E1225] text-[#F5F2EB] border-2 border-[#140B0D] sport-card-shadow p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2.5">
                            <span className="inline-block -skew-x-12 text-[11px] font-sport font-black uppercase tracking-wider text-[#FFFFFF] bg-[#140B0D] border-l-4 border-[#E11D48] px-3 py-0.5">
                              <span className="inline-block skew-x-12">{torneo.categoryTag}</span>
                            </span>
                            <h3 className="font-sport font-black italic uppercase text-2xl text-[#FFFFFF] leading-tight">
                              {torneo.name}
                            </h3>
                            <p className="text-xs sm:text-sm text-[#E5E0D8] leading-relaxed">
                              {torneo.description}
                            </p>
                            <div className="space-y-1 text-xs text-[#DDD4C4] pt-1">
                              {torneo.date && (
                                <p className="flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                                  <span>{torneo.date}</span>
                                </p>
                              )}
                              {torneo.sede && (
                                <p className="flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                                  <span>{torneo.sede}</span>
                                </p>
                              )}
                            </div>
                            {torneo.assignedGroups.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1">
                                {torneo.assignedGroups.map((g) => (
                                  <span
                                    key={g}
                                    className="text-[10px] font-bold uppercase px-2 py-0.5 bg-[#140B0D]/80 text-[#F5EFE6] border border-[#F5EFE6]/20"
                                  >
                                    {g}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="pt-3 border-t border-[#963146]/65 flex items-center justify-between gap-2">
                            <div>
                              <span className="text-[11px] uppercase font-bold text-[#DDD4C4] block">Inscripción</span>
                              <span className="text-xl font-extrabold font-mono text-[#FFFFFF]">
                                {formatCurrency(torneo.price)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openTournamentPaymentSection(torneo.id)}
                              className="px-4 py-2 bg-[#FBF7F0] hover:bg-[#DDD4C4] text-[#140B0D] border-2 border-[#140B0D] font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 sport-btn-shadow"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Pagar</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ESPACIO 2 — INFORMACIÓN BÁSICA Y SERVICIOS */}
          {activeSpace === "informacion" && (
            <section
              id="informacion"
              className="flex-1 min-h-[calc(100vh-116px)] py-14 sm:py-16 px-4 sm:px-8 flex flex-col justify-center"
            >
              <div className="max-w-7xl mx-auto w-full space-y-10">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b-4 border-[#140B0D] pb-6">
                  <div className="max-w-3xl">
                    <span className="inline-block -skew-x-12 px-4 py-1.5 bg-[#140B0D] border-l-4 border-[#8A0F24] text-[#FFFFFF] font-sport font-extrabold text-sm uppercase tracking-widest mb-3">
                      <span className="inline-block skew-x-12">{siteContent.info.eyebrow}</span>
                    </span>
                    <h2 className="font-sport font-black italic uppercase text-4xl sm:text-6xl text-[#140B0D] tracking-tight leading-[0.94]">
                      {siteContent.info.title}{" "}
                      <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-5xl sm:text-6xl text-[#8A0F24]" />
                    </h2>
                    <p className="text-lg sm:text-xl text-[#2C1A1D] mt-3 leading-relaxed font-semibold">
                      {siteContent.info.subtitle}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <Link
                      to="/inscripcion"
                      className="px-6 py-3 rounded-none bg-[#8A0F24] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#A8132D] font-sport font-black italic uppercase tracking-wider text-xl inline-flex items-center gap-2 sport-btn-shadow"
                    >
                      <span>{siteContent.hero.primaryCta}</span>
                      <ArrowRight className="w-5 h-5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setCourtesySaved(false);
                        setCourtesyModalOpen(true);
                      }}
                      className="px-6 py-3 rounded-none bg-[#140B0D] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#2E1017] font-sport font-black italic uppercase tracking-wider text-xl sport-btn-shadow"
                    >
                      {siteContent.hero.secondaryCta}
                    </button>
                  </div>
                </div>

                {/* 3 Pilares Atléticos */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {[
                    {
                      num: "01",
                      icon: Flame,
                      title: siteContent.info.pillar1Title,
                      desc: siteContent.info.pillar1Desc,
                      img: "/catalogo/spike.jpg",
                      alt: "Remate en cancha de voleibol"
                    },
                    {
                      num: "02",
                      icon: HeartHandshake,
                      title: siteContent.info.pillar2Title,
                      desc: siteContent.info.pillar2Desc,
                      img: "/catalogo/defense.jpg",
                      alt: "Defensa de equipo en voleibol"
                    },
                    {
                      num: "03",
                      icon: Award,
                      title: siteContent.info.pillar3Title,
                      desc: siteContent.info.pillar3Desc,
                      img: "/catalogo/block.jpg",
                      alt: "Bloqueo profesional en voleibol"
                    }
                  ].map((pillar) => {
                    const PIcon = pillar.icon;
                    return (
                      <div
                        key={pillar.title}
                        className="rounded-none bg-[#6E1225] text-[#F5F2EB] border-2 border-[#140B0D] sport-card-shadow overflow-hidden flex flex-col"
                      >
                        <div className="h-1.5 w-full sport-stripes" />
                        <div className="relative h-36 overflow-hidden border-b-[3px] border-[#140B0D]">
                          <img
                            src={pillar.img}
                            alt={pillar.alt}
                            className="w-full h-full object-cover object-center contrast-110"
                          />
                          <div className="absolute bottom-3 left-3 w-11 h-11 rounded-none bg-[#140B0D] border-2 border-[#8A0F24] flex items-center justify-center text-[#FFFFFF]">
                            <PIcon className="w-5 h-5" />
                          </div>
                          <span className="absolute top-2 right-3 font-sport font-black italic text-4xl text-[#FFFFFF]/80 leading-none">
                            {pillar.num}
                          </span>
                        </div>
                        <div className="p-6 space-y-2">
                          <h3 className="font-sport font-black italic uppercase text-2xl sm:text-3xl text-[#FFFFFF] tracking-wide leading-none">
                            {pillar.title}
                          </h3>
                          <p className="text-base text-[#F0E6DC] leading-relaxed">{pillar.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Servicios y Propuesta */}
                  <div className="lg:col-span-6 p-7 sm:p-9 rounded-none bg-[#6E1225] text-[#F5F2EB] border-2 border-[#140B0D] sport-card-shadow flex flex-col justify-between gap-8">
                    <div className="space-y-6">
                      <h3 className="font-sport font-black italic uppercase text-3xl sm:text-4xl text-[#FFFFFF] tracking-wide border-b-2 border-[#140B0D] pb-3">
                        {siteContent.info.servicesTitle}
                      </h3>
                      <p className="text-base sm:text-lg text-[#E5E0D8] leading-relaxed">
                        {siteContent.info.servicesIntro}
                      </p>

                      <ul className="space-y-4">
                        <li className="flex items-start gap-3.5 text-base sm:text-lg text-[#F5F2EB]">
                          <CheckCircle2 className="w-6 h-6 text-[#DDD4C4] shrink-0 mt-0.5" />
                          <span>
                            <strong>{siteContent.info.service1Label}</strong> {siteContent.info.service1Text}
                          </span>
                        </li>
                        <li className="flex items-start gap-3.5 text-base sm:text-lg text-[#F5F2EB]">
                          <CheckCircle2 className="w-6 h-6 text-[#DDD4C4] shrink-0 mt-0.5" />
                          <span>
                            <strong>{siteContent.info.service2Label}</strong> {siteContent.info.service2Text}
                          </span>
                        </li>
                        <li className="flex items-start gap-3.5 text-base sm:text-lg text-[#F5F2EB]">
                          <CheckCircle2 className="w-6 h-6 text-[#DDD4C4] shrink-0 mt-0.5" />
                          <span>
                            <strong>{siteContent.info.service3Label}</strong> {siteContent.info.service3Text}
                          </span>
                        </li>
                        <li className="flex items-start gap-3.5 text-base sm:text-lg text-[#F5F2EB]">
                          <CheckCircle2 className="w-6 h-6 text-[#DDD4C4] shrink-0 mt-0.5" />
                          <span>
                            <strong>{siteContent.info.service4Label}</strong> {siteContent.info.service4Text}
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div className="flex flex-wrap gap-3 pt-4 border-t border-[#963146]/65">
                      <button
                        type="button"
                        onClick={() => navigateToSpace("precios")}
                        className="px-6 py-3.5 rounded-none bg-[#F5F2EB] text-[#4A0B18] border-2 border-[#140B0D] hover:bg-[#DDD4C4] font-bold text-base transition-colors"
                      >
                        Ver Lista de Precios
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToSpace("ubicacion")}
                        className="px-6 py-3.5 rounded-none bg-[#140B0D] border-2 border-[#140B0D] text-[#F5F2EB] hover:bg-[#8A0F24] font-bold text-base transition-colors"
                      >
                        Ver Ubicación y Mapa
                      </button>
                    </div>
                  </div>

                  {/* Resumen de Horarios */}
                  <div className="lg:col-span-6 p-7 sm:p-9 rounded-none bg-[#140B0D] text-[#F5F2EB] border-2 border-[#140B0D] sport-card-shadow-red flex flex-col justify-between gap-8">
                    <div className="space-y-6">
                      <div className="flex items-center justify-between gap-4 border-b-2 border-[#8A0F24] pb-3">
                        <h3 className="font-sport font-black italic uppercase text-3xl sm:text-4xl text-[#FFFFFF] tracking-wide">
                          {siteContent.info.scheduleSummaryTitle}
                        </h3>
                        <Calendar className="w-7 h-7 text-[#E11D48] shrink-0" />
                      </div>

                      <div className="divide-y divide-[#963146]/65 border-t border-b border-[#963146]/65">
                        {SCHEDULES.map((sched) => (
                          <div
                            key={sched.day}
                            className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                          >
                            <div>
                              <span className="text-base sm:text-lg font-extrabold text-[#F5F2EB] tracking-wide">
                                {sched.day}
                              </span>
                              <p className="text-sm sm:text-base text-[#D6CEC2]">
                                {sched.items.map((i) => i.category).slice(0, 2).join(" • ")}
                                {sched.items.length > 2 ? ` (+${sched.items.length - 2})` : ""}
                              </p>
                            </div>
                            <span className="font-mono text-base font-bold text-[#DDD4C4] shrink-0">
                              {sched.shortRange}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => navigateToSpace("horarios")}
                        className="px-6 py-3.5 rounded-none bg-[#DDD4C4] text-[#140B0D] hover:bg-[#F5F2EB] font-bold text-base inline-flex items-center gap-2 transition-colors"
                      >
                        <span>Ver horarios detallados</span>
                        <ArrowRight className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateToSpace("pagos")}
                        className="px-6 py-3.5 rounded-none bg-[#8A0F24] border border-[#BD4D63]/75 text-[#F5F2EB] hover:bg-[#A8132D] font-bold text-base transition-colors"
                      >
                        Ir al Portal de Pagos
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ESPACIO 3 — HORARIOS DE ENTRENAMIENTO DETALLADOS */}
          {activeSpace === "horarios" && (
            <section
              id="horarios"
              className="flex-1 min-h-[calc(100vh-116px)] py-14 sm:py-16 px-4 sm:px-8"
            >
              <div className="max-w-7xl mx-auto">
                <div className="text-center mb-10">
                  <div className="inline-flex flex-wrap items-center justify-center gap-3">
                    <span className="inline-block -skew-x-12 bg-[#8A0F24] border-2 border-[#140B0D] text-[#FFFFFF] font-sport font-black italic text-4xl sm:text-6xl px-6 py-1.5 uppercase tracking-wide sport-btn-shadow">
                      <span className="inline-block skew-x-12">{siteContent.schedules.titlePrefix}</span>
                    </span>
                    <span className="font-sport font-black italic text-4xl sm:text-6xl text-[#140B0D] uppercase tracking-wide">
                      {siteContent.schedules.titleHighlight}
                    </span>
                  </div>
                  <p className="text-[#2C1A1D] text-lg sm:text-xl mt-4 max-w-2xl mx-auto font-semibold">
                    {siteContent.schedules.subtitle}
                  </p>
                </div>

                {/* Barra Deportiva de Preparación en Cancha */}
                <div className="mb-10 rounded-none bg-[#140B0D] text-[#FFFFFF] border-[3px] border-[#140B0D] sport-card-shadow-red overflow-hidden">
                  <div className="h-2 w-full sport-stripes" />
                  <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                    <div className="md:col-span-3 h-36 md:h-full overflow-hidden border-b-2 md:border-b-0 md:border-r-2 border-[#8A0F24]">
                      <img
                        src="/catalogo/serve.jpg"
                        alt="Concentración antes del saque en entrenamiento de voleibol"
                        className="w-full h-full object-cover object-center contrast-110"
                      />
                    </div>
                    <div className="md:col-span-9 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <span className="font-sport font-black uppercase tracking-widest text-sm text-[#E11D48]">
                          {siteContent.schedules.prepTag}
                        </span>
                        <h3 className="font-sport font-black italic text-2xl sm:text-3xl text-[#FFFFFF] uppercase tracking-wide">
                          {siteContent.schedules.prepTitle}
                        </h3>
                        <p className="text-sm sm:text-base text-[#DDD4C4]">
                          {siteContent.schedules.prepDesc}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCourtesySaved(false);
                          setCourtesyModalOpen(true);
                        }}
                        className="px-6 py-3 rounded-none bg-[#8A0F24] text-[#FFFFFF] border-2 border-[#FFFFFF]/30 hover:bg-[#A8132D] font-sport font-black italic text-xl uppercase tracking-wider shrink-0 transition-colors"
                      >
                        {siteContent.schedules.prepCta}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                  {SCHEDULES.map((sched, sIdx) => (
                    <div
                      key={sched.day}
                      className="bg-[#6E1225] text-[#F5F2EB] border-2 border-[#140B0D] sport-card-shadow rounded-none overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="bg-[#140B0D] px-6 py-4 border-b-[3px] border-[#8A0F24] flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 rounded-none bg-[#8A0F24] flex items-center justify-center text-[#FFFFFF] shrink-0">
                              <Calendar className="w-5 h-5" />
                            </div>
                            <div>
                              <h3 className="font-sport font-black italic text-3xl text-[#FFFFFF] tracking-wide uppercase leading-none">
                                {sched.day}
                              </h3>
                              <span className="text-xs font-mono font-bold text-[#DDD4C4] uppercase">
                                {sched.shortRange}
                              </span>
                            </div>
                          </div>
                          <span className="font-sport font-black italic text-3xl text-[#FFFFFF]/25 select-none">
                            0{sIdx + 1}
                          </span>
                        </div>

                        <div className="p-6 space-y-3.5">
                          {sched.items.map((item, idx) => (
                            <div
                              key={idx}
                              className="p-4 rounded-none bg-[#140B0D]/75 border-l-4 border-[#E11D48]"
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <p className="font-mono text-base font-extrabold text-[#FFFFFF]">
                                  {item.time}
                                </p>
                                <span className="-skew-x-12 text-xs font-sport font-extrabold uppercase tracking-wider px-2.5 py-0.5 bg-[#8A0F24] text-[#FFFFFF]">
                                  <span className="inline-block skew-x-12">{item.levelTag}</span>
                                </span>
                              </div>
                              <p className="font-sport font-black italic text-xl text-[#F5EFE6] uppercase tracking-wide">
                                {item.category}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="px-6 py-3.5 bg-[#4D0C1A] border-t-2 border-[#140B0D] flex items-center justify-between text-sm text-[#DDD4C4]">
                        <span className="font-sport font-extrabold uppercase tracking-wider">
                          Club {siteContent.hero.brandTitle}
                        </span>
                        <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-2xl text-[#FFFFFF]" />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-12 flex flex-wrap items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigateToSpace("precios")}
                    className="px-8 py-3.5 rounded-none bg-[#8A0F24] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#A8132D] font-sport font-black italic text-2xl uppercase tracking-wider flex items-center gap-2.5 sport-btn-shadow"
                  >
                    <span>Ver Lista de Precios</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCourtesySaved(false);
                      setCourtesyModalOpen(true);
                    }}
                    className="px-8 py-3.5 rounded-none bg-[#140B0D] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#2E1017] font-sport font-black italic text-2xl uppercase tracking-wider sport-btn-shadow"
                  >
                    Agenda tu cortesía
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* ESPACIO 4 — LISTA DE PRECIOS Y PLANES */}
          {activeSpace === "precios" && (
            <section
              id="precios"
              className="flex-1 min-h-[calc(100vh-116px)] py-14 sm:py-16 px-4 sm:px-8"
            >
              <div className="max-w-7xl mx-auto">
                <div className="flex flex-col md:flex-row items-center justify-between gap-6 mb-12 pb-6 border-b-4 border-[#140B0D]">
                  <div>
                    <span className="inline-block -skew-x-12 px-4 py-1 bg-[#140B0D] border-l-4 border-[#8A0F24] text-[#FFFFFF] font-sport font-extrabold text-sm tracking-widest uppercase mb-2">
                      <span className="inline-block skew-x-12">{siteContent.prices.eyebrow}</span>
                    </span>
                    <h2 className="font-sport font-black italic text-5xl sm:text-6xl text-[#140B0D] uppercase tracking-tight leading-none mt-1">
                      {siteContent.prices.titlePrefix}{" "}
                      <span className="text-[#8A0F24]">{siteContent.prices.titleHighlight}</span>
                    </h2>
                    <p className="text-[#2C1A1D] text-lg mt-2 max-w-2xl font-semibold">
                      {siteContent.prices.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right hidden sm:block">
                      <span className="font-sport font-black uppercase text-sm text-[#8A0F24] tracking-widest block">
                        Oficial
                      </span>
                      <span className="font-sport font-black italic text-2xl text-[#140B0D] tracking-wider">
                        SOUL VOLLEYBALL
                      </span>
                    </div>
                    <div className="w-20 h-20 rounded-full border-[3px] border-[#140B0D] p-1.5 bg-[#6E1225] flex items-center justify-center">
                      <img
                        src={themeAssets.logoUrl}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = "/logo.png";
                        }}
                        alt="Escudo Oficial SOUL"
                        className="w-full h-full object-contain rounded-full"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
                  {PRICE_LIST.map((plan) => (
                    <div
                      key={plan.id}
                      className="bg-[#6E1225] text-[#F5F2EB] border-2 border-[#140B0D] sport-card-shadow rounded-none flex flex-col justify-between overflow-hidden relative"
                    >
                      <div>
                        <div className="h-1.5 w-full sport-stripes" />
                        <div className="bg-[#140B0D] px-5 py-3.5 border-b-2 border-[#8A0F24] flex items-center justify-between gap-2">
                          <span className="font-sport font-extrabold text-sm text-[#DDD4C4] uppercase tracking-widest">
                            {plan.tag}
                          </span>
                          <span className="-skew-x-12 text-xs font-sport font-black uppercase text-[#FFFFFF] bg-[#8A0F24] px-2.5 py-0.5">
                            <span className="inline-block skew-x-12">{plan.classes}</span>
                          </span>
                        </div>

                        <div className="p-5">
                          {plan.isOnlinePayment && (
                            <div className="mb-3 inline-block bg-[#FBF7F0] text-[#140B0D] border border-[#140B0D] font-sport font-black uppercase text-xs px-2.5 py-0.5 tracking-wider">
                              Pago en línea Wompi
                            </div>
                          )}

                          <h3 className="font-sport font-black italic uppercase text-3xl text-[#FFFFFF] mb-4 tracking-wide leading-none">
                            {plan.name}
                          </h3>

                          <div className="space-y-4 pt-4 border-t-2 border-[#140B0D]/50">
                            <div>
                              <p className="font-sport font-bold text-sm text-[#DDD4C4] uppercase tracking-wider">
                                {siteContent.prices.prontoPagoLabel}
                              </p>
                              <p className="font-sport font-black italic text-4xl text-[#FFFFFF] tracking-tight leading-none mt-1">
                                {formatCurrency(plan.prontoPago)}
                              </p>
                            </div>

                            <div>
                              <p className="font-sport font-bold text-xs text-[#D6CEC2] uppercase tracking-wider">
                                {siteContent.prices.normalPriceLabel}
                              </p>
                              <p className="text-lg font-bold text-[#F0E6DC] font-mono mt-0.5">
                                {formatCurrency(plan.normal)}
                              </p>
                            </div>

                            <div className="pt-3 border-t border-[#140B0D]/40">
                              <p className="text-sm text-[#F5EFE6] font-bold flex items-center gap-2">
                                <Users className="w-4 h-4 text-[#FFFFFF] shrink-0" />
                                <span>{plan.athletesText}</span>
                              </p>
                              {plan.note && (
                                <p className="text-xs text-[#DDD4C4] mt-1">{plan.note}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="px-5 py-3 bg-[#4D0C1A] border-t-2 border-[#140B0D] flex items-center justify-between text-xs text-[#DDD4C4]">
                        <span className="font-sport font-extrabold uppercase tracking-wider">Membresía</span>
                        <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-xl text-[#FFFFFF]" />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Banner de Inscripción Agresivo en Obsidiana + Rojo */}
                <div className="mt-12 max-w-4xl mx-auto rounded-none bg-[#140B0D] text-[#FFFFFF] text-center border-[3px] border-[#8A0F24] sport-card-shadow-red overflow-hidden">
                  <div className="h-2.5 w-full sport-stripes" />
                  <div className="p-8 sm:p-10">
                    <span className="inline-block -skew-x-12 bg-[#8A0F24] text-[#FFFFFF] font-sport font-black text-sm px-4 py-1 uppercase tracking-widest mb-4">
                      <span className="inline-block skew-x-12">{siteContent.prices.enrollmentBadge}</span>
                    </span>
                    <h3 className="font-sport font-black italic text-4xl sm:text-5xl text-[#FFFFFF] tracking-tight uppercase leading-[0.96]">
                      {siteContent.prices.enrollmentTitle}
                    </h3>
                    <div className="mt-3">
                      <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-4xl text-[#DDD4C4]" />
                    </div>

                    <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                      <Link
                        to="/inscripcion"
                        className="px-8 py-3.5 rounded-none bg-[#8A0F24] text-[#FFFFFF] border-2 border-[#FFFFFF]/30 hover:bg-[#A8132D] font-sport font-black italic uppercase tracking-wider text-2xl inline-flex items-center gap-2 transition-colors"
                      >
                        <span>{siteContent.prices.enrollmentPrimaryCta}</span>
                        <ArrowRight className="w-5 h-5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setCourtesySaved(false);
                          setCourtesyModalOpen(true);
                        }}
                        className="px-8 py-3.5 rounded-none bg-[#FBF7F0] text-[#140B0D] border-2 border-[#FBF7F0] hover:bg-[#DDD4C4] font-sport font-black italic uppercase tracking-wider text-2xl transition-colors"
                      >
                        {siteContent.prices.enrollmentSecondaryCta}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ESPACIO 5 — PORTAL DE PAGOS (CON VERIFICACIÓN OBLIGATORIA DE DOCUMENTO COMPLETO) */}
          {activeSpace === "pagos" && (
            <section
              id="pagos"
              className="flex-1 min-h-[calc(100vh-116px)] py-14 sm:py-16 px-4 sm:px-8"
            >
              <div className="max-w-6xl mx-auto space-y-8">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b-4 border-[#140B0D] pb-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5 mb-3">
                      <span className="inline-block -skew-x-12 bg-[#8A0F24] text-[#FFFFFF] font-sport font-black text-sm tracking-widest uppercase px-3.5 py-1">
                        <span className="inline-block skew-x-12">{siteContent.payments.badge}</span>
                      </span>
                      <span className="border-2 border-[#140B0D] text-[#140B0D] bg-[#FBF7F0] font-sport font-extrabold uppercase tracking-wider text-sm px-3.5 py-0.5">
                        {siteContent.payments.subBadge}
                      </span>
                    </div>
                    <h2 className="font-sport font-black italic text-4xl sm:text-6xl text-[#140B0D] tracking-tight uppercase leading-none">
                      {siteContent.payments.titlePrefix}{" "}
                      <span className="text-[#8A0F24]">{siteContent.payments.titleHighlight}</span>
                    </h2>
                    <p className="text-[#2C1A1D] text-base sm:text-lg mt-2 font-semibold">
                      {siteContent.payments.subtitle}
                    </p>
                  </div>

                  {/* Selector Mensualidades vs Torneos */}
                  <div className="flex items-center gap-2 bg-[#140B0D] p-1.5 border-2 border-[#140B0D] sport-btn-shadow self-start shrink-0">
                    <button
                      type="button"
                      onClick={() => setPaymentSubTab("mensualidades")}
                      className={`flex items-center gap-2 px-5 py-2.5 whitespace-nowrap font-sport font-black italic uppercase tracking-wider text-lg transition-colors ${paymentSubTab === "mensualidades"
                        ? "bg-[#8A0F24] text-[#FFFFFF]"
                        : "text-[#DDD4C4] hover:text-[#FFFFFF] hover:bg-[#2E1017]"
                        }`}
                    >
                      <CreditCard className="w-4 h-4 shrink-0" />
                      <span>{siteContent.payments.monthlyTabLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentSubTab("torneos")}
                      className={`flex items-center gap-2 px-5 py-2.5 whitespace-nowrap font-sport font-black italic uppercase tracking-wider text-lg transition-colors ${paymentSubTab === "torneos"
                        ? "bg-[#8A0F24] text-[#FFFFFF]"
                        : "text-[#DDD4C4] hover:text-[#FFFFFF] hover:bg-[#2E1017]"
                        }`}
                    >
                      <Trophy className="w-4 h-4 shrink-0" />
                      <span>
                        {siteContent.payments.tournamentsTabLabel} ({tournaments.length})
                      </span>
                    </button>
                  </div>
                </div>

                {statusMessage && (
                  <div
                    className={`p-5 rounded-none border-2 flex items-start justify-between gap-4 sport-card-shadow ${statusMessage.type === "success"
                      ? "bg-[#1A241E] border-[#140B0D] text-[#F5F2EB]"
                      : statusMessage.type === "error"
                        ? "bg-[#6B1526] border-[#140B0D] text-[#F5F2EB]"
                        : "bg-[#140B0D] border-[#8A0F24] text-[#F5F2EB]"
                      }`}
                  >
                    <div className="flex items-start gap-3">
                      {statusMessage.type === "success" ? (
                        <CheckCircle2 className="w-6 h-6 text-[#DDD4C4] shrink-0 mt-0.5" />
                      ) : statusMessage.type === "error" ? (
                        <AlertTriangle className="w-6 h-6 text-[#DDD4C4] shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-6 h-6 text-[#DDD4C4] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-bold text-base">{statusMessage.title}</p>
                        <p className="text-sm text-[#E5E0D8] mt-1">{statusMessage.description}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStatusMessage(null)}
                      className="text-base text-[#DDD4C4] hover:text-[#FFFFFF] px-2 py-1 font-bold"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {paymentSubTab === "mensualidades" ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
                    {/* Columna Izquierda: Verificación de Documento y Pago */}
                    <div className="lg:col-span-7 space-y-6">
                      <Card className="bg-[#6E1225] border-2 border-[#140B0D] text-[#F5F2EB] sport-card-shadow rounded-none overflow-hidden">
                        <div className="h-1.5 w-full sport-stripes" />
                        <CardHeader className="border-b border-[#963146]/65 pb-5">
                          <CardTitle className="text-xl font-extrabold text-[#F5F2EB] uppercase tracking-wide flex items-center gap-2.5">
                            <UserCheck className="w-6 h-6 text-[#DDD4C4]" />
                            Verificar Deportista y Procesar Pago
                          </CardTitle>
                          <CardDescription className="text-[#D6CEC2] text-base">
                            Ingresa el número de documento completo del deportista para cargar su plan asignado y estado de cuenta.
                          </CardDescription>
                        </CardHeader>

                        <CardContent className="pt-6 space-y-6">
                          <form onSubmit={handleLookupByDocument} className="space-y-2.5">
                            <label
                              htmlFor="portal-doc-input"
                              className="text-sm font-bold text-[#DDD4C4] block uppercase tracking-wider"
                            >
                              Número de documento completo del deportista <span className="text-rose-200">*</span>
                            </label>
                            <div className="flex flex-col sm:flex-row gap-2.5">
                              <div className="relative flex items-center flex-1">
                                <Search className="w-5 h-5 text-[#DDD4C4] absolute left-4 pointer-events-none" />
                                <input
                                  id="portal-doc-input"
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="off"
                                  value={documentInput}
                                  onChange={(e) => {
                                    const cleaned = e.target.value.replace(/[^0-9a-zA-Z\s.-]/g, "");
                                    setDocumentInput(cleaned);
                                    if (selectedAthlete) {
                                      setSelectedAthlete(null);
                                      setVerifiedDocument("");
                                    }
                                    if (lookupError) setLookupError(null);
                                  }}
                                  placeholder="Ej. 1098765432 (sin puntos ni espacios)"
                                  className="w-full bg-[#4D0C1A] border-2 border-[#140B0D] rounded-none pl-12 pr-10 py-3.5 text-base font-mono text-[#FFFFFF] placeholder-[#E5C9CE] placeholder:font-sans focus:outline-none focus:border-[#F5F2EB]"
                                />
                                {documentInput && (
                                  <button
                                    type="button"
                                    onClick={handleClearDocumentLookup}
                                    aria-label="Limpiar documento"
                                    className="absolute right-3.5 text-[#DDD4C4] hover:text-[#FFFFFF] text-base px-1 font-bold"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                              <button
                                type="submit"
                                disabled={searchingAthletes}
                                className="px-6 py-3.5 rounded-none bg-[#FBF7F0] text-[#140B0D] border-2 border-[#140B0D] hover:bg-[#140B0D] hover:text-[#FFFFFF] font-sport font-black italic text-xl uppercase tracking-wider sport-btn-shadow disabled:opacity-60 shrink-0"
                              >
                                {searchingAthletes ? "Consultando..." : "Consultar"}
                              </button>
                            </div>
                            <p className="text-xs text-[#E5E0D8]/85 px-0.5">
                              Ingresa el documento completo del deportista (T.I., C.C., R.C. o C.E.) sin puntos ni espacios para validar su cuenta.
                            </p>

                            {lookupError && (
                              <div
                                role="alert"
                                className="p-3.5 rounded-none bg-[#140B0D] border-l-4 border-[#E11D48] text-[#F5EFE6] text-xs sm:text-sm flex items-start gap-2.5"
                              >
                                <AlertTriangle className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5" />
                                <span>{lookupError}</span>
                              </div>
                            )}
                          </form>

                          {selectedAthlete ? (
                            <div className="space-y-5">
                              <div className="p-5 rounded-none bg-[#4D0C1A] border-2 border-[#140B0D] space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-xs text-[#DDD4C4] uppercase tracking-widest font-bold">
                                        Estado de Cuenta del Deportista
                                      </p>
                                      <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 bg-[#140B0D] border border-[#8A0F24] text-[#F5EFE6]">
                                        Doc. verificado: {verifiedDocument}
                                      </span>
                                    </div>
                                    <h3 className="text-2xl font-extrabold text-[#FFFFFF] mt-1">
                                      {selectedAthlete.name}
                                    </h3>
                                    <p className="text-sm sm:text-base text-[#D6CEC2]">
                                      {selectedAthlete.group} • {selectedAthlete.category}
                                    </p>
                                  </div>

                                  <div className="text-right">
                                    <span
                                      className={`text-xs font-extrabold uppercase px-3.5 py-1.5 border inline-flex items-center gap-1.5 ${paymentEligibility.isUpToDate
                                        ? "border-emerald-400/60 bg-emerald-950/80 text-emerald-200"
                                        : paymentEligibility.isOverdue
                                          ? "border-rose-400/60 bg-[#140B0D] text-rose-200"
                                          : "border-amber-400/60 bg-amber-950/80 text-amber-200"
                                        }`}
                                    >
                                      {paymentEligibility.isUpToDate ? (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      ) : (
                                        <AlertTriangle className="w-3.5 h-3.5" />
                                      )}
                                      <span>{selectedAthlete.financialStatus}</span>
                                    </span>
                                    <p className="text-base font-mono font-bold text-[#FFFFFF] mt-1.5">
                                      {paymentEligibility.isUpToDate
                                        ? "Saldo pendiente: $0"
                                        : `Saldo pendiente: ${formatCurrency(paymentEligibility.payableAmount)}`}
                                    </p>
                                  </div>
                                </div>

                                {paymentEligibility.isUpToDate ? (
                                  <div className="p-4 sm:p-5 rounded-none bg-emerald-950/75 border-l-4 border-emerald-400 text-emerald-50 space-y-2">
                                    <div className="flex items-center gap-2 font-extrabold text-emerald-200 text-base">
                                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                                      <span>{paymentEligibility.statusHeadline}</span>
                                    </div>
                                    <p className="text-sm text-emerald-100/90 leading-relaxed">
                                      {paymentEligibility.statusExplanation}
                                    </p>
                                    <div className="pt-1 text-xs text-emerald-200/85 flex flex-wrap gap-4">
                                      <span>Plan activo: <strong>{currentPlanInfo.name}</strong></span>
                                      {selectedAthlete.lastPaymentDate && (
                                        <span>Último pago: <strong>{selectedAthlete.lastPaymentDate}</strong></span>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="pt-4 border-t border-[#963146]/65 bg-[#140B0D] p-4 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                      <div>
                                        <span className="text-xs text-[#DDD4C4] uppercase tracking-wider font-semibold block">
                                          Plan Asignado
                                        </span>
                                        <span className="text-lg font-extrabold text-[#FFFFFF] uppercase">
                                          {currentPlanInfo.name}
                                        </span>
                                      </div>
                                      <div className="text-right">
                                        <span className="text-xs text-[#DDD4C4] uppercase font-semibold block">
                                          {paymentEligibility.isOverdue
                                            ? "Valor Total en Mora (Tarifa Plena)"
                                            : "Saldo Restante a Pagar"}
                                        </span>
                                        <span className="text-2xl font-extrabold text-[#E11D48] font-mono">
                                          {formatCurrency(totalAmount)}
                                        </span>
                                      </div>
                                    </div>

                                    {paymentEligibility.isOverdue && (
                                      <div className="p-3.5 bg-[#6E1225] border-l-4 border-[#E11D48] text-[#F5EFE6] text-xs sm:text-sm flex items-start gap-2.5">
                                        <AlertTriangle className="w-4 h-4 text-[#DDD4C4] shrink-0 mt-0.5" />
                                        <div>
                                          <p className="font-bold text-[#FFFFFF]">
                                            Descuento de Pronto Pago no disponible
                                          </p>
                                          <p className="text-[#E5E0D8] mt-0.5 leading-relaxed">
                                            {paymentEligibility.statusExplanation}
                                          </p>
                                        </div>
                                      </div>
                                    )}

                                    {paymentEligibility.isPartial && selectedAthlete.valorAbonado > 0 && (
                                      <div className="pt-3 border-t border-[#8A0F24]/50 text-sm flex justify-between text-[#DDD4C4] font-semibold">
                                        <span>Abono registrado previamente:</span>
                                        <strong className="font-mono text-[#FFFFFF]">
                                          {formatCurrency(selectedAthlete.valorAbonado)}
                                        </strong>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="p-6 rounded-none border-2 border-dashed border-[#DDD4C4]/50 bg-[#4D0C1A] text-center text-sm sm:text-base text-[#E5E0D8] space-y-2">
                              <p className="font-bold text-[#FFFFFF]">Tu privacidad está protegida</p>
                              <p className="text-sm text-[#E5E0D8]">
                                Ingresa el <strong>número de documento completo del deportista</strong> (sin puntos ni espacios) y haz clic en <strong>Consultar</strong> para ver tu estado de cuenta y habilitar el pago.
                              </p>
                            </div>
                          )}

                          {selectedAthlete && (
                            <div className="pt-4 border-t border-[#963146]/65 space-y-3">
                              {pendingValidation && !paymentEligibility.isUpToDate && (
                                <div className="p-3.5 bg-amber-950/60 border-2 border-amber-400/70 text-amber-100 text-xs sm:text-sm space-y-1">
                                  <p className="font-extrabold uppercase tracking-wide text-amber-300 flex items-center gap-1.5">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    Pago en proceso de validación ({pendingValidation.reference})
                                  </p>
                                  <p className="leading-relaxed text-amber-100/90">
                                    Registramos tu aviso por <strong>{formatCurrency(pendingValidation.amount)}</strong> ({pendingValidation.date}). Tu cuenta <strong>no cambia a «Al día»</strong> hasta que Tesorería verifique tu comprobante o Wompi confirme la transacción.
                                  </p>
                                </div>
                              )}

                              <div className="flex flex-col sm:flex-row gap-3">
                                {paymentEligibility.canPayMonthly && (
                                  <Button
                                    type="button"
                                    onClick={() =>
                                      handleOpenWompi(
                                        undefined,
                                        `${selectedAthlete.plan} (${selectedAthlete.financialStatus}) — ${selectedAthlete.name}`,
                                        OFFICIAL_NEQUI_WOMPI_URL
                                      )
                                    }
                                    className="flex-1 bg-[#FBF7F0] hover:bg-[#DDD4C4] text-[#140B0D] border-2 border-[#140B0D] font-extrabold rounded-none py-6 gap-2 text-base uppercase tracking-wide sport-btn-shadow"
                                  >
                                    <CreditCard className="w-5 h-5" />
                                    <span>Pagar {formatCurrency(totalAmount)} en Wompi</span>
                                    <ExternalLink className="w-4 h-4" />
                                  </Button>
                                )}

                                <Button
                                  type="button"
                                  onClick={handleContactClubWhatsApp}
                                  className={`${paymentEligibility.canPayMonthly ? "sm:w-auto" : "w-full"
                                    } bg-[#140B0D] border-2 border-[#140B0D] hover:bg-[#2E1017] text-[#F5F2EB] font-bold rounded-none py-6 px-6 gap-2 text-sm sm:text-base shrink-0`}
                                >
                                  <MessageSquare className="w-5 h-5 text-[#E11D48] shrink-0" />
                                  <span>
                                    {paymentEligibility.isUpToDate
                                      ? "Consultar mi estado por WhatsApp"
                                      : "Enviar comprobante por WhatsApp"}
                                  </span>
                                </Button>
                              </div>

                              <p className="text-xs text-[#E5E0D8]/90 flex items-start gap-1.5 px-1 leading-relaxed">
                                <Info className="w-3.5 h-3.5 text-[#DDD4C4] shrink-0 mt-0.5" />
                                <span>
                                  {paymentEligibility.isUpToDate
                                    ? "El botón de WhatsApp abre un chat directo con la administración del Club SOUL (305 435 3865) para resolver dudas o solicitar tu paz y salvo."
                                    : "Al hacer clic en «Enviar comprobante por WhatsApp», se abrirá un chat con tesorería del Club SOUL (305 435 3865) y un mensaje prellenado para adjuntar tu soporte de pago o resolver inquietudes sobre tu saldo."}
                                </span>
                              </p>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </div>

                    {/* Columna Derecha: Guía Clara de Pago Seguro */}
                    <div className="lg:col-span-5 space-y-6">
                      <Card className="bg-[#140B0D] border-2 border-[#140B0D] text-[#F5F2EB] sport-card-shadow-red rounded-none overflow-hidden">
                        <div className="h-1.5 w-full sport-stripes" />
                        <CardHeader className="border-b-2 border-[#8A0F24] pb-5">
                          <CardTitle className="text-lg font-extrabold text-[#FFFFFF] uppercase tracking-wide flex items-center gap-2">
                            <ShieldCheck className="w-5 h-5 text-[#E11D48]" />
                            Cómo funciona el Portal de Pagos
                          </CardTitle>
                          <CardDescription className="text-[#DDD4C4] text-sm">
                            Consulta privada, tarifas claras y validación directa con el Club SOUL.
                          </CardDescription>
                        </CardHeader>

                        <CardContent className="pt-5 space-y-3.5 text-sm text-[#E5E0D8]">
                          <div className="p-3.5 bg-[#220F14] border-l-4 border-[#8A0F24]">
                            <p className="font-bold text-[#FFFFFF] text-xs uppercase tracking-wider mb-1">
                              1. Consulta privada por documento
                            </p>
                            <p className="text-xs sm:text-sm leading-relaxed text-[#DDD4C4]">
                              Ningún listado de deportistas es visible al entrar. Debes ingresar el <strong>número de documento completo del deportista</strong> para validar tu cuenta y habilitar el pago.
                            </p>
                          </div>

                          <div className="p-3.5 bg-[#220F14] border-l-4 border-[#8A0F24]">
                            <p className="font-bold text-[#FFFFFF] text-xs uppercase tracking-wider mb-1">
                              2. Reglas de mensualidad
                            </p>
                            <p className="text-xs sm:text-sm leading-relaxed text-[#DDD4C4]">
                              Si apareces <strong>Al día</strong>, tu mes ya está cubierto y no se habilitan cobros. Si estás <strong>En mora</strong>, aplica únicamente la tarifa plena o saldo vencido (sin pronto pago).
                            </p>
                          </div>

                          <div className="p-3.5 bg-[#220F14] border-l-4 border-[#8A0F24]">
                            <p className="font-bold text-[#FFFFFF] text-xs uppercase tracking-wider mb-1">
                              3. Pago en Wompi + Soporte por WhatsApp
                            </p>
                            <p className="text-xs sm:text-sm leading-relaxed text-[#DDD4C4]">
                              Al abrir Nequi / Wompi copiamos el valor exacto automáticamente. Luego puedes usar <strong>«Enviar comprobante por WhatsApp»</strong> para confirmar tu pago con tesorería.
                            </p>
                          </div>

                          <div className="p-3.5 bg-[#220F14] border-l-4 border-[#E11D48]">
                            <p className="font-bold text-[#FFFFFF] text-xs uppercase tracking-wider mb-1">
                              4. Cómo validamos tu pago
                            </p>
                            <p className="text-xs sm:text-sm leading-relaxed text-[#DDD4C4]">
                              Abrir Wompi <strong>no</strong> te marca «Al día» automáticamente: el pago entra en estado <strong>Pendiente por revisar</strong>. Una vez Tesorería aprueba tu soporte (o Wompi confirma por webhook), tu estado pasa a <strong>Al día</strong> y quedas habilitado en cancha.
                            </p>
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  </div>
                ) : (
                  /* SUB-SECCIÓN DE TORNEOS ACTIVOS (CON VERIFICACIÓN OBLIGATORIA DE DOCUMENTO) */
                  <div className="space-y-6">
                    <div className="p-5 sm:p-6 rounded-none bg-[#140B0D] border-2 border-[#8A0F24] text-[#F5F2EB] sport-card-shadow-red">
                      {selectedAthlete && verifiedDocument ? (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                            <div>
                              <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                                Deportista verificado para pago de torneos
                              </p>
                              <p className="text-base font-bold text-[#FFFFFF]">
                                {selectedAthlete.name}{" "}
                                <span className="font-mono text-sm text-[#DDD4C4]">
                                  (Doc. {verifiedDocument})
                                </span>
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleClearDocumentLookup}
                            className="px-4 py-2 rounded-none border border-[#DDD4C4]/50 text-xs font-bold uppercase tracking-wider text-[#F5EFE6] hover:bg-[#8A0F24] transition-colors"
                          >
                            Cambiar documento
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleLookupByDocument} className="space-y-3">
                          <div>
                            <label
                              htmlFor="portal-torneo-doc-input"
                              className="text-sm font-bold text-[#FFFFFF] block uppercase tracking-wider"
                            >
                              Número de documento completo del deportista <span className="text-[#E11D48]">*</span>
                            </label>
                            <p className="text-xs sm:text-sm text-[#DDD4C4] mt-0.5">
                              Antes de pagar la inscripción a un torneo, valida el documento completo del deportista (sin puntos ni espacios).
                            </p>
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2.5">
                            <div className="relative flex items-center flex-1">
                              <Search className="w-5 h-5 text-[#DDD4C4] absolute left-4 pointer-events-none" />
                              <input
                                id="portal-torneo-doc-input"
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                value={documentInput}
                                onChange={(e) => {
                                  const cleaned = e.target.value.replace(/[^0-9a-zA-Z\s.-]/g, "");
                                  setDocumentInput(cleaned);
                                  if (lookupError) setLookupError(null);
                                }}
                                placeholder="Ej. 1098765432 (sin puntos ni espacios)"
                                className="w-full bg-[#220F14] border-2 border-[#8A0F24]/75 rounded-none pl-12 pr-10 py-3 text-base font-mono text-[#FFFFFF] placeholder-[#DDD4C4]/70 placeholder:font-sans focus:outline-none focus:border-[#FBF7F0]"
                              />
                              {documentInput && (
                                <button
                                  type="button"
                                  onClick={handleClearDocumentLookup}
                                  aria-label="Limpiar documento"
                                  className="absolute right-4 text-[#DDD4C4] hover:text-[#FFFFFF] text-base px-1 font-bold"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                            <button
                              type="submit"
                              disabled={searchingAthletes}
                              className="px-6 py-3 rounded-none bg-[#8A0F24] hover:bg-[#A8132D] text-[#FFFFFF] border-2 border-[#FFFFFF]/25 font-sport font-black italic text-lg uppercase tracking-wider disabled:opacity-60 shrink-0 transition-colors"
                            >
                              {searchingAthletes ? "Validando..." : "Validar documento"}
                            </button>
                          </div>
                          {lookupError && (
                            <div
                              role="alert"
                              className="p-3 bg-[#6E1225] border-l-4 border-[#E11D48] text-[#F5EFE6] text-xs sm:text-sm flex items-start gap-2"
                            >
                              <AlertTriangle className="w-4 h-4 text-[#DDD4C4] shrink-0 mt-0.5" />
                              <span>{lookupError}</span>
                            </div>
                          )}
                        </form>
                      )}
                    </div>

                    {orderedTournaments.length === 0 ? (
                      <div className="p-8 bg-[#140B0D] border-2 border-[#8A0F24] text-center text-[#F5EFE6] space-y-2">
                        <Trophy className="w-9 h-9 text-[#DDD4C4] mx-auto" />
                        <p className="font-sport font-black italic uppercase text-2xl">
                          No hay torneos activos abiertos en este momento
                        </p>
                        <p className="text-sm text-[#DDD4C4]">
                          Cuando la administración active un torneo, aparecerá aquí automáticamente para realizar el pago de inscripción.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {orderedTournaments.map((torneo) => {
                          const isConvocado = Boolean(
                            selectedAthlete && isAthleteAssignedToTournament(torneo, selectedAthlete)
                          );
                          const isHighlighted = highlightedTournamentId === torneo.id;
                          return (
                            <div
                              key={torneo.id}
                              data-public-tournament-card={torneo.id}
                              className={`bg-[#6E1225] text-[#F5F2EB] border-2 rounded-none p-7 flex flex-col justify-between transition-all ${
                                isConvocado || isHighlighted
                                  ? "border-emerald-400 ring-2 ring-emerald-400/60 sport-card-shadow"
                                  : "border-[#140B0D] sport-card-shadow"
                              }`}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-2 mb-4">
                                  <span className="inline-block -skew-x-12 text-xs font-sport font-black uppercase tracking-wider text-[#FFFFFF] bg-[#140B0D] border-l-4 border-[#E11D48] px-3.5 py-1">
                                    <span className="inline-block skew-x-12">{torneo.categoryTag}</span>
                                  </span>
                                  {isConvocado && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-500 text-[#052E16] text-[11px] font-black uppercase tracking-wider">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>¡Estás convocado(a)!</span>
                                    </span>
                                  )}
                                </div>
                                <h3 className="font-sport font-black italic uppercase text-3xl text-[#FFFFFF] leading-none">
                                  {torneo.name}
                                </h3>
                                <p className="text-base text-[#E5E0D8] mt-3 leading-relaxed">
                                  {torneo.description}
                                </p>

                                {torneo.assignedGroups.length > 0 && (
                                  <div className="mt-4 flex flex-wrap gap-1.5">
                                    {torneo.assignedGroups.map((g) => (
                                      <span
                                        key={g}
                                        className="text-[11px] font-bold uppercase px-2.5 py-0.5 bg-[#140B0D]/80 text-[#F5EFE6] border border-[#F5EFE6]/25"
                                      >
                                        {g}
                                      </span>
                                    ))}
                                  </div>
                                )}

                                <div className="mt-5 pt-4 border-t border-[#963146]/65 space-y-2 text-base text-[#D6CEC2]">
                                  {torneo.date && (
                                    <p className="flex items-center gap-2.5">
                                      <Calendar className="w-4 h-4 text-[#DDD4C4]" />
                                      <span>
                                        Fecha: <strong className="text-[#F5F2EB]">{torneo.date}</strong>
                                      </span>
                                    </p>
                                  )}
                                  {torneo.sede && (
                                    <p className="flex items-center gap-2.5">
                                      <MapPin className="w-4 h-4 text-[#DDD4C4]" />
                                      <span>
                                        Sede: <strong className="text-[#F5F2EB]">{torneo.sede}</strong>
                                      </span>
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="mt-6 pt-5 border-t border-[#963146]/65 flex items-center justify-between gap-3">
                                <div>
                                  <span className="text-sm text-[#DDD4C4] uppercase font-bold block">
                                    Inscripción
                                  </span>
                                  <span className="text-2xl font-extrabold text-[#F5F2EB] font-mono">
                                    {formatCurrency(torneo.price)}
                                  </span>
                                </div>

                                <Button
                                  type="button"
                                  onClick={() =>
                                    handleOpenWompi(
                                      torneo.price,
                                      `Inscripción Torneo: ${torneo.name}`,
                                      torneo.wompiLink || OFFICIAL_NEQUI_WOMPI_URL,
                                      { id: torneo.id, name: torneo.name }
                                    )
                                  }
                                  className="bg-[#FBF7F0] hover:bg-[#DDD4C4] text-[#140B0D] border-2 border-[#140B0D] font-extrabold text-sm uppercase tracking-wide rounded-none px-5 py-5 gap-2 sport-btn-shadow"
                                >
                                  <CreditCard className="w-4 h-4" />
                                  <span>Pagar</span>
                                  <ExternalLink className="w-4 h-4" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ESPACIO 6 — UBICACIÓN Y MAPA */}
          {activeSpace === "ubicacion" && (
            <section
              id="ubicacion"
              className="flex-1 min-h-[calc(100vh-116px)] py-14 sm:py-16 px-4 sm:px-8 flex flex-col justify-center"
            >
              <div className="max-w-7xl mx-auto w-full space-y-8">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b-4 border-[#140B0D] pb-6">
                  <div>
                    <span className="inline-block -skew-x-12 px-4 py-1 bg-[#140B0D] border-l-4 border-[#8A0F24] text-[#FFFFFF] font-sport font-extrabold text-sm uppercase tracking-widest mb-2">
                      <span className="inline-block skew-x-12">{siteContent.location.eyebrow}</span>
                    </span>
                    <h2 className="font-sport font-black italic uppercase text-4xl sm:text-6xl text-[#140B0D] tracking-tight leading-none">
                      {siteContent.location.titlePrefix}{" "}
                      <span className="text-[#8A0F24]">{siteContent.location.titleHighlight}</span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => navigateToSpace("horarios")}
                      className="px-5 py-2.5 rounded-none bg-[#FBF7F0] border-2 border-[#140B0D] text-[#140B0D] hover:bg-[#140B0D] hover:text-[#FFFFFF] font-sport font-black italic uppercase tracking-wider text-xl sport-btn-shadow"
                    >
                      Ver Horarios
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToSpace("contacto")}
                      className="px-5 py-2.5 rounded-none bg-[#8A0F24] border-2 border-[#140B0D] text-[#FFFFFF] hover:bg-[#A8132D] font-sport font-black italic uppercase tracking-wider text-xl sport-btn-shadow"
                    >
                      Redes y Contacto
                    </button>
                  </div>
                </div>

                {renderBeigeLocationBlock()}
              </div>
            </section>
          )}

          {/* ESPACIO 7 — CONTACTO Y REDES SOCIALES */}
          {activeSpace === "contacto" && (
            <section
              id="contacto"
              className="flex-1 min-h-[calc(100vh-116px)] py-14 sm:py-16 px-4 sm:px-8 flex flex-col justify-center"
            >
              <div className="max-w-6xl mx-auto w-full space-y-10">
                <div className="max-w-3xl mx-auto text-center flex flex-col items-center">
                  <div className="w-24 h-24 rounded-full border-[3px] border-[#140B0D] p-2 bg-[#6E1225] mb-4 sport-card-shadow-red">
                    <img
                      src={themeAssets.logoUrl}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = "/logo.png";
                      }}
                      alt="Club SOUL"
                      className="w-full h-full object-contain rounded-full"
                    />
                  </div>

                  <h2 className="font-sport font-black italic uppercase text-4xl sm:text-6xl text-[#140B0D] tracking-tight leading-none mb-2">
                    {siteContent.contact.titlePrefix}{" "}
                    <span className="text-[#8A0F24]">{siteContent.contact.titleHighlight}</span>
                  </h2>

                  <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-4xl sm:text-5xl text-[#8A0F24] mb-3" />

                  <p className="text-[#2C1A1D] text-lg sm:text-xl leading-relaxed font-semibold">
                    {siteContent.contact.subtitle}
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-4 mt-7">
                    <Link
                      to="/inscripcion"
                      className="px-8 py-3.5 rounded-none bg-[#8A0F24] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#A8132D] font-sport font-black italic uppercase tracking-wider text-2xl sport-btn-shadow"
                    >
                      {siteContent.hero.primaryCta}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setCourtesySaved(false);
                        setCourtesyModalOpen(true);
                      }}
                      className="px-8 py-3.5 rounded-none bg-[#140B0D] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#2E1017] font-sport font-black italic uppercase tracking-wider text-2xl sport-btn-shadow"
                    >
                      {siteContent.hero.secondaryCta}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToSpace("ubicacion")}
                      className="px-8 py-3.5 rounded-none bg-[#FBF7F0] text-[#140B0D] border-2 border-[#140B0D] hover:bg-[#8A0F24] hover:text-[#FFFFFF] font-sport font-black italic uppercase tracking-wider text-2xl sport-btn-shadow"
                    >
                      Ver Mapa
                    </button>
                  </div>
                </div>

                {/* Redes Sociales */}
                <div className="space-y-4">
                  <h3 className="font-sport font-black italic uppercase text-3xl sm:text-4xl text-[#140B0D] text-center">
                    {siteContent.contact.socialsTitlePrefix}{" "}
                    <span className="text-[#8A0F24]">{siteContent.contact.socialsTitleHighlight}</span>
                  </h3>
                  {renderBeigeSocialLinksGrid()}
                </div>

                {/* Trámites para deportistas activos: Novedad médica, vacaciones o Carta de Libertad */}
                <div className="p-5 sm:p-6 rounded-none bg-[#FBF7F0] border-2 border-[#140B0D] sport-card-shadow flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
                  <div>
                    <span className="inline-block -skew-x-12 px-3 py-0.5 bg-[#140B0D] text-[#FFFFFF] font-sport font-bold text-xs uppercase tracking-widest mb-1.5">
                      <span className="inline-block skew-x-12">Trámites para deportistas del club</span>
                    </span>
                    <p className="font-sport font-black italic uppercase text-xl sm:text-2xl text-[#140B0D] leading-tight">
                      ¿Vas a ausentarte o necesitas solicitar retiro y Carta de Libertad?
                    </p>
                    <p className="text-sm text-[#2C1A1D] mt-1">
                      Reporta incapacidad médica, vacaciones o radica tu solicitud formal de retiro para que administración tramite tu Carta de Libertad.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNoveltyModalOpen(true)}
                    className="px-6 py-3 rounded-none bg-[#140B0D] text-[#FFFFFF] border-2 border-[#140B0D] hover:bg-[#8A0F24] font-sport font-black italic uppercase tracking-wider text-lg shrink-0 sport-btn-shadow"
                  >
                    Reportar novedad / Retiro
                  </button>
                </div>

                <footer className="pt-6 border-t-[3px] border-[#140B0D] text-center text-base font-bold text-[#2C1A1D]">
                  <p>{siteContent.contact.footerCopyright}</p>
                </footer>
              </div>
            </section>
          )}

          {/* MODAL — AGENDAR CLASE DE CORTESÍA */}
          <PublicAthleteNoveltyModal
            open={noveltyModalOpen}
            onClose={() => setNoveltyModalOpen(false)}
            variant="beige"
            whatsappDigits={resolvedWhatsappDigits}
          />
          {courtesyModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140B0D]/80 p-4 overflow-y-auto">
              <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-none bg-[#140B0D] text-[#FFFFFF] border-[3px] border-[#8A0F24] sport-card-shadow-red relative text-left">
                <div className="h-2 w-full sport-stripes" />
                <div className="p-6 sm:p-8 relative">
                  <button
                    type="button"
                    onClick={() => setCourtesyModalOpen(false)}
                    aria-label="Cerrar"
                    className="absolute top-5 right-5 text-[#DDD4C4] hover:text-[#FFFFFF] p-1"
                  >
                    <X className="w-6 h-6" />
                  </button>

                  <span className="inline-block -skew-x-12 bg-[#8A0F24] text-[#FFFFFF] font-sport font-black text-sm px-3.5 py-1 uppercase tracking-widest mb-3">
                    <span className="inline-block skew-x-12">{siteContent.contact.courtesyModalBadge}</span>
                  </span>
                  <h3 className="font-sport font-black italic uppercase text-3xl sm:text-4xl text-[#FFFFFF] leading-none">
                    {siteContent.contact.courtesyModalTitle}
                  </h3>
                  <p className="text-base text-[#D6CEC2] mt-2">
                    {siteContent.contact.courtesyModalDesc}
                  </p>

                  {courtesySaved ? (
                    <div className="mt-6 space-y-5">
                      <div className="p-5 rounded-none bg-[#6C1427]/90 border-l-4 border-[#FBF7F0] space-y-2">
                        <div className="flex items-center gap-2.5 text-[#F5F2EB] font-bold text-lg">
                          <CheckCircle2 className="w-6 h-6 text-[#DDD4C4]" />
                          <span>Solicitud registrada correctamente</span>
                        </div>
                        <p className="text-base text-[#E5E0D8]">
                          Nuestro equipo revisará tu solicitud y te confirmará la cancha asignada. También puedes confirmar ahora mismo por WhatsApp:
                        </p>
                      </div>

                      <div className="flex flex-col gap-3">
                        <a
                          href={courtesyWhatsAppHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-4 px-5 rounded-none bg-[#F5F2EB] text-[#4A0B18] hover:bg-[#DDD4C4] font-extrabold text-base flex items-center justify-center gap-2.5 transition-colors"
                        >
                          <WhatsAppIcon className="w-5 h-5" />
                          <span>Confirmar horario por WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => setCourtesyModalOpen(false)}
                          className="w-full py-3.5 px-5 rounded-none bg-[#73172B] border border-[#AD3F55]/70 text-[#F5F2EB] hover:bg-[#861C32] font-bold text-base transition-colors"
                        >
                          Cerrar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitCourtesy} className="mt-6 space-y-4">
                      <div>
                        <label className="block text-sm font-bold text-[#DDD4C4] mb-1.5">
                          Nombre completo *
                        </label>
                        <input
                          type="text"
                          required
                          value={courtesyForm.nombre}
                          onChange={(e) => setCourtesyForm((p) => ({ ...p, nombre: e.target.value }))}
                          placeholder="Ej. Laura Gómez"
                          className="w-full bg-[#220F14] border border-[#AD3F55]/70 rounded-none px-4 py-3 text-base text-[#FFFFFF] placeholder-[#E5C9CE]/70 focus:outline-none focus:border-[#F5F2EB]"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-bold text-[#DDD4C4] mb-1.5">
                            WhatsApp / Teléfono *
                          </label>
                          <input
                            type="tel"
                            required
                            value={courtesyForm.telefono}
                            onChange={(e) => setCourtesyForm((p) => ({ ...p, telefono: e.target.value }))}
                            placeholder="Ej. 305 123 4567"
                            className="w-full bg-[#220F14] border border-[#AD3F55]/70 rounded-none px-4 py-3 text-base text-[#FFFFFF] placeholder-[#E5C9CE]/70 focus:outline-none focus:border-[#F5F2EB]"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-bold text-[#DDD4C4] mb-1.5">Edad</label>
                          <input
                            type="number"
                            min={6}
                            max={65}
                            value={courtesyForm.edad}
                            onChange={(e) => setCourtesyForm((p) => ({ ...p, edad: e.target.value }))}
                            placeholder="Ej. 16"
                            className="w-full bg-[#220F14] border border-[#AD3F55]/70 rounded-none px-4 py-3 text-base text-[#FFFFFF] placeholder-[#E5C9CE]/70 focus:outline-none focus:border-[#F5F2EB]"
                          />
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div>
                          <label className="block text-sm font-bold text-[#DDD4C4] mb-1.5">
                            ¿Cuánto tiempo llevas entrenando? *
                          </label>
                          <select
                            value={courtesyForm.tiempoEntrenando}
                            onChange={(e) => {
                              const selected =
                                COURTESY_TRAINING_TIME_OPTIONS.find((opt) => opt.value === e.target.value) ||
                                COURTESY_TRAINING_TIME_OPTIONS[0];
                              setCourtesyForm((p) => ({
                                ...p,
                                tiempoEntrenando: selected.value,
                                nivel: selected.nivel
                              }));
                            }}
                            className="w-full bg-[#220F14] border border-[#AD3F55]/70 rounded-none px-4 py-3 text-base text-[#FFFFFF] focus:outline-none focus:border-[#F5F2EB]"
                          >
                            {COURTESY_TRAINING_TIME_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value} className="bg-[#140B0D] text-white">
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <p className="text-sm text-[#DDD4C4] mt-1.5 font-medium">
                            Categoría asignada: <strong className="text-[#F5F2EB]">{courtesyForm.nivel}</strong>
                          </p>
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-[#DDD4C4] mb-1.5">
                            Jornada preferida
                          </label>
                          <select
                            value={courtesyForm.diaPreferido}
                            onChange={(e) =>
                              setCourtesyForm((p) => ({ ...p, diaPreferido: e.target.value }))
                            }
                            className="w-full bg-[#220F14] border border-[#AD3F55]/70 rounded-none px-4 py-3 text-base text-[#FFFFFF] focus:outline-none focus:border-[#F5F2EB]"
                          >
                            <option value="Lunes / Miércoles (Tarde)" className="bg-[#140B0D] text-white">
                              Lunes / Miércoles (Tarde)
                            </option>
                            <option value="Martes / Jueves (Tarde-Noche)" className="bg-[#140B0D] text-white">
                              Martes / Jueves (Tarde-Noche)
                            </option>
                            <option value="Viernes (Tarde-Noche)" className="bg-[#140B0D] text-white">
                              Viernes (Tarde-Noche)
                            </option>
                            <option value="Sábado / Domingo (Mañana)" className="bg-[#140B0D] text-white">
                              Sábado / Domingo (Mañana)
                            </option>
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-col gap-3 pt-3">
                        <button
                          type="submit"
                          disabled={courtesySaving}
                          className="w-full py-4 px-5 rounded-none bg-[#F5F2EB] text-[#4A0B18] hover:bg-[#DDD4C4] font-extrabold text-base uppercase tracking-wider transition-colors disabled:opacity-60"
                        >
                          {courtesySaving ? "Registrando solicitud..." : "Reservar mi clase de cortesía"}
                        </button>

                        <a
                          href={courtesyWhatsAppHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-3.5 px-5 rounded-none bg-[#8A0F24] border-2 border-[#FFFFFF]/25 text-[#FFFFFF] hover:bg-[#A8132D] font-sport font-black italic uppercase tracking-wider text-xl flex items-center justify-center gap-2 transition-colors"
                        >
                          <WhatsAppIcon className="w-5 h-5" />
                          <span>Agendar directo por WhatsApp ({WHATSAPP_DISPLAY})</span>
                        </a>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MODAL DE CONFIRMACIÓN PRE-REDIRECCIÓN WOMPI */}
          {paymentModalData?.open && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140B0D]/80 p-4">
              <div className="w-full max-w-md rounded-none bg-[#140B0D] text-[#FFFFFF] border-[3px] border-[#8A0F24] sport-card-shadow-red overflow-hidden text-center relative">
                <div className="h-2 w-full sport-stripes" />
                <div className="p-7 sm:p-8 space-y-5 relative">
                  <button
                    type="button"
                    onClick={() => setPaymentModalData(null)}
                    aria-label="Cerrar"
                    className="absolute top-4 right-4 text-[#DDD4C4] hover:text-[#FFFFFF] text-lg px-2 py-1 font-bold"
                  >
                    ✕
                  </button>

                  <div className="w-16 h-16 rounded-none bg-[#73172B] border-2 border-[#DDD4C4] flex items-center justify-center mx-auto text-[#F5F2EB]">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>

                  <div className="space-y-2">
                    <span className="inline-block bg-[#F5F2EB] text-[#4A0B18] text-xs font-extrabold px-3.5 py-1 uppercase tracking-widest">
                      Pasarela Oficial Nequi / Wompi
                    </span>
                    <h3 className="text-2xl font-extrabold text-[#FFFFFF] leading-tight">
                      Valor copiado al portapapeles
                      <span className="text-[#DDD4C4] block mt-1 font-mono font-extrabold">
                        ({formatCurrency(paymentModalData.amount)})
                      </span>
                    </h3>
                    <p className="text-base text-[#E5E0D8] font-semibold">
                      {paymentModalData.conceptLabel}
                    </p>
                    {paymentModalData.notificationRef && (
                      <p className="text-sm text-[#F5F2EB] font-semibold bg-[#6C1427]/90 border border-[#BD4D63]/75 px-3.5 py-2 inline-block">
                        Notificación enviada • Ref:{" "}
                        <span className="font-mono">{paymentModalData.notificationRef}</span>
                      </p>
                    )}
                  </div>

                  <div className="p-4 bg-[#220F14] border-l-4 border-[#8A0F24] text-base text-[#E5E0D8] leading-relaxed">
                    En la siguiente pantalla de <strong className="text-[#FFFFFF]">Nequi / Wompi</strong>, mantén presionada la casilla del valor y selecciona{" "}
                    <strong className="text-[#F5F2EB] underline">Pegar</strong>.
                    <span className="font-mono text-sm text-[#DDD4C4] block mt-2">
                      Valor en portapapeles: <strong className="text-[#FFFFFF]">{paymentModalData.amount}</strong>
                    </span>
                  </div>

                  <div className="flex flex-col gap-3 pt-1">
                    <a
                      href={paymentModalData.targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setPaymentModalData(null)}
                      className="w-full py-4 px-5 rounded-none bg-[#8A0F24] hover:bg-[#A8132D] text-[#FFFFFF] border-2 border-[#FFFFFF]/25 font-sport font-black italic text-xl uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Continuar a Nequi / Wompi</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>

                    <button
                      type="button"
                      onClick={async () => {
                        await copyPlainAmountToClipboard(paymentModalData.amount);
                        setPaymentModalData((prev) => (prev ? { ...prev, copiedAgain: true } : null));
                      }}
                      className="w-full py-3.5 px-4 rounded-none bg-[#220F14] hover:bg-[#3A121C] border border-[#DDD4C4]/40 text-[#F5EFE6] font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {paymentModalData.copiedAgain ? "Valor copiado de nuevo" : "Copiar valor de nuevo"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <div
      data-theme-effect={activeTheme.decorationEffect || "none"}
      className="font-landing w-full min-h-screen flex flex-col relative overflow-x-hidden"
      style={{
        backgroundColor: "var(--color-background)",
        color: "var(--color-text-primary)"
      }}
    >
      {/* Atmósfera Dinámica: Color de fondo + Escena Editorial o Textura del tema + Bokeh + Grano fino */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, color-mix(in srgb, var(--color-background) 92%, var(--color-primary)) 0%, var(--color-background) 55%, color-mix(in srgb, var(--color-background) 88%, var(--color-secondary)) 100%)"
          }}
        />
        {themeAssets.backgroundPatternUrl && (() => {
          const patternLower = themeAssets.backgroundPatternUrl.toLowerCase();
          const isSvgPattern = patternLower.includes(".svg");
          const isSeasonalEditorial = patternLower.includes("-backdrop");

          return (
            <>
              <div
                className={`absolute inset-0 ${isSeasonalEditorial
                  ? "opacity-80"
                  : isSvgPattern
                    ? "opacity-45"
                    : "opacity-30 mix-blend-luminosity"
                  }`}
                style={{
                  backgroundImage: `url('${themeAssets.backgroundPatternUrl}')`,
                  backgroundSize: isSvgPattern ? "170px 170px" : "cover",
                  backgroundPosition: "center top",
                  backgroundRepeat: isSvgPattern ? "repeat" : "no-repeat"
                }}
              />
              {/* Viñeta central sutil para que el arte editorial brille en los bordes y el texto central mantenga 100% legibilidad */}
              {isSeasonalEditorial && (
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(ellipse at 50% 44%, rgb(var(--color-background-rgb) / 0.62) 0%, rgb(var(--color-background-rgb) / 0.25) 55%, rgb(var(--color-background-rgb) / 0.45) 100%)"
                  }}
                />
              )}
            </>
          );
        })()}
        {/* Bokeh ambiental desenfocado impulsado por los colores del tema */}
        <div
          className="absolute -top-28 -left-24 w-[440px] h-[440px] rounded-full blur-[130px]"
          style={{ backgroundColor: "rgb(var(--color-primary-rgb) / 0.28)" }}
        />
        <div
          className="absolute top-[28%] -right-24 w-[420px] h-[420px] rounded-full blur-[130px]"
          style={{ backgroundColor: "rgb(var(--color-accent-rgb) / 0.18)" }}
        />
        <div
          className="absolute bottom-[-120px] left-[22%] w-[460px] h-[460px] rounded-full blur-[140px]"
          style={{ backgroundColor: "rgb(var(--color-primary-rgb) / 0.22)" }}
        />
        <div
          className="absolute top-[55%] left-[10%] w-[240px] h-[240px] rounded-full blur-[100px]"
          style={{ backgroundColor: "rgb(var(--color-accent-rgb) / 0.12)" }}
        />
        {/* Textura sutil de grano fino */}
        <div className="absolute inset-0 soul-grain-overlay opacity-45 mix-blend-overlay" />
      </div>

      {/* Decoración ambiental animada de temporada (Nieve / Halloween / Torneo / Año Nuevo) */}
      <SeasonalBackdrop effect={activeTheme.decorationEffect} />

      {/* BARRA DE MODO VISTA PREVIA POR URL (?previewTheme=ID) */}
      {isPreviewMode && (
        <div
          className="relative z-[60] px-4 py-2.5 border-b border-white/25 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-center gap-3 shadow-lg"
          style={{
            backgroundColor: "var(--color-accent)",
            color: "var(--color-on-accent)"
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              Modo Vista Previa activo: <strong>{activeTheme.name}</strong> (aún no publicado para visitantes)
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await activateTheme(activeTheme.id);
                clearPreview();
              }}
              className="px-3 py-1 rounded-full bg-black text-white hover:bg-zinc-800 text-xs font-extrabold uppercase tracking-wider transition-colors"
            >
              Activar ahora
            </button>
            <Link
              to="/admin/disenos"
              className="px-3 py-1 rounded-full bg-white/85 text-black hover:bg-white text-xs font-extrabold uppercase tracking-wider transition-colors"
            >
              Volver al catálogo
            </Link>
            <button
              type="button"
              onClick={clearPreview}
              className="px-2.5 py-1 rounded-full border border-black/30 hover:bg-black/10 text-xs font-bold transition-colors"
            >
              Salir
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          BARRA DE NAVEGACIÓN SUPERIOR — COMPACTA EN UNA SOLA FILA
          ========================================================================= */}
      <header
        className="sticky top-0 z-50 backdrop-blur-xl border-b shadow-[0_6px_24px_rgba(0,0,0,0.5)]"
        style={{
          backgroundColor: "rgb(var(--color-background-rgb) / 0.88)",
          borderColor: "rgb(var(--color-accent-rgb) / 0.42)",
          color: "var(--color-text-primary)"
        }}
      >
        {/* Franja superior delgada: Acceso directo al Login del Staff / Admin */}
        <div
          className="border-b"
          style={{
            backgroundColor: "rgb(var(--color-background-rgb) / 0.72)",
            borderColor: "rgb(var(--color-accent-rgb) / 0.2)"
          }}
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-0.5 flex items-center justify-start">
            <Link
              to="/login"
              className="group inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold border transition-all duration-200 hover:shadow-[0_0_14px_rgb(var(--color-accent-rgb)/0.35)]"
              style={{
                backgroundColor: "rgb(var(--color-surface-rgb) / 0.88)",
                borderColor: "rgb(var(--color-accent-rgb) / 0.55)",
                color: "var(--color-text-primary)"
              }}
            >
              <ShieldCheck className="w-3 h-3 text-[var(--color-accent)] shrink-0" />
              <span className="opacity-90">¿Eres parte del staff?</span>
              <span className="font-extrabold uppercase tracking-wider text-[var(--color-accent)] group-hover:underline underline-offset-2">
                Inicia sesión
              </span>
            </Link>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 sm:py-2 flex flex-col lg:flex-row items-center justify-between gap-2 lg:gap-3">
          {/* Logo e Identidad compacto */}
          <button
            type="button"
            onClick={() => navigateToSpace("hero")}
            className="flex items-center gap-2.5 text-left shrink-0"
          >
            <div
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 p-0.5 overflow-hidden shrink-0"
              style={{
                borderColor: "var(--color-accent)",
                backgroundColor: "var(--color-surface)",
                boxShadow: "0 0 14px rgb(var(--color-accent-rgb) / 0.3)"
              }}
            >
              <img
                src={themeAssets.logoUrl}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "/logo.png";
                }}
                alt="Club SOUL"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div>
              <span className="font-sport font-black text-xl sm:text-2xl tracking-wider uppercase block leading-none text-[var(--color-text-primary)]">
                <span className="italic text-[var(--color-accent)]">{siteContent.hero.brandTitle}</span>{" "}
                <span className="opacity-95">{siteContent.hero.brandAccent}</span>
              </span>
              <span className="block text-[var(--color-accent)]">
                <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-sm sm:text-base leading-none" />
              </span>
            </div>
          </button>

          {/* Navegación Principal — Una sola línea limpia en escritorio */}
          <nav
            aria-label="Navegación principal"
            className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-1 xl:gap-1.5"
          >
            {SPACES_NAV.map((item) => {
              const isActive = activeSpace === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToSpace(item.id)}
                  className={`px-2.5 xl:px-3 py-1.5 rounded-full text-[11px] xl:text-xs font-extrabold uppercase tracking-wide whitespace-nowrap transition-all duration-200 ${isActive
                    ? "soul-gold-gradient text-[var(--color-on-accent)] border border-white/60 shadow-[0_0_18px_rgb(var(--color-accent-rgb)/0.42)]"
                    : "bg-[color:rgb(var(--color-surface-rgb)/0.88)] border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] hover:border-white/80 hover:bg-[color:rgb(var(--color-accent-rgb)/0.2)]"
                    }`}
                >
                  <span className="hidden sm:inline">{item.label}</span>
                  <span className="sm:hidden">{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* CTA Rápidos en Cabecera */}
          <div className="hidden xl:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCourtesySaved(false);
                setCourtesyModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-full border border-[color:rgb(var(--color-accent-rgb)/0.8)] bg-[color:rgb(var(--color-surface-rgb)/0.9)] text-[var(--color-accent)] hover:bg-[color:rgb(var(--color-accent-rgb)/0.2)] font-extrabold text-[11px] uppercase tracking-wider whitespace-nowrap transition-colors"
            >
              Cortesía
            </button>
            <Link
              to="/inscripcion"
              className="px-3.5 py-1.5 rounded-full soul-gold-gradient text-[var(--color-on-accent)] border border-white/60 font-extrabold text-[11px] uppercase tracking-wider whitespace-nowrap shadow-[0_4px_14px_rgb(var(--color-accent-rgb)/0.35)] transition-transform hover:-translate-y-0.5"
            >
              {siteContent.hero.primaryCta}
            </Link>
          </div>
        </div>
      </header>

      {/* Marco superior temático (cintillo festivo / telarañas de Halloween) */}
      <SeasonalTopFrame effect={activeTheme.decorationEffect} />

      {/* =========================================================================
          CONTENIDO PRINCIPAL
          ========================================================================= */}
      <main className="flex-1 flex flex-col relative z-10">
        {/* -----------------------------------------------------------------------
            ESPACIO 1 — INICIO: ESCUDO PROTAGONISTA + LISTA DE TARJETAS PÍLDORA (3 VARIANTES)
            ----------------------------------------------------------------------- */}
        {activeSpace === "hero" && (
          <section
            id="hero"
            className="flex-1 py-12 sm:py-16 px-4 sm:px-8 flex flex-col justify-center items-center"
          >
            <div className="max-w-5xl mx-auto w-full flex flex-col items-center text-center">
              {/* Cinta Superior Luminosa */}
              <div
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full border text-xs sm:text-sm font-extrabold tracking-widest uppercase mb-7"
                style={{
                  backgroundColor: "rgb(var(--color-surface-rgb) / 0.88)",
                  borderColor: "rgb(var(--color-accent-rgb) / 0.6)",
                  color: "var(--color-accent)",
                  boxShadow: "0 0 24px rgb(var(--color-accent-rgb) / 0.18)"
                }}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{dynamicHeroTopBanner}</span>
              </div>

              {/* Emblema Oficial del Club como Protagonista (+ Corona/Gorro 3D y Medallón de Temporada) */}
              <div
                className={`mb-6 relative inline-flex items-center justify-center ${activeTheme.decorationEffect === "christmas"
                  ? "mt-10 sm:mt-12"
                  : activeTheme.decorationEffect === "halloween"
                    ? "mt-12 sm:mt-14"
                    : ""
                  }`}
              >
                <SeasonalLogoCrown effect={activeTheme.decorationEffect} />
                <div
                  className="w-36 h-36 sm:w-44 sm:h-44 rounded-full border-2 p-2.5 flex items-center justify-center"
                  style={{
                    borderColor: "var(--color-accent)",
                    background:
                      "linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 55%, #000000) 0%, var(--color-background) 100%)",
                    boxShadow: "0 0 45px rgb(var(--color-accent-rgb) / 0.34)"
                  }}
                >
                  <img
                    src={themeAssets.logoUrl}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/logo.png";
                    }}
                    alt="Emblema Oficial Club de Voleibol SOUL"
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>
                {themeAssets.badgeOrDecorationUrl && (
                  <div
                    className="w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-full overflow-hidden border-2 bg-black/80 absolute -bottom-2 -right-4 shadow-[0_10px_28px_rgba(0,0,0,0.82)] z-20"
                    style={{
                      borderColor: "var(--color-accent)",
                      boxShadow: "0 0 22px rgb(var(--color-accent-rgb) / 0.42)"
                    }}
                  >
                    <img
                      src={themeAssets.badgeOrDecorationUrl}
                      alt={`Medallón ${activeTheme.name}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Título Principal con palabra destacada */}
              <h1 className="font-sport font-black uppercase text-5xl sm:text-7xl lg:text-8xl tracking-tight leading-[0.92] text-[var(--color-text-primary)]">
                {siteContent.hero.mainTitle}{" "}
                <span className="italic text-[var(--color-accent)]">
                  {siteContent.hero.mainTitleHighlight}
                </span>
              </h1>

              {/* Firma Oficial en Cursiva */}
              <div className="mt-2.5">
                <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-4xl sm:text-5xl text-[var(--color-accent)] leading-none" />
              </div>

              {/* Lema Oficial */}
              <p className="text-lg sm:text-2xl font-semibold text-[var(--color-text-secondary)] mt-4 max-w-2xl">
                {siteContent.hero.slogan}
              </p>

              {/* Llamados a la Acción Principales */}
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3.5 w-full sm:w-auto mt-7">
                <Link
                  to="/inscripcion"
                  className="inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-full soul-gold-gradient text-[var(--color-on-accent)] border border-white/60 font-extrabold text-base sm:text-lg tracking-wide uppercase shadow-[0_8px_28px_rgb(var(--color-accent-rgb)/0.4)] transition-transform hover:-translate-y-0.5"
                >
                  <span>{siteContent.hero.primaryCta}</span>
                  <ArrowRight className="w-5 h-5" />
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    setCourtesySaved(false);
                    setCourtesyModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-full soul-pill-purple border border-[color:rgb(var(--color-accent-rgb)/0.55)] hover:border-[var(--color-accent)] text-[var(--color-on-primary)] font-extrabold text-base sm:text-lg tracking-wide uppercase shadow-[0_8px_26px_rgb(var(--color-primary-rgb)/0.38)] transition-transform hover:-translate-y-0.5"
                >
                  <Calendar className="w-5 h-5 text-[var(--color-accent)]" />
                  <span>{siteContent.hero.secondaryCta}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateToSpace("informacion")}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-[color:rgb(var(--color-surface-rgb)/0.9)] border border-[color:rgb(var(--color-accent-rgb)/0.6)] text-[var(--color-accent)] hover:border-white/80 font-extrabold text-base sm:text-lg tracking-wide uppercase transition-transform hover:-translate-y-0.5"
                >
                  <Info className="w-5 h-5" />
                  <span>{siteContent.hero.tertiaryCta}</span>
                </button>
              </div>

              {/* Banner Hero Opcional del Tema Activo (si Marketing cargó heroBannerUrl) */}
              {themeAssets.heroBannerUrl && (
                <div
                  className="w-full max-w-4xl mt-10 rounded-[28px] overflow-hidden border shadow-[0_18px_45px_rgba(0,0,0,0.55)] relative"
                  style={{ borderColor: "rgb(var(--color-accent-rgb) / 0.55)" }}
                >
                  <img
                    src={themeAssets.heroBannerUrl}
                    alt={`Banner de campaña ${activeTheme.name}`}
                    className="w-full h-52 sm:h-72 object-cover object-center"
                  />
                  <div
                    className="absolute inset-x-0 bottom-0 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-left"
                    style={{
                      background:
                        "linear-gradient(180deg, transparent 0%, rgb(var(--color-background-rgb) / 0.92) 85%)"
                    }}
                  >
                    <span className="font-sport font-black uppercase text-xl sm:text-2xl text-white tracking-wide">
                      Campaña Activa • <span className="text-[var(--color-accent)]">{activeTheme.name}</span>
                    </span>
                    <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-2xl text-[var(--color-accent)]" />
                  </div>
                </div>
              )}

              {/* TORNEOS ACTIVOS EN LA PÁGINA PÚBLICA (TEMAS DINÁMICOS) */}
              {tournaments.length > 0 && (
                <div className="w-full max-w-4xl mt-12 space-y-5 text-left" data-public-tournaments-section="true">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[color:rgb(var(--color-accent-rgb)/0.35)] pb-4">
                    <div>
                      <span className="text-xs font-extrabold uppercase tracking-[0.22em] text-[var(--color-accent)] block">
                        {siteContent.hero.tournamentsEyebrow}
                      </span>
                      <h2 className="font-sport font-black uppercase text-3xl sm:text-5xl text-white tracking-wide leading-none mt-1">
                        {siteContent.hero.tournamentsTitle} ({tournaments.length})
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => openTournamentPaymentSection()}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full soul-gold-gradient text-[#140C02] font-extrabold text-xs sm:text-sm uppercase tracking-wider self-start sm:self-auto"
                    >
                      <Trophy className="w-4 h-4" />
                      <span>{siteContent.hero.tournamentsCta}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {tournaments.map((torneo) => (
                      <div
                        key={torneo.id}
                        className="rounded-2xl p-5 bg-[color:rgb(var(--color-surface-rgb)/0.9)] border border-[color:rgb(var(--color-accent-rgb)/0.4)] text-white flex flex-col justify-between gap-4 shadow-lg"
                      >
                        <div className="space-y-2">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-black/50 text-[var(--color-accent)] border border-[color:rgb(var(--color-accent-rgb)/0.4)]">
                            {torneo.categoryTag}
                          </span>
                          <h3 className="font-sport font-black uppercase text-2xl leading-tight">
                            {torneo.name}
                          </h3>
                          <p className="text-xs text-zinc-300 leading-relaxed">{torneo.description}</p>
                          <div className="text-[11px] text-zinc-300 space-y-1 pt-1">
                            {torneo.date && <p>📅 {torneo.date}</p>}
                            {torneo.sede && <p>📍 {torneo.sede}</p>}
                          </div>
                          {torneo.assignedGroups.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-1">
                              {torneo.assignedGroups.map((g) => (
                                <span
                                  key={g}
                                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-zinc-100"
                                >
                                  {g}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                          <span className="text-lg font-extrabold font-mono text-[var(--color-accent)]">
                            {formatCurrency(torneo.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openTournamentPaymentSection(torneo.id)}
                            className="px-3.5 py-1.5 rounded-full soul-gold-gradient text-[#140C02] text-xs font-extrabold uppercase"
                          >
                            Pagar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* LISTA VERTICAL DE TARJETAS HORIZONTALES EN FORMATO PÍLDORA (3 VARIANTES ALTERNADAS) */}
              <div className="w-full max-w-4xl mt-14 space-y-6 text-left">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[color:rgb(var(--color-accent-rgb)/0.3)] pb-4 text-center sm:text-left">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-[0.22em] text-[var(--color-accent)] block">
                      {siteContent.hero.agendaEyebrow}
                    </span>
                    <h2 className="font-sport font-black uppercase text-3xl sm:text-5xl text-white tracking-wide leading-none mt-1">
                      {siteContent.hero.agendaTitle}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateToSpace("precios")}
                    className="inline-flex items-center justify-center sm:justify-end gap-1.5 text-sm font-bold text-[var(--color-accent)] hover:text-white uppercase tracking-wider"
                  >
                    <span>Ver todos los planes</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-4">
                  {[
                    {
                      id: "pill-fundamentacion",
                      weekday: "SÁB",
                      dayNumber: "15",
                      month: "MAR",
                      title: "INICIACIÓN Y FUNDAMENTACIÓN",
                      modality: "Voleibol de Piso • Mixto",
                      ageOrDetail: "0 a 6 meses • Desde edades pequeñas",
                      location: "Parque del Country Sur",
                      priceLabel: "CORTESÍA GRATIS",
                      onAction: () => {
                        setCourtesySaved(false);
                        setCourtesyModalOpen(true);
                      }
                    },
                    {
                      id: "pill-tecnificacion",
                      weekday: "MIÉ",
                      dayNumber: "19",
                      month: "MAR",
                      title: "TECNIFICACIÓN FEMENINA & MASCULINA",
                      modality: "Entreno Técnico • 6v6",
                      ageOrDetail: "6 meses a 1 año • Plan Básico",
                      location: "Parque del Country Sur",
                      priceLabel: "$95.000",
                      onAction: () => navigateToSpace("precios")
                    },
                    {
                      id: "pill-perfeccionamiento",
                      weekday: "SÁB",
                      dayNumber: "22",
                      month: "MAR",
                      title: "PERFECCIONAMIENTO JUVENIL U17",
                      modality: "Ritmo de Partido • Femenino",
                      ageOrDetail: "1 a 1.5 años • Plan Alfa",
                      location: "Parque del Country Sur",
                      priceLabel: "$135.000",
                      onAction: () => navigateToSpace("precios")
                    },
                    {
                      id: "pill-seleccion",
                      weekday: "DOM",
                      dayNumber: "05",
                      month: "ABR",
                      title: "SELECCIÓN JUVENIL Y MAYORES",
                      modality: "Alto Rendimiento • Competencia",
                      ageOrDetail: "1.5 a 2+ años • Plan Beta",
                      location: "Parque del Country Sur",
                      priceLabel: "$155.000",
                      onAction: () => navigateToSpace("precios")
                    },
                    {
                      id: "pill-copa-elite",
                      weekday: "SÁB",
                      dayNumber: "18",
                      month: "ABR",
                      title: "COPA ÉLITE INTERCLUBES BOGOTÁ",
                      modality: "Torneo Oficial • Selección & Mayores",
                      ageOrDetail: "Incluye arbitraje y carnetización",
                      location: "Coliseo El Salitre",
                      priceLabel: "$65.000",
                      onAction: () =>
                        handleOpenWompi(65000, "Copa Élite Interclubes Bogotá 2026", OFFICIAL_NEQUI_WOMPI_URL)
                    },
                    {
                      id: "pill-festival",
                      weekday: "SÁB",
                      dayNumber: "25",
                      month: "ABR",
                      title: "FESTIVAL FORMATIVO VOLEIBOL SOUL",
                      modality: "Categorías Formativas • Mixto",
                      ageOrDetail: "Medalla, carnet e hidratación",
                      location: "Parque del Country Sur",
                      priceLabel: "$45.000",
                      onAction: () =>
                        handleOpenWompi(45000, "Festival Formativo de Voleibol SOUL", OFFICIAL_NEQUI_WOMPI_URL)
                    }
                  ].map((item, idx) => {
                    const variants: PillVariant[] = ["purple", "black", "gold"];
                    return (
                      <PillEventCard
                        key={item.id}
                        variant={variants[idx % 3]}
                        weekday={item.weekday}
                        dayNumber={item.dayNumber}
                        month={item.month}
                        title={item.title}
                        modality={item.modality}
                        ageOrDetail={item.ageOrDetail}
                        location={item.location}
                        priceLabel={item.priceLabel}
                        onAction={item.onAction}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* -----------------------------------------------------------------------
            ESPACIO 2 — INFORMACIÓN BÁSICA Y SERVICIOS
            ----------------------------------------------------------------------- */}
        {activeSpace === "informacion" && (
          <section
            id="informacion"
            className="flex-1 min-h-[calc(100vh-80px)] py-14 sm:py-16 px-4 sm:px-8 flex flex-col justify-center"
          >
            <div className="max-w-7xl mx-auto w-full space-y-10">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[color:rgb(var(--color-accent-rgb)/0.35)] pb-6">
                <div className="max-w-3xl">
                  <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-purple-950/80 border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] text-xs font-extrabold uppercase tracking-widest mb-3">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{siteContent.info.eyebrow}</span>
                  </span>
                  <h2 className="font-sport font-black uppercase text-4xl sm:text-6xl text-white tracking-tight leading-[0.95]">
                    {siteContent.info.title}{" "}
                    <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-4xl sm:text-5xl text-purple-200 ml-1" />
                  </h2>
                  <p className="text-lg sm:text-xl text-zinc-300 mt-3 leading-relaxed">
                    {siteContent.info.subtitle}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Link
                    to="/inscripcion"
                    className="px-6 py-3 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/85 font-extrabold text-base uppercase tracking-wider inline-flex items-center gap-2 shadow-[0_6px_20px_rgba(212,175,55,0.35)]"
                  >
                    <span>{siteContent.hero.primaryCta}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setCourtesySaved(false);
                      setCourtesyModalOpen(true);
                    }}
                    className="px-6 py-3 rounded-full soul-pill-purple border border-purple-300/40 hover:border-[var(--color-accent)] text-white font-extrabold text-base uppercase tracking-wider"
                  >
                    {siteContent.hero.secondaryCta}
                  </button>
                </div>
              </div>

              {/* 3 Pilares Atléticos alternando variantes */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[
                  {
                    variant: "purple" as const,
                    icon: Flame,
                    title: siteContent.info.pillar1Title,
                    desc: siteContent.info.pillar1Desc,
                    img: "/catalogo/spike.jpg",
                    alt: "Remate en cancha de voleibol"
                  },
                  {
                    variant: "black" as const,
                    icon: HeartHandshake,
                    title: siteContent.info.pillar2Title,
                    desc: siteContent.info.pillar2Desc,
                    img: "/catalogo/defense.jpg",
                    alt: "Defensa de equipo en voleibol"
                  },
                  {
                    variant: "gold" as const,
                    icon: Award,
                    title: siteContent.info.pillar3Title,
                    desc: siteContent.info.pillar3Desc,
                    img: "/catalogo/block.jpg",
                    alt: "Bloqueo profesional en voleibol"
                  }
                ].map((pillar) => {
                  const PIcon = pillar.icon;
                  const isGold = pillar.variant === "gold";
                  const cardTheme =
                    pillar.variant === "purple"
                      ? "soul-pill-purple border-purple-300/35 text-white"
                      : pillar.variant === "black"
                        ? "soul-pill-black border-[color:rgb(var(--color-accent-rgb)/0.55)] text-white"
                        : "soul-pill-gold border-[#FFF3C4]/75 text-[#140C02]";
                  return (
                    <div
                      key={pillar.title}
                      className={`rounded-[28px] border shadow-[0_14px_36px_rgba(0,0,0,0.5)] overflow-hidden flex flex-col transition-all duration-300 hover:-translate-y-1 ${cardTheme}`}
                    >
                      <div className="relative h-40 overflow-hidden border-b border-white/15">
                        <img
                          src={pillar.img}
                          alt={pillar.alt}
                          className="w-full h-full object-cover object-center"
                        />
                        <div className="absolute bottom-3 left-3 w-11 h-11 rounded-full bg-[#120C1A]/90 border border-[#E5C158] flex items-center justify-center text-[var(--color-accent)]">
                          <PIcon className="w-5 h-5" />
                        </div>
                      </div>
                      <div className="p-6 space-y-2">
                        <h3 className="font-sport font-black uppercase text-2xl sm:text-3xl tracking-wide leading-none">
                          {pillar.title}
                        </h3>
                        <p className={`text-base leading-relaxed ${isGold ? "text-[#2A1B05] font-medium" : "text-zinc-200"}`}>
                          {pillar.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Servicios y Propuesta */}
                <div className="lg:col-span-6 p-7 sm:p-9 rounded-[28px] soul-pill-black text-white border border-[color:rgb(var(--color-accent-rgb)/0.5)] shadow-[0_16px_42px_rgba(0,0,0,0.55)] flex flex-col justify-between gap-8">
                  <div className="space-y-6">
                    <h3 className="font-sport font-black uppercase text-3xl sm:text-4xl text-[var(--color-accent)] tracking-wide border-b border-[color:rgb(var(--color-accent-rgb)/0.3)] pb-3">
                      {siteContent.info.servicesTitle}
                    </h3>
                    <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
                      {siteContent.info.servicesIntro}
                    </p>

                    <ul className="space-y-4">
                      <li className="flex items-start gap-3.5 text-base sm:text-lg text-zinc-100">
                        <CheckCircle2 className="w-6 h-6 text-[var(--color-accent)] shrink-0 mt-0.5" />
                        <span>
                          <strong>{siteContent.info.service1Label}</strong> {siteContent.info.service1Text}
                        </span>
                      </li>
                      <li className="flex items-start gap-3.5 text-base sm:text-lg text-zinc-100">
                        <CheckCircle2 className="w-6 h-6 text-[var(--color-accent)] shrink-0 mt-0.5" />
                        <span>
                          <strong>{siteContent.info.service2Label}</strong> {siteContent.info.service2Text}
                        </span>
                      </li>
                      <li className="flex items-start gap-3.5 text-base sm:text-lg text-zinc-100">
                        <CheckCircle2 className="w-6 h-6 text-[var(--color-accent)] shrink-0 mt-0.5" />
                        <span>
                          <strong>{siteContent.info.service3Label}</strong> {siteContent.info.service3Text}
                        </span>
                      </li>
                      <li className="flex items-start gap-3.5 text-base sm:text-lg text-zinc-100">
                        <CheckCircle2 className="w-6 h-6 text-[var(--color-accent)] shrink-0 mt-0.5" />
                        <span>
                          <strong>{siteContent.info.service4Label}</strong> {siteContent.info.service4Text}
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-4 border-t border-[color:rgb(var(--color-accent-rgb)/0.3)]">
                    <button
                      type="button"
                      onClick={() => navigateToSpace("precios")}
                      className="px-6 py-3 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/80 font-extrabold text-base transition-transform hover:-translate-y-0.5"
                    >
                      Ver Lista de Precios
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToSpace("ubicacion")}
                      className="px-6 py-3 rounded-full bg-purple-950/80 border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] hover:bg-purple-900 font-bold text-base transition-colors"
                    >
                      Ver Ubicación y Mapa
                    </button>
                  </div>
                </div>

                {/* Resumen de Horarios */}
                <div className="lg:col-span-6 p-7 sm:p-9 rounded-[28px] soul-pill-purple text-white border border-purple-300/35 shadow-[0_16px_42px_rgba(0,0,0,0.55)] flex flex-col justify-between gap-8">
                  <div className="space-y-6">
                    <div className="flex items-center justify-between gap-4 border-b border-purple-300/25 pb-3">
                      <h3 className="font-sport font-black uppercase text-3xl sm:text-4xl text-white tracking-wide">
                        {siteContent.info.scheduleSummaryTitle}
                      </h3>
                      <Calendar className="w-7 h-7 text-[var(--color-accent)] shrink-0" />
                    </div>

                    <div className="divide-y divide-purple-300/20 border-t border-b border-purple-300/20">
                      {SCHEDULES.map((sched) => (
                        <div
                          key={sched.day}
                          className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                        >
                          <div>
                            <span className="text-base sm:text-lg font-extrabold text-white tracking-wide">
                              {sched.day}
                            </span>
                            <p className="text-sm sm:text-base text-purple-100/80">
                              {sched.items.map((i) => i.category).slice(0, 2).join(" • ")}
                              {sched.items.length > 2 ? ` (+${sched.items.length - 2})` : ""}
                            </p>
                          </div>
                          <span className="font-mono text-base font-bold text-[var(--color-accent)] shrink-0">
                            {sched.shortRange}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => navigateToSpace("horarios")}
                      className="px-6 py-3 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/80 font-extrabold text-base inline-flex items-center gap-2 transition-transform hover:-translate-y-0.5"
                    >
                      <span>Ver horarios detallados</span>
                      <ArrowRight className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToSpace("pagos")}
                      className="px-6 py-3 rounded-full bg-[#130C1D]/85 border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] hover:bg-[#1E132E] font-bold text-base transition-colors"
                    >
                      Ir al Portal de Pagos
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* -----------------------------------------------------------------------
            ESPACIO 3 — HORARIOS DE ENTRENAMIENTO (TARJETAS PÍLDORA POR DÍA)
            ----------------------------------------------------------------------- */}
        {activeSpace === "horarios" && (
          <section
            id="horarios"
            className="flex-1 min-h-[calc(100vh-80px)] py-14 sm:py-16 px-4 sm:px-8"
          >
            <div className="max-w-5xl mx-auto space-y-10">
              <div className="text-center space-y-3">
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-purple-950/80 border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] text-xs font-extrabold uppercase tracking-widest">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{siteContent.schedules.badge}</span>
                </span>
                <h2 className="font-sport font-black uppercase text-4xl sm:text-6xl text-white tracking-wide leading-none">
                  {siteContent.schedules.titlePrefix}{" "}
                  <span className="text-[var(--color-accent)]">{siteContent.schedules.titleHighlight}</span>
                </h2>
                <p className="text-zinc-300 text-base sm:text-lg max-w-2xl mx-auto">
                  {siteContent.schedules.subtitle}
                </p>
              </div>

              {/* Aviso de preparación editable */}
              <div className="rounded-3xl soul-pill-black border border-[color:rgb(var(--color-accent-rgb)/0.5)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
                <div className="space-y-1">
                  <span className="text-xs font-extrabold uppercase tracking-widest text-[var(--color-accent)]">
                    {siteContent.schedules.prepTag}
                  </span>
                  <h3 className="font-sport font-black uppercase text-2xl sm:text-3xl text-white leading-tight">
                    {siteContent.schedules.prepTitle}
                  </h3>
                  <p className="text-sm sm:text-base text-zinc-300">{siteContent.schedules.prepDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCourtesySaved(false);
                    setCourtesyModalOpen(true);
                  }}
                  className="px-6 py-3 rounded-full soul-gold-gradient text-[#140C02] font-extrabold text-sm sm:text-base uppercase tracking-wider shrink-0"
                >
                  {siteContent.schedules.prepCta}
                </button>
              </div>

              <div className="space-y-4">
                {SCHEDULES.map((sched, sIdx) => {
                  const variants: PillVariant[] = ["purple", "black", "gold"];
                  const shortCode = sched.day.startsWith("SÁBADO") ? "FIN" : sched.day.slice(0, 3);
                  return (
                    <PillEventCard
                      key={sched.day}
                      variant={variants[sIdx % 3]}
                      weekday="DÍA"
                      dayNumber={shortCode}
                      month={`0${sched.items.length} GRP`}
                      title={sched.day}
                      modality={sched.shortRange}
                      ageOrDetail={sched.items.map((i) => i.category).join(" • ")}
                      location="Parque del Country Sur"
                      priceLabel="RESERVAR"
                      onAction={() => {
                        setCourtesySaved(false);
                        setCourtesyModalOpen(true);
                      }}
                    />
                  );
                })}
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => navigateToSpace("precios")}
                  className="px-8 py-3.5 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/85 font-extrabold text-base sm:text-lg uppercase tracking-wider flex items-center gap-2 shadow-[0_8px_24px_rgba(212,175,55,0.38)]"
                >
                  <span>Ver Lista de Precios</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCourtesySaved(false);
                    setCourtesyModalOpen(true);
                  }}
                  className="px-8 py-3.5 rounded-full soul-pill-purple border border-purple-300/45 hover:border-[var(--color-accent)] text-white font-extrabold text-base sm:text-lg uppercase tracking-wider"
                >
                  Agenda tu cortesía
                </button>
              </div>
            </div>
          </section>
        )}

        {/* -----------------------------------------------------------------------
            ESPACIO 4 — LISTA DE PRECIOS Y PLANES (TARJETAS PÍLDORA 3 VARIANTES)
            ----------------------------------------------------------------------- */}
        {activeSpace === "precios" && (
          <section
            id="precios"
            className="flex-1 min-h-[calc(100vh-80px)] py-14 sm:py-16 px-4 sm:px-8"
          >
            <div className="max-w-5xl mx-auto space-y-10">
              <div className="flex flex-col md:flex-row items-center justify-between gap-6 border-b border-[color:rgb(var(--color-accent-rgb)/0.35)] pb-6">
                <div className="text-center md:text-left">
                  <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-purple-950/80 border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] text-xs font-extrabold uppercase tracking-widest mb-2">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{siteContent.prices.eyebrow}</span>
                  </span>
                  <h2 className="font-sport font-black text-4xl sm:text-6xl text-white uppercase tracking-tight leading-none mt-1">
                    {siteContent.prices.titlePrefix}{" "}
                    <span className="text-[var(--color-accent)]">{siteContent.prices.titleHighlight}</span>
                  </h2>
                  <p className="text-zinc-300 text-base sm:text-lg mt-2 max-w-2xl">
                    {siteContent.prices.subtitle}
                  </p>
                </div>

                <div
                  className="w-20 h-20 rounded-full border-2 p-1.5 flex items-center justify-center shrink-0"
                  style={{
                    borderColor: "var(--color-accent)",
                    backgroundColor: "var(--color-surface)",
                    boxShadow: "0 0 24px rgb(var(--color-accent-rgb) / 0.3)"
                  }}
                >
                  <img
                    src={themeAssets.logoUrl}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/logo.png";
                    }}
                    alt="Escudo Oficial SOUL"
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>
              </div>

              {/* Planes en formato Tarjetas Píldora alternando Morado -> Negro/Dorado -> Dorado */}
              <div className="space-y-4">
                {PRICE_LIST.map((plan, pIdx) => {
                  const variants: PillVariant[] = ["purple", "black", "gold"];
                  const classesNum = plan.classes.replace(/[^0-9]/g, "") || "08";
                  return (
                    <PillEventCard
                      key={plan.id}
                      variant={variants[pIdx % 3]}
                      weekday={plan.tag.toUpperCase()}
                      dayNumber={classesNum.padStart(2, "0")}
                      month="CLASES"
                      title={plan.name.toUpperCase()}
                      modality={`${plan.athletesText}${plan.note ? ` • ${plan.note}` : ""}`}
                      ageOrDetail={`${siteContent.prices.normalPriceLabel}: ${formatCurrency(plan.normal)}${plan.isOnlinePayment ? " • Pago en línea Wompi" : ""}`}
                      location={siteContent.prices.prontoPagoLabel}
                      priceLabel={formatCurrency(plan.prontoPago)}
                      onAction={() =>
                        plan.isOnlinePayment
                          ? navigateToSpace("pagos")
                          : (() => {
                            setCourtesySaved(false);
                            setCourtesyModalOpen(true);
                          })()
                      }
                    />
                  );
                })}
              </div>

              {/* Banner de Inscripción en Lujo Oscuro + Dorado */}
              <div className="rounded-[32px] soul-pill-black text-white text-center border-2 border-[color:rgb(var(--color-accent-rgb)/0.7)] shadow-[0_18px_50px_rgba(0,0,0,0.65)] p-8 sm:p-10">
                <span className="inline-block rounded-full soul-gold-gradient text-[#140C02] font-extrabold text-xs px-4 py-1.5 uppercase tracking-widest mb-4">
                  {siteContent.prices.enrollmentBadge}
                </span>
                <h3 className="font-sport font-black text-3xl sm:text-5xl text-white tracking-tight uppercase leading-tight">
                  {siteContent.prices.enrollmentTitle}
                </h3>
                <p className="font-sport font-extrabold text-lg sm:text-xl text-purple-200 mt-2 uppercase tracking-widest">
                  <span className="italic text-[var(--color-accent)]">{siteContent.hero.brandTitle}</span>{" "}
                  {siteContent.hero.brandAccent}
                </p>
                <div className="mt-2">
                  <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-4xl text-[var(--color-accent)]" />
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                  <Link
                    to="/inscripcion"
                    className="px-8 py-3.5 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/85 font-extrabold text-base sm:text-lg uppercase tracking-wider inline-flex items-center gap-2 shadow-[0_8px_24px_rgba(212,175,55,0.4)] transition-transform hover:-translate-y-0.5"
                  >
                    <span>{siteContent.prices.enrollmentPrimaryCta}</span>
                    <ArrowRight className="w-5 h-5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setCourtesySaved(false);
                      setCourtesyModalOpen(true);
                    }}
                    className="px-8 py-3.5 rounded-full soul-pill-purple border border-purple-300/45 hover:border-[var(--color-accent)] text-white font-extrabold text-base sm:text-lg uppercase tracking-wider transition-transform hover:-translate-y-0.5"
                  >
                    {siteContent.prices.enrollmentSecondaryCta}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* -----------------------------------------------------------------------
            ESPACIO 5 — PORTAL DE PAGOS (MENSUALIDADES Y TORNEOS PÍLDORA)
            ----------------------------------------------------------------------- */}
        {activeSpace === "pagos" && (
          <section
            id="pagos"
            className="flex-1 min-h-[calc(100vh-80px)] py-14 sm:py-16 px-4 sm:px-8"
          >
            <div className="max-w-6xl mx-auto space-y-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-[color:rgb(var(--color-accent-rgb)/0.35)] pb-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5 mb-3">
                    <span className="rounded-full soul-gold-gradient text-[#140C02] text-xs font-extrabold tracking-widest uppercase px-4 py-1">
                      {siteContent.payments.badge}
                    </span>
                    <span className="rounded-full border border-[color:rgb(var(--color-accent-rgb)/0.45)] text-[var(--color-accent)] bg-[#161022]/85 text-xs font-bold px-4 py-1 uppercase tracking-wider">
                      {siteContent.payments.subBadge}
                    </span>
                  </div>
                  <h2 className="font-sport font-black text-4xl sm:text-6xl text-white tracking-tight uppercase leading-none">
                    {siteContent.payments.titlePrefix}{" "}
                    <span className="text-[var(--color-accent)]">{siteContent.payments.titleHighlight}</span>
                  </h2>
                  <p className="text-zinc-300 text-base sm:text-lg mt-2">
                    {siteContent.payments.subtitle}
                  </p>
                </div>

                {/* Selector Mensualidades vs Torneos en Dorado */}
                <div className="flex items-center gap-2 bg-[#140E20]/90 p-1.5 rounded-full border border-[color:rgb(var(--color-accent-rgb)/0.5)] self-start">
                  <button
                    type="button"
                    onClick={() => setPaymentSubTab("mensualidades")}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-extrabold uppercase tracking-wider transition-all ${paymentSubTab === "mensualidades"
                      ? "soul-gold-gradient text-[#140C02] shadow-[0_0_18px_rgba(212,175,55,0.4)]"
                      : "text-[var(--color-accent)] hover:text-white hover:bg-white/5"
                      }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>{siteContent.payments.monthlyTabLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentSubTab("torneos")}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-extrabold uppercase tracking-wider transition-all ${paymentSubTab === "torneos"
                      ? "soul-gold-gradient text-[#140C02] shadow-[0_0_18px_rgba(212,175,55,0.4)]"
                      : "text-[var(--color-accent)] hover:text-white hover:bg-white/5"
                      }`}
                  >
                    <Trophy className="w-4 h-4" />
                    <span>
                      {siteContent.payments.tournamentsTabLabel} ({tournaments.length})
                    </span>
                  </button>
                </div>
              </div>

              {statusMessage && (
                <div
                  className={`p-5 rounded-3xl border flex items-start justify-between gap-4 ${statusMessage.type === "success"
                    ? "bg-emerald-950/80 border-emerald-400/50 text-emerald-50"
                    : statusMessage.type === "error"
                      ? "bg-rose-950/80 border-rose-400/50 text-rose-50"
                      : "soul-pill-purple border-[color:rgb(var(--color-accent-rgb)/0.55)] text-white"
                    }`}
                >
                  <div className="flex items-start gap-3">
                    {statusMessage.type === "success" ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0 mt-0.5" />
                    ) : statusMessage.type === "error" ? (
                      <AlertTriangle className="w-6 h-6 text-rose-300 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-6 h-6 text-[var(--color-accent)] shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-bold text-base">{statusMessage.title}</p>
                      <p className="text-sm text-zinc-200 mt-1">{statusMessage.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStatusMessage(null)}
                    className="text-base text-zinc-300 hover:text-white px-2 py-1 font-bold"
                  >
                    ✕
                  </button>
                </div>
              )}

              {paymentSubTab === "mensualidades" ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
                  {/* Columna Izquierda: Buscador y Pago */}
                  <div className="lg:col-span-7 space-y-6">
                    <Card className="soul-pill-black border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-white shadow-[0_18px_45px_rgba(0,0,0,0.6)] rounded-[28px]">
                      <CardHeader className="border-b border-[#D4AF37]/25 pb-5">
                        <CardTitle className="text-xl font-extrabold text-white uppercase tracking-wide flex items-center gap-2.5">
                          <UserCheck className="w-6 h-6 text-[var(--color-accent)]" />
                          Verificar Deportista y Procesar Pago
                        </CardTitle>
                        <CardDescription className="text-zinc-300 text-base">
                          Ingresa el número de documento completo del deportista para cargar su plan asignado y estado de cuenta.
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="pt-6 space-y-6">
                        <form onSubmit={handleLookupByDocument} className="space-y-2.5">
                          <label
                            htmlFor="portal-doc-input"
                            className="text-sm font-bold text-[var(--color-accent)] block uppercase tracking-wider"
                          >
                            Número de documento completo del deportista <span className="text-rose-400">*</span>
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2.5">
                            <div className="relative flex items-center flex-1">
                              <Search className="w-5 h-5 text-[var(--color-accent)] absolute left-4 pointer-events-none" />
                              <input
                                id="portal-doc-input"
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                value={documentInput}
                                onChange={(e) => {
                                  const cleaned = e.target.value.replace(/[^0-9a-zA-Z\s.-]/g, "");
                                  setDocumentInput(cleaned);
                                  if (selectedAthlete) {
                                    setSelectedAthlete(null);
                                    setVerifiedDocument("");
                                  }
                                  if (lookupError) setLookupError(null);
                                }}
                                placeholder="Ej. 1098765432 (sin puntos ni espacios)"
                                className="w-full bg-[#181326] border border-[color:rgb(var(--color-accent-rgb)/0.5)] rounded-full pl-12 pr-10 py-3.5 text-base font-mono text-white placeholder-zinc-400 placeholder:font-sans focus:outline-none focus:border-[var(--color-accent)]"
                              />
                              {documentInput && (
                                <button
                                  type="button"
                                  onClick={handleClearDocumentLookup}
                                  aria-label="Limpiar documento"
                                  className="absolute right-4 text-zinc-400 hover:text-white text-base px-1 font-bold"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                            <button
                              type="submit"
                              disabled={searchingAthletes}
                              className="px-6 py-3.5 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/80 font-extrabold text-sm uppercase tracking-wider shadow-[0_6px_18px_rgba(212,175,55,0.32)] hover:-translate-y-0.5 transition-all disabled:opacity-60 shrink-0"
                            >
                              {searchingAthletes ? "Consultando..." : "Consultar"}
                            </button>
                          </div>
                          <p className="text-xs text-zinc-400 px-1">
                            Ingresa el documento completo del deportista (T.I., C.C., R.C. o C.E.) sin puntos ni espacios para validar su cuenta.
                          </p>

                          {lookupError && (
                            <div
                              role="alert"
                              className="p-3.5 rounded-2xl bg-rose-950/70 border border-rose-400/50 text-rose-100 text-xs sm:text-sm flex items-start gap-2.5"
                            >
                              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                              <span>{lookupError}</span>
                            </div>
                          )}
                        </form>

                        {selectedAthlete ? (
                          <div className="space-y-5">
                            <div className="p-5 rounded-3xl bg-[#181126]/85 border border-purple-400/30 space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-xs text-[var(--color-accent)] uppercase tracking-widest font-bold">
                                      Estado de Cuenta del Deportista
                                    </p>
                                    <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-400/40 text-emerald-200">
                                      Doc. verificado: {verifiedDocument}
                                    </span>
                                  </div>
                                  <h3 className="text-2xl font-extrabold text-white mt-0.5">
                                    {selectedAthlete.name}
                                  </h3>
                                  <p className="text-sm sm:text-base text-zinc-300">
                                    {selectedAthlete.group} • {selectedAthlete.category}
                                  </p>
                                </div>

                                <div className="text-right">
                                  <span
                                    className={`text-xs font-extrabold uppercase px-3.5 py-1.5 rounded-full border inline-flex items-center gap-1.5 ${paymentEligibility.isUpToDate
                                      ? "border-emerald-400/60 bg-emerald-950/80 text-emerald-200"
                                      : paymentEligibility.isOverdue
                                        ? "border-rose-400/60 bg-rose-950/80 text-rose-200"
                                        : "border-amber-400/60 bg-amber-950/80 text-amber-200"
                                      }`}
                                  >
                                    {paymentEligibility.isUpToDate ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                    )}
                                    <span>{selectedAthlete.financialStatus}</span>
                                  </span>
                                  <p className="text-base font-mono font-bold text-white mt-1.5">
                                    {paymentEligibility.isUpToDate
                                      ? "Saldo pendiente: $0"
                                      : `Saldo pendiente: ${formatCurrency(paymentEligibility.payableAmount)}`}
                                  </p>
                                </div>
                              </div>

                              {/* Regla de negocio 1: Usuario AL DÍA -> ocultar/bloquear pago de mensualidad */}
                              {paymentEligibility.isUpToDate ? (
                                <div className="p-4 sm:p-5 rounded-2xl bg-emerald-950/60 border border-emerald-400/45 text-emerald-50 space-y-2">
                                  <div className="flex items-center gap-2 font-extrabold text-emerald-200 text-base">
                                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                                    <span>{paymentEligibility.statusHeadline}</span>
                                  </div>
                                  <p className="text-sm text-emerald-100/90 leading-relaxed">
                                    {paymentEligibility.statusExplanation}
                                  </p>
                                  <div className="pt-1 text-xs text-emerald-200/80 flex flex-wrap gap-4">
                                    <span>Plan activo: <strong>{currentPlanInfo.name}</strong></span>
                                    {selectedAthlete.lastPaymentDate && (
                                      <span>Último pago: <strong>{selectedAthlete.lastPaymentDate}</strong></span>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                /* Regla de negocio 2: Usuario EN MORA o PAGO PARCIAL -> JAMÁS mostrar opción/descuento de Pronto Pago */
                                <div className="pt-4 border-t border-white/10 bg-[#100B1A] p-4 rounded-2xl space-y-4">
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                      <span className="text-xs text-zinc-400 uppercase tracking-wider font-semibold block">
                                        Plan Asignado
                                      </span>
                                      <span className="text-lg font-extrabold text-white uppercase">
                                        {currentPlanInfo.name}
                                      </span>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-xs text-zinc-400 uppercase font-semibold block">
                                        {paymentEligibility.isOverdue
                                          ? "Valor Total en Mora (Tarifa Plena)"
                                          : "Saldo Restante a Pagar"}
                                      </span>
                                      <span className="text-2xl font-extrabold text-[var(--color-accent)] font-mono">
                                        {formatCurrency(totalAmount)}
                                      </span>
                                    </div>
                                  </div>

                                  {paymentEligibility.isOverdue && (
                                    <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-400/45 text-rose-100 text-xs sm:text-sm flex items-start gap-2.5">
                                      <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                                      <div>
                                        <p className="font-bold text-rose-200">
                                          Descuento de Pronto Pago no disponible
                                        </p>
                                        <p className="text-rose-100/90 mt-0.5 leading-relaxed">
                                          {paymentEligibility.statusExplanation}
                                        </p>
                                      </div>
                                    </div>
                                  )}

                                  {paymentEligibility.isPartial && selectedAthlete.valorAbonado > 0 && (
                                    <div className="pt-3 border-t border-white/10 text-sm flex justify-between text-zinc-300 font-semibold">
                                      <span>Abono registrado previamente:</span>
                                      <strong className="font-mono text-[var(--color-accent)]">
                                        {formatCurrency(selectedAthlete.valorAbonado)}
                                      </strong>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="p-6 rounded-3xl border border-dashed border-[color:rgb(var(--color-accent-rgb)/0.45)] bg-[#140F20]/75 text-center text-sm sm:text-base text-zinc-300 space-y-2">
                            <p className="font-semibold text-white">
                              Tu privacidad está protegida
                            </p>
                            <p className="text-sm text-zinc-300">
                              Ingresa el <strong>número de documento completo del deportista</strong> (sin puntos ni espacios) y haz clic en <strong>Consultar</strong> para ver tu estado de cuenta y habilitar el pago.
                            </p>
                          </div>
                        )}

                        {selectedAthlete && (
                          <div className="pt-4 border-t border-white/10 space-y-3">
                            {pendingValidation && !paymentEligibility.isUpToDate && (
                              <div className="p-3.5 rounded-2xl bg-amber-950/55 border border-amber-400/50 text-amber-100 text-xs sm:text-sm space-y-1">
                                <p className="font-extrabold uppercase tracking-wide text-amber-300 flex items-center gap-1.5">
                                  <AlertTriangle className="w-4 h-4 shrink-0" />
                                  Pago en proceso de validación ({pendingValidation.reference})
                                </p>
                                <p className="leading-relaxed text-amber-100/90">
                                  Registramos tu aviso por <strong>{formatCurrency(pendingValidation.amount)}</strong> ({pendingValidation.date}). Tu cuenta <strong>no cambia a «Al día»</strong> hasta que Tesorería verifique tu comprobante o Wompi confirme la transacción.
                                </p>
                              </div>
                            )}

                            <div className="flex flex-col sm:flex-row gap-3">
                              {/* Solo habilitar botón de pago Wompi si el usuario NO está Al día */}
                              {paymentEligibility.canPayMonthly && (
                                <Button
                                  type="button"
                                  onClick={() =>
                                    handleOpenWompi(
                                      undefined,
                                      `${selectedAthlete.plan} (${selectedAthlete.financialStatus}) — ${selectedAthlete.name}`,
                                      OFFICIAL_NEQUI_WOMPI_URL
                                    )
                                  }
                                  className="flex-1 soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/80 font-extrabold rounded-full py-6 gap-2 text-base uppercase tracking-wide shadow-[0_8px_24px_rgba(212,175,55,0.38)]"
                                >
                                  <CreditCard className="w-5 h-5" />
                                  <span>Pagar {formatCurrency(totalAmount)} en Wompi</span>
                                  <ExternalLink className="w-4 h-4" />
                                </Button>
                              )}

                              <Button
                                type="button"
                                onClick={handleContactClubWhatsApp}
                                title={
                                  paymentEligibility.isUpToDate
                                    ? "Abrir chat oficial de WhatsApp con tesorería del Club SOUL para consultar tu cuenta o solicitar paz y salvo"
                                    : "Abrir WhatsApp con la administración del Club SOUL y un mensaje prellenado para enviar tu comprobante de pago"
                                }
                                className={`${paymentEligibility.canPayMonthly ? "sm:w-auto" : "w-full"
                                  } soul-pill-purple border border-purple-300/45 hover:border-[var(--color-accent)] text-white font-bold rounded-full py-6 px-6 gap-2 text-sm sm:text-base shrink-0`}
                              >
                                <MessageSquare className="w-5 h-5 text-[var(--color-accent)] shrink-0" />
                                <span>
                                  {paymentEligibility.isUpToDate
                                    ? "Consultar mi estado por WhatsApp"
                                    : "Enviar comprobante por WhatsApp"}
                                </span>
                              </Button>
                            </div>

                            <p className="text-xs text-zinc-300/90 flex items-start gap-1.5 px-1 leading-relaxed">
                              <Info className="w-3.5 h-3.5 text-[var(--color-accent)] shrink-0 mt-0.5" />
                              <span>
                                {paymentEligibility.isUpToDate
                                  ? "El botón de WhatsApp abre un chat directo con la administración del Club SOUL (305 435 3865) para resolver dudas o solicitar tu paz y salvo."
                                  : "Al hacer clic en «Enviar comprobante por WhatsApp», se abrirá un chat con tesorería del Club SOUL (305 435 3865) y un mensaje prellenado para adjuntar tu soporte de pago o resolver inquietudes sobre tu saldo."}
                              </span>
                            </p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>

                  {/* Columna Derecha: Guía Clara de Pago Seguro para Deportistas y Acudientes */}
                  <div className="lg:col-span-5 space-y-6">
                    <Card className="soul-pill-purple border border-purple-300/35 text-white shadow-[0_18px_45px_rgba(0,0,0,0.55)] rounded-[28px]">
                      <CardHeader className="border-b border-purple-300/20 pb-5">
                        <CardTitle className="text-lg font-extrabold text-white uppercase tracking-wide flex items-center gap-2">
                          <ShieldCheck className="w-5 h-5 text-[var(--color-accent)]" />
                          Cómo funciona el Portal de Pagos
                        </CardTitle>
                        <CardDescription className="text-purple-100/85 text-sm">
                          Consulta privada, tarifas claras y validación directa con el Club SOUL.
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="pt-5 space-y-3.5 text-sm text-purple-50/90">
                        <div className="p-3.5 rounded-2xl bg-[#150824]/75 border border-purple-300/25">
                          <p className="font-bold text-[var(--color-accent)] text-xs uppercase tracking-wider mb-1">
                            1. Consulta privada por documento
                          </p>
                          <p className="text-xs sm:text-sm leading-relaxed">
                            Ningún listado de deportistas es visible al entrar. Debes ingresar el <strong>número de documento completo del deportista</strong> para validar tu cuenta y habilitar el pago.
                          </p>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-[#150824]/75 border border-purple-300/25">
                          <p className="font-bold text-[var(--color-accent)] text-xs uppercase tracking-wider mb-1">
                            2. Reglas de mensualidad
                          </p>
                          <p className="text-xs sm:text-sm leading-relaxed">
                            Si apareces <strong>Al día</strong>, tu mes ya está cubierto y no se habilitan cobros. Si estás <strong>En mora</strong>, aplica únicamente la tarifa plena o saldo vencido (sin pronto pago).
                          </p>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-[#150824]/75 border border-purple-300/25">
                          <p className="font-bold text-[var(--color-accent)] text-xs uppercase tracking-wider mb-1">
                            3. Pago en Wompi + Soporte por WhatsApp
                          </p>
                          <p className="text-xs sm:text-sm leading-relaxed">
                            Al abrir Nequi / Wompi copiamos el valor exacto automáticamente. Luego puedes usar <strong>«Enviar comprobante por WhatsApp»</strong> para confirmar tu pago con tesorería.
                          </p>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-[#150824]/75 border border-amber-400/35">
                          <p className="font-bold text-amber-300 text-xs uppercase tracking-wider mb-1">
                            4. Cómo validamos tu pago
                          </p>
                          <p className="text-xs sm:text-sm leading-relaxed">
                            Abrir Wompi <strong>no</strong> marca tu cuenta «Al día» automáticamente: queda en <strong>Pendiente por revisar</strong>. Solo cuando Tesorería aprueba tu comprobante (o Wompi confirma vía webhook), pasas a <strong>Al día</strong> y quedas habilitado en asistencia.
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              ) : (
                /* SUB-SECCIÓN DE TORNEOS ACTIVOS EN FORMATO TARJETAS PÍLDORA (CON VERIFICACIÓN OBLIGATORIA DE DOCUMENTO) */
                <div className="space-y-5">
                  <div className="p-5 sm:p-6 rounded-[28px] soul-pill-black border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-white shadow-[0_14px_35px_rgba(0,0,0,0.5)]">
                    {selectedAthlete && verifiedDocument ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0" />
                          <div>
                            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                              Deportista verificado para pago de torneos
                            </p>
                            <p className="text-base font-bold text-white">
                              {selectedAthlete.name}{" "}
                              <span className="font-mono text-sm text-[var(--color-accent)]">
                                (Doc. {verifiedDocument})
                              </span>
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearDocumentLookup}
                          className="px-4 py-2 rounded-full border border-white/25 text-xs font-bold uppercase tracking-wider text-zinc-200 hover:border-[var(--color-accent)] hover:text-white transition-colors"
                        >
                          Cambiar documento
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleLookupByDocument} className="space-y-3">
                        <div>
                          <label
                            htmlFor="portal-torneo-doc-input"
                            className="text-sm font-bold text-[var(--color-accent)] block uppercase tracking-wider"
                          >
                            Número de documento completo del deportista <span className="text-rose-400">*</span>
                          </label>
                          <p className="text-xs sm:text-sm text-zinc-300 mt-0.5">
                            Antes de pagar la inscripción a un torneo, valida el documento completo del deportista (sin puntos ni espacios).
                          </p>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <div className="relative flex items-center flex-1">
                            <Search className="w-5 h-5 text-[var(--color-accent)] absolute left-4 pointer-events-none" />
                            <input
                              id="portal-torneo-doc-input"
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              value={documentInput}
                              onChange={(e) => {
                                const cleaned = e.target.value.replace(/[^0-9a-zA-Z\s.-]/g, "");
                                setDocumentInput(cleaned);
                                if (lookupError) setLookupError(null);
                              }}
                              placeholder="Ej. 1098765432 (sin puntos ni espacios)"
                              className="w-full bg-[#181326] border border-[color:rgb(var(--color-accent-rgb)/0.5)] rounded-full pl-12 pr-10 py-3 text-base font-mono text-white placeholder-zinc-400 placeholder:font-sans focus:outline-none focus:border-[var(--color-accent)]"
                            />
                            {documentInput && (
                              <button
                                type="button"
                                onClick={handleClearDocumentLookup}
                                aria-label="Limpiar documento"
                                className="absolute right-4 text-zinc-400 hover:text-white text-base px-1 font-bold"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                          <button
                            type="submit"
                            disabled={searchingAthletes}
                            className="px-6 py-3 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/80 font-extrabold text-sm uppercase tracking-wider shadow-[0_6px_18px_rgba(212,175,55,0.32)] hover:-translate-y-0.5 transition-all disabled:opacity-60 shrink-0"
                          >
                            {searchingAthletes ? "Validando..." : "Validar documento"}
                          </button>
                        </div>
                        {lookupError && (
                          <div
                            role="alert"
                            className="p-3 rounded-2xl bg-rose-950/70 border border-rose-400/50 text-rose-100 text-xs sm:text-sm flex items-start gap-2"
                          >
                            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                            <span>{lookupError}</span>
                          </div>
                        )}
                      </form>
                    )}
                  </div>

                  {orderedTournaments.length === 0 ? (
                    <div className="p-8 rounded-[28px] soul-pill-black border border-[color:rgb(var(--color-accent-rgb)/0.45)] text-center text-white space-y-2">
                      <Trophy className="w-9 h-9 text-[var(--color-accent)] mx-auto" />
                      <p className="font-sport font-black uppercase text-2xl">
                        No hay torneos activos abiertos en este momento
                      </p>
                      <p className="text-sm text-zinc-300">
                        Cuando la administración active un torneo, aparecerá aquí automáticamente para realizar el pago.
                      </p>
                    </div>
                  ) : (
                    orderedTournaments.map((torneo, tIdx) => {
                      const variants: PillVariant[] = ["purple", "black", "gold"];
                      const rawDate = torneo.date || "15 Dic";
                      const dayNumMatch = rawDate.match(/\d{1,2}/);
                      const monthMatch = rawDate.match(/[A-Za-zÁÉÍÓÚáéíóú]{3}/);
                      const isConvocado = Boolean(
                        selectedAthlete && isAthleteAssignedToTournament(torneo, selectedAthlete)
                      );
                      const groupsNote =
                        torneo.assignedGroups.length > 0
                          ? ` • ${torneo.assignedGroups.join(", ")}`
                          : "";
                      return (
                        <div
                          key={torneo.id}
                          data-public-tournament-card={torneo.id}
                          className="space-y-1.5"
                        >
                          {isConvocado && (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500 text-[#052E16] text-xs font-black uppercase tracking-wider">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>¡Estás convocado(a) a este torneo!</span>
                            </div>
                          )}
                          <PillEventCard
                            variant={variants[tIdx % 3]}
                            weekday="TORNEO"
                            dayNumber={(dayNumMatch?.[0] || "15").padStart(2, "0")}
                            month={(monthMatch?.[0] || "DIC").toUpperCase()}
                            title={torneo.name.toUpperCase()}
                            modality={`${torneo.categoryTag}${groupsNote}`}
                            ageOrDetail={torneo.date || "Próximamente"}
                            location={torneo.sede || "Parque del Country Sur"}
                            priceLabel={formatCurrency(torneo.price)}
                            onAction={() =>
                              handleOpenWompi(
                                torneo.price,
                                `Inscripción Torneo: ${torneo.name}`,
                                torneo.wompiLink || OFFICIAL_NEQUI_WOMPI_URL,
                                { id: torneo.id, name: torneo.name }
                              )
                            }
                          />
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* -----------------------------------------------------------------------
            ESPACIO 6 — UBICACIÓN Y MAPA
            ----------------------------------------------------------------------- */}
        {activeSpace === "ubicacion" && (
          <section
            id="ubicacion"
            className="flex-1 min-h-[calc(100vh-80px)] py-14 sm:py-16 px-4 sm:px-8 flex flex-col justify-center"
          >
            <div className="max-w-7xl mx-auto w-full space-y-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[color:rgb(var(--color-accent-rgb)/0.35)] pb-6">
                <div>
                  <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-purple-950/80 border border-[color:rgb(var(--color-accent-rgb)/0.55)] text-[var(--color-accent)] text-xs font-extrabold uppercase tracking-widest mb-2">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{siteContent.location.eyebrow}</span>
                  </span>
                  <h2 className="font-sport font-black uppercase text-4xl sm:text-6xl text-white tracking-tight leading-none">
                    {siteContent.location.titlePrefix}{" "}
                    <span className="text-[var(--color-accent)]">{siteContent.location.titleHighlight}</span>
                  </h2>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigateToSpace("horarios")}
                    className="px-6 py-2.5 rounded-full bg-[#161022]/85 border border-[color:rgb(var(--color-accent-rgb)/0.6)] text-[var(--color-accent)] hover:border-[#FFF3C4] font-extrabold uppercase tracking-wider text-sm transition-colors"
                  >
                    Ver Horarios
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSpace("contacto")}
                    className="px-6 py-2.5 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/85 font-extrabold uppercase tracking-wider text-sm shadow-[0_6px_20px_rgba(212,175,55,0.35)]"
                  >
                    Redes y Contacto
                  </button>
                </div>
              </div>

              {renderLocationBlock()}
            </div>
          </section>
        )}

        {/* -----------------------------------------------------------------------
            ESPACIO 7 — CONTACTO Y REDES SOCIALES
            ----------------------------------------------------------------------- */}
        {activeSpace === "contacto" && (
          <section
            id="contacto"
            className="flex-1 min-h-[calc(100vh-80px)] py-14 sm:py-16 px-4 sm:px-8 flex flex-col justify-center"
          >
            <div className="max-w-6xl mx-auto w-full space-y-10">
              <div className="max-w-3xl mx-auto text-center flex flex-col items-center">
                <div
                  className="w-24 h-24 rounded-full border-2 p-2 mb-4"
                  style={{
                    borderColor: "var(--color-accent)",
                    backgroundColor: "var(--color-surface)",
                    boxShadow: "0 0 32px rgb(var(--color-accent-rgb) / 0.3)"
                  }}
                >
                  <img
                    src={themeAssets.logoUrl}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/logo.png";
                    }}
                    alt="Club SOUL"
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>

                <h2 className="font-sport font-black uppercase text-4xl sm:text-6xl text-white tracking-tight leading-none mb-2">
                  {siteContent.contact.titlePrefix}{" "}
                  <span className="italic text-[var(--color-accent)]">{siteContent.contact.titleHighlight}</span>
                </h2>

                <EstiloSoul withHash text={siteContent.hero.brandHashtag} className="text-4xl sm:text-5xl text-[var(--color-accent)] mb-3" />

                <p className="text-zinc-300 text-lg sm:text-xl leading-relaxed">
                  {siteContent.contact.subtitle}
                </p>

                <div className="flex flex-wrap items-center justify-center gap-4 mt-7">
                  <Link
                    to="/inscripcion"
                    className="px-8 py-3.5 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/85 font-extrabold uppercase tracking-wider text-base sm:text-lg shadow-[0_8px_24px_rgba(212,175,55,0.4)] transition-transform hover:-translate-y-0.5"
                  >
                    {siteContent.hero.primaryCta}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setCourtesySaved(false);
                      setCourtesyModalOpen(true);
                    }}
                    className="px-8 py-3.5 rounded-full soul-pill-purple border border-purple-300/45 hover:border-[var(--color-accent)] text-white font-extrabold uppercase tracking-wider text-base sm:text-lg transition-transform hover:-translate-y-0.5"
                  >
                    {siteContent.hero.secondaryCta}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSpace("ubicacion")}
                    className="px-8 py-3.5 rounded-full bg-[#161022]/85 border border-[color:rgb(var(--color-accent-rgb)/0.6)] text-[var(--color-accent)] hover:border-[#FFF3C4] font-extrabold uppercase tracking-wider text-base sm:text-lg transition-colors"
                  >
                    Ver Mapa
                  </button>
                </div>
              </div>

              {/* Redes Sociales */}
              <div className="space-y-4">
                <h3 className="font-sport font-black uppercase text-3xl sm:text-4xl text-white text-center">
                  {siteContent.contact.socialsTitlePrefix}{" "}
                  <span className="text-[var(--color-accent)]">{siteContent.contact.socialsTitleHighlight}</span>
                </h3>
                {renderSocialLinksGrid()}
              </div>

              {/* Trámites para deportistas activos: Novedad médica, vacaciones o Carta de Libertad */}
              <div className="p-5 sm:p-6 rounded-[28px] soul-pill-black border border-[color:rgb(var(--color-accent-rgb)/0.55)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--color-accent)] block mb-1">
                    Trámites para deportistas del club
                  </span>
                  <p className="font-sport font-black uppercase text-xl sm:text-2xl text-white leading-tight">
                    ¿Necesitas reportar incapacidad, vacaciones o solicitar Carta de Libertad?
                  </p>
                  <p className="text-sm text-zinc-300 mt-1">
                    Envía tu novedad o solicitud formal de retiro directamente al panel administrativo del club.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNoveltyModalOpen(true)}
                  className="px-6 py-3 rounded-full soul-gold-gradient text-[#140C02] font-extrabold uppercase tracking-wider text-xs sm:text-sm shrink-0"
                >
                  Reportar novedad / Retiro
                </button>
              </div>

              <footer className="pt-6 border-t border-[color:rgb(var(--color-accent-rgb)/0.3)] text-center text-sm sm:text-base text-zinc-400">
                <p>{siteContent.contact.footerCopyright}</p>
              </footer>
            </div>
          </section>
        )}

        {/* -----------------------------------------------------------------------
            MODAL — AGENDAR CLASE DE CORTESÍA
            ----------------------------------------------------------------------- */}
        <PublicAthleteNoveltyModal
          open={noveltyModalOpen}
          onClose={() => setNoveltyModalOpen(false)}
          variant="dynamic"
          whatsappDigits={resolvedWhatsappDigits}
        />
        {courtesyModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-[28px] soul-pill-black text-white border border-[color:rgb(var(--color-accent-rgb)/0.7)] shadow-[0_24px_60px_rgba(0,0,0,0.8)] relative text-left">
              <div className="p-6 sm:p-8 relative">
                <button
                  type="button"
                  onClick={() => setCourtesyModalOpen(false)}
                  aria-label="Cerrar"
                  className="absolute top-5 right-5 text-zinc-400 hover:text-white p-1"
                >
                  <X className="w-6 h-6" />
                </button>

                <span className="inline-block rounded-full soul-gold-gradient text-[#140C02] text-xs font-extrabold px-3.5 py-1 uppercase tracking-widest mb-3">
                  {siteContent.contact.courtesyModalBadge}
                </span>
                <h3 className="font-sport font-black uppercase text-3xl sm:text-4xl text-white leading-none">
                  {siteContent.contact.courtesyModalTitle}
                </h3>
                <p className="text-base text-zinc-300 mt-2">
                  {siteContent.contact.courtesyModalDesc}
                </p>

                {courtesySaved ? (
                  <div className="mt-6 space-y-5">
                    <div className="p-5 rounded-2xl bg-purple-950/60 border border-[color:rgb(var(--color-accent-rgb)/0.5)] space-y-2">
                      <div className="flex items-center gap-2.5 text-white font-bold text-lg">
                        <CheckCircle2 className="w-6 h-6 text-[var(--color-accent)]" />
                        <span>Solicitud registrada correctamente</span>
                      </div>
                      <p className="text-base text-zinc-200">
                        Nuestro equipo revisará tu solicitud y te confirmará la cancha asignada. También puedes confirmar ahora mismo por WhatsApp:
                      </p>
                    </div>

                    <div className="flex flex-col gap-3">
                      <a
                        href={courtesyWhatsAppHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3.5 px-5 rounded-full soul-gold-gradient text-[#140C02] font-extrabold text-base flex items-center justify-center gap-2.5"
                      >
                        <WhatsAppIcon className="w-5 h-5" />
                        <span>Confirmar horario por WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setCourtesyModalOpen(false)}
                        className="w-full py-3 px-5 rounded-full bg-white/10 border border-white/20 text-white hover:bg-white/15 font-bold text-base transition-colors"
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitCourtesy} className="mt-6 space-y-4">
                    <div>
                      <label className="block text-sm font-bold text-[var(--color-accent)] mb-1.5">
                        Nombre completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={courtesyForm.nombre}
                        onChange={(e) => setCourtesyForm((p) => ({ ...p, nombre: e.target.value }))}
                        placeholder="Ej. Laura Gómez"
                        className="w-full bg-[#171224] border border-[color:rgb(var(--color-accent-rgb)/0.45)] rounded-2xl px-4 py-3 text-base text-white placeholder-zinc-400 focus:outline-none focus:border-[var(--color-accent)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-bold text-[var(--color-accent)] mb-1.5">
                          WhatsApp / Teléfono *
                        </label>
                        <input
                          type="tel"
                          required
                          value={courtesyForm.telefono}
                          onChange={(e) => setCourtesyForm((p) => ({ ...p, telefono: e.target.value }))}
                          placeholder="Ej. 305 123 4567"
                          className="w-full bg-[#171224] border border-[color:rgb(var(--color-accent-rgb)/0.45)] rounded-2xl px-4 py-3 text-base text-white placeholder-zinc-400 focus:outline-none focus:border-[var(--color-accent)]"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-[var(--color-accent)] mb-1.5">
                          Edad
                        </label>
                        <input
                          type="number"
                          min={6}
                          max={65}
                          value={courtesyForm.edad}
                          onChange={(e) => setCourtesyForm((p) => ({ ...p, edad: e.target.value }))}
                          placeholder="Ej. 16"
                          className="w-full bg-[#171224] border border-[color:rgb(var(--color-accent-rgb)/0.45)] rounded-2xl px-4 py-3 text-base text-white placeholder-zinc-400 focus:outline-none focus:border-[var(--color-accent)]"
                        />
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-bold text-[var(--color-accent)] mb-1.5">
                          ¿Cuánto tiempo llevas entrenando? *
                        </label>
                        <select
                          value={courtesyForm.tiempoEntrenando}
                          onChange={(e) => {
                            const selected =
                              COURTESY_TRAINING_TIME_OPTIONS.find((opt) => opt.value === e.target.value) ||
                              COURTESY_TRAINING_TIME_OPTIONS[0];
                            setCourtesyForm((p) => ({
                              ...p,
                              tiempoEntrenando: selected.value,
                              nivel: selected.nivel
                            }));
                          }}
                          className="w-full bg-[#171224] border border-[color:rgb(var(--color-accent-rgb)/0.45)] rounded-2xl px-4 py-3 text-base text-white focus:outline-none focus:border-[var(--color-accent)]"
                        >
                          {COURTESY_TRAINING_TIME_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value} className="bg-[#140F1F] text-white">
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <p className="text-sm text-zinc-300 mt-1.5 font-medium">
                          Categoría asignada: <strong className="text-[var(--color-accent)]">{courtesyForm.nivel}</strong>
                        </p>
                      </div>

                      <div>
                        <label className="block text-sm font-bold text-[var(--color-accent)] mb-1.5">
                          Jornada preferida
                        </label>
                        <select
                          value={courtesyForm.diaPreferido}
                          onChange={(e) =>
                            setCourtesyForm((p) => ({ ...p, diaPreferido: e.target.value }))
                          }
                          className="w-full bg-[#171224] border border-[color:rgb(var(--color-accent-rgb)/0.45)] rounded-2xl px-4 py-3 text-base text-white focus:outline-none focus:border-[var(--color-accent)]"
                        >
                          <option value="Lunes / Miércoles (Tarde)" className="bg-[#140F1F] text-white">
                            Lunes / Miércoles (Tarde)
                          </option>
                          <option value="Martes / Jueves (Tarde-Noche)" className="bg-[#140F1F] text-white">
                            Martes / Jueves (Tarde-Noche)
                          </option>
                          <option value="Viernes (Tarde-Noche)" className="bg-[#140F1F] text-white">
                            Viernes (Tarde-Noche)
                          </option>
                          <option value="Sábado / Domingo (Mañana)" className="bg-[#140F1F] text-white">
                            Sábado / Domingo (Mañana)
                          </option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 pt-3">
                      <button
                        type="submit"
                        disabled={courtesySaving}
                        className="w-full py-3.5 px-5 rounded-full soul-gold-gradient text-[#140C02] border border-[#FFF3C4]/85 font-extrabold text-base uppercase tracking-wider shadow-[0_6px_22px_rgba(212,175,55,0.4)] disabled:opacity-60"
                      >
                        {courtesySaving ? "Registrando solicitud..." : "Reservar mi clase de cortesía"}
                      </button>

                      <a
                        href={courtesyWhatsAppHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3.5 px-5 rounded-full soul-pill-purple border border-purple-300/45 hover:border-[var(--color-accent)] text-white font-bold text-base flex items-center justify-center gap-2 transition-colors"
                      >
                        <WhatsAppIcon className="w-5 h-5 text-[var(--color-accent)]" />
                        <span>Agendar directo por WhatsApp ({WHATSAPP_DISPLAY})</span>
                      </a>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {/* -----------------------------------------------------------------------
            MODAL DE CONFIRMACIÓN PRE-REDIRECCIÓN WOMPI
            ----------------------------------------------------------------------- */}
        {paymentModalData?.open && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-[28px] soul-pill-black text-white border border-[color:rgb(var(--color-accent-rgb)/0.75)] shadow-[0_24px_60px_rgba(0,0,0,0.8)] overflow-hidden text-center relative">
              <div className="p-7 sm:p-8 space-y-5 relative">
                <button
                  type="button"
                  onClick={() => setPaymentModalData(null)}
                  aria-label="Cerrar"
                  className="absolute top-4 right-4 text-zinc-400 hover:text-white text-lg px-2 py-1 font-bold"
                >
                  ✕
                </button>

                <div className="w-16 h-16 rounded-full bg-purple-950/80 border-2 border-[#E5C158] flex items-center justify-center mx-auto text-[var(--color-accent)]">
                  <CheckCircle2 className="w-9 h-9" />
                </div>

                <div className="space-y-2">
                  <span className="inline-block rounded-full soul-gold-gradient text-[#140C02] text-xs font-extrabold px-3.5 py-1 uppercase tracking-widest">
                    Pasarela Oficial Nequi / Wompi
                  </span>
                  <h3 className="text-2xl font-extrabold text-white leading-tight">
                    Valor copiado al portapapeles
                    <span className="text-[var(--color-accent)] block mt-1 font-mono font-extrabold">
                      ({formatCurrency(paymentModalData.amount)})
                    </span>
                  </h3>
                  <p className="text-base text-zinc-300 font-semibold">
                    {paymentModalData.conceptLabel}
                  </p>
                  {paymentModalData.notificationRef && (
                    <p className="text-sm text-[var(--color-accent)] font-semibold bg-purple-950/60 border border-[color:rgb(var(--color-accent-rgb)/0.45)] rounded-full px-4 py-1.5 inline-block">
                      Notificación enviada • Ref:{" "}
                      <span className="font-mono">{paymentModalData.notificationRef}</span>
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-[#171124] border border-purple-400/25 text-base text-zinc-200 leading-relaxed">
                  En la siguiente pantalla de <strong className="text-white">Nequi / Wompi</strong>, mantén presionada la casilla del valor y selecciona{" "}
                  <strong className="text-[var(--color-accent)] underline">Pegar</strong>.
                  <span className="font-mono text-sm text-zinc-400 block mt-2">
                    Valor en portapapeles: <strong className="text-white">{paymentModalData.amount}</strong>
                  </span>
                </div>

                <div className="flex flex-col gap-3 pt-1">
                  <a
                    href={paymentModalData.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPaymentModalData(null)}
                    className="w-full py-4 px-5 rounded-full soul-gold-gradient text-[#140C02] font-extrabold text-base uppercase tracking-wide flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(212,175,55,0.4)]"
                  >
                    <span>Continuar a Nequi / Wompi</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>

                  <button
                    type="button"
                    onClick={async () => {
                      await copyPlainAmountToClipboard(paymentModalData.amount);
                      setPaymentModalData((prev) => (prev ? { ...prev, copiedAgain: true } : null));
                    }}
                    className="w-full py-3.5 px-4 rounded-full bg-white/10 hover:bg-white/15 border border-[color:rgb(var(--color-accent-rgb)/0.45)] text-[var(--color-accent)] font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      {paymentModalData.copiedAgain ? "Valor copiado de nuevo" : "Copiar valor de nuevo"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
