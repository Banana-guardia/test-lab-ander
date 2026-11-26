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
  buildCourtesyEnrollmentMessagePreview,
  pingWhatsAppBot,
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
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Eye,
  Link2,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserCheck,
  Users,
  Wifi,
  X,
  XCircle
} from "lucide-react";

export type CourtesyStatus = "Pendiente" | "Confirmada" | "Asistió" | "No asistió";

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
  assignedDate?: string;
  claseTomadaFecha?: string;
  claseTomadaHora?: string;
  claseTomadaGrupo?: string;
  claseTomadaCoach?: string;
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

export default function CourtesyClasses() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "bot" ? "bot" : "asignacion";

  const [activeSection, setActiveSection] = useState<"asignacion" | "bot">(initialTab);
  const [records, setRecords] = useState<CourtesyClassRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("todas");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Ficha detallada en modal (solo al dar clic en el nombre o "Ver ficha")
  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(null);

  // Grupos del club para asignar a cualquier clase
  const [fsGroups, setFsGroups] = useState<any[]>([]);
  const [fsCoaches, setFsCoaches] = useState<any[]>([]);
  const [fsAthletes, setFsAthletes] = useState<any[]>([]);
  const [draftGroupByRecord, setDraftGroupByRecord] = useState<Record<string, string>>({});

  // Bot WhatsApp para envío de link de inscripción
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
  const [sendingBotId, setSendingBotId] = useState<string | null>(null);
  const [botErrorById, setBotErrorById] = useState<Record<string, string>>({});
  const [pingingBot, setPingingBot] = useState<boolean>(false);
  const [pingStatus, setPingStatus] = useState<PingBotResponse | null>(null);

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

  // Suscripción en tiempo real a `clases_cortesia` (Firestore + LocalStorage + BroadcastChannel)
  useEffect(() => {
    let unsubFs: (() => void) | null = null;
    let fsList: CourtesyClassRecord[] = [];

    const normalizeDoc = (id: string, d: any, source: "clases_cortesia" | "local"): CourtesyClassRecord => ({
      id,
      nombre: d.nombre || "Sin nombre",
      telefono: d.telefono || "",
      edad: d.edad ?? null,
      tiempoEntrenando: d.tiempoEntrenando || d.experiencia || "0 a 6 meses",
      nivel: d.nivel || "Fundamentación",
      diaPreferido: d.diaPreferido || d.jornada || "Por definir",
      sede: d.sede || "Sede Norte",
      estado: d.estado || "Pendiente",
      origen: d.origen || "landing_estilosoul",
      assignedGroup: d.assignedGroup || "",
      assignedDate: d.assignedDate || "",
      claseTomadaFecha: d.claseTomadaFecha || "",
      claseTomadaHora: d.claseTomadaHora || "",
      claseTomadaGrupo: d.claseTomadaGrupo || "",
      claseTomadaCoach: d.claseTomadaCoach || "",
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
          fsList = snapshot.docs.map((docSnap) => normalizeDoc(docSnap.id, docSnap.data(), "clases_cortesia"));
          mergeRecords();
        },
        () => {
          unsubFs = onSnapshot(
            collection(db, "clases_cortesia"),
            (snapshot) => {
              fsList = snapshot.docs.map((docSnap) => normalizeDoc(docSnap.id, docSnap.data(), "clases_cortesia"));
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

  const showBanner = (text: string, type: "success" | "error" = "success") => {
    setBannerMessage({ text, type });
    setTimeout(() => setBannerMessage(null), 5500);
  };

  const switchSection = (sec: "asignacion" | "bot") => {
    setActiveSection(sec);
    setSearchParams(sec === "bot" ? { tab: "bot" } : {});
  };

  const persistCourtesyPatch = async (
    item: CourtesyClassRecord,
    patch: Partial<CourtesyClassRecord>
  ) => {
    if (item.sourceCollection === "clases_cortesia" && !item.id.startsWith("cortesia-")) {
      try {
        await updateDoc(doc(db, "clases_cortesia", item.id), {
          ...patch,
          fecha_actualizacion: serverTimestamp()
        });
      } catch (err) {
        console.warn("No se pudo actualizar en Firestore (se guarda respaldo local):", err);
      }
    }

    try {
      const stored: CourtesyClassRecord[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "[]");
      let exists = false;
      const updated = stored.map((r) => {
        if (r.id === item.id) {
          exists = true;
          return { ...r, ...patch };
        }
        return r;
      });
      if (!exists) {
        updated.unshift({ ...item, ...patch });
      }
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event("soul-cortesias-updated"));
      const bc = new BroadcastChannel("soul-clases-cortesia");
      bc.postMessage({ type: "updated-cortesia" });
      bc.close();
    } catch {}

    setRecords((prev) => prev.map((r) => (r.id === item.id ? { ...r, ...patch } : r)));
  };

  const handleAssignToGroup = async (item: CourtesyClassRecord) => {
    const chosenGroup = draftGroupByRecord[item.id] ?? item.assignedGroup ?? allGroups[0]?.name ?? "";
    if (!chosenGroup) {
      showBanner("Selecciona una clase o grupo antes de asignar.", "error");
      return;
    }

    try {
      setUpdatingId(item.id);
      await persistCourtesyPatch(item, {
        assignedGroup: chosenGroup,
        estado: "Confirmada"
      });
      showBanner(
        `"${item.nombre}" fue asignado al grupo "${chosenGroup}". Ya aparece en la lista de asistencia de esa clase.`
      );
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
          ? `"${item.nombre}" pasó al apartado de Clases Tomadas (listo para envío de inscripción por Bot WhatsApp).`
          : `Estado de "${item.nombre}" actualizado a ${nextStatus}.`
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (item: CourtesyClassRecord) => {
    if (!confirm(`¿Deseas eliminar el registro de clase de cortesía de ${item.nombre}?`)) return;
    try {
      setUpdatingId(item.id);
      if (item.sourceCollection === "clases_cortesia" && !item.id.startsWith("cortesia-")) {
        try {
          await deleteDoc(doc(db, "clases_cortesia", item.id));
        } catch (err) {
          console.warn("No se pudo eliminar en Firestore:", err);
        }
      }

      try {
        const stored: CourtesyClassRecord[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "[]");
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(stored.filter((r) => r.id !== item.id)));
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
        diagnosis: err?.message || "No se pudo conectar con el servidor backend local (puerto 3000)."
      });
    } finally {
      setPingingBot(false);
    }
  };

  const handleSendViaWhatsAppBot = async (item: CourtesyClassRecord) => {
    const cleanUrl = enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`;
    setSendingBotId(item.id);
    setBotErrorById((prev) => {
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
        linkInscripcion: cleanUrl
      });

      if (!res?.success) {
        throw new Error(res?.error || "El bot no confirmó el envío.");
      }

      const sentAt = res.sentAt || new Date().toISOString();
      await persistCourtesyPatch(item, {
        linkInscripcionEnviado: true,
        linkInscripcionEnviadoAt: sentAt,
        linkInscripcionUrl: cleanUrl,
        pendienteEnvioInscripcion: false
      });

      showBanner(
        `¡Link del formulario de inscripción enviado automáticamente vía Bot WhatsApp a ${item.nombre} (${res.telefono})!`
      );
    } catch (err: any) {
      const errMsg =
        err?.message ||
        "No se pudo comunicar con el Bot de WhatsApp. Verifica que serve-public.js y el servidor Baileys estén activos.";
      setBotErrorById((prev) => ({ ...prev, [item.id]: errMsg }));
      showBanner(`Error con Bot WhatsApp para ${item.nombre}: ${errMsg}`, "error");
    } finally {
      setSendingBotId(null);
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

  const buildWhatsAppConfirmUrl = (item: CourtesyClassRecord) => {
    const digits = (item.telefono || "").replace(/\D/g, "");
    const phone = digits.startsWith("57") ? digits : `57${digits}`;
    const grpText = item.assignedGroup ? ` en el grupo ${item.assignedGroup}` : "";
    const msg = `¡Hola ${item.nombre}! Te escribimos del Club de Voleibol SOUL (#estilosoul). Confirmamos tu clase de cortesía gratuita${grpText} (${item.nivel} • ${item.tiempoEntrenando}) en jornada ${item.diaPreferido}. ¡Te esperamos en cancha!`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const buildManualWhatsAppEnrollUrl = (item: CourtesyClassRecord) => {
    const digits = (item.telefono || "").replace(/\D/g, "");
    const phone = digits.startsWith("57") ? digits : `57${digits}`;
    const msg = buildCourtesyEnrollmentMessagePreview({
      nombre: item.nombre,
      nivel: item.nivel,
      tiempoEntrenando: item.tiempoEntrenando,
      grupoTomado: item.claseTomadaGrupo || item.assignedGroup,
      linkInscripcion: enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`
    });
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const counts = useMemo(() => {
    const asistieron = records.filter((r) => r.estado === "Asistió");
    return {
      total: records.length,
      pendientes: records.filter((r) => r.estado === "Pendiente").length,
      asignadas: records.filter((r) => r.estado === "Confirmada").length,
      asistio: asistieron.length,
      pendientesBot: asistieron.filter((r) => !r.linkInscripcionEnviado).length,
      enviadosBot: asistieron.filter((r) => r.linkInscripcionEnviado).length,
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
        (item.assignedGroup || "").toLowerCase().includes(q);
      if (!matchesQuery) return false;
      if (filterStatus === "todas") return true;
      return item.estado === filterStatus;
    });
  }, [records, searchTerm, filterStatus]);

  const takenClassRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((item) => {
      if (item.estado !== "Asistió") return false;
      if (!q) return true;
      return (
        item.nombre.toLowerCase().includes(q) ||
        item.telefono.includes(searchTerm.trim()) ||
        (item.claseTomadaGrupo || item.assignedGroup || "").toLowerCase().includes(q)
      );
    });
  }, [records, searchTerm]);

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case "Confirmada":
        return (
          <Badge
            variant="outline"
            className="text-xs px-2.5 py-0.5 font-semibold bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20"
          >
            En Lista de Clase
          </Badge>
        );
      case "Asistió":
        return (
          <Badge
            variant="outline"
            className="text-xs px-2.5 py-0.5 font-semibold bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
          >
            Clase Tomada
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

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {bannerMessage && (
        <div
          className={`rounded-xl p-4 flex items-center justify-between gap-3 text-sm shadow-sm border ${
            bannerMessage.type === "error"
              ? "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300"
              : "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {bannerMessage.type === "error" ? (
              <AlertTriangle className="w-5 h-5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            )}
            <span className="font-medium">{bannerMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs font-bold opacity-75 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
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
                {counts.pendientesBot} listos para Bot WhatsApp
              </span>
            )}
          </div>
          <p className="text-slate-500 dark:text-zinc-400 mt-1 text-xs sm:text-sm">
            Haz clic sobre cualquier nombre para abrir su ficha completa, asignar clase o gestionar el envío por Bot de WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              <span>Nuevas Inscripciones</span>
            </Button>
          </Link>
        </div>
      </div>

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
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-lg ${
                activeSection === "asignacion"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
              }`}
            >
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                1. Asignación a Clases y Lista de Asistencia
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {counts.pendientes} pendientes • {counts.asignadas} en lista de clase
              </p>
            </div>
          </div>
          <span className="text-lg font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400">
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
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-lg ${
                activeSection === "bot"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
              }`}
            >
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                2. Clases Tomadas — Envío Bot WhatsApp (Inscripción)
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {counts.pendientesBot} por enviar link • {counts.enviadosBot} enviados
              </p>
            </div>
          </div>
          <span className="text-lg font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
            {counts.asistio}
          </span>
        </button>
      </div>

      {/* =====================================================================
          APARTADO 1: LISTA COMPACTA (SOLO NOMBRE) + FICHA EN MODAL
          ===================================================================== */}
      {activeSection === "asignacion" && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-zinc-500" />
              <Input
                placeholder="Buscar por nombre..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-10 rounded-lg border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {[
                { key: "todas", label: `Todas (${counts.pendientes + counts.asignadas + counts.noAsistio})` },
                { key: "Pendiente", label: `Pendientes (${counts.pendientes})` },
                { key: "Confirmada", label: `En Lista (${counts.asignadas})` },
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
              No hay solicitudes con el filtro actual.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-zinc-800">
              {assignmentRecords.map((item) => {
                const selectedDraftGroup =
                  draftGroupByRecord[item.id] ?? item.assignedGroup ?? allGroups[0]?.name ?? "";

                return (
                  <div
                    key={item.id}
                    className="px-4 sm:px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    {/* Vista previa compacta: Nombre, Edad y Tiempo entrenando */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <button
                          type="button"
                          onClick={() => setSelectedDetailId(item.id)}
                          className="text-left font-bold text-sm sm:text-base text-slate-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                        >
                          {item.nombre}
                        </button>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 tabular-nums">
                          {item.edad ? `${item.edad} años` : "Edad s/d"}
                        </span>
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/20">
                          {item.tiempoEntrenando} ({item.nivel})
                        </span>
                        {item.assignedGroup && (
                          <Link
                            to={`/attendance?group=${encodeURIComponent(item.assignedGroup)}`}
                            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                          >
                            ✓ En lista: {item.assignedGroup}
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* Asignación directa de grupo + Botón de Enviar Mensaje sin abrir ficha */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`Seleccionar grupo para ${item.nombre}`}
                        value={selectedDraftGroup}
                        onChange={(e) =>
                          setDraftGroupByRecord((prev) => ({
                            ...prev,
                            [item.id]: e.target.value
                          }))
                        }
                        className="h-9 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-slate-900 dark:text-zinc-100 max-w-[200px]"
                      >
                        {allGroups.map((g) => (
                          <option key={g.id} value={g.name}>
                            {g.name} ({g.category})
                          </option>
                        ))}
                      </select>

                      <Button
                        type="button"
                        size="sm"
                        disabled={updatingId === item.id}
                        onClick={() => handleAssignToGroup(item)}
                        className="h-9 px-3 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        {item.assignedGroup ? "Reasignar" : "Asignar"}
                      </Button>

                      <a
                        href={buildWhatsAppConfirmUrl({
                          ...item,
                          assignedGroup: item.assignedGroup || selectedDraftGroup
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Enviar mensaje</span>
                      </a>

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelectedDetailId(item.id)}
                        className="h-9 px-2.5 text-xs text-slate-500 hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400"
                        title="Abrir ficha completa"
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          APARTADO 2: CLASES TOMADAS (SOLO NOMBRE + BOTÓN BOT WHATSAPP + VER FICHA)
          ===================================================================== */}
      {activeSection === "bot" && (
        <div className="space-y-4">
          {/* Barra de configuración del Bot y Enlace del Formulario */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="flex-1 space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Enlace del Formulario de Inscripción para el Bot de WhatsApp</span>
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
                disabled={pingingBot}
                onClick={handlePingBot}
                className="h-10 text-xs font-semibold gap-1.5 border-slate-200 dark:border-zinc-700 shrink-0"
              >
                <Wifi className={`w-3.5 h-3.5 ${pingingBot ? "animate-pulse" : ""}`} />
                <span>{pingingBot ? "Probando Bot..." : "Probar conexión Bot"}</span>
              </Button>
            </div>

            {pingStatus && (
              <div
                className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
                  pingStatus.reachable
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
                    : "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300"
                }`}
              >
                {pingStatus.reachable ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{pingStatus.diagnosis}</span>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                  <Bot className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>Clases Tomadas — Listos para Enviar Inscripción</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Haz clic en el nombre para ver la ficha completa o envía directamente el link por el Bot de WhatsApp.
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Buscar por nombre..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
            </div>

            {takenClassRecords.length === 0 ? (
              <div className="p-12 text-center space-y-2 text-slate-500 dark:text-zinc-400">
                <Users className="w-10 h-10 mx-auto text-slate-300 dark:text-zinc-700" />
                <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
                  Aún no hay clases de cortesía tomadas en este apartado
                </p>
                <p className="text-xs max-w-md mx-auto">
                  Asigna una cortesía a un grupo y márcala como <strong>Presente</strong> en Asistencia; aparecerá aquí lista para enviarle el formulario por el Bot de WhatsApp.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-zinc-800">
                {takenClassRecords.map((item) => {
                  const isSending = sendingBotId === item.id;
                  const selectedDraftGroup =
                    draftGroupByRecord[item.id] ??
                    item.claseTomadaGrupo ??
                    item.assignedGroup ??
                    allGroups[0]?.name ??
                    "";

                  return (
                    <div
                      key={item.id}
                      className="px-4 sm:px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      {/* Vista previa compacta: Nombre, Edad y Tiempo entrenando */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailId(item.id)}
                            className="text-left font-bold text-sm sm:text-base text-slate-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                          >
                            {item.nombre}
                          </button>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 tabular-nums">
                            {item.edad ? `${item.edad} años` : "Edad s/d"}
                          </span>
                          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/20">
                            {item.tiempoEntrenando} ({item.nivel})
                          </span>
                          {item.linkInscripcionEnviado && (
                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              ✓ Link enviado
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Selector de grupo + Botón Bot WhatsApp sin abrir ficha */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Grupo de ${item.nombre}`}
                          value={selectedDraftGroup}
                          onChange={(e) =>
                            setDraftGroupByRecord((prev) => ({
                              ...prev,
                              [item.id]: e.target.value
                            }))
                          }
                          className="h-9 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-slate-900 dark:text-zinc-100 max-w-[190px]"
                        >
                          {allGroups.map((g) => (
                            <option key={g.id} value={g.name}>
                              {g.name} ({g.category})
                            </option>
                          ))}
                        </select>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={updatingId === item.id}
                          onClick={() => handleAssignToGroup(item)}
                          className="h-9 px-3 text-xs font-semibold border-slate-200 dark:border-zinc-700"
                        >
                          Asignar
                        </Button>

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
                              ? "Reenviar mensaje (Bot)"
                              : "Enviar mensaje (Bot)"}
                          </span>
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedDetailId(item.id)}
                          className="h-9 px-2.5 text-xs text-slate-500 hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400"
                          title="Abrir ficha completa"
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL — FICHA COMPLETA DE CLASE DE CORTESÍA (AL HACER CLIC EN EL NOMBRE)
          ===================================================================== */}
      {selectedDetailRecord && (() => {
        const item = selectedDetailRecord;
        const selectedDraftGroup =
          draftGroupByRecord[item.id] ?? item.assignedGroup ?? allGroups[0]?.name ?? "";
        const isSending = sendingBotId === item.id;
        const errText = botErrorById[item.id];

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
            onClick={() => setSelectedDetailId(null)}
          >
            <div
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-2xl space-y-5"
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
                    Jornada Preferida
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">
                    {item.diaPreferido}
                  </span>
                </div>
              </div>

              {/* Asignar a cualquier clase/grupo */}
              <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    Asignación a Clase / Lista de Asistencia
                  </span>
                  {item.assignedGroup && (
                    <Link
                      to={`/attendance?group=${encodeURIComponent(item.assignedGroup)}`}
                      className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline"
                    >
                      Abrir asistencia de {item.assignedGroup} →
                    </Link>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedDraftGroup}
                    onChange={(e) =>
                      setDraftGroupByRecord((prev) => ({
                        ...prev,
                        [item.id]: e.target.value
                      }))
                    }
                    className="h-10 flex-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-xs sm:text-sm font-medium text-slate-900 dark:text-zinc-100"
                  >
                    {allGroups.map((g) => (
                      <option key={g.id} value={g.name}>
                        {g.name} ({g.category})
                      </option>
                    ))}
                  </select>

                  <Button
                    type="button"
                    disabled={updatingId === item.id}
                    onClick={() => handleAssignToGroup(item)}
                    className="h-10 px-4 text-xs sm:text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                  >
                    {item.assignedGroup ? "Actualizar Clase" : "Asignar a Clase"}
                  </Button>
                </div>
              </div>

              {/* Sección post-clase: Bot WhatsApp (Formulario de Inscripción) */}
              {item.estado === "Asistió" && (
                <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <Bot className="w-4 h-4" />
                      <span>Envío de Formulario de Inscripción (Bot WhatsApp)</span>
                    </span>
                    {item.linkInscripcionEnviado && (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        ✓ Enviado {item.linkInscripcionEnviadoAt ? `(${formatDate(item.linkInscripcionEnviadoAt)})` : ""}
                      </span>
                    )}
                  </div>

                  {(item.claseTomadaGrupo || item.claseTomadaFecha) && (
                    <p className="text-xs text-slate-600 dark:text-zinc-300">
                      Tomó clase en <strong>{item.claseTomadaGrupo || item.assignedGroup}</strong>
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
                      linkInscripcion: enrollmentFormUrl.trim() || `${window.location.origin}/inscripcion`
                    })}
                  </div>

                  {errText && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-lg px-3 py-2">
                      {errText}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={isSending}
                      onClick={() => handleSendViaWhatsAppBot(item)}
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
                          : item.linkInscripcionEnviado
                          ? "Reenviar Link por Bot"
                          : "Enviar Link por Bot WhatsApp"}
                      </span>
                    </Button>

                    <a
                      href={buildManualWhatsAppEnrollUrl(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <Send className="w-3.5 h-3.5 text-emerald-600" />
                      <span>WhatsApp Manual</span>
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
                      onClick={() => handleUpdateStatus(item, "Asistió")}
                      className="h-9 text-xs font-semibold border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700/60 dark:text-emerald-400"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                      Marcar que ya tomó clase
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
