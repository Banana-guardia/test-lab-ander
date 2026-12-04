import { SUBSCRIPTION_PAYMENTS_2026, type SubscriptionPaymentSeedRecord } from "@/lib/subscriptionPaymentsData";

export type DemoFinanceRecord = SubscriptionPaymentSeedRecord & {
  type: "income" | "expense";
  status: "completed" | "partial" | "pending" | "declined";
  wompiReference?: string;
  revisado: boolean;
  isDemoData?: boolean;
};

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
 * Filtra todos los registros demo financieros creados previamente
 * (`fin-demo-*`, `TX-DEMO-*`, `TX-PART-*`, `TX-PEND-*`, `TX-EXP-AGO/SEP/OCT/NOV/DIC*`, `isDemoData: true`)
 * si quedaron almacenados en Firestore o localStorage, dejando únicamente los 1.200 pagos reales
 * de suscripción importados del Excel oficial y cualquier movimiento real nuevo registrado por el club.
 */
export function isSupersededDemoFinanceRecord(
  id?: string | null,
  txCode?: string | null,
  isDemoData?: boolean,
  wompiReference?: string | null
): boolean {
  if (isDemoData) return true;
  const cleanId = String(id || "").trim().toLowerCase();
  if (cleanId.startsWith("fin-demo-")) return true;

  const cleanCode = String(txCode || "").trim().toUpperCase();
  if (
    /^TX-(DEMO|PART|PEND)-\d+$/i.test(cleanCode) ||
    /^TX-EXP-(AGO|SEP|OCT|NOV|DIC)\d+$/i.test(cleanCode)
  ) {
    return true;
  }

  const cleanRef = String(wompiReference || "").trim().toUpperCase();
  if (cleanRef.startsWith("SOUL-WP-FIN-DEMO-")) return true;

  return false;
}

/**
 * Base oficial de Finanzas del Club SOUL: contiene exclusivamente los 1.200 pagos reales
 * de suscripción 2026 importados desde 02_REGISTRO_PAGOS_2026.xlsx (sin datos demo).
 */
export const DEMO_ATHLETE_FINANCES: DemoFinanceRecord[] = [...SUBSCRIPTION_PAYMENTS_2026];
