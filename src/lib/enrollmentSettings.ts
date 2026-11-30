import { db } from "@/lib/firebase";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

export const DEFAULT_ENROLLMENT_WHATSAPP_PHONE = "3054353865";
const LOCAL_STORAGE_KEY = "soul_enrollment_whatsapp_config_v1";
const FIRESTORE_COLLECTION = "configuracion";
const FIRESTORE_DOC_ID = "enrollment_settings";

export interface EnrollmentAlertConfig {
  phone: string;
  updatedAt: number;
  source: "backend" | "firestore" | "local" | "default";
}

/**
 * Normaliza un número telefónico de Colombia o internacional a solo dígitos limpios.
 * Ej: "+57 305 435-3865" -> "3054353865"
 */
export function sanitizeEnrollmentPhone(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("57")) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidEnrollmentPhone(raw: string): boolean {
  const digits = sanitizeEnrollmentPhone(raw);
  return digits.length >= 10 && digits.length <= 15;
}

/**
 * Formatea un número de 10 dígitos para mostrarlo legible (ej. "305 435 3865").
 */
export function formatEnrollmentPhoneDisplay(raw: string): string {
  const clean = sanitizeEnrollmentPhone(raw) || DEFAULT_ENROLLMENT_WHATSAPP_PHONE;
  if (clean.length === 10) {
    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  }
  return clean;
}

/**
 * Devuelve el número con indicativo de país para enlaces wa.me y Baileys (ej. "573054353865").
 */
export function toWhatsAppE164(raw: string): string {
  const clean = sanitizeEnrollmentPhone(raw) || DEFAULT_ENROLLMENT_WHATSAPP_PHONE;
  if (clean.length === 10) {
    return `57${clean}`;
  }
  return clean;
}

function readLocalConfig(): { phone: string; updatedAt: number } | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const phone = sanitizeEnrollmentPhone(parsed?.phone || "");
    if (!isValidEnrollmentPhone(phone)) return null;
    return {
      phone,
      updatedAt: Number(parsed?.updatedAt) || 0
    };
  } catch {
    return null;
  }
}

function writeLocalConfig(phone: string, updatedAt: number): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({ phone, updatedAt }));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("soul-enrollment-config-updated"));
    }
  } catch {}
}

async function withTimeout<T>(promise: Promise<T>, ms = 3500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Obtiene el número de WhatsApp activo para recibir alertas de nuevas inscripciones.
 * Combina Backend (/api/solicitudes/config), Firestore (configuracion/enrollment_settings)
 * y respaldo local, seleccionando siempre la configuración más reciente.
 */
export async function loadEnrollmentAlertConfig(): Promise<EnrollmentAlertConfig> {
  const candidates: EnrollmentAlertConfig[] = [];

  const localCfg = readLocalConfig();
  if (localCfg) {
    candidates.push({
      phone: localCfg.phone,
      updatedAt: localCfg.updatedAt,
      source: "local"
    });
  }

  const [backendResult, firestoreResult] = await Promise.allSettled([
    withTimeout(
      fetch("/api/solicitudes/config").then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      }),
      2500
    ),
    withTimeout(getDoc(doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID)), 3500)
  ]);

  if (backendResult.status === "fulfilled" && backendResult.value?.ok) {
    const backendPhone = sanitizeEnrollmentPhone(backendResult.value.adminWhatsappPhone || "");
    const backendUpdatedAt = Number(backendResult.value.updatedAt) || 0;
    if (isValidEnrollmentPhone(backendPhone)) {
      candidates.push({
        phone: backendPhone,
        updatedAt: backendUpdatedAt,
        source: "backend"
      });
    }
  }

  if (firestoreResult.status === "fulfilled" && firestoreResult.value?.exists()) {
    const d = firestoreResult.value.data();
    const fsPhone = sanitizeEnrollmentPhone(d?.adminWhatsappPhone || "");
    const fsUpdatedAt = Number(d?.updatedAt) || 0;
    if (isValidEnrollmentPhone(fsPhone)) {
      candidates.push({
        phone: fsPhone,
        updatedAt: fsUpdatedAt,
        source: "firestore"
      });
    }
  }

  if (candidates.length === 0) {
    return {
      phone: DEFAULT_ENROLLMENT_WHATSAPP_PHONE,
      updatedAt: 0,
      source: "default"
    };
  }

  candidates.sort((a, b) => b.updatedAt - a.updatedAt);
  const winner = candidates[0];
  if (winner.updatedAt > 0) {
    writeLocalConfig(winner.phone, winner.updatedAt);
  }
  return winner;
}

/**
 * Guarda un nuevo número de WhatsApp para alertas de nuevas inscripciones
 * en localStorage, Backend API (serve-public.js) y Firestore (configuracion/enrollment_settings).
 */
export async function saveEnrollmentAlertPhone(rawPhone: string): Promise<{
  phone: string;
  updatedAt: number;
  syncedBackend: boolean;
  syncedFirestore: boolean;
}> {
  const cleanPhone = sanitizeEnrollmentPhone(rawPhone);
  if (!isValidEnrollmentPhone(cleanPhone)) {
    throw new Error("Ingresa un número de WhatsApp válido (mínimo 10 dígitos, ej: 3054353865).");
  }

  const updatedAt = Date.now();
  writeLocalConfig(cleanPhone, updatedAt);

  let syncedBackend = false;
  let syncedFirestore = false;

  const [backendRes, fsRes] = await Promise.allSettled([
    withTimeout(
      fetch("/api/solicitudes/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminWhatsappPhone: cleanPhone, updatedAt })
      }).then((r) => r.ok),
      3000
    ),
    withTimeout(
      setDoc(
        doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID),
        {
          adminWhatsappPhone: cleanPhone,
          updatedAt,
          updatedAtServer: serverTimestamp()
        },
        { merge: true }
      ).then(() => true),
      4000
    )
  ]);

  if (backendRes.status === "fulfilled" && backendRes.value === true) {
    syncedBackend = true;
  }
  if (fsRes.status === "fulfilled" && fsRes.value === true) {
    syncedFirestore = true;
  }

  return {
    phone: cleanPhone,
    updatedAt,
    syncedBackend,
    syncedFirestore
  };
}
