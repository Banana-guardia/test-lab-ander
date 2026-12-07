import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  serverTimestamp
} from "firebase/firestore";

export type AthleteStatusRequestType =
  | "Enfermo / Lesionado"
  | "Vacaciones"
  | "Retiro solicitado";

export type AthleteStatusRequestState = "Pendiente" | "Aprobada" | "Carta Expedida" | "Rechazada";

export interface AthleteStatusRequest {
  id: string;
  athleteId?: string | null;
  athleteName: string;
  documento: string;
  phone?: string;
  group?: string;
  requestType: AthleteStatusRequestType;
  reason: string;
  startDate?: string | null;
  expectedReturnDate?: string | null;
  clubDestino?: string | null;
  state: AthleteStatusRequestState;
  createdAt: string; // ISO
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  cartaNumero?: string | null;
  origin?: "portal_publico" | "panel_admin";
}

const LOCAL_REQUESTS_KEY = "soul_athlete_status_requests_v1";
const REQUESTS_CHANNEL_NAME = "soul-athlete-status-requests";
const REQUESTS_COLLECTION = "athlete_status_requests";

export function readLocalAthleteStatusRequests(): AthleteStatusRequest[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_REQUESTS_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((item) => item && typeof item === "object" && item.id);
  } catch {
    return [];
  }
}

function writeLocalAthleteStatusRequests(list: AthleteStatusRequest[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(list));
    window.dispatchEvent(new Event("soul-athlete-requests-updated"));
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(REQUESTS_CHANNEL_NAME);
      ch.postMessage({ type: "updated" });
      ch.close();
    }
  } catch {}
}

export async function saveAthleteStatusRequest(
  incoming: Omit<AthleteStatusRequest, "id" | "createdAt" | "state"> & {
    id?: string;
    createdAt?: string;
    state?: AthleteStatusRequestState;
  }
): Promise<AthleteStatusRequest> {
  const record: AthleteStatusRequest = {
    ...incoming,
    id: incoming.id || `nov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    state: incoming.state || "Pendiente",
    createdAt: incoming.createdAt || new Date().toISOString()
  };

  const current = readLocalAthleteStatusRequests();
  const next = [record, ...current.filter((item) => item.id !== record.id)].sort((a, b) =>
    (b.createdAt || "").localeCompare(a.createdAt || "")
  );
  writeLocalAthleteStatusRequests(next);

  // Sincronización no bloqueante en Firestore
  void (async () => {
    try {
      await setDoc(
        doc(db, REQUESTS_COLLECTION, record.id),
        {
          ...record,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    } catch {
      // Ya persistido localmente
    }
  })();

  return record;
}

export async function updateAthleteStatusRequestState(
  requestId: string,
  updates: Partial<Pick<AthleteStatusRequest, "state" | "resolvedAt" | "resolvedBy" | "cartaNumero">>
): Promise<void> {
  const current = readLocalAthleteStatusRequests();
  const existing = current.find((r) => r.id === requestId);
  const nextRecord: AthleteStatusRequest | null = existing
    ? {
        ...existing,
        ...updates,
        resolvedAt: updates.resolvedAt ?? new Date().toISOString()
      }
    : null;

  if (nextRecord) {
    const next = current.map((r) => (r.id === requestId ? nextRecord : r));
    writeLocalAthleteStatusRequests(next);
  }

  void (async () => {
    try {
      await setDoc(
        doc(db, REQUESTS_COLLECTION, requestId),
        {
          ...updates,
          resolvedAt: updates.resolvedAt ?? new Date().toISOString(),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    } catch {}
  })();
}

export function subscribeAthleteStatusRequests(
  onUpdate: (requests: AthleteStatusRequest[]) => void
): () => void {
  let fsItems: AthleteStatusRequest[] = [];

  const emitMerged = () => {
    const localItems = readLocalAthleteStatusRequests();
    const map = new Map<string, AthleteStatusRequest>();
    localItems.forEach((item) => map.set(item.id, item));
    fsItems.forEach((item) => {
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, item);
      } else {
        const prevResolved = Boolean(prev.resolvedAt);
        const fsResolved = Boolean(item.resolvedAt);
        if (fsResolved && !prevResolved) {
          map.set(item.id, { ...prev, ...item });
        } else if (prevResolved && !fsResolved) {
          map.set(item.id, { ...item, ...prev });
        } else {
          map.set(item.id, { ...prev, ...item });
        }
      }
    });

    const sorted = Array.from(map.values()).sort((a, b) =>
      (b.createdAt || "").localeCompare(a.createdAt || "")
    );
    onUpdate(sorted);
  };

  emitMerged();

  let unsubFs: (() => void) | null = null;
  try {
    unsubFs = onSnapshot(
      collection(db, REQUESTS_COLLECTION),
      (snap) => {
        fsItems = snap.docs.map((d) => {
          const data = d.data() as Partial<AthleteStatusRequest>;
          return {
            id: d.id,
            athleteId: data.athleteId ?? null,
            athleteName: data.athleteName || "Deportista SOUL",
            documento: data.documento || "",
            phone: data.phone || "",
            group: data.group || "",
            requestType: (data.requestType as AthleteStatusRequestType) || "Retiro solicitado",
            reason: data.reason || "",
            startDate: data.startDate ?? null,
            expectedReturnDate: data.expectedReturnDate ?? null,
            clubDestino: data.clubDestino ?? null,
            state: (data.state as AthleteStatusRequestState) || "Pendiente",
            createdAt:
              typeof data.createdAt === "string"
                ? data.createdAt
                : new Date().toISOString(),
            resolvedAt: data.resolvedAt ?? null,
            resolvedBy: data.resolvedBy ?? null,
            cartaNumero: data.cartaNumero ?? null,
            origin: data.origin || "portal_publico"
          };
        });
        emitMerged();
      },
      () => emitMerged()
    );
  } catch {}

  const handleLocal = () => emitMerged();
  window.addEventListener("soul-athlete-requests-updated", handleLocal);
  window.addEventListener("storage", handleLocal);

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(REQUESTS_CHANNEL_NAME);
      bc.onmessage = () => emitMerged();
    }
  } catch {}

  return () => {
    if (unsubFs) unsubFs();
    window.removeEventListener("soul-athlete-requests-updated", handleLocal);
    window.removeEventListener("storage", handleLocal);
    if (bc) bc.close();
  };
}
