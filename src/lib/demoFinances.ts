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

  // 1. Asegurar representación de todos los planes (Beta, Family, Alfa, Básico)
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

  for (const ath of athletes) {
    if (picked.length >= targetCount) break;
    addIfNew(ath);
  }

  return picked;
}

interface InternalTimedRecord {
  sortIso: string;
  record: Omit<DemoFinanceRecord, "txCode"> & { fixedTxCode?: string };
}

function roundTo5000(val: number): number {
  return Math.max(10000, Math.round(val / 5000) * 5000);
}

/**
 * Perfiles multi-fecha para 12 deportistas destacados: cada uno tendrá entre 3 y 6 pagos
 * en distintas fechas entre Agosto y Diciembre 2026 (incluyendo mensualidades recurrentes,
 * pagos en dos cuotas/abonos y rubros adicionales como uniforme o torneo).
 */
interface MultiDateEntrySpec {
  sortIso: string;
  date: string;
  monthLabel: string;
  kind: "pronto" | "normal" | "partial" | "balance" | "uniform" | "tournament";
  method: string;
  useWompiRef?: boolean;
  ratio?: number;
  note?: string;
}

const MULTI_DATE_PROFILES: MultiDateEntrySpec[][] = [
  // Deportista 1 (5 mensualidades + uniforme = 6 fechas)
  [
    { sortIso: "2026-08-03", date: "03 Ago 2026", monthLabel: "Ago 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-09-04", date: "04 Sep 2026", monthLabel: "Sep 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-09-16", date: "16 Sep 2026", monthLabel: "Sep 2026", kind: "uniform", method: "Transferencia Bancolombia" },
    { sortIso: "2026-10-02", date: "02 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-05", date: "05 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Transferencia Bancolombia" },
    { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true }
  ],
  // Deportista 2 (5 mensualidades: incluye pago dividido en abono + saldo en octubre = 6 fechas)
  [
    { sortIso: "2026-08-05", date: "05 Ago 2026", monthLabel: "Ago 2026", kind: "pronto", method: "Transferencia Bancolombia" },
    { sortIso: "2026-09-09", date: "09 Sep 2026", monthLabel: "Sep 2026", kind: "normal", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-10-06", date: "06 Oct 2026", monthLabel: "Oct 2026", kind: "partial", method: "Daviplata", ratio: 0.5, note: "Primer abono mensualidad octubre (1ra quincena)" },
    { sortIso: "2026-10-21", date: "21 Oct 2026", monthLabel: "Oct 2026", kind: "balance", method: "Daviplata", ratio: 0.5 },
    { sortIso: "2026-11-04", date: "04 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", kind: "pronto", method: "Transferencia Bancolombia" }
  ],
  // Deportista 3 (4 mensualidades + inscripción torneo = 5 fechas)
  [
    { sortIso: "2026-08-08", date: "08 Ago 2026", monthLabel: "Ago 2026", kind: "normal", method: "Efectivo" },
    { sortIso: "2026-09-05", date: "05 Sep 2026", monthLabel: "Sep 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-10-04", date: "04 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-10-19", date: "19 Oct 2026", monthLabel: "Oct 2026", kind: "tournament", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-03", date: "03 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Transferencia Bancolombia" }
  ],
  // Deportista 4 (5 mensualidades Ago -> Dic)
  [
    { sortIso: "2026-08-04", date: "04 Ago 2026", monthLabel: "Ago 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-09-03", date: "03 Sep 2026", monthLabel: "Sep 2026", kind: "pronto", method: "Transferencia Bancolombia" },
    { sortIso: "2026-10-05", date: "05 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-08", date: "08 Nov 2026", monthLabel: "Nov 2026", kind: "normal", method: "Daviplata" },
    { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true }
  ],
  // Deportista 5 (4 mensualidades Ago -> Nov + uniforme)
  [
    { sortIso: "2026-08-11", date: "11 Ago 2026", monthLabel: "Ago 2026", kind: "normal", method: "Transferencia Bancolombia" },
    { sortIso: "2026-09-05", date: "05 Sep 2026", monthLabel: "Sep 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-10-10", date: "10 Oct 2026", monthLabel: "Oct 2026", kind: "normal", method: "Efectivo" },
    { sortIso: "2026-11-02", date: "02 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-17", date: "17 Nov 2026", monthLabel: "Nov 2026", kind: "uniform", method: "Nequi / Wompi", useWompiRef: true }
  ],
  // Deportista 6 (4 mensualidades Sep -> Dic, incluyendo abono + saldo en noviembre)
  [
    { sortIso: "2026-09-02", date: "02 Sep 2026", monthLabel: "Sep 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-10-03", date: "03 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Transferencia Bancolombia" },
    { sortIso: "2026-11-07", date: "07 Nov 2026", monthLabel: "Nov 2026", kind: "partial", method: "Nequi / Wompi", useWompiRef: true, ratio: 0.6, note: "Primer abono mensualidad noviembre" },
    { sortIso: "2026-11-22", date: "22 Nov 2026", monthLabel: "Nov 2026", kind: "balance", method: "Transferencia Bancolombia", ratio: 0.4 },
    { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", kind: "pronto", method: "Daviplata" }
  ],
  // Deportista 7 (4 mensualidades Ago -> Nov)
  [
    { sortIso: "2026-08-06", date: "06 Ago 2026", monthLabel: "Ago 2026", kind: "normal", method: "Daviplata" },
    { sortIso: "2026-09-04", date: "04 Sep 2026", monthLabel: "Sep 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-10-08", date: "08 Oct 2026", monthLabel: "Oct 2026", kind: "normal", method: "Transferencia Bancolombia" },
    { sortIso: "2026-11-04", date: "04 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true }
  ],
  // Deportista 8 (4 mensualidades Sep -> Dic)
  [
    { sortIso: "2026-09-05", date: "05 Sep 2026", monthLabel: "Sep 2026", kind: "pronto", method: "Efectivo" },
    { sortIso: "2026-10-05", date: "05 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-11", date: "11 Nov 2026", monthLabel: "Nov 2026", kind: "normal", method: "Transferencia Bancolombia" },
    { sortIso: "2026-11-30", date: "30 Nov 2026", monthLabel: "Dic 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true }
  ],
  // Deportista 9 (3 mensualidades Sep -> Nov + torneo)
  [
    { sortIso: "2026-09-12", date: "12 Sep 2026", monthLabel: "Sep 2026", kind: "normal", method: "Transferencia Bancolombia" },
    { sortIso: "2026-10-04", date: "04 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-10-24", date: "24 Oct 2026", monthLabel: "Oct 2026", kind: "tournament", method: "Transferencia Bancolombia" },
    { sortIso: "2026-11-05", date: "05 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true }
  ],
  // Deportista 10 (3 mensualidades Sep -> Nov)
  [
    { sortIso: "2026-09-07", date: "07 Sep 2026", monthLabel: "Sep 2026", kind: "normal", method: "Daviplata" },
    { sortIso: "2026-10-02", date: "02 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-14", date: "14 Nov 2026", monthLabel: "Nov 2026", kind: "normal", method: "Efectivo" }
  ],
  // Deportista 11 (3 mensualidades Oct -> Dic)
  [
    { sortIso: "2026-10-05", date: "05 Oct 2026", monthLabel: "Oct 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-03", date: "03 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Transferencia Bancolombia" },
    { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", kind: "pronto", method: "Efectivo" }
  ],
  // Deportista 12 (3 mensualidades Oct -> Dic)
  [
    { sortIso: "2026-10-12", date: "12 Oct 2026", monthLabel: "Oct 2026", kind: "normal", method: "Transferencia Bancolombia" },
    { sortIso: "2026-11-05", date: "05 Nov 2026", monthLabel: "Nov 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true },
    { sortIso: "2026-11-29", date: "29 Nov 2026", monthLabel: "Dic 2026", kind: "pronto", method: "Nequi / Wompi", useWompiRef: true }
  ]
];

const SINGLE_COMPLETED_SLOTS: Array<{
  sortIso: string;
  date: string;
  monthLabel: string;
  isProntoPago: boolean;
  method: string;
  useWompiRef?: boolean;
}> = [
  { sortIso: "2026-10-09", date: "09 Oct 2026", monthLabel: "Oct 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-10-15", date: "15 Oct 2026", monthLabel: "Oct 2026", isProntoPago: false, method: "Transferencia Bancolombia" },
  { sortIso: "2026-11-02", date: "02 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-11-04", date: "04 Nov 2026", monthLabel: "Nov 2026", isProntoPago: true, method: "Efectivo" },
  { sortIso: "2026-11-06", date: "06 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Daviplata" },
  { sortIso: "2026-11-10", date: "10 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-11-13", date: "13 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Transferencia Bancolombia" },
  { sortIso: "2026-11-16", date: "16 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-11-19", date: "19 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Daviplata" },
  { sortIso: "2026-11-23", date: "23 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Transferencia Bancolombia" },
  { sortIso: "2026-11-25", date: "25 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Efectivo" },
  { sortIso: "2026-11-27", date: "27 Nov 2026", monthLabel: "Nov 2026", isProntoPago: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-11-30", date: "30 Nov 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Transferencia Bancolombia" },
  { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", isProntoPago: true, method: "Nequi / Wompi", useWompiRef: true }
];

const PARTIAL_SLOTS: Array<{
  sortIso: string;
  date: string;
  monthLabel: string;
  ratio: number;
  method: string;
  note: string;
}> = [
  {
    sortIso: "2026-11-22",
    date: "22 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.5,
    method: "Nequi / Wompi",
    note: "Abono primera quincena — saldo restante acordado para inicio de mes"
  },
  {
    sortIso: "2026-11-24",
    date: "24 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.6,
    method: "Transferencia Bancolombia",
    note: "Abono parcial confirmado por tesorería"
  },
  {
    sortIso: "2026-11-26",
    date: "26 Nov 2026",
    monthLabel: "Nov 2026",
    ratio: 0.5,
    method: "Daviplata",
    note: "Primer abono de mensualidad — queda saldo pendiente"
  },
  {
    sortIso: "2026-11-28",
    date: "28 Nov 2026",
    monthLabel: "Dic 2026",
    ratio: 0.55,
    method: "Efectivo",
    note: "Abono en cancha — saldo restante pendiente por completar"
  },
  {
    sortIso: "2026-11-30",
    date: "30 Nov 2026",
    monthLabel: "Dic 2026",
    ratio: 0.5,
    method: "Nequi / Wompi",
    note: "Abono inicial de diciembre — pendiente segundo pago"
  },
  {
    sortIso: "2026-12-01",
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
  { sortIso: "2026-11-30", date: "30 Nov 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-11-30", date: "30 Nov 2026", monthLabel: "Dic 2026", isPartialCandidate: true, method: "Transferencia Bancolombia" },
  { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: true, method: "Daviplata" },
  { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Nequi / Wompi", useWompiRef: true },
  { sortIso: "2026-12-01", date: "01 Dic 2026", monthLabel: "Dic 2026", isPartialCandidate: false, method: "Transferencia Bancolombia" }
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
    sortIso: "2026-08-04",
    date: "04 Ago 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Ago 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-ago02",
    txCode: "TX-EXP-AGO02",
    sortIso: "2026-08-20",
    date: "20 Ago 2026",
    entity: "Implementos Deportivos SOUL",
    amount: 240000,
    concept: "Compra de Petos, Conos y Bandas de Resistencia",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-sep01",
    txCode: "TX-EXP-SEP01",
    sortIso: "2026-09-03",
    date: "03 Sep 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Sep 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-sep02",
    txCode: "TX-EXP-SEP02",
    sortIso: "2026-09-19",
    date: "19 Sep 2026",
    entity: "Comisión Arbitral Distrital",
    amount: 180000,
    concept: "Arbitraje y Planillas Jornada Amistosa Categorías U15/U18",
    method: "Efectivo"
  },
  {
    id: "fin-demo-exp-oct01",
    txCode: "TX-EXP-OCT01",
    sortIso: "2026-10-05",
    date: "05 Oct 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Oct 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-oct02",
    txCode: "TX-EXP-OCT02",
    sortIso: "2026-10-24",
    date: "24 Oct 2026",
    entity: "Botiquín y Logística SOUL",
    amount: 165000,
    concept: "Reposición de Botiquín, Cold Packs e Hidratación",
    method: "Nequi / Transferencia"
  },
  {
    id: "fin-demo-exp-nov01",
    txCode: "TX-EXP-NOV01",
    sortIso: "2026-11-05",
    date: "05 Nov 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Nov 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-nov02",
    txCode: "TX-EXP-NOV02",
    sortIso: "2026-11-18",
    date: "18 Nov 2026",
    entity: "Cuerpo Técnico SOUL",
    amount: 320000,
    concept: "Dotación de Balones Molten e Implementos de Entrenamiento",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-nov03",
    txCode: "TX-EXP-NOV03",
    sortIso: "2026-11-28",
    date: "28 Nov 2026",
    entity: "Cuerpo Técnico SOUL",
    amount: 950000,
    concept: "Pago Honorarios Entrenadores — Noviembre 2026",
    method: "Transferencia Bancaria"
  },
  {
    id: "fin-demo-exp-dic01",
    txCode: "TX-EXP-DIC01",
    sortIso: "2026-12-01",
    date: "01 Dic 2026",
    entity: "Club SOUL (Sede)",
    amount: 450000,
    concept: "Alquiler Canchas Parque del Country Sur — Dic 2026",
    method: "Transferencia Bancaria"
  }
];

/**
 * Construye entradas y salidas de dinero demo 100% vinculadas a deportistas reales activos
 * del Club SOUL a lo largo de múltiples fechas (Agosto -> Diciembre 2026):
 * - 12 deportistas con historial recurrente en varias fechas (3 a 6 pagos c/u)
 * - 14 deportistas con pagos completos recientes (Oct–Dic 2026)
 * - 6 deportistas con abonos parciales activos y saldo visible
 * - 6 pagos entrantes pendientes (30 Nov – 01 Dic 2026) listos para aprobar Completo o Parcial
 * - 10 gastos operativos del club (salidas de dinero) distribuidos de Ago a Dic 2026
 *
 * Ordenados cronológicamente (más antiguo -> más reciente) para que `mergeFinancesData().reverse()`
 * muestre siempre los registros más recientes primero.
 */
export function buildDemoFinancesFromAthletes(
  athletes: ClubAthleteSeedRecord[] = clubAthletesData
): DemoFinanceRecord[] {
  const multiCount = MULTI_DATE_PROFILES.length; // 12
  const singleCount = SINGLE_COMPLETED_SLOTS.length; // 14
  const partialCount = PARTIAL_SLOTS.length; // 6
  const pendingCount = PENDING_SLOTS.length; // 6
  const totalAthletesNeeded = multiCount + singleCount + partialCount + pendingCount; // 38

  const selected = pickDiverseActiveAthletes(athletes, totalAthletesNeeded);

  const multiAthletes = selected.slice(0, multiCount);
  const singleAthletes = selected.slice(multiCount, multiCount + singleCount);
  const partialAthletes = selected.slice(multiCount + singleCount, multiCount + singleCount + partialCount);
  const pendingAthletes = selected.slice(
    multiCount + singleCount + partialCount,
    totalAthletesNeeded
  );

  const timed: InternalTimedRecord[] = [];

  // 1. Historial multi-fecha para 12 deportistas destacados (Ago -> Dic 2026)
  multiAthletes.forEach((ath, athIdx) => {
    const profile = MULTI_DATE_PROFILES[athIdx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo.name || ath.plan || "Plan Básico";

    profile.forEach((entry, entryIdx) => {
      const id = `fin-demo-hist-${String(athIdx + 1).padStart(2, "0")}-${entryIdx + 1}`;
      if (entry.kind === "uniform") {
        timed.push({
          sortIso: entry.sortIso,
          record: {
            id,
            date: entry.date,
            athlete: ath.name,
            athleteId: ath.id,
            athleteDocument: ath.documento,
            type: "income",
            amount: 110000,
            status: "completed",
            approvalType: "full",
            totalExpectedAmount: 110000,
            remainingBalance: 0,
            concept: "Uniforme Oficial de Competencia Club SOUL",
            paymentMethod: entry.method,
            wompiReference: entry.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
            revisado: true,
            isDemoData: true
          }
        });
        return;
      }

      if (entry.kind === "tournament") {
        timed.push({
          sortIso: entry.sortIso,
          record: {
            id,
            date: entry.date,
            athlete: ath.name,
            athleteId: ath.id,
            athleteDocument: ath.documento,
            type: "income",
            amount: 85000,
            status: "completed",
            approvalType: "full",
            totalExpectedAmount: 85000,
            remainingBalance: 0,
            concept: `Inscripción Torneo Copa SOUL — ${entry.monthLabel}`,
            paymentMethod: entry.method,
            wompiReference: entry.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
            revisado: true,
            isDemoData: true
          }
        });
        return;
      }

      if (entry.kind === "partial") {
        const totalExpected = planInfo.normalPrice;
        const paid = roundTo5000(totalExpected * (entry.ratio || 0.5));
        const hasLaterBalance = profile.some(
          (other) => other.kind === "balance" && other.monthLabel === entry.monthLabel
        );
        const rem = hasLaterBalance ? 0 : Math.max(0, totalExpected - paid);
        timed.push({
          sortIso: entry.sortIso,
          record: {
            id,
            date: entry.date,
            athlete: ath.name,
            athleteId: ath.id,
            athleteDocument: ath.documento,
            type: "income",
            amount: paid,
            status: "partial",
            approvalType: "partial",
            totalExpectedAmount: totalExpected,
            remainingBalance: rem,
            approvalNotes: hasLaterBalance
              ? `${entry.note || "Primer abono"} — saldo completado posteriormente`
              : entry.note,
            concept: `Abono 1ra Cuota ${entry.monthLabel} - ${planName}`,
            paymentMethod: entry.method,
            wompiReference: entry.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
            revisado: true,
            isDemoData: true
          }
        });
        return;
      }

      if (entry.kind === "balance") {
        const totalExpected = planInfo.normalPrice;
        const firstPaid = roundTo5000(totalExpected * (1 - (entry.ratio || 0.5)));
        const balancePaid = Math.max(10000, totalExpected - firstPaid);
        timed.push({
          sortIso: entry.sortIso,
          record: {
            id,
            date: entry.date,
            athlete: ath.name,
            athleteId: ath.id,
            athleteDocument: ath.documento,
            type: "income",
            amount: balancePaid,
            status: "completed",
            approvalType: "full",
            totalExpectedAmount: totalExpected,
            remainingBalance: 0,
            concept: `Saldo Restante ${entry.monthLabel} - ${planName}`,
            paymentMethod: entry.method,
            wompiReference: entry.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
            revisado: true,
            isDemoData: true
          }
        });
        return;
      }

      const amount = entry.kind === "pronto" ? planInfo.prontoPagoPrice : planInfo.normalPrice;
      timed.push({
        sortIso: entry.sortIso,
        record: {
          id,
          date: entry.date,
          athlete: ath.name,
          athleteId: ath.id,
          athleteDocument: ath.documento,
          type: "income",
          amount,
          status: "completed",
          approvalType: "full",
          totalExpectedAmount: amount,
          remainingBalance: 0,
          concept: `Mensualidad ${entry.monthLabel} - ${planName}${entry.kind === "pronto" ? " (Pronto Pago)" : ""}`,
          paymentMethod: entry.method,
          wompiReference: entry.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
          revisado: true,
          isDemoData: true
        }
      });
    });
  });

  // 2. Pagos completos recientes de otros 14 deportistas activos
  singleAthletes.forEach((ath, idx) => {
    const slot = SINGLE_COMPLETED_SLOTS[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo.name || ath.plan || "Plan Básico";
    const expected = slot.isProntoPago ? planInfo.prontoPagoPrice : planInfo.normalPrice;
    const id = `fin-demo-comp-${String(idx + 1).padStart(3, "0")}`;

    timed.push({
      sortIso: slot.sortIso,
      record: {
        id,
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
        wompiReference: slot.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
        revisado: true,
        isDemoData: true
      }
    });
  });

  // 3. Abonos parciales activos con saldo pendiente visible (6 deportistas)
  partialAthletes.forEach((ath, idx) => {
    const slot = PARTIAL_SLOTS[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo.name || ath.plan || "Plan Básico";
    const totalExpected = planInfo.normalPrice;
    const paidAmount = roundTo5000(totalExpected * slot.ratio);
    const remaining = Math.max(0, totalExpected - paidAmount);
    const id = `fin-demo-part-${String(idx + 1).padStart(3, "0")}`;

    timed.push({
      sortIso: slot.sortIso,
      record: {
        id,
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
        wompiReference: slot.method.includes("Wompi") ? `SOUL-WP-${id.toUpperCase()}` : undefined,
        revisado: true,
        isDemoData: true
      }
    });
  });

  // 4. Salidas de dinero / Gastos operativos del club distribuidos de Ago a Dic 2026
  CLUB_EXPENSE_SLOTS.forEach((exp) => {
    timed.push({
      sortIso: exp.sortIso,
      record: {
        id: exp.id,
        fixedTxCode: exp.txCode,
        date: exp.date,
        athlete: exp.entity,
        type: "expense",
        amount: exp.amount,
        status: "completed",
        concept: exp.concept,
        paymentMethod: exp.method,
        revisado: true,
        isDemoData: true
      }
    });
  });

  // Ordenar el historial confirmado estrictamente por fecha (más antiguo -> más reciente)
  timed.sort((a, b) => a.sortIso.localeCompare(b.sortIso));

  // 5. Agregar al final los 6 pagos entrantes pendientes (30 Nov – 01 Dic 2026) para que al invertir
  //    aparezcan primero arriba en Libro Diario y Notificaciones de Pago
  const pendingTimed: InternalTimedRecord[] = pendingAthletes.map((ath, idx) => {
    const slot = PENDING_SLOTS[idx];
    const planInfo = getPlanDetails(ath.plan || "Plan Básico") || PAYMENT_PLANS[0];
    const planName = planInfo.name || ath.plan || "Plan Básico";
    const amount = slot.isPartialCandidate
      ? roundTo5000(planInfo.normalPrice * 0.5)
      : planInfo.prontoPagoPrice;
    const id = `fin-demo-pend-${String(idx + 1).padStart(3, "0")}`;

    return {
      sortIso: slot.sortIso,
      record: {
        id,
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
        wompiReference: slot.useWompiRef ? `SOUL-WP-${id.toUpperCase()}` : undefined,
        revisado: false,
        isDemoData: true
      }
    };
  });

  const combined = [...timed, ...pendingTimed];

  let incomeSeq = 1;
  return combined.map(({ record }) => {
    const { fixedTxCode, ...rest } = record;
    const txCode = fixedTxCode || `TX-DEMO-${String(incomeSeq++).padStart(3, "0")}`;
    return {
      ...rest,
      txCode
    };
  });
}

export const DEMO_ATHLETE_FINANCES: DemoFinanceRecord[] = buildDemoFinancesFromAthletes(clubAthletesData);
