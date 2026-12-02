import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  db,
  mergeAthletesData,
  mergeCoachesData,
  mergeGroupsData
} from "@/lib/firebase";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc
} from "firebase/firestore";
import {
  buildCourtesyAssignmentMessagePreview,
  buildCourtesyEnrollmentMessagePreview,
  formatSpanishCourtesyDate,
  pingWhatsAppBot,
  sendCourtesyAssignmentBotMessage,
  sendCourtesyEnrollmentBotMessage,
  type PingBotResponse
} from "@/lib/whatsappMoraService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Bot,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Flag,
  Link2,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wifi,
  X,
  XCircle
} from "lucide-react";

export type CourtesyStatus = "Pendiente" | "Confirmada" | "Asistió" | "No asistió";
export type CourtesyFollowUpDecision = "si" | "pendiente" | "no";

export interface CourtesyClassRecord {
  id: string;
  nombre: string;
  telefono: string;
  edad?: number | null;
  tiempoEntrenando: string;
  nivel: string;
  diaPreferido: string;
  sede?: string;
  estado: CourtesyStatus | string;
  origen?: string;
  assignedGroup?: string;
  assignedSchedule?: string;
  assignedDate?: string;
  assignedCoach?: string;
  asignacionNotificadaBot?: boolean;
  asignacionNotificadaAt?: string;
  claseTomadaFecha?: string;
  claseTomadaHora?: string;
  claseTomadaGrupo?: string;
  claseTomadaCoach?: string;
  quiereSeguir?: CourtesyFollowUpDecision;
  pendienteEnvioInscripcion?: boolean;
  linkInscripcionEnviado?: boolean;
  linkInscripcionEnviadoAt?: string;
  linkInscripcionUrl?: string;
  fecha_creacion?: any;
  fecha_creacion_iso?: string;
  sourceCollection?: "clases_cortesia" | "local";
}

const LOCAL_STORAGE_KEY = "soul_local_clases_cortesia";
const PUBLIC_ENROLLMENT_URL_KEY = "soul_public_enrollment_url";
const DEFAULT_SEDE = "Parque del Country Sur";

function normalizePhoneForWaMe(rawPhone: string): string {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("57") ? digits : `57${digits}`;
}

