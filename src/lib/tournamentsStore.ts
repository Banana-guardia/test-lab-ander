import { db } from "@/lib/firebase";
import { collection, doc, setDoc, deleteDoc, onSnapshot, serverTimestamp } from "firebase/firestore";
import { OFFICIAL_WOMPI_LINK } from "@/lib/plans";
import { sanitizeColombianPhone } from "@/lib/whatsappMoraService";

export interface ClubTournament {
  id: string;
  name: string;
  categoryTag: string;
  description: string;
  price: number;
  wompiLink: string;
  active: boolean;
  date?: string;
  sede?: string;
  /** Categorías / grupos asignados completos al torneo */
  assignedGroups: string[];
  /** IDs de deportistas asignados individualmente al torneo */
  assignedAthleteIds: string[];
  createdAt?: any;
  updatedAt?: any;
  updatedAtIso?: string;
}

export interface TournamentRosterMember {
  id: string;
  name: string;
  documento: string;
  group: string;
  phone: string;
  cleanPhone: string;
  assignedVia: "group" | "individual" | "both";
  paymentStatus: "paid" | "partial" | "pending" | "unpaid";
  paidAmount: number;
  remainingBalance: number;
}

const LOCAL_TOURNAMENTS_KEY = "soul_local_tournaments";
const DELETED_TOURNAMENTS_KEY = "soul_deleted_tournaments";
const TOURNAMENTS_CHANNEL = "soul-tournaments-sync";

export const DEFAULT_CLUB_TOURNAMENTS: ClubTournament[] = [
  {
    id: "torneo-copa-elite-2026",
    name: "Copa Élite Interclubes Bogotá 2026",
    categoryTag: "Copa Élite Interclubes",
    description:
      "Categorías competitivas • Coliseo El Salitre • Incluye planillaje, carnetización de liga y arbitraje oficial.",
    price: 65000,
    wompiLink: OFFICIAL_WOMPI_LINK,
    active: true,
    date: "12 - 20 Dic 2026",
    sede: "Coliseo El Salitre",
    assignedGroups: ["Tecnificación Femenina", "Tecnificación Masculina", "Sub-21 y Mayores Femenino"],
    assignedAthleteIds: []
  },
  {
    id: "torneo-departamental-2026",
    name: "Torneo Departamental de Voleibol Cundinamarca",
    categoryTag: "Liga & Departamental",
    description:
      "Categorías juveniles y fundamentación • Fase clasificatoria y cuadrangulares finales • Incluye seguro deportivo.",
    price: 85000,
    wompiLink: OFFICIAL_WOMPI_LINK,
    active: true,
    date: "18 - 22 Dic 2026",
    sede: "Palacio de los Deportes",
    assignedGroups: ["Fundamentación U15", "Fundamentación Sub-18"],
    assignedAthleteIds: []
  },
  {
    id: "torneo-festival-formativo-2026",
    name: "Festival Formativo de Voleibol SOUL",
    categoryTag: "Festival Formativo",
    description:
      "Categorías formativas • Parque del Country Sur • Incluye medalla de participación, carnet de evento e hidratación.",
    price: 45000,
    wompiLink: OFFICIAL_WOMPI_LINK,
    active: true,
    date: "19 Dic 2026",
    sede: "Parque del Country Sur",
    assignedGroups: ["Iniciación Mixta", "Iniciación 2"],
    assignedAthleteIds: []
  }
];

async function withTournamentTimeout<T>(promise: Promise<T>, timeoutMs = 4000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("tournament-firestore-timeout")), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function normalizeTournamentRecord(raw: any, fallbackId?: string): ClubTournament {
  const assignedGroups: string[] = Array.isArray(raw?.assignedGroups)
    ? Array.from(
        new Set<string>(
          raw.assignedGroups.map((g: unknown) => String(g || "").trim()).filter((g: string) => g.length > 0)
        )
      )
    : [];
  const assignedAthleteIds: string[] = Array.isArray(raw?.assignedAthleteIds)
    ? Array.from(
        new Set<string>(
          raw.assignedAthleteIds.map((id: unknown) => String(id || "").trim()).filter((id: string) => id.length > 0)
        )
      )
    : [];

  return {
    id: String(raw?.id || fallbackId || `torneo-${Date.now()}`).trim(),
    name: String(raw?.name || "Torneo SOUL").trim(),
    categoryTag: String(raw?.categoryTag || "Torneo Oficial").trim(),
    description: String(raw?.description || "Evento competitivo oficial del Club de Voleibol SOUL.").trim(),
    price: Math.max(0, Math.round(Number(raw?.price) || 0)),
    wompiLink: String(raw?.wompiLink || OFFICIAL_WOMPI_LINK).trim() || OFFICIAL_WOMPI_LINK,
    active: raw?.active !== false,
    date: String(raw?.date || "Próximamente").trim(),
    sede: String(raw?.sede || "Parque del Country Sur").trim(),
    assignedGroups,
    assignedAthleteIds,
    createdAt: raw?.createdAt,
    updatedAt: raw?.updatedAt,
    updatedAtIso: typeof raw?.updatedAtIso === "string" ? raw.updatedAtIso : undefined
  };
}

