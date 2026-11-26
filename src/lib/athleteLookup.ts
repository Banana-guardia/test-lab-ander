import { db } from "@/lib/firebase";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { PAYMENT_PLANS, getPlanDetails, type PaymentPlanInfo } from "@/lib/plans";
import { initialAthletes } from "@/lib/seedData";

export const MIN_ATHLETE_SEARCH_CHARS = 3;
export const MAX_ATHLETE_SEARCH_RESULTS = 5;

export type PublicFinancialStatus = "Al día" | "Pago parcial" | "En mora";

export interface PublicAthleteLookupItem {
  id: string;
  name: string;
  maskedDocument: string;
  plan: string;
  group: string;
  category: string;
  financialStatus: PublicFinancialStatus;
  valorPendiente: number;
  valorAbonado: number;
  lastPaymentDate?: string;
  lastPaymentReference?: string;
}

export interface PaymentEligibility {
  isUpToDate: boolean;
  isOverdue: boolean;
  isPartial: boolean;
  canPayMonthly: boolean;
  canUseProntoPago: boolean;
  planInfo: PaymentPlanInfo;
  normalAmount: number;
  prontoPagoAmount: number;
  payableAmount: number;
  statusHeadline: string;
  statusExplanation: string;
}

export function maskDocumentNumber(rawDoc: unknown): string {
  const clean = String(rawDoc || "").trim();
  if (!clean) return "";
  if (clean.length <= 4) return `••${clean.slice(-2)}`;
  return `••••${clean.slice(-4)}`;
}

function normalizeFinancialStatus(rawStatus: unknown, estadoPago: unknown, status?: unknown): PublicFinancialStatus {
  const s = String(rawStatus || "").trim();
  const ep = String(estadoPago || "").trim().toLowerCase();
  if (s === "Pago parcial" || ep === "pago_parcial") return "Pago parcial";
  if (s === "En mora" || ep === "en_mora" || ep === "pendiente" || status === "Inactivo") return "En mora";
  return "Al día";
}

function toPublicAthleteRecord(id: string, data: Record<string, any>): PublicAthleteLookupItem {
  const planName = String(data.plan || "Plan Alfa");
  const planInfo = getPlanDetails(planName);
  const planNormalPrice = planInfo?.normalPrice || 150000;
  const finStatus = normalizeFinancialStatus(data.financialStatus, data.estado_pago, data.status);
  const rawPending = Number(data.valorPendiente ?? data.amountDue ?? 0);
  const valorPendiente =
    finStatus === "Al día" ? 0 : rawPending > 0 ? rawPending : planNormalPrice;

  const rawDoc = data.documento || data.numeroIdentidad || data.cedula || data.identificacion || "";
  const alreadyMasked = String(data.maskedDocument || "");

  return {
    id,
    name: String(data.name || data.nombres || "Deportista SOUL").trim(),
    maskedDocument: alreadyMasked || maskDocumentNumber(rawDoc),
    plan: planName,
    group: String(data.group || "General"),
    category: String(data.category || "Formativo"),
    financialStatus: finStatus,
    valorPendiente,
    valorAbonado: Number(data.valorAbonado || 0),
    lastPaymentDate: data.lastPaymentDate ? String(data.lastPaymentDate) : undefined,
    lastPaymentReference: data.lastPaymentReference ? String(data.lastPaymentReference) : undefined
  };
}

/**
 * Regla única de negocio para elegibilidad de pago y cálculo seguro del monto.
 * - "Al día": bloquea pago de mensualidad (payableAmount = 0, canPayMonthly = false).
 * - "En mora": bloquea y oculta por completo Pronto Pago (canUseProntoPago = false siempre).
 * - "Pago parcial": cobra únicamente el saldo pendiente, sin descuento de pronto pago.
 */
