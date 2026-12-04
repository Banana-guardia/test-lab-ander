import { clubAthletesData, type ClubAthleteSeedRecord } from "@/lib/clubAthletesData";
import { PAYMENT_PLANS, getPlanDetails } from "@/lib/plans";
import { SUBSCRIPTION_PAYMENTS_2026 } from "@/lib/subscriptionPaymentsData";

export interface DemoFinanceRecord {
  id: string;
  txCode: string;
  sortIso?: string;
  date: string;
  athlete: string;
  athleteId?: string;
  athleteDocument?: string;
  type: "income" | "expense";
  paymentCategory?: "suscripcion" | "torneo" | "otro";
  amount: number;
  status: "completed" | "partial" | "pending" | "declined";
  approvalType?: "full" | "partial";
  totalExpectedAmount?: number;
  remainingBalance?: number;
  approvalNotes?: string;
  concept: string;
  paymentMethod: string;
  planName?: string;
  period?: string;
  payerName?: string;
  payerPhone?: string;
  receiptUrl?: string;
  receiptUrls?: string[];
  wompiReference?: string;
  revisado: boolean;
  isDemoData?: boolean;
}

/**
 * Registros semilla ficticios heredados de versiones anteriores que deben filtrarse
 * si todavía existen en Firestore/localStorage, sin afectar nunca pagos reales nuevos.
 */
export const LEGACY_FAKE_FINANCE_SIGNATURES: ReadonlySet<string> = new Set([
  "TX-SOUL-001|andi rojas",
  "TX-001|carlos ramírez",
  "TX-001|carlos ramirez",
  "TX-002|valentina torres",
  "TX-003|club soul",
  "TX-004|sofía martínez",
  "TX-004|sofia martinez",
  "TX-005|diego gómez",
  "TX-005|diego gomez",
  "TX-006|mariana restrepo",
  "TX-007|juan pablo castaño",
  "TX-007|juan pablo castano",
  "TX-008|santiago mendoza",
  "TX-009|isabella morales",
  "TX-010|mateo hernández",
  "TX-010|mateo hernandez",
  "TX-011|gabriela rincón",
  "TX-011|gabriela rincon",
  "TX-012|sebastián quintero",
  "TX-012|sebastian quintero",
  "TX-013|samuel david ospina",
  "TX-014|valeria duarte",
  "TX-015|nicolás bermúdez",
  "TX-015|nicolas bermudez",
  "TX-EXP-02|cuerpo técnico soul",
  "TX-EXP-02|cuerpo tecnico soul"
]);

export function isLegacyFakeFinanceRecord(txCode?: string | null, athlete?: string | null): boolean {
  const code = String(txCode || "").trim().toUpperCase();
  const name = String(athlete || "").trim().toLowerCase();
  if (!code || !name) return false;
  return LEGACY_FAKE_FINANCE_SIGNATURES.has(`${code}|${name}`);
}

/**
 * Filtra ingresos sintéticos demo anteriores (`fin-demo-hist-*`, `fin-demo-comp-*`)
 * reemplazados por los 1.200 pagos reales de suscripción del Excel 2026, para evitar
 * duplicar o inflar los totales si quedaron en caché de Firestore o localStorage.
 */
export function isSupersededDemoFinanceRecord(
  id?: string | null,
  txCode?: string | null,
  isDemoData?: boolean
): boolean {
  const cleanId = String(id || "").trim().toLowerCase();
  if (cleanId.startsWith("fin-demo-hist-") || cleanId.startsWith("fin-demo-comp-")) {
    return true;
  }
  const cleanCode = String(txCode || "").trim().toUpperCase();
  if (isDemoData && /^TX-DEMO-(0[0-8]\d|00\d)$/.test(cleanCode) && !cleanId.startsWith("fin-demo-part-") && !cleanId.startsWith("fin-demo-pend-")) {
    return true;
  }
  return false;
}

/**
 * Selecciona una muestra diversa y determinística de deportistas reales activos
 * para los casos operativos pendientes / parciales en Notificaciones de Pago.
 */