function getLocalTournamentsRaw(): any[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_TOURNAMENTS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getDeletedTournamentIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const parsed = JSON.parse(localStorage.getItem(DELETED_TOURNAMENTS_KEY) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function broadcastTournamentsUpdate() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("soul-tournaments-updated"));
  try {
    const bc = new BroadcastChannel(TOURNAMENTS_CHANNEL);
    bc.postMessage({ type: "updated", ts: Date.now() });
    bc.close();
  } catch {}
}

/**
 * Unifica torneos desde defaults + Firestore + almacenamiento local,
 * respetando estados desactivados, asignaciones editadas y eliminaciones.
 */
export function mergeTournamentsData(firestoreTournaments: any[] = []): ClubTournament[] {
  const deletedIds = getDeletedTournamentIds();
  const localRaw = getLocalTournamentsRaw();
  const map = new Map<string, ClubTournament>();

  // 1. Semillas base (si no fueron borradas)
  DEFAULT_CLUB_TOURNAMENTS.forEach((t) => {
    if (!deletedIds.has(t.id)) {
      map.set(t.id, normalizeTournamentRecord(t, t.id));
    }
  });

  // 2. Registros desde Firestore
  firestoreTournaments.forEach((raw, idx) => {
    const item = normalizeTournamentRecord(raw, raw?.id || `fs-torneo-${idx}`);
    if (deletedIds.has(item.id)) return;
    map.set(item.id, item);
  });

  // 3. Overrides y creaciones locales (prevalecen si son más recientes o sin red)
  localRaw.forEach((raw, idx) => {
    const item = normalizeTournamentRecord(raw, raw?.id || `local-torneo-${idx}`);
    if (deletedIds.has(item.id)) return;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
      return;
    }
    const localTs = item.updatedAtIso || "";
    const remoteTs = existing.updatedAtIso || "";
    if (!remoteTs || !localTs || localTs >= remoteTs) {
      map.set(item.id, item);
    }
  });

  return Array.from(map.values()).sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    const ta = a.updatedAtIso || "";
    const tb = b.updatedAtIso || "";
    if (ta && tb && ta !== tb) return tb.localeCompare(ta);
    return a.name.localeCompare(b.name);
  });
}