export default function CourtesyClasses() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "bot" ? "bot" : "asignacion";

  const [activeSection, setActiveSection] = useState<"asignacion" | "bot">(initialTab);
  const [records, setRecords] = useState<CourtesyClassRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("todas");
  const [takenFilter, setTakenFilter] = useState<string>("todas");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    type: "success" | "error" | "warning";
    text: string;
  } | null>(null);

  // Modales
  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(null);
  const [finalizeTargetId, setFinalizeTargetId] = useState<string | null>(null);
  const [finalizeDecision, setFinalizeDecision] = useState<CourtesyFollowUpDecision>("si");
  const [finalizeBotError, setFinalizeBotError] = useState<string | null>(null);

  // Grupos del club para asignar a cualquier clase y horario
  const [fsGroups, setFsGroups] = useState<any[]>([]);
  const [fsCoaches, setFsCoaches] = useState<any[]>([]);
  const [fsAthletes, setFsAthletes] = useState<any[]>([]);
  const [draftGroupByRecord, setDraftGroupByRecord] = useState<Record<string, string>>({});
  const [draftScheduleByRecord, setDraftScheduleByRecord] = useState<Record<string, string>>({});
  const [draftDateByRecord, setDraftDateByRecord] = useState<Record<string, string>>({});

  // Bot WhatsApp: asignación de horario + envío de link de inscripción
  const [enrollmentFormUrl, setEnrollmentFormUrl] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PUBLIC_ENROLLMENT_URL_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {}
    if (typeof window !== "undefined") {
      return `${window.location.origin}/inscripcion`;
    }
    return "http://localhost:5173/inscripcion";
  });
  const [sendingAssignBotId, setSendingAssignBotId] = useState<string | null>(null);
  const [botAssignErrorById, setBotAssignErrorById] = useState<Record<string, string>>({});
  const [sendingEnrollBotId, setSendingEnrollBotId] = useState<string | null>(null);
  const [botEnrollErrorById, setBotEnrollErrorById] = useState<Record<string, string>>({});
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [pingingBot, setPingingBot] = useState<boolean>(false);
  const [pingStatus, setPingStatus] = useState<PingBotResponse | null>(null);

  // Sincronizar pestaña si cambia query param `?tab=bot`
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "bot") setActiveSection("bot");
    else if (tabParam === "asignacion") setActiveSection("asignacion");
  }, [searchParams]);

  // Cargar grupos, coaches y deportistas para poblar el selector de cualquier clase del club
  useEffect(() => {
    const unsubGroups = onSnapshot(
      collection(db, "groups"),
      (snap) => setFsGroups(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    const unsubCoaches = onSnapshot(
      collection(db, "coaches"),
      (snap) => setFsCoaches(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    const unsubAthletes = onSnapshot(
      collection(db, "athletes"),
      (snap) => setFsAthletes(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    return () => {
      unsubGroups();
      unsubCoaches();
      unsubAthletes();
    };
  }, []);

  const allGroups = useMemo(() => {
    const coaches = mergeCoachesData(fsCoaches);
    const athletes = mergeAthletesData(fsAthletes);
    return mergeGroupsData(fsGroups, coaches, athletes);
  }, [fsGroups, fsCoaches, fsAthletes]);

  const getGroupMeta = (groupName?: string) => {
    if (!groupName) return undefined;
    const normalized = groupName.trim().toLowerCase();
    return allGroups.find((g) => g.name.trim().toLowerCase() === normalized);
  };

  // Suscripción en tiempo real a `clases_cortesia` (Firestore + LocalStorage + BroadcastChannel)
  useEffect(() => {
    let unsubFs: (() => void) | null = null;
    let fsList: CourtesyClassRecord[] = [];

    const normalizeDoc = (
      id: string,
      d: any,
      source: "clases_cortesia" | "local"
    ): CourtesyClassRecord => ({
      id,
      nombre: d.nombre || "Sin nombre",
      telefono: d.telefono || "",
      edad: d.edad ?? null,
      tiempoEntrenando: d.tiempoEntrenando || d.experiencia || "0 a 6 meses",
      nivel: d.nivel || "Fundamentación",
      diaPreferido: d.diaPreferido || d.jornada || "Por definir",
      sede: d.sede || DEFAULT_SEDE,
      estado: d.estado || "Pendiente",
      origen: d.origen || "landing_estilosoul",
      assignedGroup: d.assignedGroup || "",
      assignedSchedule: d.assignedSchedule || "",
      assignedDate: d.assignedDate || "",
      assignedCoach: d.assignedCoach || "",
      asignacionNotificadaBot: !!d.asignacionNotificadaBot,
      asignacionNotificadaAt: d.asignacionNotificadaAt || "",
      claseTomadaFecha: d.claseTomadaFecha || "",
      claseTomadaHora: d.claseTomadaHora || "",
      claseTomadaGrupo: d.claseTomadaGrupo || "",
      claseTomadaCoach: d.claseTomadaCoach || "",
      quiereSeguir:
        d.quiereSeguir === "si" || d.quiereSeguir === "no" || d.quiereSeguir === "pendiente"
          ? d.quiereSeguir
          : d.linkInscripcionEnviado
          ? "si"
          : undefined,
      pendienteEnvioInscripcion: !!d.pendienteEnvioInscripcion,
      linkInscripcionEnviado: !!d.linkInscripcionEnviado,
      linkInscripcionEnviadoAt: d.linkInscripcionEnviadoAt || "",
      linkInscripcionUrl: d.linkInscripcionUrl || "",
      fecha_creacion: d.fecha_creacion,
      fecha_creacion_iso: d.fecha_creacion_iso,
      sourceCollection: source
    });

    const mergeRecords = () => {
      let localList: any[] = [];
      try {
        localList = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "[]");
      } catch {
        localList = [];
      }

      const byId = new Map<string, CourtesyClassRecord>();
      localList.forEach((item) => {
        if (!item || !item.nombre) return;
        const id = item.id || `local-${item.nombre}-${item.telefono}`;
        byId.set(id, normalizeDoc(id, item, "local"));
      });

      fsList.forEach((item) => {
        if (!item || !item.nombre) return;
        const prev = byId.get(item.id);
        byId.set(item.id, { ...(prev || {}), ...item, sourceCollection: "clases_cortesia" });
      });

      const merged = Array.from(byId.values()).sort((a, b) => {
        const tA = a.fecha_creacion?.toMillis
          ? a.fecha_creacion.toMillis()
          : a.fecha_creacion_iso
          ? new Date(a.fecha_creacion_iso).getTime()
          : typeof a.fecha_creacion === "string"
          ? new Date(a.fecha_creacion).getTime()
          : 0;
        const tB = b.fecha_creacion?.toMillis
          ? b.fecha_creacion.toMillis()
          : b.fecha_creacion_iso
          ? new Date(b.fecha_creacion_iso).getTime()
          : typeof b.fecha_creacion === "string"
          ? new Date(b.fecha_creacion).getTime()
          : 0;
        return tB - tA;
      });

      setRecords(merged);
      setLoading(false);
    };

    mergeRecords();

    try {
      const q = query(collection(db, "clases_cortesia"), orderBy("fecha_creacion", "desc"));
      unsubFs = onSnapshot(
        q,
        (snapshot) => {
          fsList = snapshot.docs.map((docSnap) =>
            normalizeDoc(docSnap.id, docSnap.data(), "clases_cortesia")
          );
          mergeRecords();
        },
        () => {
          unsubFs = onSnapshot(
            collection(db, "clases_cortesia"),
            (snapshot) => {
              fsList = snapshot.docs.map((docSnap) =>
                normalizeDoc(docSnap.id, docSnap.data(), "clases_cortesia")
              );
              mergeRecords();
            },
            () => mergeRecords()
          );
        }
      );
    } catch {
      mergeRecords();
    }

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("soul-clases-cortesia");
      bc.onmessage = () => mergeRecords();
    } catch {}

    const handleLocalUpdate = () => mergeRecords();
    window.addEventListener("soul-cortesias-updated", handleLocalUpdate);
    window.addEventListener("storage", handleLocalUpdate);

    return () => {
      if (unsubFs) unsubFs();
      if (bc) bc.close();
      window.removeEventListener("soul-cortesias-updated", handleLocalUpdate);
      window.removeEventListener("storage", handleLocalUpdate);
    };
  }, []);

  const selectedDetailRecord = useMemo(
    () => (selectedDetailId ? records.find((r) => r.id === selectedDetailId) || null : null),
    [records, selectedDetailId]
  );

  const finalizeTargetRecord = useMemo(
    () => (finalizeTargetId ? records.find((r) => r.id === finalizeTargetId) || null : null),
    [records, finalizeTargetId]
  );

  const showBanner = (
    text: string,
    type: "success" | "error" | "warning" = "success"
  ) => {
    setBannerMessage({ text, type });
    setTimeout(() => setBannerMessage(null), 6500);
  };

  const switchSection = (sec: "asignacion" | "bot") => {
    setActiveSection(sec);
    setSearchParams(sec === "bot" ? { tab: "bot" } : {});
  };

  const getEffectiveGroup = (item: CourtesyClassRecord) =>
    draftGroupByRecord[item.id] ?? item.assignedGroup ?? allGroups[0]?.name ?? "";

  const getEffectiveSchedule = (item: CourtesyClassRecord) => {
    if (draftScheduleByRecord[item.id] !== undefined) {
      return draftScheduleByRecord[item.id];
    }
    if (item.assignedSchedule && item.assignedSchedule.trim()) {
      return item.assignedSchedule;
    }
    const groupMeta = getGroupMeta(getEffectiveGroup(item));
    return groupMeta?.schedule || item.diaPreferido || "";
  };

  const getEffectiveDate = (item: CourtesyClassRecord) =>
    draftDateByRecord[item.id] !== undefined
      ? draftDateByRecord[item.id]
      : item.assignedDate || "";

  const handleGroupDraftChange = (item: CourtesyClassRecord, nextGroup: string) => {
    setDraftGroupByRecord((prev) => ({ ...prev, [item.id]: nextGroup }));
    const meta = getGroupMeta(nextGroup);
    if (meta?.schedule) {
      setDraftScheduleByRecord((prev) => ({ ...prev, [item.id]: meta.schedule }));
    }
  };

  /**
   * Persiste inmediatamente en memoria + localStorage + BroadcastChannel (0 ms)
   * y sincroniza con Firestore en segundo plano sin bloquear el flujo si no hay red.
   */
  const persistCourtesyPatch = async (
    item: CourtesyClassRecord,
    patch: Partial<CourtesyClassRecord>
  ) => {
    const updatedRecord: CourtesyClassRecord = { ...item, ...patch };

    try {
      const stored: CourtesyClassRecord[] = JSON.parse(
        localStorage.getItem(LOCAL_STORAGE_KEY) || "[]"
      );
      let exists = false;
      const updated = stored.map((r) => {
        if (r.id === item.id) {
          exists = true;
          return { ...r, ...patch };
        }
        return r;
      });
      if (!exists) {
        updated.unshift(updatedRecord);
      }
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event("soul-cortesias-updated"));
      const bc = new BroadcastChannel("soul-clases-cortesia");
      bc.postMessage({ type: "updated-cortesia" });
      bc.close();
    } catch {}

    setRecords((prev) => prev.map((r) => (r.id === item.id ? updatedRecord : r)));

    if (
      item.sourceCollection === "clases_cortesia" &&
      !item.id.startsWith("cortesia-") &&
      !item.id.startsWith("local-")
    ) {
      try {
        await Promise.race([
          updateDoc(doc(db, "clases_cortesia", item.id), {
            ...patch,
            fecha_actualizacion: serverTimestamp()
          }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Firestore sync timeout")), 3500)
          )
        ]);
      } catch (err) {
        console.warn("Sincronización Firestore omitida (respaldo local activo):", err);
      }
    }

    return updatedRecord;
  };

  /**
   * Asigna clase + horario (y fecha opcional) y opcionalmente notifica al aspirante vía Bot WhatsApp.
   */
  const handleAssignClassAndNotify = async (
    item: CourtesyClassRecord,
    options: { notifyBot: boolean } = { notifyBot: true }
  ) => {
    const chosenGroup = getEffectiveGroup(item).trim();
    const chosenSchedule = getEffectiveSchedule(item).trim();
    const chosenDate = getEffectiveDate(item).trim();

    if (!chosenGroup) {
      showBanner("Selecciona una clase o grupo antes de asignar.", "error");
      return;
    }
    if (!chosenSchedule) {
      showBanner("Indica el horario de la clase antes de asignar y notificar.", "error");
      return;
    }

    const groupMeta = getGroupMeta(chosenGroup);
    const resolvedSede = groupMeta?.location || item.sede || DEFAULT_SEDE;
    const resolvedCoach = groupMeta?.coach || item.assignedCoach || "";

    setUpdatingId(item.id);
    if (options.notifyBot) {
      setSendingAssignBotId(item.id);
    }
    setBotAssignErrorById((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    try {
      const savedItem = await persistCourtesyPatch(item, {
        assignedGroup: chosenGroup,
        assignedSchedule: chosenSchedule,
        assignedDate: chosenDate,
        assignedCoach: resolvedCoach,
        sede: resolvedSede,
        estado: item.estado === "Asistió" ? "Asistió" : "Confirmada"
      });

      if (!options.notifyBot) {
        showBanner(
          `"${item.nombre}" quedó asignado a "${chosenGroup}" (${chosenSchedule}). Ya aparece en la lista de asistencia.`
        );
        return;
      }

      try {
        const res = await sendCourtesyAssignmentBotMessage({
          cortesiaId: savedItem.id,
          nombre: savedItem.nombre,
          telefono: savedItem.telefono,
          grupo: chosenGroup,
          horario: chosenSchedule,
          fechaClase: chosenDate,
          sede: resolvedSede,
          nivel: savedItem.nivel,
          entrenador: resolvedCoach
        });

        if (!res?.success) {
          throw new Error(res?.error || "El Bot no confirmó el envío de la notificación.");
        }

        const sentAt = res.sentAt || new Date().toISOString();
        await persistCourtesyPatch(savedItem, {
          asignacionNotificadaBot: true,
          asignacionNotificadaAt: sentAt
        });

        showBanner(
          `¡Clase "${chosenGroup}" (${chosenSchedule}) asignada y notificada por Bot WhatsApp a ${savedItem.nombre} (${res.telefono || savedItem.telefono})!`
        );
      } catch (botErr: any) {
        const errMsg =
          botErr?.message ||
          "No se pudo conectar con el Bot de WhatsApp. Puedes enviar el aviso al instante con WhatsApp Directo.";
        setBotAssignErrorById((prev) => ({ ...prev, [item.id]: errMsg }));
        showBanner(
          `Clase "${chosenGroup}" (${chosenSchedule}) guardada para ${savedItem.nombre}, pero el Bot no respondió. Usa el botón "WhatsApp Directo" para notificarle ahora.`,
          "warning"
        );
      }
    } finally {
      setUpdatingId(null);
      setSendingAssignBotId(null);
    }
  };

  /**
   * Abre el modal guiado de cierre de clase de cortesía.
   */
  const openFinalizeModal = (item: CourtesyClassRecord) => {
    setFinalizeTargetId(item.id);
    setFinalizeDecision(item.quiereSeguir || "si");
    setFinalizeBotError(null);
  };

  /**
   * Finaliza la clase de cortesía con la decisión del estudiante:
   * - Si quiere seguir: puede enviar el link inmediatamente por Bot, por WhatsApp Directo, o guardar para después.
   */
  const handleConfirmFinalizeClass = async (
    mode: "bot" | "whatsapp_directo" | "save_only"
  ) => {
    const item = finalizeTargetRecord;
    if (!item) return;

    const cleanUrl = enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`;
    const todayIso = new Date().toISOString().slice(0, 10);
    const resolvedGroup = getEffectiveGroup(item) || item.assignedGroup || "Clase de cortesía";
    const resolvedSchedule = getEffectiveSchedule(item) || item.assignedSchedule || "";
    const resolvedCoach = item.assignedCoach || getGroupMeta(resolvedGroup)?.coach || "";

    setUpdatingId(item.id);
    setFinalizeBotError(null);

    try {
      const basePatch: Partial<CourtesyClassRecord> = {
        estado: "Asistió",
        assignedGroup: resolvedGroup,
        assignedSchedule: resolvedSchedule,
        claseTomadaFecha: item.claseTomadaFecha || todayIso,
        claseTomadaGrupo: item.claseTomadaGrupo || resolvedGroup,
        claseTomadaCoach: item.claseTomadaCoach || resolvedCoach,
        quiereSeguir: finalizeDecision,
        pendienteEnvioInscripcion: finalizeDecision !== "no"
      };

      const savedItem = await persistCourtesyPatch(item, basePatch);

      if (finalizeDecision !== "si" || mode === "save_only") {
        setFinalizeTargetId(null);
        if (finalizeDecision === "si") {
          showBanner(
            `Clase finalizada para "${item.nombre}". Quedó marcado como "Quiere seguir" en Clases Tomadas para enviarle el formulario.`
          );
          switchSection("bot");
        } else if (finalizeDecision === "pendiente") {
          showBanner(
            `Clase finalizada para "${item.nombre}". Quedó en seguimiento dentro de Clases Tomadas.`
          );
          switchSection("bot");
        } else {
          showBanner(
            `Clase finalizada para "${item.nombre}" (marcado como "No continúa por ahora").`
          );
        }
        return;
      }

      if (mode === "whatsapp_directo") {
        const waUrl = buildManualWhatsAppEnrollUrl(savedItem, cleanUrl);
        const nowIso = new Date().toISOString();
        await persistCourtesyPatch(savedItem, {
          quiereSeguir: "si",
          linkInscripcionEnviado: true,
          linkInscripcionEnviadoAt: nowIso,
          linkInscripcionUrl: cleanUrl,
          pendienteEnvioInscripcion: false
        });
        window.open(waUrl, "_blank", "noopener,noreferrer");
        setFinalizeTargetId(null);
        switchSection("bot");
        showBanner(
          `Clase finalizada para "${item.nombre}" y WhatsApp abierto con el link del formulario de inscripción.`
        );
        return;
      }

      // mode === "bot"
      setSendingEnrollBotId(item.id);
      try {
        const res = await sendCourtesyEnrollmentBotMessage({
          cortesiaId: savedItem.id,
          nombre: savedItem.nombre,
          telefono: savedItem.telefono,
          nivel: savedItem.nivel,
          tiempoEntrenando: savedItem.tiempoEntrenando,
          grupoTomado: savedItem.claseTomadaGrupo || resolvedGroup,
          linkInscripcion: cleanUrl,
          quiereSeguir: "si"
        });

        if (!res?.success) {
          throw new Error(res?.error || "El Bot no confirmó el envío del formulario.");
        }

        const sentAt = res.sentAt || new Date().toISOString();
        await persistCourtesyPatch(savedItem, {
          quiereSeguir: "si",
          linkInscripcionEnviado: true,
          linkInscripcionEnviadoAt: sentAt,
          linkInscripcionUrl: cleanUrl,
          pendienteEnvioInscripcion: false
        });

        setFinalizeTargetId(null);
        switchSection("bot");
        showBanner(
          `¡Clase finalizada y link del formulario enviado por Bot WhatsApp a ${savedItem.nombre} (${res.telefono || savedItem.telefono})!`
        );
      } catch (botErr: any) {
        const errMsg =
          botErr?.message ||
          "No se pudo comunicar con el Bot de WhatsApp. La clase ya quedó finalizada; puedes enviar el link ahora mismo con WhatsApp Directo.";
        setFinalizeBotError(errMsg);
        setBotEnrollErrorById((prev) => ({ ...prev, [item.id]: errMsg }));
      } finally {
        setSendingEnrollBotId(null);
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleUpdateStatus = async (item: CourtesyClassRecord, nextStatus: CourtesyStatus) => {
    try {
      setUpdatingId(item.id);
      const todayIso = new Date().toISOString().slice(0, 10);
      const extraPatch: Partial<CourtesyClassRecord> =
        nextStatus === "Asistió"
          ? {
              estado: "Asistió",
              claseTomadaFecha: item.claseTomadaFecha || todayIso,
              claseTomadaGrupo: item.claseTomadaGrupo || item.assignedGroup || "Clase de prueba",
              pendienteEnvioInscripcion: true
            }
          : { estado: nextStatus };

      await persistCourtesyPatch(item, extraPatch);
      showBanner(
        nextStatus === "Asistió"
          ? `"${item.nombre}" pasó al apartado de Clases Tomadas (listo para envío de inscripción por WhatsApp).`
          : `Estado de "${item.nombre}" actualizado a ${nextStatus}.`
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleUpdateFollowUpDecision = async (
    item: CourtesyClassRecord,
    decision: CourtesyFollowUpDecision
  ) => {
    setUpdatingId(item.id);
    try {
      await persistCourtesyPatch(item, {
        quiereSeguir: decision,
        pendienteEnvioInscripcion: decision !== "no" && !item.linkInscripcionEnviado
      });
      const label =
        decision === "si"
          ? "Quiere seguir"
          : decision === "pendiente"
          ? "Por confirmar"
          : "No continúa por ahora";
      showBanner(`Seguimiento de "${item.nombre}" actualizado a: ${label}.`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (item: CourtesyClassRecord) => {
    if (!confirm(`¿Deseas eliminar el registro de clase de cortesía de ${item.nombre}?`)) return;
    try {
      setUpdatingId(item.id);
      if (
        item.sourceCollection === "clases_cortesia" &&
        !item.id.startsWith("cortesia-") &&
        !item.id.startsWith("local-")
      ) {
        try {
          await deleteDoc(doc(db, "clases_cortesia", item.id));
        } catch (err) {
          console.warn("No se pudo eliminar en Firestore:", err);
        }
      }

      try {
        const stored: CourtesyClassRecord[] = JSON.parse(
          localStorage.getItem(LOCAL_STORAGE_KEY) || "[]"
        );
        localStorage.setItem(
          LOCAL_STORAGE_KEY,
          JSON.stringify(stored.filter((r) => r.id !== item.id))
        );
        window.dispatchEvent(new Event("soul-cortesias-updated"));
      } catch {}

      setRecords((prev) => prev.filter((r) => r.id !== item.id));
      if (selectedDetailId === item.id) {
        setSelectedDetailId(null);
      }
      showBanner(`Registro de "${item.nombre}" eliminado.`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleEnrollmentUrlChange = (val: string) => {
    setEnrollmentFormUrl(val);
    try {
      localStorage.setItem(PUBLIC_ENROLLMENT_URL_KEY, val);
    } catch {}
  };

  const handlePingBot = async () => {
    setPingingBot(true);
    try {
      const res = await pingWhatsAppBot();
      setPingStatus(res);
    } catch (err: any) {
      setPingStatus({
        reachable: false,
        targetUrl: "http://193.122.218.65:3000/send-message",
        httpStatus: null,
        latencyMs: 0,
        diagnosis:
          err?.message || "No se pudo conectar con el servidor backend local (puerto 3000)."
      });
    } finally {
      setPingingBot(false);
    }
  };

  const handleSendViaWhatsAppBot = async (item: CourtesyClassRecord) => {
    const cleanUrl = enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`;
    setSendingEnrollBotId(item.id);
    setBotEnrollErrorById((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    try {
      const res = await sendCourtesyEnrollmentBotMessage({
        cortesiaId: item.id,
        nombre: item.nombre,
        telefono: item.telefono,
        nivel: item.nivel,
        tiempoEntrenando: item.tiempoEntrenando,
        grupoTomado: item.claseTomadaGrupo || item.assignedGroup || "",
        linkInscripcion: cleanUrl,
        quiereSeguir: "si"
      });

      if (!res?.success) {
        throw new Error(res?.error || "El bot no confirmó el envío.");
      }

      const sentAt = res.sentAt || new Date().toISOString();
      await persistCourtesyPatch(item, {
        quiereSeguir: "si",
        linkInscripcionEnviado: true,
        linkInscripcionEnviadoAt: sentAt,
        linkInscripcionUrl: cleanUrl,
        pendienteEnvioInscripcion: false
      });

      showBanner(
        `¡Link del formulario de inscripción enviado automáticamente vía Bot WhatsApp a ${item.nombre} (${res.telefono || item.telefono})!`
      );
    } catch (err: any) {
      const errMsg =
        err?.message ||
        "No se pudo comunicar con el Bot de WhatsApp. Puedes usar WhatsApp Directo para compartir el link al instante.";
      setBotEnrollErrorById((prev) => ({ ...prev, [item.id]: errMsg }));
      showBanner(`Error con Bot WhatsApp para ${item.nombre}: ${errMsg}`, "error");
    } finally {
      setSendingEnrollBotId(null);
    }
  };

  const handleTrackDirectEnrollWhatsApp = async (item: CourtesyClassRecord) => {
    const cleanUrl = enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`;
    await persistCourtesyPatch(item, {
      quiereSeguir: "si",
      linkInscripcionEnviado: true,
      linkInscripcionEnviadoAt: new Date().toISOString(),
      linkInscripcionUrl: cleanUrl,
      pendienteEnvioInscripcion: false
    });
    showBanner(`Se abrió WhatsApp con el link de inscripción para "${item.nombre}".`);
  };

  const handleCopyEnrollmentLink = async (id: string) => {
    const cleanUrl = enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`;
    try {
      await navigator.clipboard.writeText(cleanUrl);
      setCopiedLinkId(id);
      setTimeout(() => setCopiedLinkId(null), 2000);
    } catch {
      showBanner("No se pudo copiar automáticamente; copia el enlace desde la barra superior.", "warning");
    }
  };

  const formatDate = (timestamp: any, fallbackIso?: string) => {
    if (timestamp?.toDate) {
      return new Intl.DateTimeFormat("es-CO", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      }).format(timestamp.toDate());
    }
    const raw = typeof timestamp === "string" ? timestamp : fallbackIso;
    if (raw) {
      const parsed = new Date(raw);
      if (!isNaN(parsed.getTime())) {
        return new Intl.DateTimeFormat("es-CO", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit"
        }).format(parsed);
      }
    }
    return "Reciente";
  };

  const buildWhatsAppConfirmUrl = (
    item: CourtesyClassRecord,
    overrides?: { grupo?: string; horario?: string; fechaClase?: string }
  ) => {
    const phone = normalizePhoneForWaMe(item.telefono);
    const grupo = (overrides?.grupo ?? getEffectiveGroup(item) ?? "").trim() || "Clase de cortesía";
    const horario =
      (overrides?.horario ?? getEffectiveSchedule(item) ?? "").trim() ||
      item.diaPreferido ||
      "Por confirmar";
    const fechaClase = (overrides?.fechaClase ?? getEffectiveDate(item) ?? "").trim();
    const meta = getGroupMeta(grupo);

    const msg = buildCourtesyAssignmentMessagePreview({
      nombre: item.nombre,
      grupo,
      horario,
      fechaClase,
      sede: meta?.location || item.sede || DEFAULT_SEDE,
      nivel: item.nivel,
      entrenador: meta?.coach || item.assignedCoach
    });
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const buildManualWhatsAppEnrollUrl = (item: CourtesyClassRecord, customUrl?: string) => {
    const phone = normalizePhoneForWaMe(item.telefono);
    const msg = buildCourtesyEnrollmentMessagePreview({
      nombre: item.nombre,
      nivel: item.nivel,
      tiempoEntrenando: item.tiempoEntrenando,
      grupoTomado: item.claseTomadaGrupo || item.assignedGroup,
      linkInscripcion:
        (customUrl || enrollmentFormUrl).trim() || `${window.location.origin}/inscripcion`
    });
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const counts = useMemo(() => {
    const asistieron = records.filter((r) => r.estado === "Asistió");
    return {
      total: records.length,
      pendientes: records.filter((r) => r.estado === "Pendiente").length,
      asignadas: records.filter((r) => r.estado === "Confirmada").length,
      notificadasBot: records.filter((r) => r.asignacionNotificadaBot).length,
      asistio: asistieron.length,
      quiereSeguir: asistieron.filter((r) => r.quiereSeguir === "si").length,
      pendientesBot: asistieron.filter(
        (r) => !r.linkInscripcionEnviado && r.quiereSeguir !== "no"
      ).length,
      enviadosBot: asistieron.filter((r) => r.linkInscripcionEnviado).length,
      noContinua: asistieron.filter((r) => r.quiereSeguir === "no").length,
      noAsistio: records.filter((r) => r.estado === "No asistió").length
    };
  }, [records]);

  const assignmentRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((item) => {
      if (item.estado === "Asistió") return false;
      const matchesQuery =
        !q ||
        item.nombre.toLowerCase().includes(q) ||
        item.telefono.includes(searchTerm.trim()) ||
        item.nivel.toLowerCase().includes(q) ||
        (item.assignedGroup || "").toLowerCase().includes(q) ||
        (item.assignedSchedule || "").toLowerCase().includes(q);
      if (!matchesQuery) return false;
      if (filterStatus === "todas") return true;
      return item.estado === filterStatus;
    });
  }, [records, searchTerm, filterStatus]);

  const takenClassRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((item) => {
      if (item.estado !== "Asistió") return false;
      const matchesQuery =
        !q ||
        item.nombre.toLowerCase().includes(q) ||
        item.telefono.includes(searchTerm.trim()) ||
        (item.claseTomadaGrupo || item.assignedGroup || "").toLowerCase().includes(q);
      if (!matchesQuery) return false;

      if (takenFilter === "quiere_seguir") return item.quiereSeguir === "si";
      if (takenFilter === "pendiente_link")
        return !item.linkInscripcionEnviado && item.quiereSeguir !== "no";
      if (takenFilter === "link_enviado") return !!item.linkInscripcionEnviado;
      if (takenFilter === "no_continua") return item.quiereSeguir === "no";
      return true;
    });
  }, [records, searchTerm, takenFilter]);

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case "Confirmada":
        return (
          <Badge
            variant="outline"
            className="text-xs px-2.5 py-0.5 font-semibold bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20"
          >
            Clase Asignada
          </Badge>
        );
      case "Asistió":
        return (
          <Badge
            variant="outline"
            className="text-xs px-2.5 py-0.5 font-semibold bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
          >
            Clase Finalizada
          </Badge>
        );
      case "No asistió":
        return (
          <Badge
            variant="outline"
            className="text-xs px-2.5 py-0.5 font-semibold bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
          >
            No asistió
          </Badge>
        );
      default:
        return (
          <Badge
            variant="outline"
            className="text-xs px-2.5 py-0.5 font-semibold bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
          >
            Pendiente asignar
          </Badge>
        );
    }
  };

  const renderFollowUpBadge = (decision?: CourtesyFollowUpDecision) => {
    if (decision === "si") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
          <Sparkles className="w-3 h-3" />
          Quiere seguir
        </span>
      );
    }
    if (decision === "no") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700">
          No continúa por ahora
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
        <Clock className="w-3 h-3" />
        Por confirmar si sigue
      </span>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {bannerMessage && (
        <div
          className={`rounded-xl p-4 flex items-center justify-between gap-3 text-sm shadow-sm border ${
            bannerMessage.type === "error"
              ? "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300"
              : bannerMessage.type === "warning"
              ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-300"
              : "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {bannerMessage.type === "error" || bannerMessage.type === "warning" ? (
              <AlertTriangle className="w-5 h-5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            )}
            <span className="font-medium break-words">{bannerMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs font-bold opacity-75 hover:opacity-100 shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* Encabezado */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
              Clases de Cortesía
            </h1>
            {counts.pendientes > 0 && (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {counts.pendientes} por asignar
              </span>
            )}
            {counts.pendientesBot > 0 && (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 tabular-nums">
                <Bot className="w-3.5 h-3.5" />
                {counts.pendientesBot} por enviar link inscripción
              </span>
            )}
          </div>
          <p className="text-slate-500 dark:text-zinc-400 mt-1 text-xs sm:text-sm">
            Asigna clase y horario para que el Bot notifique al aspirante por WhatsApp; al finalizar la clase, comparte el formulario de inscripción si desea continuar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={pingingBot}
            onClick={handlePingBot}
            className="text-xs font-semibold rounded-lg gap-1.5 border-slate-200 dark:border-zinc-700"
          >
            <Wifi className={`w-3.5 h-3.5 ${pingingBot ? "animate-pulse" : ""}`} />
            <span>{pingingBot ? "Probando Bot..." : "Probar Bot WhatsApp"}</span>
          </Button>
          <Link to="/attendance">
            <Button
              variant="outline"
              className="text-xs font-semibold rounded-lg gap-1.5 border-slate-200 dark:border-zinc-700"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Ir a Asistencia</span>
            </Button>
          </Link>
          <Link to="/prospects">
            <Button
              variant="outline"
              className="text-xs font-semibold rounded-lg gap-1.5 border-slate-200 dark:border-zinc-700"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Inscripciones</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Resultado de diagnóstico rápido del Bot (visible en cualquier apartado) */}
      {pingStatus && (
        <div
          className={`p-3 rounded-xl text-xs border flex items-center justify-between gap-3 ${
            pingStatus.reachable
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
              : "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {pingStatus.reachable ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="break-words">{pingStatus.diagnosis}</span>
          </div>
          <button
            type="button"
            onClick={() => setPingStatus(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* Selector de Apartados Principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => switchSection("asignacion")}
          className={`p-4 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
            activeSection === "asignacion"
              ? "bg-indigo-50 border-indigo-300 dark:bg-indigo-500/10 dark:border-indigo-500/40 shadow-sm"
              : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2.5 rounded-lg shrink-0 ${
                activeSection === "asignacion"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
              }`}
            >
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                1. Asignar Clase, Horario y Notificar (Bot)
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {counts.pendientes} pendientes • {counts.asignadas} en lista • {counts.notificadasBot} avisos Bot
              </p>
            </div>
          </div>
          <span className="text-lg font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400 shrink-0">
            {counts.pendientes + counts.asignadas}
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchSection("bot")}
          className={`p-4 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
            activeSection === "bot"
              ? "bg-emerald-50 border-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-500/40 shadow-sm"
              : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2.5 rounded-lg shrink-0 ${
                activeSection === "bot"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
              }`}
            >
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                2. Clases Finalizadas — Link Inscripción WhatsApp
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {counts.quiereSeguir} quieren seguir • {counts.pendientesBot} por enviar • {counts.enviadosBot} enviados
              </p>
            </div>
          </div>
          <span className="text-lg font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
            {counts.asistio}
          </span>
        </button>
      </div>

      {/* =====================================================================
          APARTADO 1: ASIGNACIÓN DE CLASE + HORARIO + NOTIFICACIÓN BOT + FINALIZAR
          ===================================================================== */}
      {activeSection === "asignacion" && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-zinc-500" />
              <Input
                placeholder="Buscar aspirante, teléfono o clase..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-10 rounded-lg border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                {
                  key: "todas",
                  label: `Todas (${counts.pendientes + counts.asignadas + counts.noAsistio})`
                },
                { key: "Pendiente", label: `Pendientes (${counts.pendientes})` },
                { key: "Confirmada", label: `Asignadas (${counts.asignadas})` },
                { key: "No asistió", label: `No asistió (${counts.noAsistio})` }
              ].map((tab) => (
                <Button
                  key={tab.key}
                  variant="ghost"
                  size="sm"
                  onClick={() => setFilterStatus(tab.key)}
                  className={`rounded-lg text-xs font-medium px-3 tabular-nums shrink-0 ${
                    filterStatus === tab.key
                      ? "bg-indigo-50 text-indigo-600 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20"
                      : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                  }`}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-slate-500 dark:text-zinc-400 text-sm">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
              Cargando clases de cortesía...
            </div>
          ) : assignmentRecords.length === 0 ? (
            <div className="p-10 text-center text-slate-500 dark:text-zinc-400 text-sm">
              No hay solicitudes de cortesía en este filtro.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-zinc-800">
              {assignmentRecords.map((item) => {
                const selectedDraftGroup = getEffectiveGroup(item);
                const selectedDraftSchedule = getEffectiveSchedule(item);
                const selectedDraftDate = getEffectiveDate(item);
                const isSendingAssign = sendingAssignBotId === item.id;
                const assignErr = botAssignErrorById[item.id];

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:px-6 sm:py-4 space-y-3 hover:bg-slate-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                  >
                    {/* Fila 1: Datos principales del aspirante y estado de asignación */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailId(item.id)}
                            className="text-left font-bold text-sm sm:text-base text-slate-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                          >
                            {item.nombre}
                          </button>
                          {renderStatusBadge(item.estado)}
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 tabular-nums">
                            {item.edad ? `${item.edad} años` : "Edad s/d"}
                          </span>
                          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/20">
                            {item.tiempoEntrenando} ({item.nivel})
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-zinc-300">
                            <Phone className="w-3.5 h-3.5 text-emerald-600" />
                            {item.telefono || "Sin teléfono"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            Prefiere: {item.diaPreferido}
                          </span>
                          {item.assignedGroup && (
                            <Link
                              to={`/attendance?group=${encodeURIComponent(item.assignedGroup)}`}
                              className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              <CalendarCheck className="w-3.5 h-3.5" />
                              En lista: {item.assignedGroup}
                              {item.assignedSchedule ? ` • ${item.assignedSchedule}` : ""}
                              {item.assignedDate
                                ? ` • ${formatSpanishCourtesyDate(item.assignedDate)}`
                                : ""}
                            </Link>
                          )}
                          {item.asignacionNotificadaBot && (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 px-2 py-0.5 rounded-full">
                              <Bot className="w-3 h-3" />
                              Notificado por Bot
                              {item.asignacionNotificadaAt
                                ? ` (${formatDate(item.asignacionNotificadaAt)})`
                                : ""}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openFinalizeModal(item)}
                          className="h-8 px-3 text-xs font-bold border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20 gap-1.5"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>Finalizar clase</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedDetailId(item.id)}
                          className="h-8 px-2 text-xs text-slate-500 hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400"
                          title="Abrir ficha completa"
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Fila 2: Selector de Clase + Horario editable + Fecha + Notificar por Bot / WhatsApp */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-zinc-800 rounded-xl p-3">
                      <div className="md:col-span-3 space-y-1">
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 block">
                          Clase / Grupo
                        </label>
                        <select
                          aria-label={`Seleccionar grupo para ${item.nombre}`}
                          value={selectedDraftGroup}
                          onChange={(e) => handleGroupDraftChange(item, e.target.value)}
                          className="h-9 w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-slate-900 dark:text-zinc-100"
                        >
                          {allGroups.map((g) => (
                            <option key={g.id} value={g.name}>
                              {g.name} ({g.category})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-3 space-y-1">
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 block">
                          Horario asignado
                        </label>
                        <Input
                          aria-label={`Horario para ${item.nombre}`}
                          value={selectedDraftSchedule}
                          onChange={(e) =>
                            setDraftScheduleByRecord((prev) => ({
                              ...prev,
                              [item.id]: e.target.value
                            }))
                          }
                          placeholder="Ej: Mié & Vie 5:00 PM - 7:00 PM"
                          className="h-9 text-xs bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700"
                        />
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 block">
                          Fecha (opcional)
                        </label>
                        <Input
                          type="date"
                          aria-label={`Fecha de clase para ${item.nombre}`}
                          value={selectedDraftDate}
                          onChange={(e) =>
                            setDraftDateByRecord((prev) => ({
                              ...prev,
                              [item.id]: e.target.value
                            }))
                          }
                          className="h-9 text-xs bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700"
                        />
                      </div>

                      <div className="md:col-span-4 flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={updatingId === item.id || isSendingAssign}
                          onClick={() => handleAssignClassAndNotify(item, { notifyBot: true })}
                          className="h-9 flex-1 min-w-[165px] px-3 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                        >
                          {isSendingAssign ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Bot className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">
                            {isSendingAssign
                              ? "Notificando Bot..."
                              : item.asignacionNotificadaBot
                              ? "Actualizar y Reenviar (Bot)"
                              : "Asignar y Notificar (Bot)"}
                          </span>
                        </Button>

                        <a
                          href={buildWhatsAppConfirmUrl(item, {
                            grupo: selectedDraftGroup,
                            horario: selectedDraftSchedule,
                            fechaClase: selectedDraftDate
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shrink-0"
                          title="Enviar manualmente esta clase y horario por WhatsApp"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </div>

                    {assignErr && (
                      <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="break-words">{assignErr}</span>
                        </span>
                        <a
                          href={buildWhatsAppConfirmUrl(item, {
                            grupo: selectedDraftGroup,
                            horario: selectedDraftSchedule,
                            fechaClase: selectedDraftDate
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 underline shrink-0"
                        >
                          <span>Abrir WhatsApp Directo</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          APARTADO 2: CLASES FINALIZADAS — SEGUIMIENTO Y LINK DE INSCRIPCIÓN WHATSAPP
          ===================================================================== */}
      {activeSection === "bot" && (
        <div className="space-y-4">
          {/* Barra de configuración del Enlace del Formulario */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div className="flex-1 space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Enlace del Formulario de Inscripción que se compartirá por WhatsApp</span>
                </label>
                <Input
                  type="url"
                  value={enrollmentFormUrl}
                  onChange={(e) => handleEnrollmentUrlChange(e.target.value)}
                  placeholder="https://tu-dominio.netlify.app/inscripcion"
                  className="h-10 text-xs sm:text-sm font-mono bg-slate-50 dark:bg-zinc-950 border-slate-200 dark:border-zinc-700"
                />
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={() => handleCopyEnrollmentLink("global")}
                className="h-10 text-xs font-semibold gap-1.5 border-slate-200 dark:border-zinc-700 shrink-0"
              >
                {copiedLinkId === "global" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar link</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-zinc-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <Bot className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <span>Clases Finalizadas — Compartir Link de Inscripción por WhatsApp</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Si el aspirante desea continuar en el club, envíale el formulario oficial por Bot de WhatsApp o WhatsApp Directo.
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="Buscar por nombre o grupo..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "todas", label: `Todas (${counts.asistio})` },
                  { key: "quiere_seguir", label: `Quieren seguir (${counts.quiereSeguir})` },
                  { key: "pendiente_link", label: `Pendiente link (${counts.pendientesBot})` },
                  { key: "link_enviado", label: `Link enviado (${counts.enviadosBot})` },
                  { key: "no_continua", label: `No continúan (${counts.noContinua})` }
                ].map((tab) => (
                  <Button
                    key={tab.key}
                    variant="ghost"
                    size="sm"
                    onClick={() => setTakenFilter(tab.key)}
                    className={`rounded-lg text-xs font-medium px-3 tabular-nums shrink-0 ${
                      takenFilter === tab.key
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30"
                        : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </div>

            {takenClassRecords.length === 0 ? (
              <div className="p-12 text-center space-y-2 text-slate-500 dark:text-zinc-400">
                <Users className="w-10 h-10 mx-auto text-slate-300 dark:text-zinc-700" />
                <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
                  No hay clases finalizadas en este filtro
                </p>
                <p className="text-xs max-w-md mx-auto">
                  Finaliza una clase desde el apartado <strong>1. Asignar Clase</strong> o marca al aspirante como <strong>Presente</strong> en Asistencia para compartirle el link de inscripción por WhatsApp.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-zinc-800">
                {takenClassRecords.map((item) => {
                  const isSending = sendingEnrollBotId === item.id;
                  const errText = botEnrollErrorById[item.id];
                  const groupTaken = item.claseTomadaGrupo || item.assignedGroup;

                  return (
                    <div
                      key={item.id}
                      className="p-4 sm:px-6 py-4 space-y-3 hover:bg-slate-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                    >
                      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                        {/* Información del estudiante */}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedDetailId(item.id)}
                              className="text-left font-bold text-sm sm:text-base text-slate-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                            >
                              {item.nombre}
                            </button>
                            {renderFollowUpBadge(item.quiereSeguir)}
                            {item.linkInscripcionEnviado && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Link enviado
                                {item.linkInscripcionEnviadoAt
                                  ? ` (${formatDate(item.linkInscripcionEnviadoAt)})`
                                  : ""}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-zinc-300">
                              <Phone className="w-3.5 h-3.5 text-emerald-600" />
                              {item.telefono}
                            </span>
                            <span>
                              {item.edad ? `${item.edad} años` : "Edad s/d"} • {item.nivel} ({item.tiempoEntrenando})
                            </span>
                            {groupTaken && (
                              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                Clase: {groupTaken}
                                {item.assignedSchedule ? ` (${item.assignedSchedule})` : ""}
                                {item.claseTomadaFecha ? ` • ${item.claseTomadaFecha}` : ""}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Controles: ¿Quiere seguir? + Bot WhatsApp + WhatsApp Directo */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            aria-label={`¿Quiere seguir ${item.nombre}?`}
                            value={item.quiereSeguir || "pendiente"}
                            disabled={updatingId === item.id}
                            onChange={(e) =>
                              handleUpdateFollowUpDecision(
                                item,
                                e.target.value as CourtesyFollowUpDecision
                              )
                            }
                            className="h-9 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 text-xs font-semibold text-slate-800 dark:text-zinc-100"
                          >
                            <option value="si">✅ Quiere seguir</option>
                            <option value="pendiente">⏳ Por confirmar</option>
                            <option value="no">❌ No continúa</option>
                          </select>

                          <Button
                            type="button"
                            size="sm"
                            disabled={isSending}
                            onClick={() => handleSendViaWhatsAppBot(item)}
                            className="h-9 px-3.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg gap-1.5 shadow-sm"
                          >
                            {isSending ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Bot className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isSending
                                ? "Enviando..."
                                : item.linkInscripcionEnviado
                                ? "Reenviar Link (Bot)"
                                : "Enviar Link (Bot)"}
                            </span>
                          </Button>

                          <a
                            href={buildManualWhatsAppEnrollUrl(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleTrackDirectEnrollWhatsApp(item)}
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors"
                            title="Abrir WhatsApp directamente con el link del formulario de inscripción"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>WhatsApp Directo</span>
                          </a>

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedDetailId(item.id)}
                            className="h-9 px-2 text-xs text-slate-500 hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400"
                            title="Abrir ficha completa"
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>

                      {errText && (
                        <div className="rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span className="break-words">{errText}</span>
                          </span>
                          <a
                            href={buildManualWhatsAppEnrollUrl(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleTrackDirectEnrollWhatsApp(item)}
                            className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 underline shrink-0"
                          >
                            <span>Enviar por WhatsApp Directo</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL — FINALIZAR CLASE DE CORTESÍA Y COMPARTIR LINK DE INSCRIPCIÓN
          ===================================================================== */}
      {finalizeTargetRecord && (() => {
        const item = finalizeTargetRecord;
        const resolvedGroup = getEffectiveGroup(item) || item.assignedGroup || "Clase de cortesía";
        const resolvedSchedule = getEffectiveSchedule(item) || item.assignedSchedule || "";
        const isSending = sendingEnrollBotId === item.id;
        const cleanUrl = enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
            onClick={() => setFinalizeTargetId(null)}
          >
            <div
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 shadow-2xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <Flag className="w-3.5 h-3.5" />
                    Cierre de Clase de Cortesía
                  </span>
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-zinc-100 mt-0.5">
                    {item.nombre}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Clase: <strong>{resolvedGroup}</strong>
                    {resolvedSchedule ? ` • ${resolvedSchedule}` : ""} • Tel: {item.telefono}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFinalizeTargetId(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  aria-label="Cerrar modal de finalización"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Pregunta principal: ¿El aspirante quiere seguir? */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                  ¿El aspirante quiere seguir entrenando en Club SOUL?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      value: "si" as const,
                      title: "Sí, quiere seguir",
                      desc: "Compartir formulario de inscripción",
                      activeClass:
                        "bg-emerald-50 border-emerald-400 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-500/50 dark:text-emerald-200"
                    },
                    {
                      value: "pendiente" as const,
                      title: "Lo va a pensar",
                      desc: "Guardar para seguimiento luego",
                      activeClass:
                        "bg-amber-50 border-amber-400 text-amber-900 dark:bg-amber-500/15 dark:border-amber-500/50 dark:text-amber-200"
                    },
                    {
                      value: "no" as const,
                      title: "No continúa",
                      desc: "Solo registrar que asistió",
                      activeClass:
                        "bg-slate-100 border-slate-400 text-slate-900 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100"
                    }
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFinalizeDecision(opt.value)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        finalizeDecision === opt.value
                          ? `${opt.activeClass} shadow-sm`
                          : "bg-white dark:bg-zinc-950 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:border-slate-300"
                      }`}
                    >
                      <span className="text-xs font-bold block">{opt.title}</span>
                      <span className="text-[11px] opacity-80 block mt-0.5">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Sección de link del formulario cuando el aspirante quiere seguir */}
              {finalizeDecision === "si" && (
                <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 space-y-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5" />
                      Link del Formulario de Inscripción
                    </label>
                    <Input
                      type="url"
                      value={enrollmentFormUrl}
                      onChange={(e) => handleEnrollmentUrlChange(e.target.value)}
                      className="h-9 text-xs font-mono bg-white dark:bg-zinc-950 border-emerald-200 dark:border-zinc-700"
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 block">
                      Vista previa del mensaje que recibirá por WhatsApp:
                    </span>
                    <div className="p-3 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs whitespace-pre-line text-slate-700 dark:text-zinc-300 max-h-36 overflow-y-auto">
                      {buildCourtesyEnrollmentMessagePreview({
                        nombre: item.nombre,
                        nivel: item.nivel,
                        tiempoEntrenando: item.tiempoEntrenando,
                        grupoTomado: resolvedGroup,
                        linkInscripcion: cleanUrl
                      })}
                    </div>
                  </div>

                  {finalizeBotError && (
                    <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{finalizeBotError}</span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <Button
                      type="button"
                      disabled={isSending || updatingId === item.id}
                      onClick={() => handleConfirmFinalizeClass("bot")}
                      className="flex-1 h-10 text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
                    >
                      {isSending ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Bot className="w-4 h-4" />
                      )}
                      <span>
                        {isSending
                          ? "Enviando vía Bot..."
                          : "Finalizar y Enviar Link (Bot)"}
                      </span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSending || updatingId === item.id}
                      onClick={() => handleConfirmFinalizeClass("whatsapp_directo")}
                      className="h-10 px-4 text-xs sm:text-sm font-bold border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:text-emerald-300 gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Abrir WhatsApp</span>
                    </Button>
                  </div>

                  <button
                    type="button"
                    disabled={isSending || updatingId === item.id}
                    onClick={() => handleConfirmFinalizeClass("save_only")}
                    className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200 py-1"
                  >
                    Solo finalizar clase y enviar link más tarde
                  </button>
                </div>
              )}

              {finalizeDecision !== "si" && (
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setFinalizeTargetId(null)}
                    className="h-10 text-xs font-semibold"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    disabled={updatingId === item.id}
                    onClick={() => handleConfirmFinalizeClass("save_only")}
                    className="h-10 px-5 text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    Confirmar fin de clase
                  </Button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* =====================================================================
          MODAL — FICHA COMPLETA DE CLASE DE CORTESÍA
          ===================================================================== */}
      {selectedDetailRecord && (() => {
        const item = selectedDetailRecord;
        const selectedDraftGroup = getEffectiveGroup(item);
        const selectedDraftSchedule = getEffectiveSchedule(item);
        const selectedDraftDate = getEffectiveDate(item);
        const groupMeta = getGroupMeta(selectedDraftGroup);
        const isSendingAssign = sendingAssignBotId === item.id;
        const isSendingEnroll = sendingEnrollBotId === item.id;
        const errAssignText = botAssignErrorById[item.id];
        const errEnrollText = botEnrollErrorById[item.id];

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
            onClick={() => setSelectedDetailId(null)}
          >
            <div
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 shadow-2xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Encabezado de la Ficha */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl font-bold text-slate-900 dark:text-zinc-100">
                      {item.nombre}
                    </h3>
                    {renderStatusBadge(item.estado)}
                    {item.estado === "Asistió" && renderFollowUpBadge(item.quiereSeguir)}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Solicitada: {formatDate(item.fecha_creacion, item.fecha_creacion_iso)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetailId(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  aria-label="Cerrar ficha"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Datos de la Ficha */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-zinc-800">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-zinc-400 block">
                    Edad
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">
                    {item.edad ? `${item.edad} años` : "No especificada"}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-zinc-800">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-zinc-400 block">
                    WhatsApp / Teléfono
                  </span>
                  <a
                    href={buildWhatsAppConfirmUrl(item)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{item.telefono}</span>
                    <MessageCircle className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-zinc-800">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-zinc-400 block">
                    Tiempo Entrenando & Nivel
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100 block">
                    {item.nivel}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-zinc-400">
                    {item.tiempoEntrenando}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200/80 dark:border-zinc-800">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-zinc-400 block">
                    Jornada Preferida & Sede
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100 block">
                    {item.diaPreferido}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-zinc-400 inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {groupMeta?.location || item.sede || DEFAULT_SEDE}
                  </span>
                </div>
              </div>

              {/* Asignar clase + horario + notificación automática por Bot */}
              <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <CalendarCheck className="w-4 h-4" />
                    <span>Asignación de Clase, Horario y Aviso por Bot</span>
                  </span>
                  {item.assignedGroup && (
                    <Link
                      to={`/attendance?group=${encodeURIComponent(item.assignedGroup)}`}
                      className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline"
                    >
                      Abrir asistencia →
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 block">
                      Clase / Grupo
                    </label>
                    <select
                      value={selectedDraftGroup}
                      onChange={(e) => handleGroupDraftChange(item, e.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-slate-900 dark:text-zinc-100"
                    >
                      {allGroups.map((g) => (
                        <option key={g.id} value={g.name}>
                          {g.name} ({g.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 block">
                      Fecha de la clase (opcional)
                    </label>
                    <Input
                      type="date"
                      value={selectedDraftDate}
                      onChange={(e) =>
                        setDraftDateByRecord((prev) => ({
                          ...prev,
                          [item.id]: e.target.value
                        }))
                      }
                      className="h-9 text-xs bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-zinc-400 block">
                    Horario asignado
                  </label>
                  <Input
                    value={selectedDraftSchedule}
                    onChange={(e) =>
                      setDraftScheduleByRecord((prev) => ({
                        ...prev,
                        [item.id]: e.target.value
                      }))
                    }
                    placeholder="Ej: Mié & Vie 5:00 PM – 7:00 PM"
                    className="h-9 text-xs bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700"
                  />
                </div>

                <div className="p-3 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs whitespace-pre-line text-slate-700 dark:text-zinc-300 max-h-36 overflow-y-auto">
                  {buildCourtesyAssignmentMessagePreview({
                    nombre: item.nombre,
                    grupo: selectedDraftGroup,
                    horario: selectedDraftSchedule,
                    fechaClase: selectedDraftDate,
                    sede: groupMeta?.location || item.sede || DEFAULT_SEDE,
                    nivel: item.nivel,
                    entrenador: groupMeta?.coach || item.assignedCoach
                  })}
                </div>

                {errAssignText && (
                  <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-lg px-3 py-2">
                    {errAssignText}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={updatingId === item.id || isSendingAssign}
                    onClick={() => handleAssignClassAndNotify(item, { notifyBot: true })}
                    className="flex-1 h-10 text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
                  >
                    {isSendingAssign ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Bot className="w-4 h-4" />
                    )}
                    <span>
                      {isSendingAssign
                        ? "Notificando vía Bot..."
                        : item.asignacionNotificadaBot
                        ? "Actualizar y Reenviar (Bot)"
                        : "Asignar y Notificar (Bot)"}
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={updatingId === item.id}
                    onClick={() => handleAssignClassAndNotify(item, { notifyBot: false })}
                    className="h-10 px-3 text-xs font-semibold border-slate-200 dark:border-zinc-700"
                  >
                    Solo guardar
                  </Button>

                  <a
                    href={buildWhatsAppConfirmUrl(item, {
                      grupo: selectedDraftGroup,
                      horario: selectedDraftSchedule,
                      fechaClase: selectedDraftDate
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Sección post-clase: Bot WhatsApp (Formulario de Inscripción) */}
              {item.estado === "Asistió" && (
                <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <Bot className="w-4 h-4" />
                      <span>Formulario de Inscripción (WhatsApp)</span>
                    </span>
                    {item.linkInscripcionEnviado && (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        ✓ Enviado{" "}
                        {item.linkInscripcionEnviadoAt
                          ? `(${formatDate(item.linkInscripcionEnviadoAt)})`
                          : ""}
                      </span>
                    )}
                  </div>

                  {(item.claseTomadaGrupo || item.claseTomadaFecha) && (
                    <p className="text-xs text-slate-600 dark:text-zinc-300">
                      Tomó clase en <strong>{item.claseTomadaGrupo || item.assignedGroup}</strong>
                      {item.assignedSchedule ? ` (${item.assignedSchedule})` : ""}
                      {item.claseTomadaFecha ? ` el ${item.claseTomadaFecha}` : ""}
                      {item.claseTomadaCoach ? ` con ${item.claseTomadaCoach}` : ""}.
                    </p>
                  )}

                  <div className="p-3 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs whitespace-pre-line text-slate-700 dark:text-zinc-300 max-h-40 overflow-y-auto">
                    {buildCourtesyEnrollmentMessagePreview({
                      nombre: item.nombre,
                      nivel: item.nivel,
                      tiempoEntrenando: item.tiempoEntrenando,
                      grupoTomado: item.claseTomadaGrupo || item.assignedGroup,
                      linkInscripcion:
                        enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`
                    })}
                  </div>

                  {errEnrollText && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-lg px-3 py-2">
                      {errEnrollText}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={isSendingEnroll}
                      onClick={() => handleSendViaWhatsAppBot(item)}
                      className="flex-1 h-10 text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
                    >
                      {isSendingEnroll ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Bot className="w-4 h-4" />
                      )}
                      <span>
                        {isSendingEnroll
                          ? "Enviando vía Bot..."
                          : item.linkInscripcionEnviado
                          ? "Reenviar Link por Bot"
                          : "Enviar Link por Bot WhatsApp"}
                      </span>
                    </Button>

                    <a
                      href={buildManualWhatsAppEnrollUrl(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleTrackDirectEnrollWhatsApp(item)}
                      className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <Send className="w-3.5 h-3.5 text-emerald-600" />
                      <span>WhatsApp Directo</span>
                      <ExternalLink className="w-3 h-3 opacity-70" />
                    </a>
                  </div>
                </div>
              )}

              {/* Acciones de Estado y Limpieza */}
              <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {item.estado !== "Asistió" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updatingId === item.id}
                      onClick={() => {
                        setSelectedDetailId(null);
                        openFinalizeModal(item);
                      }}
                      className="h-9 text-xs font-bold border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700/60 dark:text-emerald-400"
                    >
                      <Flag className="w-3.5 h-3.5 mr-1.5" />
                      Finalizar clase y gestionar inscripción
                    </Button>
                  )}

                  {item.estado !== "No asistió" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={updatingId === item.id}
                      onClick={() => handleUpdateStatus(item, "No asistió")}
                      className="h-9 text-xs text-slate-600 dark:text-zinc-400 hover:text-rose-600"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      No asistió
                    </Button>
                  )}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={updatingId === item.id}
                  onClick={() => handleDelete(item)}
                  className="h-9 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  Eliminar
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