export function evaluatePaymentEligibility(
  athlete: PublicAthleteLookupItem | null,
  requestedProntoPago = false
): PaymentEligibility {
  const planInfo: PaymentPlanInfo =
    getPlanDetails(athlete?.plan || "Plan Básico") || PAYMENT_PLANS[0];

  if (!athlete) {
    return {
      isUpToDate: false,
      isOverdue: false,
      isPartial: false,
      canPayMonthly: false,
      canUseProntoPago: false,
      planInfo,
      normalAmount: planInfo.normalPrice,
      prontoPagoAmount: planInfo.prontoPagoPrice,
      payableAmount: 0,
      statusHeadline: "Busca tu cuenta para consultar el estado",
      statusExplanation: "Ingresa al menos 3 caracteres de tu nombre o tu número de documento."
    };
  }

  const isUpToDate = athlete.financialStatus === "Al día";
  const isOverdue = athlete.financialStatus === "En mora";
  const isPartial = athlete.financialStatus === "Pago parcial";

  if (isUpToDate) {
    return {
      isUpToDate: true,
      isOverdue: false,
      isPartial: false,
      canPayMonthly: false,
      canUseProntoPago: false,
      planInfo,
      normalAmount: 0,
      prontoPagoAmount: 0,
      payableAmount: 0,
      statusHeadline: "¡Estás al día con tu mensualidad!",
      statusExplanation:
        "Tu mensualidad actual ya se encuentra cubierta. No necesitas realizar pagos pendientes en este momento."
    };
  }

  if (isOverdue) {
    // Regla estricta: jamás habilitar Pronto Pago ni descuento para cuentas En mora
    const dueAmount =
      athlete.valorPendiente > 0 ? athlete.valorPendiente : planInfo.normalPrice;
    return {
      isUpToDate: false,
      isOverdue: true,
      isPartial: false,
      canPayMonthly: true,
      canUseProntoPago: false,
      planInfo,
      normalAmount: dueAmount,
      prontoPagoAmount: dueAmount,
      payableAmount: dueAmount,
      statusHeadline: "Cuenta en mora — Tarifa plena sin descuento de pronto pago",
      statusExplanation:
        "Presentas una mensualidad vencida. El beneficio de Pronto Pago no aplica para cuentas en mora; debes cancelar el saldo correspondiente para reactivar tu estado Al día."
    };
  }

  // Pago parcial
  const remaining =
    athlete.valorPendiente > 0
      ? athlete.valorPendiente
      : Math.max(0, planInfo.normalPrice - (athlete.valorAbonado || 0)) || planInfo.normalPrice;

  // Aunque requestedProntoPago venga true desde estado viejo, en Pago parcial tampoco se aplica descuento
  void requestedProntoPago;
  return {
    isUpToDate: false,
    isOverdue: false,
    isPartial: isPartial,
    canPayMonthly: remaining > 0,
    canUseProntoPago: false,
    planInfo,
    normalAmount: remaining,
    prontoPagoAmount: remaining,
    payableAmount: remaining,
    statusHeadline: "Pago parcial registrado — Saldo pendiente por completar",
    statusExplanation:
      "Ya tienes un abono registrado. Cancela el saldo restante para quedar completamente Al día."
  };
}

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function toTitleCasePrefix(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ""))
    .join(" ");
}

/**
 * Búsqueda privada y filtrada de afiliados para el Portal de Pagos:
 * - Exige mínimo 3 caracteres (retorna [] vacío si no cumple).
 * - Prioriza el filtrado en el servidor (`/api/pagos/buscar-afiliado?q=...`).
 * - En despliegue estático (Netlify sin API local), ejecuta consultas acotadas con `where` + `limit(5)`
 *   en Firestore sin descargar jamás la colección completa al navegador.
 */