export function saveTournamentToDatabase(
  payload: Omit<ClubTournament, "id"> & { id?: string },
  editingId?: string | null
): ClubTournament {
  const nowIso = new Date().toISOString();
  const targetId =
    (editingId || payload.id || "").trim() ||
    `torneo-${payload.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 28)}-${Date.now().toString().slice(-5)}`;

  const normalized = normalizeTournamentRecord(
    {
      ...payload,
      id: targetId,
      updatedAtIso: nowIso
    },
    targetId
  );

  // 1. Persistencia local inmediata (0 ms)
  try {
    const stored = getLocalTournamentsRaw().filter((t) => String(t?.id) !== normalized.id);
    stored.unshift(normalized);
    localStorage.setItem(LOCAL_TOURNAMENTS_KEY, JSON.stringify(stored));

    // Quitar de eliminados si se recrea
    const deleted = getDeletedTournamentIds();
    if (deleted.has(normalized.id)) {
      deleted.delete(normalized.id);
      localStorage.setItem(DELETED_TOURNAMENTS_KEY, JSON.stringify(Array.from(deleted)));
    }
  } catch {}

  broadcastTournamentsUpdate();

  // 2. Sincronización en segundo plano con Firestore (sin bloquear UI)
  void (async () => {
    try {
      const { createdAt: _c, updatedAt: _u, ...clean } = normalized;
      await withTournamentTimeout(
        setDoc(
          doc(db, "tournaments", normalized.id),
          {
            ...clean,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        ),
        4000
      );
    } catch {
      // Ya persistido localmente
    }
  })();

  return normalized;
}

export function deleteTournamentFromDatabase(tournamentId: string): void {
  const cleanId = String(tournamentId || "").trim();
  if (!cleanId) return;

  try {
    const stored = getLocalTournamentsRaw().filter((t) => String(t?.id) !== cleanId);
    localStorage.setItem(LOCAL_TOURNAMENTS_KEY, JSON.stringify(stored));

    const deleted = getDeletedTournamentIds();
    deleted.add(cleanId);
    localStorage.setItem(DELETED_TOURNAMENTS_KEY, JSON.stringify(Array.from(deleted)));
  } catch {}

  broadcastTournamentsUpdate();

  void (async () => {
    try {
      await withTournamentTimeout(deleteDoc(doc(db, "tournaments", cleanId)), 4000);
    } catch {}
  })();
}

/**
 * Suscripción unificada en tiempo real (Firestore + localStorage + BroadcastChannel)
 * reutilizada tanto por el Panel Admin (`/tournaments`) como por el Sitio Público (`/` y `/pagos`).
 */
export function subscribeTournaments(onChange: (tournaments: ClubTournament[]) => void): () => void {
  let fsList: any[] = [];
  const emit = () => onChange(mergeTournamentsData(fsList));

  emit();

  let unsubFs: (() => void) | null = null;
  try {
    unsubFs = onSnapshot(
      collection(db, "tournaments"),
      (snap) => {
        fsList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      () => emit()
    );
  } catch {}

  window.addEventListener("soul-tournaments-updated", emit);
  window.addEventListener("storage", emit);

  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel(TOURNAMENTS_CHANNEL);
    bc.onmessage = () => emit();
  } catch {}

  return () => {
    if (unsubFs) unsubFs();
    window.removeEventListener("soul-tournaments-updated", emit);
    window.removeEventListener("storage", emit);
    if (bc) bc.close();
  };
}

/** Verifica si un deportista está convocado a un torneo (por grupo o por asignación individual) */
export function isAthleteAssignedToTournament(
  tournament: Pick<ClubTournament, "assignedGroups" | "assignedAthleteIds">,
  athlete: { id?: string; group?: string; category?: string } | null | undefined
): boolean {
  if (!athlete) return false;
  if (athlete.id && tournament.assignedAthleteIds.includes(athlete.id)) return true;
  const athGroup = String(athlete.group || athlete.category || "").trim().toLowerCase();
  if (!athGroup) return false;
  return tournament.assignedGroups.some((g) => g.trim().toLowerCase() === athGroup);
}

/** Determina si una transacción financiera corresponde al pago de un torneo específico */
export function doesTransactionMatchTournament(
  tx: { tournamentId?: string; concept?: string; type?: string },
  tournament: Pick<ClubTournament, "id" | "name">
): boolean {
  if (tx.type === "expense") return false;
  if (tx.tournamentId && tx.tournamentId === tournament.id) return true;
  const concept = String(tx.concept || "").toLowerCase();
  const tName = String(tournament.name || "").trim().toLowerCase();
  return Boolean(tName && concept.includes(tName));
}

/**
 * Construye la nómina completa de convocados a un torneo (grupos asignados + individuales)
 * cruzada contra las transacciones registradas para saber quién ya pagó y a quién falta cobrarle.
 */
export function resolveTournamentRoster(
  tournament: ClubTournament,
  athletes: Array<{
    id: string;
    name: string;
    documento?: string;
    group?: string;
    category?: string;
    phone?: string;
    telefono?: string;
    parentPhone?: string;
    status?: string;
  }>,
  finances: Array<{
    athlete?: string;
    athleteId?: string;
    athleteDocument?: string;
    tournamentId?: string;
    concept?: string;
    type?: string;
    status?: string;
    amount?: number;
    remainingBalance?: number;
  }> = []
): TournamentRosterMember[] {
  const groupSet = new Set(tournament.assignedGroups.map((g) => g.trim().toLowerCase()));
  const individualSet = new Set(tournament.assignedAthleteIds);

  const tournamentTxs = finances.filter((tx) => doesTransactionMatchTournament(tx, tournament));

  const members: TournamentRosterMember[] = [];
  athletes.forEach((ath) => {
    const athGroupLower = String(ath.group || ath.category || "").trim().toLowerCase();
    const inGroup = Boolean(athGroupLower && groupSet.has(athGroupLower));
    const isIndividual = individualSet.has(ath.id);
    if (!inGroup && !isIndividual) return;

    const assignedVia: "group" | "individual" | "both" =
      inGroup && isIndividual ? "both" : inGroup ? "group" : "individual";

    const cleanDoc = String(ath.documento || "").replace(/\D/g, "");
    const cleanName = String(ath.name || "").trim().toLowerCase();

    const matchedTxs = tournamentTxs.filter((tx) => {
      if (tx.athleteId && tx.athleteId === ath.id) return true;
      const txDoc = String(tx.athleteDocument || "").replace(/\D/g, "");
      if (cleanDoc && txDoc && txDoc === cleanDoc) return true;
      return Boolean(cleanName && String(tx.athlete || "").trim().toLowerCase() === cleanName);
    });

    let paymentStatus: TournamentRosterMember["paymentStatus"] = "unpaid";
    let paidAmount = 0;
    let remainingBalance = tournament.price;

    if (matchedTxs.some((t) => t.status === "completed")) {
      paymentStatus = "paid";
      paidAmount = matchedTxs
        .filter((t) => t.status === "completed" || t.status === "partial")
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      remainingBalance = 0;
    } else if (matchedTxs.some((t) => t.status === "partial")) {
      paymentStatus = "partial";
      paidAmount = matchedTxs
        .filter((t) => t.status === "partial")
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      const lastPartial = matchedTxs.find((t) => t.status === "partial");
      remainingBalance =
        lastPartial?.remainingBalance !== undefined
          ? Math.max(0, Number(lastPartial.remainingBalance))
          : Math.max(0, tournament.price - paidAmount);
    } else if (matchedTxs.some((t) => t.status === "pending")) {
      paymentStatus = "pending";
      paidAmount = 0;
      remainingBalance = tournament.price;
    }

    const rawPhone = ath.telefono || ath.phone || ath.parentPhone || "";
    members.push({
      id: ath.id,
      name: ath.name,
      documento: ath.documento || "",
      group: ath.group || ath.category || "Club SOUL",
      phone: rawPhone,
      cleanPhone: sanitizeColombianPhone(rawPhone),
      assignedVia,
      paymentStatus,
      paidAmount,
      remainingBalance
    });
  });

  return members.sort((a, b) => {
    const order = { unpaid: 0, partial: 1, pending: 2, paid: 3 };
    if (order[a.paymentStatus] !== order[b.paymentStatus]) {
      return order[a.paymentStatus] - order[b.paymentStatus];
    }
    return a.name.localeCompare(b.name);
  });
}

/** Genera la plantilla oficial de cobro por WhatsApp para un deportista convocado a un torneo */
export function buildTournamentCobroMessage(params: {
  athleteName: string;
  tournament: ClubTournament;
  amountToPay?: number;
  portalOrigin?: string;
}): { message: string; portalUrl: string } {
  const origin =
    params.portalOrigin ||
    (typeof window !== "undefined" ? window.location.origin : "https://clubsoul.com");
  const portalUrl = `${origin}/pagos?tab=torneos&torneo=${encodeURIComponent(params.tournament.id)}`;
  const amount = params.amountToPay !== undefined ? params.amountToPay : params.tournament.price;

  const message =
    `🏐 *CLUB DE VOLEIBOL SOUL — CONVOCATORIA Y COBRO DE TORNEO*\n\n` +
    `¡Hola *${params.athleteName}*! Has sido convocado(a) para representar al Club SOUL en el siguiente torneo oficial:\n\n` +
    `🏆 *Torneo:* ${params.tournament.name}\n` +
    `🏷️ *Categoría:* ${params.tournament.categoryTag}\n` +
    (params.tournament.date ? `📅 *Fecha:* ${params.tournament.date}\n` : "") +
    (params.tournament.sede ? `📍 *Sede:* ${params.tournament.sede}\n` : "") +
    `💳 *Valor inscripción por pagar:* $${Math.max(0, amount).toLocaleString("es-CO")} COP\n\n` +
    `🔗 *Realiza tu pago en el Portal de Pagos SOUL (sección Torneos):*\n` +
    `${portalUrl}\n\n` +
    `Solo ingresa tu número de documento completo en la pestaña *Torneos* para pagar tu inscripción y reportar automáticamente el soporte a tesorería.\n\n` +
    `¡Vamos con toda a dejar el nombre de SOUL en alto! 💜🏐`;

  return { message, portalUrl };
}
