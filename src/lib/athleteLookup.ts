import {
  db,
  ensureOfficialRosterMigration,
  isDemoAthletesSuppressed,
  isLegacyDemoAthlete,
  isExcludedInactiveAthlete
} from "@/lib/firebase";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { PAYMENT_PLANS, getPlanDetails, type PaymentPlanInfo } from "@/lib/plans";
import { initialAthletes } from "@/lib/seedData";

export const MIN_DOCUMENT_DIGITS = 6;
export const MIN_ATHLETE_SEARCH_CHARS = MIN_DOCUMENT_DIGITS;
export const MAX_ATHLETE_SEARCH_RESULTS = 1;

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

export function normalizeDocumentInput(rawDoc: unknown): string {
  return String(rawDoc || "")
    .replace(/[\s.,-]/g, "")
    .trim()
    .toUpperCase();
}

export function maskDocumentNumber(rawDoc: unknown): string {
  const clean = normalizeDocumentInput(rawDoc);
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
      statusHeadline: "Ingresa el número de documento completo del deportista",
      statusExplanation:
        "Por seguridad y privacidad, ingresa el número de documento completo (sin puntos ni espacios) para consultar el estado de cuenta y habilitar el pago."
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

/**
 * Consulta privada estricta por NÚMERO DE DOCUMENTO COMPLETO del deportista:
 * - Exige coincidencia EXACTA del documento completo (mín. 6 caracteres, sin puntos ni espacios).
 * - Jamás lista afiliados ni acepta búsquedas parciales por nombre o prefijo.
 * - Prioriza el servidor (`/api/pagos/buscar-afiliado?documento=...`) y en despliegue estático
 *   (Cloudflare Pages / Netlify) consulta Firestore únicamente con igualdad exacta (`==`) y `limit(1)`.
 */
export async function lookupPublicAthleteByDocument(
  rawDocument: string,
  signal?: AbortSignal
): Promise<PublicAthleteLookupItem | null> {
  const cleanDoc = normalizeDocumentInput(rawDocument);
  if (cleanDoc.length < MIN_DOCUMENT_DIGITS) {
    return null;
  }

  // 1. Intentar consulta exacta en el backend (`/api/pagos/buscar-afiliado?documento=...`)
  try {
    const res = await fetch(
      `/api/pagos/buscar-afiliado?documento=${encodeURIComponent(cleanDoc)}`,
      { signal, headers: { Accept: "application/json" } }
    );
    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("application/json")) {
      const json = await res.json();
      if (json?.ok && Array.isArray(json.results)) {
        const first = json.results[0];
        return first ? toPublicAthleteRecord(String(first.id), first) : null;
      }
    }
  } catch (err: any) {
    if (err?.name === "AbortError") return null;
    // Continuar con consulta exacta directa en Firestore (ej. despliegue estático en Cloudflare Pages)
  }

  // 2. Consulta exacta en Firestore (SOLO `==` y `limit(1)`, jamás descarga la colección)
  try {
    const isPureDigits = /^\d+$/.test(cleanDoc);
    const exactQueries = [
      query(collection(db, "athletes"), where("documento", "==", cleanDoc), limit(1)),
      ...(isPureDigits
        ? [query(collection(db, "athletes"), where("documento", "==", Number(cleanDoc)), limit(1))]
        : []),
      query(collection(db, "athletes"), where("numeroIdentidad", "==", cleanDoc), limit(1)),
      query(collection(db, "athletes"), where("cedula", "==", cleanDoc), limit(1))
    ];

    for (const q of exactQueries) {
      if (signal?.aborted) return null;
      const snap = await Promise.race([
        getDocs(q),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("lookup-timeout")), 2500))
      ]);
      if (!snap.empty) {
        const docSnap = snap.docs[0];
        const rawData = { id: docSnap.id, ...docSnap.data() };
        if (!isLegacyDemoAthlete(rawData) && !isExcludedInactiveAthlete(rawData)) {
          return toPublicAthleteRecord(docSnap.id, rawData);
        }
      }
    }
  } catch {
    // Firestore sin permisos o sin conexión
  }

  // 3. Respaldo exacto local (solo coincidencia 100% exacta del documento completo, excluyendo ficticios)
  ensureOfficialRosterMigration();
  let localAthletes: any[] = [];
  try {
    const parsed = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
    if (Array.isArray(parsed)) {
      localAthletes = parsed.filter(
        (item) => !isLegacyDemoAthlete(item) && !isExcludedInactiveAthlete(item)
      );
    }
  } catch {}

  const fallbackPool = [
    ...localAthletes,
    ...(isDemoAthletesSuppressed()
      ? []
      : initialAthletes.map((a, idx) => ({ ...a, id: a.id || `seed-${idx}-${a.documento}` })))
  ];

  for (const raw of fallbackPool) {
    const storedDoc = normalizeDocumentInput(
      raw.documento || raw.numeroIdentidad || raw.cedula || raw.identificacion
    );
    if (storedDoc && storedDoc === cleanDoc) {
      const id = String(raw.id || `match-${storedDoc}`);
      return toPublicAthleteRecord(id, raw);
    }
  }

  return null;
}

/** Alias retrocompatible que delega estrictamente a la consulta exacta por documento completo */
export async function searchPublicAthletes(
  rawDocument: string,
  signal?: AbortSignal
): Promise<PublicAthleteLookupItem[]> {
  const match = await lookupPublicAthleteByDocument(rawDocument, signal);
  return match ? [match] : [];
}

export interface PendingPaymentValidationInfo {
  reference: string;
  date: string;
  amount: number;
  concept: string;
}

/**
 * Consulta si el deportista ya tiene un intento de pago reciente en estado "pending" (Por revisar)
 * para informarle con claridad que su pago sigue en validación y aún no figura como "Al día".
 */
export function findPendingPaymentNotificationForAthlete(
  athleteId?: string | null,
  athleteName?: string | null
): PendingPaymentValidationInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_payment_notifications") || "[]");
    if (!Array.isArray(stored) || stored.length === 0) return null;

    const cleanId = String(athleteId || "").trim();
    const cleanName = String(athleteName || "").trim().toLowerCase();

    const match = stored.find((item) => {
      if (!item || item.status !== "pending") return false;
      const itemId = String(item.athleteId || "").trim();
      const itemName = String(item.athlete || "").trim().toLowerCase();
      if (cleanId && itemId && itemId === cleanId) return true;
      if (cleanName && itemName && itemName === cleanName) return true;
      return false;
    });

    if (!match) return null;
    return {
      reference: String(match.wompiReference || match.txCode || match.id || ""),
      date: String(match.date || "Reciente"),
      amount: Number(match.amount) || 0,
      concept: String(match.concept || "Mensualidad")
    };
  } catch {
    return null;
  }
}