export async function searchPublicAthletes(
  rawQuery: string,
  signal?: AbortSignal
): Promise<PublicAthleteLookupItem[]> {
  const trimmed = rawQuery.trim();
  if (trimmed.length < MIN_ATHLETE_SEARCH_CHARS) {
    return [];
  }

  // 1. Intentar búsqueda filtrada directamente en el servidor Node (`/api/pagos/buscar-afiliado`)
  try {
    const res = await fetch(
      `/api/pagos/buscar-afiliado?q=${encodeURIComponent(trimmed)}`,
      { signal, headers: { Accept: "application/json" } }
    );
    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("application/json")) {
      const json = await res.json();
      if (json?.ok && Array.isArray(json.results)) {
        return json.results
          .slice(0, MAX_ATHLETE_SEARCH_RESULTS)
          .map((item: any) => toPublicAthleteRecord(String(item.id), item));
      }
    }
  } catch (err: any) {
    if (err?.name === "AbortError") return [];
    // Continuar con consulta filtrada directa en Firestore (ej. sitio estático en Netlify)
  }

  // 2. Consulta filtrada y acotada en Firestore (NUNCA descarga toda la colección)
  const digitsOnly = trimmed.replace(/\D/g, "");
  const isNumericQuery = digitsOnly.length >= 4 && digitsOnly.length === trimmed.replace(/[\s.-]/g, "").length;
  const collected = new Map<string, PublicAthleteLookupItem>();

  try {
    if (isNumericQuery) {
      const exactDocQ = query(
        collection(db, "athletes"),
        where("documento", "==", digitsOnly),
        limit(MAX_ATHLETE_SEARCH_RESULTS)
      );
      const exactSnap = await getDocs(exactDocQ);
      exactSnap.forEach((docSnap) => {
        collected.set(docSnap.id, toPublicAthleteRecord(docSnap.id, docSnap.data()));
      });

      if (collected.size === 0) {
        const prefixDocQ = query(
          collection(db, "athletes"),
          where("documento", ">=", digitsOnly),
          where("documento", "<=", `${digitsOnly}\uf8ff`),
          limit(MAX_ATHLETE_SEARCH_RESULTS)
        );
        const prefixSnap = await getDocs(prefixDocQ);
        prefixSnap.forEach((docSnap) => {
          collected.set(docSnap.id, toPublicAthleteRecord(docSnap.id, docSnap.data()));
        });
      }
    } else {
      const titlePrefix = toTitleCasePrefix(trimmed);
      const prefixes = Array.from(new Set([titlePrefix, trimmed]));

      for (const prefix of prefixes) {
        if (collected.size >= MAX_ATHLETE_SEARCH_RESULTS) break;
        const nameQ = query(
          collection(db, "athletes"),
          where("name", ">=", prefix),
          where("name", "<=", `${prefix}\uf8ff`),
          limit(MAX_ATHLETE_SEARCH_RESULTS)
        );
        const snap = await getDocs(nameQ);
        snap.forEach((docSnap) => {
          if (collected.size < MAX_ATHLETE_SEARCH_RESULTS) {
            collected.set(docSnap.id, toPublicAthleteRecord(docSnap.id, docSnap.data()));
          }
        });
      }
    }
  } catch {
    // Firestore sin permisos o sin conexión
  }

  // 3. Respaldo acotado (máximo 5 coincidencias filtradas) en registros locales o plantilla demo si Firestore no retornó datos
  if (collected.size === 0) {
    const qNorm = normalizeForMatch(trimmed);
    let localAthletes: any[] = [];
    try {
      const parsed = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
      if (Array.isArray(parsed)) localAthletes = parsed;
    } catch {}

    const fallbackPool = [
      ...localAthletes,
      ...initialAthletes.map((a, idx) => ({ id: `seed-${idx}-${a.documento}`, ...a }))
    ];

    for (const raw of fallbackPool) {
      if (collected.size >= MAX_ATHLETE_SEARCH_RESULTS) break;
      const nameNorm = normalizeForMatch(String(raw.name || raw.nombres || ""));
      const docStr = String(raw.documento || "").replace(/\D/g, "");
      const matchesName = !isNumericQuery && nameNorm.includes(qNorm);
      const matchesDoc = digitsOnly.length >= 4 && docStr.includes(digitsOnly);
      if (matchesName || matchesDoc) {
        const id = String(raw.id || `match-${docStr || nameNorm}`);
        if (!collected.has(id)) {
          collected.set(id, toPublicAthleteRecord(id, raw));
        }
      }
    }
  }

  return Array.from(collected.values()).slice(0, MAX_ATHLETE_SEARCH_RESULTS);
}
