import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import {
  db,
  auth,
  mergeAthletesData,
  saveAthleteToDatabase,
  deleteAthleteFromDatabase,
  importAthletesBatchToDatabase,
  isDemoAthletesSuppressed,
  setDemoAthletesSuppressed,
  isAthleteInMora,
  purgeFakeAthletesAndSyncOfficialRoster
} from "@/lib/firebase";
import {
  ATHLETE_STATUS_OPTIONS,
  buildCartaLibertadPrintableHtml,
  formatReadableDateEs,
  getAthleteStatusMeta,
  getTodayIsoDate,
  isExplicitSpecialClubStatus,
  normalizeAthleteClubStatus,
  openCartaLibertadPrintView,
  type AthleteCartaLibertadInfo,
  type AthleteClubStatus,
  type AthleteStatusHistoryEntry
} from "@/lib/athleteStatus";
import {
  subscribeAthleteStatusRequests,
  updateAthleteStatusRequestState,
  type AthleteStatusRequest
} from "@/lib/athleteRequests";
import {
  AthleteStatusModal,
  type AthleteStatusModalPrefill
} from "@/components/AthleteStatusModal";
import { 
  collection, 
  onSnapshot 
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import {
  OFFICIAL_CLUB_GROUP_NAMES,
  OFFICIAL_CLUB_CATEGORY_TAGS,
  DEFAULT_OFFICIAL_GROUP,
  isLegacyDemoGroupName
} from "@/lib/clubCategories";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { 
  Plus, 
  Search, 
  Trash2, 
  Phone, 
  Mail, 
  RefreshCw, 
  X, 
  CheckCircle2, 
  XCircle,
  Database,
  Users,
  AlertTriangle,
  Pencil,
  IdCard,
  Eye,
  FileText,
  HeartPulse,
  Activity,
  Upload,
  Download,
  FileSpreadsheet,
  Palmtree,
  FileCheck2,
  Clock,
  Printer,
  BellRing,
  History
} from "lucide-react";
import { seedInitialDataIfEmpty } from "@/lib/seedData";
import { PAYMENT_PLANS, getPlanDetails } from "@/lib/plans";
import {
  parseAthletesCsv,
  exportAthletesToCsvFile,
  downloadAthletesCsvTemplate,
  type CsvParseResult
} from "@/lib/athletesCsv";

export type PaymentStatus = "al_dia" | "en_mora";

export interface AthleteArchivos {
  certificadoEpsNombre?: string | null;
  certificadoEpsDataUrl?: string | null;
  documentoIdentidadFrenteNombre?: string | null;
  documentoIdentidadFrenteDataUrl?: string | null;
  documentoIdentidadReversoNombre?: string | null;
  documentoIdentidadReversoDataUrl?: string | null;
  documentoIdentidadNombre?: string | null;
  documentoIdentidadDataUrl?: string | null;
  fotoTipoDocumentoNombre?: string | null;
  fotoTipoDocumentoDataUrl?: string | null;
  cartaLibertadNombre?: string | null;
  cartaLibertadDataUrl?: string | null;
}

export interface Athlete {
  id: string;
  name: string;
  nombres?: string;
  documento?: string;
  tipoDocumento?: string;
  numeroIdentidad?: string;
  cedula?: string;
  age: number;
  fechaNacimiento?: string | null;
  genero?: string | null;
  alturaCm?: number | null;
  pesoKg?: number | null;
  imc?: number | null;
  category: string;
  group: string;
  status: AthleteClubStatus;
  statusReason?: string | null;
  statusStartDate?: string | null;
  statusExpectedReturnDate?: string | null;
  statusUpdatedAt?: string | null;
  statusHistory?: AthleteStatusHistoryEntry[];
  cartaLibertad?: AthleteCartaLibertadInfo | null;
  estado_pago?: PaymentStatus;
  financialStatus?: "Al día" | "Pago parcial" | "En mora";
  phone?: string;
  telefono?: string;
  celular?: string;
  whatsapp?: string;
  email?: string;
  plan?: string;
  fechaVencimiento?: string;
  valorPendiente?: number;
  parentName?: string;
  parentPhone?: string;
  acudientes?: string | null;
  localidad?: string | null;
  barrio?: string | null;
  direccion?: string | null;
  eps?: string;
  alergias?: string | null;
  talla?: string | null;
  tallaSudadera?: string | null;
  experiencia?: string | null;
  pertenecioOtroClub?: string | null;
  archivos?: AthleteArchivos | null;
}

/**
 * Obtiene el estado de pago del deportista garantizando compatibilidad con registros antiguos.
 * Si el campo `estado_pago` no existe, se asume 'al_dia' por defecto (o 'en_mora' si legacy financialStatus era 'En mora').
 */
const getAthletePaymentStatus = (athlete: Athlete): PaymentStatus => {
  if (athlete.estado_pago === "al_dia" || athlete.estado_pago === "en_mora") {
    return athlete.estado_pago;
  }
  if (athlete.financialStatus === "En mora" || athlete.financialStatus === "Pago parcial") {
    return "en_mora";
  }
  return "al_dia";
};

const getAthletePhone = (athlete: Athlete): string => {
  return athlete.phone || athlete.telefono || athlete.celular || athlete.whatsapp || "";
};

const getAthleteDocumento = (athlete: Athlete): string => {
  return athlete.documento || athlete.numeroIdentidad || athlete.cedula || "";
};

const DEFAULT_GROUPS = OFFICIAL_CLUB_GROUP_NAMES;

type StatusFilterKey =
  | "todos"
  | "Activo"
  | "Inactivo"
  | "Enfermo / Lesionado"
  | "Vacaciones"
  | "Retiro solicitado"
  | "Retirado (Carta de Libertad)"
  | "retiros";

export default function Athletes() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuthStore();
  const actorName = user?.displayName || user?.email || "Administración SOUL";

  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [availableGroups, setAvailableGroups] = useState<string[]>(DEFAULT_GROUPS);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>(() => {
    const param = (searchParams.get("status") || "").trim();
    const valid: StatusFilterKey[] = [
      "todos",
      "Activo",
      "Inactivo",
      "Enfermo / Lesionado",
      "Vacaciones",
      "Retiro solicitado",
      "Retirado (Carta de Libertad)",
      "retiros"
    ];
    return valid.includes(param as StatusFilterKey) ? (param as StatusFilterKey) : "todos";
  });
  const [statusRequests, setStatusRequests] = useState<AthleteStatusRequest[]>([]);
  const [showAllRequestsHistory, setShowAllRequestsHistory] = useState(false);

  // Modal dedicado de Estado, Novedades y Carta de Libertad
  const [statusModalState, setStatusModalState] = useState<{
    athlete: Athlete;
    prefill?: AthleteStatusModalPrefill | null;
  } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<Athlete | null>(null);
  const [selectedAthleteFicha, setSelectedAthleteFicha] = useState<Athlete | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Estado para Diálogo de Confirmación de Eliminación
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Estado para Modal de Importación Masiva CSV (solo deportistas)
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [csvFileName, setCsvFileName] = useState("");
  const [csvParseResult, setCsvParseResult] = useState<CsvParseResult | null>(null);
  const [csvImportMode, setCsvImportMode] = useState<"merge" | "replace">("merge");
  const [isImportingCsv, setIsImportingCsv] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Estado para actualización en curso de pago
  const [updatingPaymentId, setUpdatingPaymentId] = useState<string | null>(null);

  // Estado para Alerta Visual Flotante (Toast Notification)
  const [toast, setToast] = useState<{
    id: number;
    athleteName: string;
    newStatus: PaymentStatus;
    customMessage?: string;
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastCounterRef = useRef<number>(0);

  const showToast = (athleteName: string, newStatus: PaymentStatus, customMessage?: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastCounterRef.current += 1;
    setToast({
      id: toastCounterRef.current,
      athleteName,
      newStatus,
      customMessage
    });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Form State (Crear / Editar Deportista)
  const [formData, setFormData] = useState({
    name: "",
    documento: "",
    age: "",
    alturaCm: "",
    pesoKg: "",
    category: "Iniciación",
    group: DEFAULT_OFFICIAL_GROUP,
    plan: "Plan Básico",
    phone: "",
    email: "",
    status: "Activo" as AthleteClubStatus,
    estado_pago: "al_dia" as PaymentStatus,
    financialStatus: "Al día" as "Al día" | "Pago parcial" | "En mora",
    fechaVencimiento: "",
    valorPendiente: "",
    parentName: "",
    parentPhone: "",
    eps: "",
    alergias: "",
    talla: "",
    tallaSudadera: "",
    localidad: "",
    direccion: ""
  });

  // Suscripción en tiempo real a Firestore (athletes y groups) con sincronización híbrida completa
  useEffect(() => {
    let latestFirestoreList: any[] = [];
    let hasReceivedSnapshot = false;

    const refreshUnifiedAthletes = () => {
      const merged = mergeAthletesData(latestFirestoreList) as Athlete[];
      setAthletes(merged);
      setLoading(false);
    };

    const triggerOfficialFirestorePurgeAndSync = () => {
      if (!auth.currentUser || !hasReceivedSnapshot) return;
      purgeFakeAthletesAndSyncOfficialRoster(latestFirestoreList)
        .then((res) => {
          if (res.purged > 0 || res.synced > 0) {
            showToast(
              "Base de Activos Sincronizada",
              "al_dia",
              `Se depuraron ${res.purged} registro(s) no activos/anteriores y se sincronizaron ${res.synced} deportista(s) activos.`
            );
          }
        })
        .catch(() => {});
    };

    // Cargar de inmediato los 239 deportistas oficiales (0 ms) sin esperar a Firestore
    refreshUnifiedAthletes();

    const unsubscribeAthletes = onSnapshot(
      collection(db, "athletes"),
      (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: docSnap.id,
            ...d,
            name: d.name || d.nombres || "Sin Nombre"
          });
        });

        latestFirestoreList = list;
        hasReceivedSnapshot = true;
        refreshUnifiedAthletes();

        // Purgar en Firestore los antiguos deportistas ficticios y sincronizar los 239 reales del Excel (0 mensajes WhatsApp)
        triggerOfficialFirestorePurgeAndSync();
      },
      (error) => {
        console.warn("Aviso en listener de athletes (usando copia local y base de datos):", error);
        refreshUnifiedAthletes();
      }
    );

    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        triggerOfficialFirestorePurgeAndSync();
      }
    });

    const unsubscribeGroups = onSnapshot(
      collection(db, "groups"),
      (snapshot) => {
        let deletedKeys = new Set<string>();
        try {
          const delRaw = JSON.parse(localStorage.getItem("soul_deleted_groups") || "[]");
          if (Array.isArray(delRaw)) {
            deletedKeys = new Set(delRaw.map((k: string) => String(k || "").trim().toLowerCase()));
          }
        } catch {}

        const groupNames = new Set<string>(
          DEFAULT_GROUPS.filter((name) => !deletedKeys.has(name.trim().toLowerCase()))
        );
        snapshot.forEach((docSnap) => {
          const gName = docSnap.data()?.name;
          if (gName && typeof gName === "string") {
            const clean = gName.trim();
            if (clean && !isLegacyDemoGroupName(clean) && !deletedKeys.has(clean.toLowerCase())) {
              groupNames.add(clean);
            }
          }
        });
        try {
          const localGrps = JSON.parse(localStorage.getItem("soul_local_groups") || "[]");
          localGrps.forEach((lg: any) => {
            const clean = String(lg?.name || "").trim();
            if (clean && !isLegacyDemoGroupName(clean) && !deletedKeys.has(clean.toLowerCase())) {
              groupNames.add(clean);
            }
          });
        } catch {}
        setAvailableGroups(Array.from(groupNames));
      },
      () => {}
    );

    window.addEventListener("soul-athletes-updated", refreshUnifiedAthletes);
    const unsubscribeRequests = subscribeAthleteStatusRequests((reqs) => {
      setStatusRequests(reqs);
    });

    return () => {
      unsubscribeAthletes();
      unsubscribeAuth();
      unsubscribeGroups();
      unsubscribeRequests();
      window.removeEventListener("soul-athletes-updated", refreshUnifiedAthletes);
    };
  }, []);

  useEffect(() => {
    const param = (searchParams.get("status") || "").trim();
    if (!param) return;
    const valid: StatusFilterKey[] = [
      "todos",
      "Activo",
      "Inactivo",
      "Enfermo / Lesionado",
      "Vacaciones",
      "Retiro solicitado",
      "Retirado (Carta de Libertad)",
      "retiros"
    ];
    if (valid.includes(param as StatusFilterKey)) {
      setStatusFilter(param as StatusFilterKey);
    }
  }, [searchParams]);

  const handleSelectStatusFilter = (next: StatusFilterKey) => {
    setStatusFilter(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === "todos") {
      nextParams.delete("status");
    } else {
      nextParams.set("status", next);
    }
    setSearchParams(nextParams, { replace: true });
  };

  // Abrir modal para Crear Nuevo Deportista
  const handleOpenCreateModal = () => {
    setEditingAthlete(null);
    setFormData({
      name: "",
      documento: "",
      age: "",
      alturaCm: "",
      pesoKg: "",
      category: "Iniciación",
      group: availableGroups[0] || DEFAULT_OFFICIAL_GROUP,
      plan: "Plan Básico",
      phone: "",
      email: "",
      status: "Activo",
      estado_pago: "al_dia",
      financialStatus: "Al día",
      fechaVencimiento: "",
      valorPendiente: "",
      parentName: "",
      parentPhone: "",
      eps: "",
      alergias: "",
      talla: "",
    tallaSudadera: "",
      localidad: "",
      direccion: ""
    });
    setIsModalOpen(true);
  };

  // Abrir modal para Editar Deportista Existente
  const handleOpenEditModal = (athlete: Athlete) => {
    const resolvedPaymentStatus = getAthletePaymentStatus(athlete);
    const resolvedFinStatus =
      athlete.financialStatus ||
      (resolvedPaymentStatus === "en_mora" ? "En mora" : "Al día");

    setEditingAthlete(athlete);
    setFormData({
      name: athlete.name || athlete.nombres || "",
      documento: getAthleteDocumento(athlete),
      age: athlete.age !== undefined && athlete.age !== null ? String(athlete.age) : "16",
      alturaCm: athlete.alturaCm !== undefined && athlete.alturaCm !== null ? String(athlete.alturaCm) : "",
      pesoKg: athlete.pesoKg !== undefined && athlete.pesoKg !== null ? String(athlete.pesoKg) : "",
      category: athlete.category || "Iniciación",
      group: athlete.group || availableGroups[0] || DEFAULT_OFFICIAL_GROUP,
      plan: athlete.plan || "Plan Básico",
      phone: getAthletePhone(athlete),
      email: athlete.email || "",
      status: normalizeAthleteClubStatus(athlete.status),
      estado_pago: resolvedPaymentStatus,
      financialStatus: resolvedFinStatus,
      fechaVencimiento: athlete.fechaVencimiento || "",
      valorPendiente:
        athlete.valorPendiente !== undefined && athlete.valorPendiente !== null
          ? String(athlete.valorPendiente)
          : "",
      parentName: athlete.parentName || athlete.acudientes || "",
      parentPhone: athlete.parentPhone || "",
      eps: athlete.eps || "",
      alergias: athlete.alergias || "",
      talla: athlete.talla || "",
      tallaSudadera: athlete.tallaSudadera || "",
      localidad: athlete.localidad || "",
      direccion: athlete.direccion || ""
    });
    setIsModalOpen(true);
  };

  // Guardar (Crear o Actualizar) Deportista en Firestore + Sincronización Local
  const handleSaveAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    setSubmitting(true);
    const cleanPhone = formData.phone.trim();
    const cleanDoc = formData.documento.trim();
    const syncedEstadoPago: PaymentStatus =
      formData.financialStatus === "Al día" ? "al_dia" : "en_mora";
    const resolvedEstadoPagoRaw =
      formData.financialStatus === "Al día"
        ? "al_dia"
        : formData.financialStatus === "Pago parcial"
        ? "pago_parcial"
        : "en_mora";
    const resolvedClubStatus: AthleteClubStatus =
      isExplicitSpecialClubStatus(formData.status)
        ? formData.status
        : formData.financialStatus === "En mora"
        ? "Inactivo"
        : formData.financialStatus === "Al día" && editingAthlete && isAthleteInMora(editingAthlete)
        ? "Activo"
        : formData.status;

    const parsedHeight = formData.alturaCm.trim() ? Number(formData.alturaCm) : null;
    const parsedWeight = formData.pesoKg.trim() ? Number(formData.pesoKg) : null;
    const computedImc =
      parsedHeight && parsedWeight && parsedHeight > 0
        ? Number((parsedWeight / Math.pow(parsedHeight / 100, 2)).toFixed(1))
        : null;

    const payload: Record<string, any> = {
      ...(editingAthlete || {}),
      name: formData.name.trim(),
      nombres: formData.name.trim(),
      documento: cleanDoc,
      age: parseInt(formData.age, 10) || 16,
      alturaCm: parsedHeight,
      pesoKg: parsedWeight,
      imc: computedImc,
      category: formData.category,
      group: formData.group,
      plan: formData.plan || "Plan Alfa",
      phone: cleanPhone,
      telefono: cleanPhone,
      email: formData.email.trim(),
      status: resolvedClubStatus,
      estado_pago: resolvedEstadoPagoRaw,
      financialStatus: formData.financialStatus,
      fechaVencimiento: formData.fechaVencimiento.trim() || null,
      valorPendiente: formData.valorPendiente.trim()
        ? Number(formData.valorPendiente)
        : null,
      parentName: formData.parentName.trim(),
      acudientes: formData.parentName.trim() || editingAthlete?.acudientes || null,
      parentPhone: formData.parentPhone.trim(),
      eps: formData.eps.trim(),
      alergias: formData.alergias.trim() || null,
      talla: formData.talla.trim() || null,
      tallaSudadera: formData.tallaSudadera.trim() || null,
      localidad: formData.localidad.trim() || null,
      direccion: formData.direccion.trim() || null
    };

    await saveAthleteToDatabase(
      payload,
      editingAthlete
        ? {
            id: editingAthlete.id,
            documento: getAthleteDocumento(editingAthlete),
            name: editingAthlete.name || editingAthlete.nombres || ""
          }
        : null
    );

    showToast(
      payload.name,
      syncedEstadoPago,
      editingAthlete
        ? `Datos de ${payload.name} actualizados con éxito.`
        : `Deportista ${payload.name} registrado con éxito.`
    );

    setEditingAthlete(null);
    setIsModalOpen(false);
    setSubmitting(false);
  };

  // Guardar cambio de estado, novedad médica/vacaciones o expedición de Carta de Libertad
  const handleSaveAthleteStatus = async (
    athlete: Athlete,
    updates: {
      status: AthleteClubStatus;
      statusReason: string | null;
      statusStartDate: string | null;
      statusExpectedReturnDate: string | null;
      statusUpdatedAt: string;
      statusHistory: AthleteStatusHistoryEntry[];
      cartaLibertad: AthleteCartaLibertadInfo | null;
      requestId?: string | null;
      issueCartaNow?: boolean;
    }
  ) => {
    const currentPayment = getAthletePaymentStatus(athlete);

    await saveAthleteToDatabase(
      {
        ...athlete,
        documento: getAthleteDocumento(athlete),
        phone: getAthletePhone(athlete),
        status: updates.status,
        statusReason: updates.statusReason,
        statusStartDate: updates.statusStartDate,
        statusExpectedReturnDate: updates.statusExpectedReturnDate,
        statusUpdatedAt: updates.statusUpdatedAt,
        statusHistory: updates.statusHistory,
        cartaLibertad: updates.cartaLibertad
      },
      {
        id: athlete.id,
        documento: getAthleteDocumento(athlete),
        name: athlete.name
      }
    );

    // Actualizar ficha abierta si coincide con el deportista modificado
    setSelectedAthleteFicha((curr) =>
      curr && curr.id === athlete.id
        ? {
            ...curr,
            status: updates.status,
            statusReason: updates.statusReason,
            statusStartDate: updates.statusStartDate,
            statusExpectedReturnDate: updates.statusExpectedReturnDate,
            statusUpdatedAt: updates.statusUpdatedAt,
            statusHistory: updates.statusHistory,
            cartaLibertad: updates.cartaLibertad
          }
        : curr
    );

    // Si provenía de una solicitud de la bandeja, marcarla como resuelta
    if (updates.requestId) {
      await updateAthleteStatusRequestState(updates.requestId, {
        state: updates.issueCartaNow ? "Carta Expedida" : "Aprobada",
        resolvedBy: actorName,
        cartaNumero: updates.cartaLibertad?.numeroRadicado || null
      });
    }

    showToast(
      athlete.name,
      currentPayment,
      updates.issueCartaNow
        ? `Carta de Libertad ${updates.cartaLibertad?.numeroRadicado || ""} expedida para ${athlete.name}.`
        : `Estado de ${athlete.name} actualizado a "${updates.status}".`
    );
  };

  // Encontrar deportista correspondiente a una solicitud de novedad/retiro
  const findAthleteForRequest = (req: AthleteStatusRequest): Athlete | undefined => {
    if (req.athleteId) {
      const byId = athletes.find((a) => a.id === req.athleteId);
      if (byId) return byId;
    }
    const cleanDoc = req.documento.replace(/\D/g, "").trim();
    if (cleanDoc) {
      const byDoc = athletes.find(
        (a) => getAthleteDocumento(a).replace(/\D/g, "").trim() === cleanDoc
      );
      if (byDoc) return byDoc;
    }
    const normName = req.athleteName.trim().toLowerCase();
    return athletes.find((a) => (a.name || "").trim().toLowerCase() === normName);
  };

  const handleOpenRequestAction = (req: AthleteStatusRequest) => {
    const matched = findAthleteForRequest(req);
    if (!matched) {
      showToast(
        req.athleteName,
        "en_mora",
        `No encontramos un deportista con documento "${req.documento}" en el directorio. Búscalo manualmente para actualizar su estado.`
      );
      setSearchTerm(req.athleteName);
      return;
    }

    setStatusModalState({
      athlete: matched,
      prefill: {
        initialStatus: req.requestType,
        reason: req.reason,
        startDate: req.startDate || getTodayIsoDate(),
        expectedReturnDate: req.expectedReturnDate || "",
        clubDestino: req.clubDestino || "",
        requestId: req.id
      }
    });
  };

  const handleRejectStatusRequest = async (req: AthleteStatusRequest) => {
    await updateAthleteStatusRequestState(req.id, {
      state: "Rechazada",
      resolvedBy: actorName
    });
    showToast(req.athleteName, "al_dia", `Solicitud de ${req.athleteName} marcada como archivada.`);
  };

  const handlePrintExistingCarta = (athlete: Athlete) => {
    const carta = athlete.cartaLibertad;
    if (!carta?.numeroRadicado) {
      setStatusModalState({
        athlete,
        prefill: { initialStatus: "Retirado (Carta de Libertad)" }
      });
      return;
    }
    const html = buildCartaLibertadPrintableHtml({
      athleteName: athlete.name,
      tipoDocumento: athlete.tipoDocumento,
      documento: getAthleteDocumento(athlete),
      category: athlete.category,
      group: athlete.group,
      numeroRadicado: carta.numeroRadicado,
      fechaExpedicion: carta.fechaExpedicion || getTodayIsoDate(),
      fechaSolicitud: carta.fechaSolicitud || null,
      motivoRetiro: carta.motivoRetiro || athlete.statusReason || null,
      clubDestino: carta.clubDestino || null,
      expedidoPor: carta.expedidoPor || actorName,
      pazYSalvoVerificado: carta.pazYSalvoVerificado ?? !isAthleteInMora(athlete),
      observaciones: carta.observaciones || null
    });
    openCartaLibertadPrintView(html);
  };

  // Alternar Estado de Pago Manual (Al día <-> En mora) sincronizando Activo / Inactivo automáticamente
  const handleTogglePaymentStatus = async (athlete: Athlete) => {
    const currentStatus = getAthletePaymentStatus(athlete);
    const nextStatus: PaymentStatus = currentStatus === "al_dia" ? "en_mora" : "al_dia";
    const nextFinStatus = nextStatus === "al_dia" ? "Al día" : "En mora";
    const currentClubStatus = normalizeAthleteClubStatus(athlete.status);
    const nextClubStatus: AthleteClubStatus = isExplicitSpecialClubStatus(currentClubStatus)
      ? currentClubStatus
      : nextStatus === "en_mora"
      ? "Inactivo"
      : "Activo";

    try {
      setUpdatingPaymentId(athlete.id);
      await saveAthleteToDatabase(
        {
          ...athlete,
          documento: getAthleteDocumento(athlete),
          phone: getAthletePhone(athlete),
          estado_pago: nextStatus,
          financialStatus: nextFinStatus,
          status: nextClubStatus,
          ...(nextStatus === "al_dia" ? { valorPendiente: 0 } : {})
        },
        {
          id: athlete.id,
          documento: getAthleteDocumento(athlete),
          name: athlete.name
        }
      );

      showToast(
        athlete.name,
        nextStatus,
        nextStatus === "en_mora"
          ? `${athlete.name} pasó a En mora e Inactivo (bloqueado para pasar lista en todos los grupos).`
          : `${athlete.name} quedó Al día y Activo nuevamente para asistir a clase.`
      );
    } finally {
      setUpdatingPaymentId(null);
    }
  };

  // Confirmar y Ejecutar Eliminación
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      const matched = athletes.find((a) => a.id === deleteTarget.id);
      await deleteAthleteFromDatabase({
        id: deleteTarget.id,
        name: deleteTarget.name,
        documento: matched ? getAthleteDocumento(matched) : ""
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSeed = async () => {
    setDemoAthletesSuppressed(false);
    setLoading(true);
    await seedInitialDataIfEmpty(true);
    setLoading(false);
  };

  const handleOpenCsvModal = () => {
    setCsvFileName("");
    setCsvParseResult(null);
    setCsvImportMode("merge");
    setIsCsvModalOpen(true);
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseAthletesCsv(text);
      setCsvParseResult(parsed);
    } catch {
      setCsvParseResult({
        records: [],
        delimiter: ",",
        detectedHeaders: [],
        ignoredHeaders: [],
        warnings: ["No se pudo leer el archivo seleccionado. Verifica que sea un archivo .csv válido."],
        totalRowsRead: 0
      });
    }
    if (csvInputRef.current) {
      csvInputRef.current.value = "";
    }
  };

  const handleConfirmCsvImport = async () => {
    if (!csvParseResult || csvParseResult.records.length === 0) return;
    try {
      setIsImportingCsv(true);
      const summary = await importAthletesBatchToDatabase(
        csvParseResult.records,
        csvImportMode,
        athletes
      );
      setIsCsvModalOpen(false);
      setCsvParseResult(null);
      setCsvFileName("");
      const actionDesc =
        summary.mode === "replace"
          ? `Base global reemplazada con ${summary.totalProcessed} deportista(s) del CSV.`
          : `CSV importado: ${summary.addedCount} nuevo(s), ${summary.updatedCount} actualizado(s) (${summary.totalProcessed} en total).`;
      showToast("Importación CSV", "al_dia", actionDesc);
    } catch (err: any) {
      alert(err?.message || "No se pudo completar la importación del CSV.");
    } finally {
      setIsImportingCsv(false);
    }
  };

  const handleExportAthletesCsv = () => {
    if (athletes.length === 0) {
      showToast("Exportación CSV", "en_mora", "No hay deportistas registrados para exportar.");
      return;
    }
    exportAthletesToCsvFile(athletes);
    showToast(
      "Exportación CSV",
      "al_dia",
      `Se descargó el CSV global con ${athletes.length} deportista(s) y su información completa.`
    );
  };

  const statusCounts = useMemo(() => {
    const counts = {
      total: athletes.length,
      activos: 0,
      inactivos: 0,
      enfermos: 0,
      vacaciones: 0,
      retiroSolicitado: 0,
      retiradosCarta: 0
    };
    athletes.forEach((a) => {
      const st = normalizeAthleteClubStatus(a.status);
      if (st === "Activo") counts.activos++;
      else if (st === "Inactivo") counts.inactivos++;
      else if (st === "Enfermo / Lesionado") counts.enfermos++;
      else if (st === "Vacaciones") counts.vacaciones++;
      else if (st === "Retiro solicitado") counts.retiroSolicitado++;
      else if (st === "Retirado (Carta de Libertad)") counts.retiradosCarta++;
    });
    return counts;
  }, [athletes]);

  const pendingStatusRequests = useMemo(
    () => statusRequests.filter((r) => r.state === "Pendiente"),
    [statusRequests]
  );

  const filteredAthletes = athletes.filter((a) => {
    const st = normalizeAthleteClubStatus(a.status);
    if (statusFilter === "retiros") {
      if (st !== "Retiro solicitado" && st !== "Retirado (Carta de Libertad)") return false;
    } else if (statusFilter !== "todos" && st !== statusFilter) {
      return false;
    }

    const q = searchTerm.toLowerCase().trim();
    if (!q) return true;
    const docVal = getAthleteDocumento(a).toLowerCase();
    const phoneVal = getAthletePhone(a).toLowerCase();
    const cartaVal = String(a.cartaLibertad?.numeroRadicado || "").toLowerCase();
    const reasonVal = String(a.statusReason || "").toLowerCase();
    return (
      (a.name?.toLowerCase() || "").includes(q) ||
      docVal.includes(q) ||
      phoneVal.includes(q) ||
      (a.group?.toLowerCase() || "").includes(q) ||
      (a.category?.toLowerCase() || "").includes(q) ||
      st.toLowerCase().includes(q) ||
      cartaVal.includes(q) ||
      reasonVal.includes(q)
    );
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight">Deportistas</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20">
              {athletes.length} {athletes.length === 1 ? "jugador" : "jugadores"}
            </span>
          </div>
          <p className="text-slate-500 dark:text-zinc-400 text-xs sm:text-sm mt-1">
            Gestión y edición en tiempo real con Firestore de los jugadores del Club SOUL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={handleExportAthletesCsv}
            className="text-xs font-semibold flex-1 sm:flex-none"
            title="Descargar archivo CSV global con todos los deportistas y su información"
          >
            <Download className="w-4 h-4 mr-1.5 text-emerald-600 dark:text-emerald-400" />
            Exportar CSV
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleOpenCsvModal}
            className="text-xs font-semibold flex-1 sm:flex-none border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
            title="Cargar lista global de deportistas desde un archivo CSV o descargar plantilla"
          >
            <Upload className="w-4 h-4 mr-1.5" />
            Importar CSV
          </Button>

          <Button 
            onClick={handleOpenCreateModal}
            className="w-full sm:w-auto"
          >
            <Plus className="w-4 h-4 mr-2" />
            Nuevo Deportista
          </Button>
        </div>
      </div>

      {/* Resumen visual de estados del plantel (Filtros rápidos de 1 clic) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          {
            key: "todos" as StatusFilterKey,
            label: "Todos",
            count: statusCounts.total,
            sub: "Plantel total",
            dot: "bg-indigo-500",
            ring: "ring-indigo-500 border-indigo-400 bg-indigo-50/70 dark:bg-indigo-500/15"
          },
          {
            key: "Activo" as StatusFilterKey,
            label: "Activos",
            count: statusCounts.activos,
            sub: "En cancha",
            dot: "bg-emerald-500",
            ring: "ring-emerald-500 border-emerald-400 bg-emerald-50/70 dark:bg-emerald-500/15"
          },
          {
            key: "Inactivo" as StatusFilterKey,
            label: "Inactivos",
            count: statusCounts.inactivos,
            sub: "Mora / pausa",
            dot: "bg-rose-500",
            ring: "ring-rose-500 border-rose-400 bg-rose-50/70 dark:bg-rose-500/15"
          },
          {
            key: "Enfermo / Lesionado" as StatusFilterKey,
            label: "Enfermos / Lesión",
            count: statusCounts.enfermos,
            sub: "Incapacidad",
            dot: "bg-amber-500",
            ring: "ring-amber-500 border-amber-400 bg-amber-50/70 dark:bg-amber-500/15"
          },
          {
            key: "Vacaciones" as StatusFilterKey,
            label: "Vacaciones",
            count: statusCounts.vacaciones,
            sub: "Viaje / descanso",
            dot: "bg-sky-500",
            ring: "ring-sky-500 border-sky-400 bg-sky-50/70 dark:bg-sky-500/15"
          },
          {
            key: "retiros" as StatusFilterKey,
            label: "Retiros y Cartas",
            count: statusCounts.retiroSolicitado + statusCounts.retiradosCarta,
            sub:
              statusCounts.retiroSolicitado > 0
                ? `${statusCounts.retiroSolicitado} por expedir`
                : `${statusCounts.retiradosCarta} expedida(s)`,
            dot: "bg-purple-500",
            ring: "ring-purple-500 border-purple-400 bg-purple-50/70 dark:bg-purple-500/15",
            alertBadge: statusCounts.retiroSolicitado > 0
          }
        ].map((card) => {
          const isSelected = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => handleSelectStatusFilter(card.key)}
              className={`p-3 rounded-xl border text-left transition-all ${
                isSelected
                  ? `ring-1 ${card.ring} shadow-xs`
                  : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300 truncate">
                  {card.label}
                </span>
                <span className={`w-2 h-2 rounded-full shrink-0 ${card.dot}`} />
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-1.5">
                <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-zinc-100 leading-none">
                  {card.count}
                </span>
                <span
                  className={`text-[10px] font-medium truncate ${
                    card.alertBadge
                      ? "text-purple-700 dark:text-purple-300 font-bold"
                      : "text-slate-400 dark:text-zinc-500"
                  }`}
                >
                  {card.sub}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bandeja de Solicitudes de Novedad / Retiro recibidas (Portal Público -> Panel Admin) */}
      {(pendingStatusRequests.length > 0 || (showAllRequestsHistory && statusRequests.length > 0)) && (
        <div className="rounded-xl border border-purple-200/90 dark:border-purple-500/30 bg-purple-50/60 dark:bg-purple-950/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {pendingStatusRequests.length > 0
                    ? `${pendingStatusRequests.length} ${
                        pendingStatusRequests.length === 1
                          ? "solicitud pendiente de novedad o retiro"
                          : "solicitudes pendientes de novedad o retiro"
                      }`
                    : "Historial de solicitudes de novedades y retiros"}
                </p>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Revisa los reportes enviados por deportistas/acudientes y actualiza su estado o expide su Carta de Libertad en un clic.
                </p>
              </div>
            </div>

            {statusRequests.length > pendingStatusRequests.length && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAllRequestsHistory((v) => !v)}
                className="text-xs text-purple-700 dark:text-purple-300 h-8"
              >
                {showAllRequestsHistory
                  ? "Ver solo pendientes"
                  : `Ver historial (${statusRequests.length})`}
              </Button>
            )}
          </div>

          <div className="space-y-2">
            {(showAllRequestsHistory ? statusRequests : pendingStatusRequests)
              .slice(0, 8)
              .map((req) => {
                const reqMeta = getAthleteStatusMeta(req.requestType);
                const isPending = req.state === "Pendiente";
                return (
                  <div
                    key={req.id}
                    className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-zinc-100">
                          {req.athleteName}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                          Doc: {req.documento}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${reqMeta.badgeClass}`}>
                          {req.requestType}
                        </span>
                        {!isPending && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300">
                            {req.state}
                            {req.cartaNumero ? ` • ${req.cartaNumero}` : ""}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-zinc-300">
                        {req.reason}
                        {req.expectedReturnDate
                          ? ` • Regreso estimado: ${formatReadableDateEs(req.expectedReturnDate)}`
                          : ""}
                        {req.clubDestino ? ` • Destino: ${req.clubDestino}` : ""}
                      </p>
                    </div>

                    {isPending && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleOpenRequestAction(req)}
                          className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 font-semibold"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>
                            {req.requestType === "Retiro solicitado"
                              ? "Revisar y Expedir Carta"
                              : "Aplicar novedad"}
                          </span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRejectStatusRequest(req)}
                          className="h-8 text-xs text-slate-500 hover:text-rose-600"
                        >
                          Archivar
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Main Container */}
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden bg-white dark:bg-zinc-900 shadow-sm">
        {/* Barra de Búsqueda */}
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-zinc-500" />
            <Input 
              placeholder="Buscar por nombre, documento, estado, radicado de carta o grupo..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
            {statusFilter !== "todos" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleSelectStatusFilter("todos")}
                className="h-7 text-[11px] gap-1"
              >
                <X className="w-3 h-3" />
                <span>Quitar filtro ({filteredAthletes.length})</span>
              </Button>
            )}
            {statusRequests.length > 0 && pendingStatusRequests.length === 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAllRequestsHistory((v) => !v)}
                className="h-7 text-[11px] text-purple-600 dark:text-purple-400 gap-1"
              >
                <History className="w-3.5 h-3.5" />
                <span>Solicitudes ({statusRequests.length})</span>
              </Button>
            )}
            <span className="hidden md:inline">
              Haz clic en el estado de cualquier jugador para registrar enfermedad, vacaciones o Carta de Libertad
            </span>
          </div>
        </div>
        
        {/* Vista Desktop: Tabla optimizada sin desbordes */}
        <div className="hidden xl:block">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Deportista</TableHead>
                <TableHead>Categoría y Grupo</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Contacto</TableHead>
                <TableHead>Pago y Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-slate-500 dark:text-zinc-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600 dark:text-indigo-400" />
                    Cargando jugadores en tiempo real desde Firestore...
                  </TableCell>
                </TableRow>
              ) : filteredAthletes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-slate-500 dark:text-zinc-400">
                    <Users className="w-8 h-8 mx-auto mb-2 text-slate-400 dark:text-zinc-500" />
                    No se encontraron deportistas registrados. Haz clic en "Nuevo Deportista".
                  </TableCell>
                </TableRow>
              ) : (
                filteredAthletes.map((athlete) => {
                  const phoneVal = getAthletePhone(athlete);
                  const docVal = getAthleteDocumento(athlete);

                  return (
                    <TableRow key={athlete.id}>
                      {/* Deportista + Documento + Edad/Biometría */}
                      <TableCell className="min-w-[175px] max-w-[240px]">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(athlete)}
                          className="text-left group focus:outline-none w-full"
                          title="Haz clic para modificar los datos del deportista"
                        >
                          <p className="font-semibold text-slate-900 dark:text-zinc-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors flex items-center gap-1.5 leading-snug">
                            <span className="break-words">{athlete.name}</span>
                            <Pencil className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 text-indigo-600 dark:text-indigo-400 transition-opacity" />
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums mt-0.5">
                            {docVal ? (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <IdCard className="w-3 h-3 text-slate-400 dark:text-zinc-500 shrink-0" />
                                {docVal}
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-zinc-500 italic">Sin doc.</span>
                            )}
                            <span>• {athlete.age} años</span>
                            {(athlete.alturaCm || athlete.pesoKg) && (
                              <span className="text-slate-400 dark:text-zinc-500">
                                ({athlete.alturaCm ? `${athlete.alturaCm}cm` : ""}
                                {athlete.alturaCm && athlete.pesoKg ? "/" : ""}
                                {athlete.pesoKg ? `${athlete.pesoKg}kg` : ""})
                              </span>
                            )}
                          </div>
                        </button>
                      </TableCell>

                      {/* Categoría y Grupo */}
                      <TableCell className="min-w-[130px]">
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant="default" className="whitespace-nowrap text-[11px]">
                            {athlete.category}
                          </Badge>
                          <span className="text-xs text-slate-700 dark:text-zinc-300 font-medium leading-tight">
                            {athlete.group}
                          </span>
                        </div>
                      </TableCell>

                      {/* Plan */}
                      <TableCell className="whitespace-nowrap">
                        {(() => {
                          const planDetails = getPlanDetails(athlete.plan);
                          return planDetails ? (
                            <Badge variant="secondary" className="text-[11px] whitespace-nowrap">
                              {planDetails.name}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[11px] whitespace-nowrap">
                              {athlete.plan || "Sin Asignar"}
                            </Badge>
                          );
                        })()}
                      </TableCell>

                      {/* Contacto */}
                      <TableCell className="max-w-[145px]">
                        <div className="space-y-0.5 text-xs">
                          {phoneVal ? (
                            <a 
                              href={`https://wa.me/57${phoneVal.replace(/\D/g, '').replace(/^57/, '')}`}
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 tabular-nums hover:underline font-medium whitespace-nowrap"
                            >
                              <Phone className="w-3 h-3 shrink-0" />
                              {phoneVal}
                            </a>
                          ) : (
                            <span className="text-slate-400 dark:text-zinc-500 italic block">Sin teléfono</span>
                          )}
                          {athlete.email && (
                            <div className="flex items-center gap-1 text-slate-500 dark:text-zinc-400 truncate max-w-[130px]" title={athlete.email}>
                              <Mail className="w-3 h-3 text-slate-400 dark:text-zinc-500 shrink-0" />
                              <span className="truncate">{athlete.email}</span>
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* Pago y Estado */}
                      <TableCell className="whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          {(() => {
                            const paymentStatus = getAthletePaymentStatus(athlete);
                            const isUpdating = updatingPaymentId === athlete.id;
                            const isAlDia = paymentStatus === "al_dia";

                            return (
                              <button
                                type="button"
                                onClick={() => handleTogglePaymentStatus(athlete)}
                                disabled={isUpdating}
                                title={`Estado de pago: ${isAlDia ? "Al día" : "En mora"}. Haz clic para cambiar a ${isAlDia ? "En mora" : "Al día"}.`}
                                className={`group inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${
                                  isAlDia
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/80 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 dark:hover:bg-emerald-500/20"
                                    : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100/80 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20 dark:hover:bg-rose-500/20"
                                } ${isUpdating ? "opacity-60 cursor-not-allowed" : ""}`}
                              >
                                {isUpdating ? (
                                  <RefreshCw className="w-3 h-3 animate-spin text-current shrink-0" />
                                ) : isAlDia ? (
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0" />
                                )}
                                <span>{isAlDia ? "Al día" : "En mora"}</span>
                              </button>
                            );
                          })()}

                          {(() => {
                            const normalizedSt = normalizeAthleteClubStatus(athlete.status);
                            const stMeta = getAthleteStatusMeta(normalizedSt);
                            const subDetail =
                              normalizedSt === "Retirado (Carta de Libertad)" &&
                              athlete.cartaLibertad?.numeroRadicado
                                ? `Carta ${athlete.cartaLibertad.numeroRadicado}`
                                : (normalizedSt === "Enfermo / Lesionado" ||
                                    normalizedSt === "Vacaciones") &&
                                  athlete.statusExpectedReturnDate
                                ? `Regresa: ${athlete.statusExpectedReturnDate}`
                                : athlete.statusReason
                                ? athlete.statusReason
                                : "";

                            return (
                              <div className="flex flex-col items-start gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => setStatusModalState({ athlete })}
                                  title="Haz clic para cambiar estado (Activo, Inactivo, Enfermo, Vacaciones, Retiro o Carta de Libertad)"
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap hover:opacity-90 ${stMeta.badgeClass}`}
                                >
                                  {normalizedSt === "Activo" && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                                  {normalizedSt === "Inactivo" && <XCircle className="w-3 h-3 shrink-0" />}
                                  {normalizedSt === "Enfermo / Lesionado" && <HeartPulse className="w-3 h-3 shrink-0" />}
                                  {normalizedSt === "Vacaciones" && <Palmtree className="w-3 h-3 shrink-0" />}
                                  {normalizedSt === "Retiro solicitado" && <Clock className="w-3 h-3 shrink-0" />}
                                  {normalizedSt === "Retirado (Carta de Libertad)" && <FileCheck2 className="w-3 h-3 shrink-0" />}
                                  <span>{normalizedSt}</span>
                                </button>
                                {subDetail && (
                                  <span
                                    className="text-[10px] text-slate-500 dark:text-zinc-400 max-w-[175px] truncate pl-1"
                                    title={subDetail}
                                  >
                                    {subDetail}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </TableCell>

                      {/* Acciones */}
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setStatusModalState({ athlete })}
                            className="text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-500/10 h-7 px-1.5 rounded-lg gap-1 text-xs"
                            title="Gestionar estado (enfermo, vacaciones, retiro) o expedir Carta de Libertad"
                          >
                            <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Estado</span>
                          </Button>
                          {athlete.cartaLibertad?.expedida && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handlePrintExistingCarta(athlete)}
                              className="text-slate-600 dark:text-zinc-300 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 h-7 w-7"
                              title={`Imprimir / Descargar Carta de Libertad ${athlete.cartaLibertad.numeroRadicado || ""}`}
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedAthleteFicha(athlete)}
                            className="text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 h-7 px-1.5 rounded-lg gap-1 text-xs"
                            title="Ver ficha biométrica, EPS y documentos"
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            <span>Ficha</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEditModal(athlete)}
                            className="text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 h-7 px-1.5 rounded-lg gap-1 text-xs"
                            title="Editar datos del deportista"
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" />
                            <span className="hidden xl:inline">Editar</span>
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => setDeleteTarget({ id: athlete.id, name: athlete.name })}
                            className="text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 h-7 w-7"
                            title="Eliminar deportista de Firestore"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Vista Mobile y Tablet: Lista de Tarjetas */}
        <div className="xl:hidden flex flex-col divide-y divide-slate-200 dark:divide-zinc-800">
          {loading ? (
            <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600 dark:text-indigo-400" />
              Cargando deportistas...
            </div>
          ) : filteredAthletes.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">
              No hay deportistas registrados.
            </div>
          ) : (
            filteredAthletes.map((athlete) => {
              const docVal = getAthleteDocumento(athlete);
              const phoneVal = getAthletePhone(athlete);

              return (
                <div key={athlete.id} className="p-4 flex justify-between items-center gap-2 hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition-colors">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(athlete)}
                      className="font-semibold text-slate-900 dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 text-left flex items-center gap-1.5"
                    >
                      <span className="truncate">{athlete.name}</span>
                      <Pencil className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    </button>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                      {athlete.group} • {athlete.age} años
                      {athlete.alturaCm ? ` • ${athlete.alturaCm} cm` : ""}
                      {athlete.pesoKg ? ` • ${athlete.pesoKg} kg` : ""}
                      {docVal ? ` • Doc: ${docVal}` : ""}
                    </p>
                    {phoneVal && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">Tel: {phoneVal}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <Badge variant="default" className="text-[10px]">{athlete.category}</Badge>
                      {athlete.plan && (
                        <Badge variant="secondary" className="text-[10px]">
                          {athlete.plan}
                        </Badge>
                      )}
                      {/* Badge / Botón interactivo de Estado de Pago (Móvil) */}
                      {(() => {
                        const paymentStatus = getAthletePaymentStatus(athlete);
                        const isAlDia = paymentStatus === "al_dia";
                        const isUpdating = updatingPaymentId === athlete.id;

                        return (
                          <button
                            type="button"
                            onClick={() => handleTogglePaymentStatus(athlete)}
                            disabled={isUpdating}
                            title={`Pago: ${isAlDia ? "Al día" : "En mora"}. Toca para cambiar.`}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                              isAlDia
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                                : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
                            } ${isUpdating ? "opacity-60" : ""}`}
                          >
                            {isUpdating ? (
                              <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                            ) : isAlDia ? (
                              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <AlertTriangle className="w-2.5 h-2.5 text-rose-600 dark:text-rose-400" />
                            )}
                            <span>{isAlDia ? "Al día" : "En mora"}</span>
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setSelectedAthleteFicha(athlete)}
                      className="text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 h-8 w-8"
                      title="Ver ficha completa y documentos"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleOpenEditModal(athlete)}
                      className="text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 h-8 w-8"
                      title="Editar deportista"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <button
                      type="button"
                      onClick={() => setStatusModalState({ athlete })}
                      title="Cambiar estado, registrar novedad o expedir Carta de Libertad"
                    >
                      {(() => {
                        const st = normalizeAthleteClubStatus(athlete.status);
                        const meta = getAthleteStatusMeta(st);
                        return (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${meta.badgeClass}`}
                          >
                            <span>{st === "Retirado (Carta de Libertad)" ? "Carta Exp." : st}</span>
                          </span>
                        );
                      })()}
                    </button>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      onClick={() => setDeleteTarget({ id: athlete.id, name: athlete.name })}
                      className="text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 h-8 w-8"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Toast Notification Flotante para Confirmación de Guardado en Firebase */}
      {toast && (
        <div 
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 shadow-lg animate-in fade-in slide-in-from-bottom-5 duration-300 max-w-sm sm:max-w-md"
        >
          <div className={`p-2 rounded-lg shrink-0 ${toast.newStatus === "al_dia" ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400" : "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"}`}>
            {toast.newStatus === "al_dia" ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="flex-1 min-w-0 pr-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              {toast.customMessage ? "Cambios Guardados en Firebase" : "Pago Guardado en Firebase"}
            </p>
            {toast.customMessage ? (
              <p className="text-sm text-slate-900 dark:text-zinc-100 font-medium truncate">{toast.customMessage}</p>
            ) : (
              <p className="text-sm text-slate-900 dark:text-zinc-100 font-medium truncate">
                <span className="font-bold">{toast.athleteName}</span>: ahora está{" "}
                <span className={toast.newStatus === "al_dia" ? "text-emerald-600 dark:text-emerald-400 font-bold" : "text-rose-600 dark:text-rose-400 font-bold"}>
                  {toast.newStatus === "al_dia" ? "Al día" : "En mora"}
                </span>
              </p>
            )}
          </div>
          <button
            onClick={() => setToast(null)}
            className="text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            title="Cerrar notificación"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Modal / Dialog para Confirmar Eliminación */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl w-full max-w-md p-6 shadow-xl relative space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="p-2.5 bg-rose-50 dark:bg-rose-500/10 rounded-lg border border-rose-200 dark:border-rose-500/20">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">¿Eliminar Deportista?</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Esta acción no se puede deshacer.</p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-zinc-300">
              ¿Estás seguro de que deseas eliminar permanentemente a <strong className="text-slate-900 dark:text-zinc-100">{deleteTarget.name}</strong> de Firestore?
            </p>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-zinc-800">
              <Button
                variant="outline"
                onClick={() => setDeleteTarget(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
              >
                {isDeleting ? "Eliminando..." : "Sí, Eliminar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal / Dialog para Crear o Editar Deportista */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl w-full max-w-xl p-6 shadow-xl relative space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                {editingAthlete ? (
                  <>
                    <Pencil className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Editar Datos del Deportista
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Registrar Nuevo Deportista
                  </>
                )}
              </h3>
              <button 
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingAthlete(null);
                }}
                className="text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAthlete} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Nombre Completo *</label>
                  <Input 
                    required
                    placeholder="Ej: Daniel Gómez" 
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Documento de Identidad (TI / CC)</label>
                  <Input 
                    placeholder="Ej: 1093496820" 
                    value={formData.documento}
                    onChange={(e) => setFormData({ ...formData, documento: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Edad *</label>
                  <Input 
                    type="number"
                    min="4"
                    max="99"
                    required
                    placeholder="16" 
                    value={formData.age}
                    onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Altura (cm)</label>
                  <Input 
                    type="number"
                    min="80"
                    max="240"
                    placeholder="168" 
                    value={formData.alturaCm}
                    onChange={(e) => setFormData({ ...formData, alturaCm: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Peso (kg)</label>
                  <Input 
                    type="number"
                    step="0.1"
                    min="15"
                    max="200"
                    placeholder="60.5" 
                    value={formData.pesoKg}
                    onChange={(e) => setFormData({ ...formData, pesoKg: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Categoría</label>
                  <select 
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {OFFICIAL_CLUB_CATEGORY_TAGS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="Pre-Juvenil">Pre-Juvenil</option>
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Estado en Club</label>
                  <select 
                    value={
                      formData.financialStatus === "En mora" && !isExplicitSpecialClubStatus(formData.status)
                        ? "Inactivo"
                        : formData.status
                    }
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as AthleteClubStatus })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-2.5 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {ATHLETE_STATUS_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        disabled={opt.value === "Activo" && formData.financialStatus === "En mora"}
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {formData.financialStatus === "En mora" && !isExplicitSpecialClubStatus(formData.status) && (
                    <span className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 block">
                      En mora → Inactivo automático
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Grupo de Entrenamiento</label>
                  <select 
                    value={formData.group}
                    onChange={(e) => setFormData({ ...formData, group: e.target.value })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {availableGroups.map((gName) => (
                      <option key={gName} value={gName}>
                        {gName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Plan de Pago (Mensualidad)</label>
                  <select 
                    value={formData.plan}
                    onChange={(e) => setFormData({ ...formData, plan: e.target.value })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {PAYMENT_PLANS.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} (${p.prontoPagoPrice / 1000}k pronto pago)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Teléfono / WhatsApp (Para Cobros)</label>
                  <Input 
                    placeholder="3001234567" 
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Correo Electrónico</label>
                  <Input 
                    type="email"
                    placeholder="deportista@gmail.com" 
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>

              {/* Sección Financiera / Cartera */}
              <div className="pt-3 border-t border-slate-200 dark:border-zinc-800">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-2">
                  Estado de Cartera & Mensualidad
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Estado Financiero</label>
                    <select 
                      value={formData.financialStatus}
                      onChange={(e) => {
                        const val = e.target.value as "Al día" | "Pago parcial" | "En mora";
                        setFormData({
                          ...formData,
                          financialStatus: val,
                          estado_pago: val === "Al día" ? "al_dia" : "en_mora",
                          status: val === "En mora" ? "Inactivo" : val === "Al día" ? "Activo" : formData.status
                        });
                      }}
                      className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    >
                      <option value="Al día">Al día</option>
                      <option value="Pago parcial">Pago parcial</option>
                      <option value="En mora">En mora</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Fecha Vencimiento</label>
                    <Input 
                      type="date"
                      value={formData.fechaVencimiento}
                      onChange={(e) => setFormData({ ...formData, fechaVencimiento: e.target.value })}
                      className="text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Saldo Pendiente (COP)</label>
                    <Input 
                      type="number"
                      min="0"
                      step="1000"
                      placeholder="Automático según plan"
                      value={formData.valorPendiente}
                      onChange={(e) => setFormData({ ...formData, valorPendiente: e.target.value })}
                      className="text-xs tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Datos Adicionales de Ficha (Acudiente / EPS) */}
              <div className="pt-3 border-t border-slate-200 dark:border-zinc-800">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-2">
                  Datos de Acudiente / Salud (Opcional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Nombre Acudiente</label>
                    <Input 
                      placeholder="Nombre del acudiente" 
                      value={formData.parentName}
                      onChange={(e) => setFormData({ ...formData, parentName: e.target.value })}
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Tel. Acudiente</label>
                    <Input 
                      placeholder="310..." 
                      value={formData.parentPhone}
                      onChange={(e) => setFormData({ ...formData, parentPhone: e.target.value })}
                      className="text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">EPS</label>
                    <Input 
                      placeholder="Ej: Sura, Sanitas..." 
                      value={formData.eps}
                      onChange={(e) => setFormData({ ...formData, eps: e.target.value })}
                      className="text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Alergias</label>
                    <Input 
                      placeholder="Ninguna o especificar" 
                      value={formData.alergias}
                      onChange={(e) => setFormData({ ...formData, alergias: e.target.value })}
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Talla Uniforme</label>
                    <Input 
                      placeholder="Ej: 12, 14, S, M, L..." 
                      value={formData.talla}
                      onChange={(e) => setFormData({ ...formData, talla: e.target.value })}
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Talla Sudadera / Buzo</label>
                    <Input 
                      placeholder="Ej: 14, S, M, L, XL..." 
                      value={formData.tallaSudadera}
                      onChange={(e) => setFormData({ ...formData, tallaSudadera: e.target.value })}
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Localidad / Dirección</label>
                    <Input 
                      placeholder="Ej: Suba - Calle 140..." 
                      value={formData.localidad || formData.direccion}
                      onChange={(e) => setFormData({ ...formData, localidad: e.target.value })}
                      className="text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-zinc-800">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingAthlete(null);
                  }}
                >
                  Cancelar
                </Button>
                <Button 
                  type="submit" 
                  disabled={submitting}
                >
                  {submitting
                    ? "Guardando cambios..."
                    : editingAthlete
                    ? "Guardar Cambios"
                    : "Guardar en Firestore"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Ficha Completa del Deportista (Datos Biométricos, EPS y Documentos) */}
      {selectedAthleteFicha && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-3xl p-6 shadow-2xl relative space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-zinc-800 pb-3 gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  <span>Ficha Integral del Deportista</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {selectedAthleteFicha.name} • {selectedAthleteFicha.group} ({selectedAthleteFicha.category})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAthleteFicha(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Estado actual, Novedades y Carta de Libertad */}
            {(() => {
              const st = normalizeAthleteClubStatus(selectedAthleteFicha.status);
              const meta = getAthleteStatusMeta(st);
              const carta = selectedAthleteFicha.cartaLibertad;
              return (
                <div className={`p-4 rounded-xl border space-y-3 text-xs bg-slate-50/80 dark:bg-zinc-800/40 ${meta.cardBorderClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider">
                        Estado en el Club:
                      </span>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${meta.badgeClass}`}>
                        {st}
                      </span>
                      {carta?.numeroRadicado && (
                        <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 rounded-md">
                          Radicado: {carta.numeroRadicado}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {carta?.expedida && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handlePrintExistingCarta(selectedAthleteFicha)}
                          className="h-7 text-xs gap-1.5 font-semibold"
                        >
                          <Printer className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>Imprimir Carta de Libertad</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setStatusModalState({ athlete: selectedAthleteFicha })}
                        className="h-7 text-xs bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 font-semibold"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>Gestionar Estado / Carta</span>
                      </Button>
                    </div>
                  </div>

                  {(selectedAthleteFicha.statusReason ||
                    selectedAthleteFicha.statusStartDate ||
                    selectedAthleteFicha.statusExpectedReturnDate ||
                    carta?.expedida ||
                    carta?.solicitada) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-slate-600 dark:text-zinc-300">
                      {selectedAthleteFicha.statusReason && (
                        <p>
                          <span className="text-slate-500 dark:text-zinc-400">Motivo / Observación:</span>{" "}
                          <strong>{selectedAthleteFicha.statusReason}</strong>
                        </p>
                      )}
                      {selectedAthleteFicha.statusStartDate && (
                        <p>
                          <span className="text-slate-500 dark:text-zinc-400">Fecha inicio novedad:</span>{" "}
                          <strong>{formatReadableDateEs(selectedAthleteFicha.statusStartDate)}</strong>
                        </p>
                      )}
                      {selectedAthleteFicha.statusExpectedReturnDate && (
                        <p>
                          <span className="text-slate-500 dark:text-zinc-400">Regreso estimado:</span>{" "}
                          <strong>{formatReadableDateEs(selectedAthleteFicha.statusExpectedReturnDate)}</strong>
                        </p>
                      )}
                      {carta?.fechaExpedicion && (
                        <p>
                          <span className="text-slate-500 dark:text-zinc-400">Carta expedida el:</span>{" "}
                          <strong>{formatReadableDateEs(carta.fechaExpedicion)}</strong>
                          {carta.expedidoPor ? ` por ${carta.expedidoPor}` : ""}
                        </p>
                      )}
                      {carta?.clubDestino && (
                        <p>
                          <span className="text-slate-500 dark:text-zinc-400">Club destino:</span>{" "}
                          <strong>{carta.clubDestino}</strong>
                        </p>
                      )}
                      {carta?.archivoFirmadoDataUrl && (
                        <p>
                          <a
                            href={carta.archivoFirmadoDataUrl}
                            download={carta.archivoFirmadoNombre || "carta_libertad_firmada"}
                            target="_blank"
                            rel="noreferrer"
                            className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            Descargar copia firmada ({carta.archivoFirmadoNombre || "Archivo"}) →
                          </a>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* 1. Datos Personales y Biométricos */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800 space-y-1.5">
                <p className="font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <Activity className="w-4 h-4" />
                  1. Datos Personales & Biométricos
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Documento:</span>{" "}
                  <strong className="font-mono">{getAthleteDocumento(selectedAthleteFicha) || "No registrado"}</strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Edad / F. Nacimiento:</span>{" "}
                  <strong className="tabular-nums">
                    {selectedAthleteFicha.age} años
                    {selectedAthleteFicha.fechaNacimiento ? ` (${selectedAthleteFicha.fechaNacimiento})` : ""}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Altura / Peso / IMC:</span>{" "}
                  <strong className="tabular-nums">
                    {selectedAthleteFicha.alturaCm ? `${selectedAthleteFicha.alturaCm} cm` : "Altura s/d"} •{" "}
                    {selectedAthleteFicha.pesoKg ? `${selectedAthleteFicha.pesoKg} kg` : "Peso s/d"}
                    {selectedAthleteFicha.imc ? ` (IMC ${selectedAthleteFicha.imc})` : ""}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Género:</span>{" "}
                  <strong>{selectedAthleteFicha.genero || "No especificado"}</strong>
                </p>
              </div>

              {/* 2. Salud y EPS */}
              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 space-y-1.5">
                <p className="font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <HeartPulse className="w-4 h-4" />
                  2. Información Médica & EPS
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">EPS:</span>{" "}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {selectedAthleteFicha.eps || "Pendiente de registrar"}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Alergias / Condiciones:</span>{" "}
                  <strong>{selectedAthleteFicha.alergias || "Ninguna"}</strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Certificado EPS / ADRES:</span>{" "}
                  <strong>{selectedAthleteFicha.archivos?.certificadoEpsNombre || "Sin soporte adjunto"}</strong>
                </p>
              </div>

              {/* 3. Contacto y Residencia */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800 space-y-1.5">
                <p className="font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1">
                  3. Ubicación & Acudientes
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Acudiente(s):</span>{" "}
                  <strong>{selectedAthleteFicha.parentName || selectedAthleteFicha.acudientes || "No especificado"}</strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Teléfono / WhatsApp:</span>{" "}
                  <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                    {getAthletePhone(selectedAthleteFicha) || "Sin teléfono"}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Localidad / Barrio:</span>{" "}
                  <strong>
                    {selectedAthleteFicha.localidad || "—"}
                    {selectedAthleteFicha.barrio ? ` / ${selectedAthleteFicha.barrio}` : ""}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Dirección:</span>{" "}
                  <strong>{selectedAthleteFicha.direccion || "No especificada"}</strong>
                </p>
              </div>

              {/* 4. Perfil Deportivo */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800 space-y-1.5">
                <p className="font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1">
                  4. Perfil Deportivo & Plan
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Talla Uniforme:</span>{" "}
                  <strong>{selectedAthleteFicha.talla || "No especificada"}</strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Talla Sudadera / Buzo:</span>{" "}
                  <strong>{selectedAthleteFicha.tallaSudadera || "No especificada"}</strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Experiencia:</span>{" "}
                  <strong>{selectedAthleteFicha.experiencia || "No especificada"}</strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">¿Perteneció a otro club?:</span>{" "}
                  <strong>{selectedAthleteFicha.pertenecioOtroClub || "No"}</strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-zinc-400">Plan:</span>{" "}
                  <strong className="text-indigo-600 dark:text-indigo-400">{selectedAthleteFicha.plan || "Plan Alfa"}</strong>
                </p>
              </div>
            </div>

            {/* 5. Documentos Cargados */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800 space-y-3 text-xs">
              <p className="font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-4 h-4" />
                5. Documentos Verificables Cargados
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  {
                    title: "Certificado EPS / ADRES",
                    name: selectedAthleteFicha.archivos?.certificadoEpsNombre,
                    dataUrl: selectedAthleteFicha.archivos?.certificadoEpsDataUrl,
                    fallback: "Sin soporte EPS"
                  },
                  {
                    title: "Documento (Frente)",
                    name:
                      selectedAthleteFicha.archivos?.documentoIdentidadFrenteNombre ||
                      selectedAthleteFicha.archivos?.documentoIdentidadNombre,
                    dataUrl:
                      selectedAthleteFicha.archivos?.documentoIdentidadFrenteDataUrl ||
                      selectedAthleteFicha.archivos?.documentoIdentidadDataUrl,
                    fallback: "Sin archivo"
                  },
                  {
                    title: "Documento (Reverso)",
                    name: selectedAthleteFicha.archivos?.documentoIdentidadReversoNombre,
                    dataUrl: selectedAthleteFicha.archivos?.documentoIdentidadReversoDataUrl,
                    fallback: "Sin archivo"
                  },
                  {
                    title: "Foto Tipo Documento",
                    name: selectedAthleteFicha.archivos?.fotoTipoDocumentoNombre,
                    dataUrl: selectedAthleteFicha.archivos?.fotoTipoDocumentoDataUrl,
                    fallback: "Sin foto"
                  },
                  {
                    title: "Carta de Libertad",
                    name: selectedAthleteFicha.archivos?.cartaLibertadNombre,
                    dataUrl: selectedAthleteFicha.archivos?.cartaLibertadDataUrl,
                    fallback: "No aplica"
                  }
                ].map((docItem) => (
                  <div
                    key={docItem.title}
                    className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-2"
                  >
                    <p className="font-semibold text-slate-900 dark:text-zinc-100">{docItem.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {docItem.name || docItem.fallback}
                    </p>
                    {docItem.dataUrl && (
                      <div className="space-y-1.5">
                        {docItem.dataUrl.startsWith("data:image/") && (
                          <img
                            src={docItem.dataUrl}
                            alt={docItem.title}
                            className="w-16 h-16 object-cover rounded-lg border border-slate-200 dark:border-zinc-700"
                          />
                        )}
                        <a
                          href={docItem.dataUrl}
                          download={docItem.dataUrl.startsWith("data:") ? (docItem.name || docItem.title) : undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {docItem.dataUrl.startsWith("http") ? "Abrir en Drive →" : "Ver / Descargar →"}
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const target = selectedAthleteFicha;
                  setSelectedAthleteFicha(null);
                  handleOpenEditModal(target);
                }}
              >
                <Pencil className="w-3.5 h-3.5 mr-1.5" />
                Editar Datos
              </Button>
              <Button type="button" onClick={() => setSelectedAthleteFicha(null)}>
                Cerrar Ficha
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dedicado de Estado, Novedades (Enfermo / Vacaciones) y Carta de Libertad */}
      {statusModalState && (
        <AthleteStatusModal
          athlete={statusModalState.athlete}
          allAthletes={athletes}
          actorName={actorName}
          prefill={statusModalState.prefill}
          onClose={() => setStatusModalState(null)}
          onSaveStatus={(updates) => handleSaveAthleteStatus(statusModalState.athlete, updates)}
        />
      )}

      {/* Modal de Importación Global CSV (Solo Deportistas) */}
      {isCsvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                    Cargar Información Global de Deportistas (CSV)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Importa exclusivamente deportistas y sus datos propios (documento, biometría, grupo, plan, pago, contacto, acudiente, EPS y ubicación). Compatible con Excel (coma o punto y coma).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCsvModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Paso 1: Plantilla y Selector de Archivo */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    1. Descarga la plantilla oficial (opcional)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                    Incluye las 28 columnas exclusivas de deportistas listas para abrir y llenar en Excel o Google Sheets.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={downloadAthletesCsvTemplate}
                    className="text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" />
                    Descargar plantilla CSV
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleExportAthletesCsv}
                    className="text-xs"
                  >
                    Exportar actuales ({athletes.length})
                  </Button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border-2 border-dashed border-indigo-300 dark:border-indigo-500/40 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    2. Selecciona tu archivo .CSV de deportistas
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                    {csvFileName ? (
                      <>
                        Archivo cargado: <strong className="text-indigo-700 dark:text-indigo-300">{csvFileName}</strong>
                      </>
                    ) : (
                      "Acepta archivos .csv guardados desde Excel o Google Sheets (con , o ;)."
                    )}
                  </p>
                </div>
                <div>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv,application/vnd.ms-excel"
                    onChange={handleCsvFileSelected}
                    className="hidden"
                    id="athletes-csv-file-input"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => csvInputRef.current?.click()}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1.5" />
                    {csvFileName ? "Elegir otro archivo CSV" : "Seleccionar archivo CSV"}
                  </Button>
                </div>
              </div>
            </div>

            {/* Paso 2: Modo de Importación */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                3. ¿Cómo deseas aplicar esta carga en el sistema?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setCsvImportMode("merge")}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    csvImportMode === "merge"
                      ? "bg-indigo-50/80 dark:bg-indigo-500/15 border-indigo-500 ring-1 ring-indigo-500"
                      : "bg-slate-50/60 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 hover:border-indigo-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                      Combinar sin duplicados
                    </span>
                    {csvImportMode === "merge" && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1">
                    Conserva los deportistas actuales, actualiza coincidencias (por documento o nombre) y agrega los nuevos.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setCsvImportMode("replace")}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    csvImportMode === "replace"
                      ? "bg-amber-50/80 dark:bg-amber-500/15 border-amber-500 ring-1 ring-amber-500"
                      : "bg-slate-50/60 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 hover:border-amber-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                      Reemplazar deportistas de prueba
                    </span>
                    {csvImportMode === "replace" && <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1">
                    Oculta/elimina los deportistas de ejemplo y deja únicamente los deportistas de este archivo CSV en toda la app.
                  </p>
                </button>
              </div>
            </div>

            {/* Paso 3: Vista Previa y Validación del CSV */}
            {csvParseResult && (
              <div className="space-y-3 rounded-xl border border-slate-200 dark:border-zinc-800 p-4 bg-slate-50/70 dark:bg-zinc-950/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className={
                        csvParseResult.records.length > 0
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                          : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30"
                      }
                    >
                      {csvParseResult.records.length} deportista(s) listo(s)
                    </Badge>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Columnas reconocidas: {csvParseResult.detectedHeaders.length} (separador:{" "}
                      <code className="font-mono font-bold">
                        {csvParseResult.delimiter === "\t" ? "TAB" : csvParseResult.delimiter}
                      </code>
                      )
                    </span>
                  </div>
                </div>

                {csvParseResult.warnings.length > 0 && (
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                    {csvParseResult.warnings.slice(0, 5).map((w, i) => (
                      <p key={i}>• {w}</p>
                    ))}
                    {csvParseResult.warnings.length > 5 && (
                      <p className="opacity-80">...y {csvParseResult.warnings.length - 5} aviso(s) más.</p>
                    )}
                  </div>
                )}

                {csvParseResult.ignoredHeaders.length > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Columnas ignoradas (no corresponden a campos de deportista):{" "}
                    <span className="font-mono">{csvParseResult.ignoredHeaders.join(", ")}</span>
                  </p>
                )}

                {csvParseResult.records.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-100 dark:bg-zinc-800/80 text-slate-600 dark:text-zinc-300">
                        <tr>
                          <th className="px-2.5 py-2 font-semibold">Nombre</th>
                          <th className="px-2.5 py-2 font-semibold">Documento</th>
                          <th className="px-2.5 py-2 font-semibold">Edad</th>
                          <th className="px-2.5 py-2 font-semibold">Grupo</th>
                          <th className="px-2.5 py-2 font-semibold">Plan</th>
                          <th className="px-2.5 py-2 font-semibold">Teléfono</th>
                          <th className="px-2.5 py-2 font-semibold">Pago</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-zinc-800">
                        {csvParseResult.records.slice(0, 8).map((rec, i) => (
                          <tr key={i} className="text-slate-700 dark:text-zinc-200">
                            <td className="px-2.5 py-1.5 font-medium">{rec.name}</td>
                            <td className="px-2.5 py-1.5 font-mono">{rec.documento || "—"}</td>
                            <td className="px-2.5 py-1.5 tabular-nums">{rec.age}</td>
                            <td className="px-2.5 py-1.5">{rec.group}</td>
                            <td className="px-2.5 py-1.5">{rec.plan}</td>
                            <td className="px-2.5 py-1.5 font-mono">{rec.phone || "—"}</td>
                            <td className="px-2.5 py-1.5">{rec.financialStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {csvParseResult.records.length > 8 && (
                      <p className="px-3 py-1.5 text-[11px] text-slate-500 dark:text-zinc-400 border-t border-slate-200 dark:border-zinc-800">
                        Mostrando 8 de {csvParseResult.records.length} deportistas detectados.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
              {isDemoAthletesSuppressed() ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    if (!confirm("¿Deseas restaurar la base oficial de 239 deportistas reales del Club SOUL?")) return;
                    setDemoAthletesSuppressed(false);
                    window.dispatchEvent(new Event("soul-athletes-updated"));
                    setIsCsvModalOpen(false);
                    showToast("Deportistas", "al_dia", "Base oficial de deportistas reales restaurada.");
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200"
                >
                  <Database className="w-3.5 h-3.5 mr-1.5" />
                  Restaurar base oficial (Excel)
                </Button>
              ) : (
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                  Respaldo seguro creado antes de importar.
                </span>
              )}

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCsvModalOpen(false)}
                  disabled={isImportingCsv}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={isImportingCsv || !csvParseResult || csvParseResult.records.length === 0}
                  onClick={handleConfirmCsvImport}
                  className={
                    csvImportMode === "replace"
                      ? "bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                  }
                >
                  {isImportingCsv
                    ? "Importando deportistas..."
                    : csvParseResult && csvParseResult.records.length > 0
                    ? `Importar ${csvParseResult.records.length} deportista(s)`
                    : "Importar CSV"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
