import { clubAthletesData, type ClubAthleteSeedRecord } from "@/lib/clubAthletesData";
import { PAYMENT_PLANS, getPlanDetails } from "@/lib/plans";

export interface DemoFinanceRecord {
  id: string;
  txCode: string;
  date: string;
  athlete: string;
  athleteId?: string;
  athleteDocument?: string;
  type: "income" | "expense";
  amount: number;
  status: "completed" | "partial" | "pending" | "declined";
  approvalType?: "full" | "partial";
  totalExpectedAmount?: number;
  remainingBalance?: number;
  approvalNotes?: string;
  concept: string;
  paymentMethod: string;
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
 * Selecciona una muestra diversa y determinística de deportistas reales activos
 * cubriendo todas las categorías y todos los planes oficiales del Club SOUL.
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

  // 1. Asegurar representación de todos los planes menos frecuentes primero (Beta, Family, Alfa)
  const betaAthletes = athletes.filter((a) => a.plan === "Plan Beta");
  const familyAthletes = athletes.filter((a) => a.plan === "Plan Family");
  const alfaAthletes = athletes.filter((a) => a.plan === "Plan Alfa");

  betaAthletes.slice(0, 4).forEach(addIfNew);
  familyAthletes.slice(0, 5).forEach(addIfNew);
  alfaAthletes.slice(0, 10).forEach(addIfNew);

  // 2. Round-robin por categoría para cubrir todos los grupos del club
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

  // 3. Completar si aún faltan cupos
  for (const ath of athletes) {
    if (picked.length >= targetCount) break;
    addIfNew(ath);
  }

  return picked;
}