function pickDiverseActiveAthletes(athletes: ClubAthleteSeedRecord[], targetCount: number): ClubAthleteSeedRecord[] {
  if (athletes.length <= targetCount) return [...athletes];

  const picked: ClubAthleteSeedRecord[] = [];
  const usedIds = new Set<string>();

  const addIfNew = (ath: ClubAthleteSeedRecord | undefined) => {
    if (!ath || usedIds.has(ath.id) || picked.length >= targetCount) return;
    usedIds.add(ath.id);
    picked.push(ath);
  };

  const betaAthletes = athletes.filter((a) => a.plan === "Plan Beta");
  const familyAthletes = athletes.filter((a) => a.plan === "Plan Family");
  const alfaAthletes = athletes.filter((a) => a.plan === "Plan Alfa");

  betaAthletes.slice(0, 4).forEach(addIfNew);
  familyAthletes.slice(0, 5).forEach(addIfNew);
  alfaAthletes.slice(0, 10).forEach(addIfNew);

  const byGroup = new Map<string, ClubAthleteSeedRecord[]>();
  athletes.forEach((a) => {
    const key = a.group || "Club";
    const bucket = byGroup.get(key) || [];
    bucket.push(a);
    byGroup.set(key, bucket);
  });

  const groups = Array.from(byGroup.values());
  let round = 0;
  while (picked.length < targetCount && round < 30) {
    let addedInRound = false;
    for (const bucket of groups) {
      if (picked.length >= targetCount) break;
      if (round < bucket.length) {
        const before = picked.length;
        addIfNew(bucket[round]);
        if (picked.length > before) addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round++;
  }

  for (const ath of athletes) {
    if (picked.length >= targetCount) break;
    addIfNew(ath);
  }

  return picked;
}

function roundTo5000(val: number): number {
  return Math.max(10000, Math.round(val / 5000) * 5000);
}

const PARTIAL_SLOTS: Array<{
  sortIso: string;
  date: string;
  monthLabel: string;
  ratio: number;
  method: string;
  note: string;
}> = [
  {
    sortIso: "2026-11-22 10:00:00",
    date: "22 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.5,
    method: "Nequi / Wompi",
    note: "Abono primera quincena — saldo restante acordado para inicio de mes"
  },
  {
    sortIso: "2026-11-24 10:00:00",
    date: "24 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.6,
    method: "Transferencia Bancolombia",
    note: "Abono parcial confirmado por tesorería"
  },
  {
    sortIso: "2026-11-26 10:00:00",
    date: "26 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.5,
    method: "Daviplata",
    note: "Primer abono de mensualidad — queda saldo pendiente"
  },
  {
    sortIso: "2026-11-28 10:00:00",
    date: "28 Nov 2026",
    monthLabel: "Dic 2026",
    ratio: 0.55,
    method: "Efectivo",
    note: "Abono en cancha — saldo restante pendiente por completar"
  },
  {
    sortIso: "2026-11-30 10:00:00",
    date: "30 Nov 2026",
    monthLabel: "Dic 2026",
    ratio: 0.5,
    method: "Nequi / Wompi",
    note: "Abono inicial de diciembre — pendiente segundo pago"
  },
  {
    sortIso: "2026-12-01 10:00:00",
    date: "01 Dic 2026",
    monthLabel: "Dic 2026",
    ratio: 0.6,
    method: "Transferencia Bancolombia",
    note: "Abono parcial validado — falta completar valor total del plan"
  }
];

const PENDING_SLOTS: Array<{
  sortIso: string;
  date: string;
  monthLabel: string;
  isPartialCandidate: boolean;
  method: string;
  useWompiRef?: boolean;
}> = [
  { sortIso: "2026-11-30 18:00:00", date: "30 Nov 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-11-30 18:30:00", date: "30 Nov 2026", monthLabel: "Dic 2026", isPartialCandidate: true, method: "Transferencia Bancolombia" },
  { sortIso: "2026-12-01 09:00:00", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-12-01 11:00:00", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: true, method: "Daviplata" },
  { sortIso: "2026-12-01 14:00:00", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-12-01 16:00:00", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Transferencia Bancolombia" }
];

const CLUB_EXPENSE_SLOTS: Array<{
  id: string;
  txCode: string;
  sortIso: string;
  date: string;
  entity: string;
  amount: number;
  concept: string;
  method: string;
}> = [
  {
    id: "fin-demo-exp-ago01",
    txCode: "TX-EXP-AGO01",
    sortIso: "2026-08-04 09:00:00",
    date: "04 Ago 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Ago 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-ago02",
    txCode: "TX-EXP-AGO02",
    sortIso: "2026-08-20 09:00:00",
    date: "20 Ago 2026",
    entity: "Implementos Deportivos SOUL",
    amount: 240000,
    concept: "Compra de Petos, Conos y Bandas de Resistencia",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-sep01",
    txCode: "TX-EXP-SEP01",
    sortIso: "2026-09-03 09:00:00",
    date: "03 Sep 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Sep 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-sep02",
    txCode: "TX-EXP-SEP02",
    sortIso: "2026-09-19 09:00:00",
    date: "19 Sep 2026",
    entity: "Comisión Arbitral Distrital",
    amount: 180000,
    concept: "Arbitraje y Planillas Jornada Amistosa Categorías U15/U18",
    method: "Efectivo"
  },
  {
    id: "fin-demo-exp-oct01",
    txCode: "TX-EXP-OCT01",
    sortIso: "2026-10-05 09:00:00",
    date: "05 Oct 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Oct 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-oct02",
    txCode: "TX-EXP-OCT02",
    sortIso: "2026-10-24 09:00:00",
    date: "24 Oct 2026",
    entity: "Botiquín y Logística SOUL",
    amount: 165000,
    concept: "Reposición de Botiquín, Cold Packs e Hidratación",
    method: "Nequi / Transferencia"
  },
  {
    id: "fin-demo-exp-nov01",
    txCode: "TX-EXP-NOV01",
    sortIso: "2026-11-05 09:00:00",
    date: "05 Nov 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Nov 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-nov02",
    txCode: "TX-EXP-NOV02",
    sortIso: "2026-11-18 09:00:00",
    date: "18 Nov 2026",
    entity: "Cuerpo Técnico SOUL",
    amount: 320000,
    concept: "Dotación de Balones Molten e Implementos de Entrenamiento",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-nov03",
    txCode: "TX-EXP-NOV03",
    sortIso: "2026-11-28 09:00:00",
    date: "28 Nov 2026",
    entity: "Cuerpo Técnico SOUL",
    amount: 950000,
    concept: "Pago Honorarios Entrenadores — Noviembre 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-dic01",
    txCode: "TX-EXP-DIC01",
    sortIso: "2026-12-01 09:00:00",
    date: "01 Dic 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Dic 2026",
    method: "Transferencia Bancaria"
  }
];

/**
 * Construye la base inicial de Finanzas del Club SOUL combinando:
 * 1. Los 1.200 pagos reales de suscripción 2026 importados desde 02_REGISTRO_PAGOS_2026.xlsx (Ene–Dic 2026)
 * 2. Los 10 gastos operativos del club (salidas de dinero)
 * 3. Los 6 abonos parciales y 6 avisos pendientes para el flujo de Notificaciones de Pago
 *
 * Ordenados cronológicamente (más antiguo -> más reciente) para que `mergeFinancesData()`
 * presente los registros más recientes primero.
 */
export function buildDemoFinancesFromAthletes(
  athletes: ClubAthleteSeedRecord[] = clubAthletesData
): DemoFinanceRecord[] {
  const partialCount = PARTIAL_SLOTS.length; // 6
  const pendingCount = PENDING_SLOTS.length; // 6
  const selected = pickDiverseActiveAthletes(athletes, 26 + partialCount + pendingCount);
  const partialAthletes = selected.slice(26, 26 + partialCount);
  const pendingAthletes = selected.slice(26 + partialCount, 26 + partialCount + pendingCount);

  const records: DemoFinanceRecord[] = [
    // 1. Pagos reales de suscripción 2026 importados del Excel oficial
    ...SUBSCRIPTION_PAYMENTS_2026
  ];

  // 2. Salidas de dinero / Gastos operativos del club
  CLUB_EXPENSE_SLOTS.forEach((exp) => {
    records.push({
      id: exp.id,
      txCode: exp.txCode,
      sortIso: exp.sortIso,
      date: exp.date,
      athlete: exp.entity,
      type: "expense",
      paymentCategory: "otro",
      amount: exp.amount,
      status: "completed",
      concept: exp.concept,
      paymentMethod: exp.method,
      revisado: true,
      isDemoData: true
    });
  });

  // 3. Abonos parciales activos con saldo pendiente visible para Notificaciones de Pago
  partialAthletes.forEach((ath, idx) => {
    const slot = PARTIAL_SLOTS[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo.name || ath.plan || "Plan Básico";
    const totalExpected = planInfo.normalPrice;
    const paidAmount = roundTo5000(totalExpected * slot.ratio);
    const remaining = Math.max(0, totalExpected - paidAmount);
    const id = `fin-demo-part-${String(idx + 1).padStart(3, "0")}`;

    records.push({
      id,
      txCode: `TX-PART-${String(idx + 1).padStart(3, "0")}`,
      sortIso: slot.sortIso,
      date: slot.date,
      athlete: ath.name,
      athleteId: ath.id,
      athleteDocument: ath.documento,
      type: "income",
      paymentCategory: "suscripcion",
      amount: paidAmount,
      status: "partial",
      approvalType: "partial",
      totalExpectedAmount: totalExpected,
      remainingBalance: remaining,
      approvalNotes: slot.note,
      concept: `Suscripción • Abono Parcial ${slot.monthLabel} — ${planName}`,
      paymentMethod: slot.method,
      planName,
      period: slot.monthLabel,
      wompiReference: slot.method.includes("Wompi") ? `SOUL-WP-${id.toUpperCase()}` : undefined,
      revisado: true,
      isDemoData: true
    });
  });

  // 4. Pagos entrantes pendientes listos para aprobar Completo o Parcial en Notificaciones de Pago
  pendingAthletes.forEach((ath, idx) => {
    const slot = PENDING_SLOTS[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo.name || ath.plan || "Plan Básico";
    const amount = slot.isPartialCandidate
      ? roundTo5000(planInfo.normalPrice * 0.5)
      : planInfo.prontoPagoPrice;
    const id = `fin-demo-pend-${String(idx + 1).padStart(3, "0")}`;

    records.push({
      id,
      txCode: `TX-PEND-${String(idx + 1).padStart(3, "0")}`,
      sortIso: slot.sortIso,
      date: slot.date,
      athlete: ath.name,
      athleteId: ath.id,
      athleteDocument: ath.documento,
      type: "income",
      paymentCategory: "suscripcion",
      amount,
      status: "pending",
      totalExpectedAmount: slot.isPartialCandidate ? planInfo.normalPrice : planInfo.prontoPagoPrice,
      concept: slot.isPartialCandidate
        ? `Suscripción • Abono reportado ${slot.monthLabel} — ${planName} (Por aprobar)`
        : `Suscripción • Mensualidad ${slot.monthLabel} — ${planName} (Pronto Pago)`,
      paymentMethod: slot.method,
      planName,
      period: slot.monthLabel,
      wompiReference: slot.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
      revisado: false,
      isDemoData: true
    });
  });

  records.sort((a, b) => (a.sortIso || "").localeCompare(b.sortIso || ""));
  return records;
}

export const DEMO_ATHLETE_FINANCES: DemoFinanceRecord[] = buildDemoFinancesFromAthletes(clubAthletesData);