const COMPLETED_SCHEDULE: Array<{
  date: string;
  monthLabel: string;
  isProntoPago: boolean;
  method: string;
  useWompiRef?: boolean;
}> = [
  { date: "02 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "02 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Transferencia Bancolombia" },
  { date: "03 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "03 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Daviplata" },
  { date: "04 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "04 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Efectivo" },
  { date: "05 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "05 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Transferencia Bancolombia" },
  { date: "05 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "07 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Transferencia Bancolombia" },
  { date: "08 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "10 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Daviplata" },
  { date: "11 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "13 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Efectivo" },
  { date: "14 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "16 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Transferencia Bancolombia" },
  { date: "18 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "19 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Daviplata" },
  { date: "21 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "23 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Transferencia Bancolombia" },
  { date: "25 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Efectivo" },
  { date: "27 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "29 Nov 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "30 Nov 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Transferencia Bancolombia" },
  { date: "30 Nov 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Transferencia Bancolombia" },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Daviplata" },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Efectivo" }
];

const PARTIAL_SCHEDULE: Array<{
  date: string;
  monthLabel: string;
  ratio: number;
  method: string;
  note: string;
}> = [
  {
    date: "22 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.5,
    method: "Nequi / Wompi",
    note: "Abono primera quincena — saldo restante acordado para inicio de mes"
  },
  {
    date: "24 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.6,
    method: "Transferencia Bancolombia",
    note: "Abono parcial confirmado por tesorería"
  },
  {
    date: "26 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.5,
    method: "Daviplata",
    note: "Primer abono de mensualidad — queda saldo pendiente"
  },
  {
    date: "28 Nov 2026",
    monthLabel: "Dic 2026",
    ratio: 0.55,
    method: "Efectivo",
    note: "Abono en cancha — saldo restante pendiente por completar"
  },
  {
    date: "30 Nov 2026",
    monthLabel: "Dic 2026",
    ratio: 0.5,
    method: "Nequi / Wompi",
    note: "Abono inicial de diciembre — pendiente segundo pago"
  },
  {
    date: "01 Dic 2026",
    monthLabel: "Dic 2026",
    ratio: 0.6,
    method: "Transferencia Bancolombia",
    note: "Abono parcial validado — falta completar valor total del plan"
  }
];

const PENDING_SCHEDULE: Array<{
  date: string;
  monthLabel: string;
  isPartialCandidate: boolean;
  method: string;
  useWompiRef?: boolean;
}> = [
  { date: "30 Nov 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "30 Nov 2026", monthLabel: "Dic 2026", isPartialCandidate: true, method: "Transferencia Bancolombia" },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: true, method: "Daviplata" },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Transferencia Bancolombia" }
];

function roundTo5000(val: number): number {
  return Math.max(10000, Math.round(val / 5000) * 5000);
}

/**
 * Construye entradas de dinero demo 100% vinculadas a deportistas reales activos del Club SOUL
 * (30 pagos completos + 6 pagos parciales con saldo + 6 pagos pendientes listos para aprobar + 2 gastos operativos).
 * Se ordenan cronológicamente (más antiguo -> más reciente) para que `mergeFinancesData().reverse()`
 * muestre los ingresos más recientes primero.
 */
export function buildDemoFinancesFromAthletes(
  athletes: ClubAthleteSeedRecord[] = clubAthletesData
): DemoFinanceRecord[] {
  const totalNeeded = COMPLETED_SCHEDULE.length + PARTIAL_SCHEDULE.length + PENDING_SCHEDULE.length; // 42
  const selected = pickDiverseActiveAthletes(athletes, totalNeeded);

  const completedAthletes = selected.slice(0, COMPLETED_SCHEDULE.length);
  const partialAthletes = selected.slice(
    COMPLETED_SCHEDULE.length,
    COMPLETED_SCHEDULE.length + PARTIAL_SCHEDULE.length
  );
  const pendingAthletes = selected.slice(
    COMPLETED_SCHEDULE.length + PARTIAL_SCHEDULE.length,
    totalNeeded
  );

  const records: DemoFinanceRecord[] = [];
  let seq = 1;
  const nextCode = () => `TX-DEMO-${String(seq++).padStart(3, "0")}`;

  // 1. Primer bloque de pagos completos (Noviembre 2026)
  completedAthletes.forEach((ath, idx) => {
    const slot = COMPLETED_SCHEDULE[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo?.name || ath.plan || "Plan Básico";
    const expected = slot.isProntoPago ? planInfo.prontoPagoPrice : planInfo.normalPrice;
    const code = nextCode();

    // Insertar los 2 gastos operativos realistas en sus fechas de noviembre
    if (idx === 8) {
      records.push({
        id: "fin-demo-exp-01",
        txCode: "TX-EXP-NOV01",
        date: "05 Nov 2026",
        athlete: "Club SOUL (Sede)",
        type: "expense",
        amount: 450000,
        status: "completed",
        concept: "Alquiler Canchas Parque del Country Sur — Nov 2026",
        paymentMethod: "Transferencia Bancaria",
        revisado: true,
        isDemoData: true
      });
    }
    if (idx === 17) {
      records.push({
        id: "fin-demo-exp-02",
        txCode: "TX-EXP-NOV02",
        date: "18 Nov 2026",
        athlete: "Cuerpo Técnico SOUL",
        type: "expense",
        amount: 320000,
        status: "completed",
        concept: "Dotación de Balones Molten e Implementos de Entrenamiento",
        paymentMethod: "Transferencia Bancaria",
        revisado: true,
        isDemoData: true
      });
    }

    records.push({
      id: `fin-demo-comp-${String(idx + 1).padStart(3, "0")}`,
      txCode: code,
      date: slot.date,
      athlete: ath.name,
      athleteId: ath.id,
      athleteDocument: ath.documento,
      type: "income",
      amount: expected,
      status: "completed",
      approvalType: "full",
      totalExpectedAmount: expected,
      remainingBalance: 0,
      concept: `Mensualidad ${slot.monthLabel} - ${planName}${slot.isProntoPago ? " (Pronto Pago)" : ""}`,
      paymentMethod: slot.method,
      wompiReference: slot.useWompiRef ? `SOUL-WP-${code}` : undefined,
      revisado: true,
      isDemoData: true
    });
  });

  // 2. Pagos parciales confirmados con saldo pendiente visible
  partialAthletes.forEach((ath, idx) => {
    const slot = PARTIAL_SCHEDULE[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo?.name || ath.plan || "Plan Básico";
    const totalExpected = planInfo.normalPrice;
    const paidAmount = roundTo5000(totalExpected * slot.ratio);
    const remaining = Math.max(0, totalExpected - paidAmount);
    const code = nextCode();

    records.push({
      id: `fin-demo-part-${String(idx + 1).padStart(3, "0")}`,
      txCode: code,
      date: slot.date,
      athlete: ath.name,
      athleteId: ath.id,
      athleteDocument: ath.documento,
      type: "income",
      amount: paidAmount,
      status: "partial",
      approvalType: "partial",
      totalExpectedAmount: totalExpected,
      remainingBalance: remaining,
      approvalNotes: slot.note,
      concept: `Abono Parcial ${slot.monthLabel} - ${planName}`,
      paymentMethod: slot.method,
      wompiReference: slot.method.includes("Wompi") ? `SOUL-WP-${code}` : undefined,
      revisado: true,
      isDemoData: true
    });
  });

  // 3. Pagos entrantes pendientes por revisar/aprobar (al final para que aparezcan de primeros al invertir)
  pendingAthletes.forEach((ath, idx) => {
    const slot = PENDING_SCHEDULE[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo?.name || ath.plan || "Plan Básico";
    const amount = slot.isPartialCandidate
      ? roundTo5000(planInfo.normalPrice * 0.5)
      : planInfo.prontoPagoPrice;
    const code = nextCode();

    records.push({
      id: `fin-demo-pend-${String(idx + 1).padStart(3, "0")}`,
      txCode: code,
      date: slot.date,
      athlete: ath.name,
      athleteId: ath.id,
      athleteDocument: ath.documento,
      type: "income",
      amount,
      status: "pending",
      totalExpectedAmount: slot.isPartialCandidate ? planInfo.normalPrice : planInfo.prontoPagoPrice,
      concept: slot.isPartialCandidate
        ? `Abono reportado ${slot.monthLabel} - ${planName} (Por aprobar)`
        : `Mensualidad ${slot.monthLabel} - ${planName} (Pronto Pago)`,
      paymentMethod: slot.method,
      wompiReference: slot.useWompiRef ? `SOUL-WP-${code}` : undefined,
      revisado: false,
      isDemoData: true
    });
  });

  return records;
}

export const DEMO_ATHLETE_FINANCES: DemoFinanceRecord[] = buildDemoFinancesFromAthletes(clubAthletesData);
