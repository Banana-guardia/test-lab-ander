import { useState, useEffect, useMemo } from "react";
import {
  db,
  auth,
  mergeCoachesData,
  mergeAthletesData,
  mergeGroupsData,
  resolveCoachAssignedGroups,
  saveGroupToDatabase,
  deleteGroupFromDatabase,
  saveAthleteToDatabase,
  isAthleteInMora,
  purgeLegacyDemoGroupsAndSyncOfficialGroups,
  type UnifiedGroup,
  type UnifiedAthlete
} from "@/lib/firebase";
import { collection, onSnapshot } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { OFFICIAL_CLUB_CATEGORY_TAGS } from "@/lib/clubCategories";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Plus,
  Users,
  MapPin,
  Trash2,
  Search,
  RefreshCw,
  X,
  Database,
  CalendarDays,
  AlertTriangle,
  Eye,
  UserCheck,
  ClipboardCheck,
  Pencil,
  UserPlus,
  UserMinus,
  Megaphone,
  Copy,
  Check,
  Download,
  ExternalLink,
  ShieldCheck,
  MessageSquare
} from "lucide-react";
import { seedInitialDataIfEmpty } from "@/lib/seedData";
import { useAuthStore } from "@/store/authStore";
import { Link } from "react-router-dom";

export type Group = UnifiedGroup;

type GroupMessageTemplateId = "cobro" | "torneo" | "invitacion" | "entrenamiento";

interface GroupMessageTemplate {
  id: GroupMessageTemplateId;
  label: string;
  badge: string;
  defaultAudience: "todos" | "mora" | "activos";
  body: string;
}

const GROUP_MESSAGE_TEMPLATES: GroupMessageTemplate[] = [
  {
    id: "cobro",
    label: "Recordatorio de Cobro",
    badge: "Cartera",
    defaultAudience: "mora",
    body:
      "Hola {nombre}, te saludamos desde el Club de Voleibol SOUL 🏐.\n\nTe recordamos actualizar tu mensualidad del grupo *{grupo}* para mantener tu cupo activo y habilitado en cancha.\n\nPuedes consultar tu saldo y realizar tu pago en nuestro portal oficial (/pagos) y enviar el comprobante a tesorería. ¡Gracias por ser parte de #EstiloSOUL!"
  },
  {
    id: "torneo",
    label: "Convocatoria a Torneo",
    badge: "Torneo",
    defaultAudience: "activos",
    body:
      "🏆 *CONVOCATORIA OFICIAL DE TORNEO — CLUB SOUL*\n\nHola {nombre}, el grupo *{grupo}* está convocado a nuestro próximo torneo.\n📍 Sede: {sede}\n📅 Horario base: {horario}\n\nPor favor confirma tu asistencia y ten lista tu indumentaria oficial. ¡Vamos con toda #EstiloSOUL! 🏐🔥"
  },
  {
    id: "invitacion",
    label: "Invitación / Evento",
    badge: "Evento",
    defaultAudience: "todos",
    body:
      "🎉 *INVITACIÓN ESPECIAL — CLUB DE VOLEIBOL SOUL*\n\nHola {nombre}, te invitamos junto a tus compañeros del grupo *{grupo}* a nuestra próxima actividad especial del club.\n📍 Lugar: {sede}\n\nConfírmanos tu participación por este medio. ¡Te esperamos! 🏐✨"
  },
  {
    id: "entrenamiento",
    label: "Aviso de Entrenamiento",
    badge: "Cancha",
    defaultAudience: "todos",
    body:
      "📣 *AVISO DE ENTRENAMIENTO — GRUPO {grupo}*\n\nHola {nombre}, te recordamos nuestra próxima sesión de entrenamiento:\n📍 Sede: {sede}\n⏰ Horario: {horario}\n\nRecuerda llegar 10 minutos antes con hidratación y uniforme completo. ¡Nos vemos en cancha! 🏐"
  }
];

function sanitizePhoneColombia(raw?: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10 && digits.startsWith("3")) return `57${digits}`;
  if (digits.length === 12 && digits.startsWith("57")) return digits;
  return digits;
}

function personalizeGroupMessage(
  template: string,
  student: UnifiedAthlete,
  group: UnifiedGroup
): string {
  return template
    .replace(/\{nombre\}/gi, student.name || "Deportista")
    .replace(/\{grupo\}/gi, group.name || "Club SOUL")
    .replace(/\{sede\}/gi, group.location || "Sede SOUL")
    .replace(/\{horario\}/gi, group.schedule || "Horario habitual")
    .replace(/\{entrenador\}/gi, group.coach || "Cuerpo Técnico SOUL");
}

export default function Groups() {
  const { user, role } = useAuthStore();
  const isCoach = role === "coach";
  const canManageGroups = !isCoach;

  const [fsGroups, setFsGroups] = useState<any[]>([]);
  const [fsCoaches, setFsCoaches] = useState<any[]>([]);
  const [fsAthletes, setFsAthletes] = useState<any[]>([]);
  const [localRefreshTick, setLocalRefreshTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [coachScope, setCoachScope] = useState<"assigned" | "all">("assigned");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modal Crear / Editar Grupo
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<UnifiedGroup | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Modal Lista y Gestión de Alumnos del Grupo
  const [rosterGroupName, setRosterGroupName] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState("");
  const [addAthleteQuery, setAddAthleteQuery] = useState("");
  const [updatingAthleteId, setUpdatingAthleteId] = useState<string | null>(null);

  // Modal Panel de Mensajes Masivos por Grupo (Modo Seguro: sin disparo automático del bot)
  const [messagingGroup, setMessagingGroup] = useState<UnifiedGroup | null>(null);
  const [messageTemplateId, setMessageTemplateId] = useState<GroupMessageTemplateId>("entrenamiento");
  const [messageText, setMessageText] = useState<string>(GROUP_MESSAGE_TEMPLATES[3].body);
  const [audienceFilter, setAudienceFilter] = useState<"todos" | "activos" | "mora">("todos");
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<Set<string>>(new Set());
  const [copiedFeedback, setCopiedFeedback] = useState<"phones" | "message" | null>(null);

  // Diálogo de Eliminación
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form State (Crear / Editar Grupo)
  const [formData, setFormData] = useState({
    name: "",
    category: "Iniciación",
    coach: "Ana López",
    location: "Parque del Country Sur",
    schedule: "Lun & Mié 4:00 PM – 5:30 PM",
    athletes: "20"
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4500);
  };

  // Listeners en tiempo real de grupos, entrenadores y deportistas (con respaldo híbrido automático)
  useEffect(() => {
    let latestFsGroups: any[] = [];
    let hasReceivedGroupsSnapshot = false;

    const triggerOfficialGroupsSync = () => {
      if (!auth.currentUser || !hasReceivedGroupsSnapshot) return;
      purgeLegacyDemoGroupsAndSyncOfficialGroups(latestFsGroups)
        .then((res) => {
          if (res.purged > 0 || res.synced > 0) {
            showToast(
              `Categorías oficiales sincronizadas (${res.synced} creadas, ${res.purged} grupos anteriores descartados).`
            );
          }
        })
        .catch(() => {});
    };

    const unsubGroups = onSnapshot(
      collection(db, "groups"),
      (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() });
        });
        latestFsGroups = list;
        hasReceivedGroupsSnapshot = true;
        setFsGroups(list);
        setLoading(false);
        triggerOfficialGroupsSync();
      },
      () => {
        setLoading(false);
      }
    );

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        triggerOfficialGroupsSync();
      }
    });

    const unsubCoaches = onSnapshot(
      collection(db, "coaches"),
      (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() });
        });
        setFsCoaches(list);
      },
      () => {}
    );

    const unsubAthletes = onSnapshot(
      collection(db, "athletes"),
      (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() });
        });
        setFsAthletes(list);
      },
      () => {}
    );

    const handleSyncEvent = () => setLocalRefreshTick((t) => t + 1);
    window.addEventListener("soul-groups-updated", handleSyncEvent);
    window.addEventListener("soul-athletes-updated", handleSyncEvent);

    return () => {
      unsubGroups();
      unsubAuth();
      unsubCoaches();
      unsubAthletes();
      window.removeEventListener("soul-groups-updated", handleSyncEvent);
      window.removeEventListener("soul-athletes-updated", handleSyncEvent);
    };
  }, []);

  // Unificar datos de entrenadores, deportistas y grupos
  const allCoaches = useMemo(() => mergeCoachesData(fsCoaches), [fsCoaches, localRefreshTick]);
  const allAthletes = useMemo(() => mergeAthletesData(fsAthletes), [fsAthletes, localRefreshTick]);
  const allGroups = useMemo(
    () => mergeGroupsData(fsGroups, allCoaches, allAthletes),
    [fsGroups, allCoaches, allAthletes, localRefreshTick]
  );

  // Resolver grupos asignados al entrenador actual
  const { assignedGroups, assignedGroupNames } = useMemo(
    () => resolveCoachAssignedGroups(user, allCoaches, allGroups),
    [user, allCoaches, allGroups]
  );

  // Lista base según rol y filtro del entrenador
  const activeGroupsList = useMemo(() => {
    if (!isCoach) return allGroups;
    return coachScope === "assigned" ? assignedGroups : allGroups;
  }, [isCoach, coachScope, assignedGroups, allGroups]);

  // Abrir Modal Crear Grupo
  const handleOpenCreateGroupModal = () => {
    setEditingGroup(null);
    setFormData({
      name: "",
      category: "Iniciación",
      coach: allCoaches[0]?.name || "Ana López",
      location: "Parque del Country Sur",
      schedule: "Lun & Mié 4:00 PM – 5:30 PM",
      athletes: "20"
    });
    setIsModalOpen(true);
  };

  // Abrir Modal Editar Grupo (incluye editar nombre con propagación automática a deportistas)
  const handleOpenEditGroupModal = (group: UnifiedGroup) => {
    setEditingGroup(group);
    setFormData({
      name: group.name,
      category: group.category || "Iniciación",
      coach: group.coach || "Por asignar",
      location: group.location || "Parque del Country Sur",
      schedule: group.schedule || "Horario por definir",
      athletes: String(group.studentsList.length || group.athletes || 20)
    });
    setIsModalOpen(true);
  };

  // Guardar Grupo (Crear o Editar)
  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formData.name.trim();
    if (!cleanName) return;

    setSubmitting(true);
    try {
      const result = await saveGroupToDatabase(
        {
          name: cleanName,
          category: formData.category,
          coach: formData.coach.trim(),
          location: formData.location.trim(),
          schedule: formData.schedule.trim(),
          athletes: parseInt(formData.athletes, 10) || 0
        },
        editingGroup ? { id: editingGroup.id, name: editingGroup.name } : null,
        allAthletes
      );

      setLocalRefreshTick((t) => t + 1);
      setIsModalOpen(false);
      setEditingGroup(null);

      if (result.renamedFrom) {
        showToast(
          `Grupo renombrado de "${result.renamedFrom}" a "${cleanName}" (${result.movedAthletesCount} deportista(s) actualizados).`
        );
      } else if (editingGroup) {
        showToast(`Grupo "${cleanName}" actualizado correctamente.`);
      } else {
        showToast(`Grupo "${cleanName}" creado correctamente.`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Confirmar y Eliminar Grupo
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      await deleteGroupFromDatabase(deleteTarget);
      setLocalRefreshTick((t) => t + 1);
      showToast(`Grupo "${deleteTarget.name}" eliminado.`);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSeed = async () => {
    setLoading(true);
    await seedInitialDataIfEmpty(true);
    setLocalRefreshTick((t) => t + 1);
    setLoading(false);
  };

  // Abrir Modal de Alumnos del Grupo
  const handleOpenRoster = (group: UnifiedGroup) => {
    setRosterGroupName(group.name);
    setRosterSearch("");
    setAddAthleteQuery("");
  };

  const activeRosterGroup: UnifiedGroup | null = useMemo(() => {
    if (!rosterGroupName) return null;
    return (
      allGroups.find(
        (g) => g.name.trim().toLowerCase() === rosterGroupName.trim().toLowerCase()
      ) || null
    );
  }, [rosterGroupName, allGroups]);

  const currentRosterStudents: UnifiedAthlete[] = useMemo(() => {
    if (!activeRosterGroup) return [];
    const q = rosterSearch.trim().toLowerCase();
    const list = activeRosterGroup.studentsList || [];
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        String(s.documento || "").toLowerCase().includes(q)
    );
  }, [activeRosterGroup, rosterSearch]);

  // Deportistas del club disponibles para agregar a este grupo
  const availableAthletesToAdd: UnifiedAthlete[] = useMemo(() => {
    if (!activeRosterGroup) return [];
    const q = addAthleteQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const currentGroupLower = activeRosterGroup.name.trim().toLowerCase();
    return allAthletes
      .filter((a) => (a.group || "").trim().toLowerCase() !== currentGroupLower)
      .filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          String(a.documento || "").toLowerCase().includes(q) ||
          (a.group || "").toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [activeRosterGroup, addAthleteQuery, allAthletes]);

  // Asignar / mover / quitar deportista de un grupo directamente
  const handleAssignAthleteToGroup = async (athlete: UnifiedAthlete, targetGroupName: string) => {
    try {
      setUpdatingAthleteId(athlete.id);
      await saveAthleteToDatabase(
        {
          ...athlete,
          group: targetGroupName
        },
        { id: athlete.id, documento: athlete.documento, name: athlete.name }
      );
      setLocalRefreshTick((t) => t + 1);
      setAddAthleteQuery("");
      showToast(
        targetGroupName === "Sin asignar"
          ? `${athlete.name} fue retirado del grupo.`
          : `${athlete.name} ahora pertenece al grupo "${targetGroupName}".`
      );
    } finally {
      setUpdatingAthleteId(null);
    }
  };

  // Abrir Panel de Mensajería Masiva por Grupo
  const handleOpenMessagingPanel = (group: UnifiedGroup) => {
    const defaultTpl = GROUP_MESSAGE_TEMPLATES[3];
    setMessagingGroup(group);
    setMessageTemplateId(defaultTpl.id);
    setMessageText(defaultTpl.body);
    setAudienceFilter("todos");
    setSelectedRecipientIds(new Set(group.studentsList.map((s) => s.id)));
    setCopiedFeedback(null);
  };

  const activeMessagingGroup: UnifiedGroup | null = useMemo(() => {
    if (!messagingGroup) return null;
    return (
      allGroups.find(
        (g) => g.name.trim().toLowerCase() === messagingGroup.name.trim().toLowerCase()
      ) || messagingGroup
    );
  }, [messagingGroup, allGroups]);

  const filteredMessagingRecipients: UnifiedAthlete[] = useMemo(() => {
    if (!activeMessagingGroup) return [];
    return activeMessagingGroup.studentsList.filter((s) => {
      const inMora = isAthleteInMora(s) || String(s.status || "").toLowerCase() === "inactivo";
      if (audienceFilter === "mora") return inMora;
      if (audienceFilter === "activos") return !inMora;
      return true;
    });
  }, [activeMessagingGroup, audienceFilter]);

  const selectedMessagingRecipients: UnifiedAthlete[] = useMemo(() => {
    return filteredMessagingRecipients.filter((s) => selectedRecipientIds.has(s.id));
  }, [filteredMessagingRecipients, selectedRecipientIds]);

  const handleSelectTemplate = (tpl: GroupMessageTemplate) => {
    setMessageTemplateId(tpl.id);
    setMessageText(tpl.body);
    setAudienceFilter(tpl.defaultAudience);
    if (activeMessagingGroup) {
      const matching = activeMessagingGroup.studentsList.filter((s) => {
        const inMora = isAthleteInMora(s) || String(s.status || "").toLowerCase() === "inactivo";
        if (tpl.defaultAudience === "mora") return inMora;
        if (tpl.defaultAudience === "activos") return !inMora;
        return true;
      });
      setSelectedRecipientIds(new Set(matching.map((s) => s.id)));
    }
  };

  const handleToggleRecipient = (id: string) => {
    setSelectedRecipientIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyPhones = () => {
    const phones = selectedMessagingRecipients
      .map((s) => s.phone || s.telefono || "")
      .filter(Boolean);
    if (phones.length === 0) return;
    navigator.clipboard.writeText(phones.join(", "));
    setCopiedFeedback("phones");
    setTimeout(() => setCopiedFeedback(null), 2500);
  };

  const handleCopyMessageTemplate = () => {
    if (!activeMessagingGroup) return;
    const sampleStudent = selectedMessagingRecipients[0] || {
      id: "",
      name: "Deportista",
      group: activeMessagingGroup.name
    } as UnifiedAthlete;
    navigator.clipboard.writeText(
      personalizeGroupMessage(messageText, sampleStudent, activeMessagingGroup)
    );
    setCopiedFeedback("message");
    setTimeout(() => setCopiedFeedback(null), 2500);
  };

  const handleDownloadBroadcastCsv = () => {
    if (!activeMessagingGroup || selectedMessagingRecipients.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = ["grupo", "deportista", "documento", "telefono", "estado", "mensaje_personalizado"];
    const rows = selectedMessagingRecipients.map((s) => [
      activeMessagingGroup.name,
      s.name,
      s.documento || "",
      s.phone || s.telefono || "",
      s.financialStatus || s.status || "Activo",
      personalizeGroupMessage(messageText, s, activeMessagingGroup)
    ]);
    const csv = `\uFEFF${[headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mensajes_${activeMessagingGroup.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`CSV de envío descargado con ${selectedMessagingRecipients.length} destinatario(s).`);
  };

  const filteredGroups = activeGroupsList.filter(
    (g) =>
      (g.name?.toLowerCase() || "").includes(searchTerm.toLowerCase()) ||
      (g.coach?.toLowerCase() || "").includes(searchTerm.toLowerCase()) ||
      (g.location?.toLowerCase() || "").includes(searchTerm.toLowerCase()) ||
      g.studentsList.some((s) => s.name.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const inputFieldClass =
    "w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors";

  return (
    <div className="space-y-5 sm:space-y-6 pb-8 max-w-7xl mx-auto">
      {/* Toast flotante */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 bg-emerald-950 border border-emerald-500/50 text-emerald-100 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-bottom-5"
        >
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Cabecera Simplificada */}
      <div className="agy-card p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
                {isCoach ? "Mis Grupos y Deportistas" : "Grupos"}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/20 tabular-nums">
                {activeGroupsList.length} {activeGroupsList.length === 1 ? "grupo" : "grupos"}
              </span>
            </div>
            <p className="text-slate-500 dark:text-zinc-400 mt-0.5 text-xs sm:text-sm">
              {isCoach
                ? "Categorías, horarios asignados y deportistas inscritos en cada uno de tus grupos."
                : "Crea y edita nombres de grupos, gestiona qué deportistas están en cada uno y prepara mensajes masivos."}
            </p>
          </div>
        </div>

        {isCoach ? (
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-800 p-1 rounded-lg border border-slate-200/80 dark:border-zinc-700 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setCoachScope("assigned")}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                coachScope === "assigned"
                  ? "bg-white dark:bg-zinc-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              Mis Grupos ({assignedGroups.length})
            </button>
            <button
              type="button"
              onClick={() => setCoachScope("all")}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                coachScope === "all"
                  ? "bg-white dark:bg-zinc-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              Todos ({allGroups.length})
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {allGroups.length === 0 && !loading && (
              <Button variant="outline" onClick={handleSeed} className="rounded-lg text-xs">
                <Database className="w-4 h-4 mr-2" />
                Cargar Base
              </Button>
            )}

            <Button
              onClick={handleOpenCreateGroupModal}
              className="bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-semibold rounded-lg shadow-sm w-full sm:w-auto h-10 px-4"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Crear Grupo
            </Button>
          </div>
        )}
      </div>

      {/* Barra de Búsqueda */}
      <div className="agy-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            placeholder="Buscar por grupo, deportista, entrenador o sede..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`${inputFieldClass} pl-9`}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              className="absolute right-3 top-3 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
              aria-label="Limpiar búsqueda"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-2 shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>
            {filteredGroups.length}{" "}
            {filteredGroups.length === 1 ? "grupo visible" : "grupos visibles"} • Sincronizado
          </span>
        </div>
      </div>

      {/* Cuadrícula de Tarjetas de Grupos */}
      {loading ? (
        <div className="agy-card p-12 text-center text-slate-500 dark:text-zinc-400 text-sm">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto mb-2.5 text-indigo-500" />
          Cargando grupos y deportistas...
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="agy-card p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-400 dark:text-zinc-500">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
              No se encontraron grupos
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              {searchTerm
                ? "Prueba con otro término de búsqueda o limpia el filtro."
                : "Aún no hay grupos creados en este apartado."}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredGroups.map((group) => {
            const isAssignedToMe = assignedGroupNames.some(
              (gName) => gName.trim().toLowerCase() === group.name.trim().toLowerCase()
            );
            const previewStudents = group.studentsList.slice(0, 3);
            const extraStudentsCount = Math.max(0, group.studentsList.length - previewStudents.length);

            return (
              <div
                key={group.id}
                className="agy-card agy-card-interactive p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                {/* Parte superior: Título, categoría, contador, editar y borrar */}
                <div className="space-y-4 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-zinc-100 leading-snug break-words">
                          {group.name}
                        </h3>
                        {isCoach && isAssignedToMe && (
                          <Badge variant="success" className="text-[10px] whitespace-nowrap">
                            Mi Grupo
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/20 bg-indigo-50 dark:bg-indigo-500/10 text-[11px] font-semibold whitespace-nowrap"
                        >
                          {group.category}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-zinc-300 bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap">
                          <Users className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          {group.studentsList.length}{" "}
                          {group.studentsList.length === 1 ? "deportista" : "deportistas"}
                        </span>
                      </div>
                    </div>

                    {canManageGroups && (
                      <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenEditGroupModal(group)}
                          className="text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 h-8 w-8"
                          title="Editar nombre, categoría, profesor u horario del grupo"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget({ id: group.id, name: group.name })}
                          className="text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 h-8 w-8"
                          title="Eliminar grupo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Información operativa del grupo */}
                  <div className="agy-surface-subtle p-3.5 space-y-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">Entrenador:</span>
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400 truncate ml-auto">
                        {group.coach}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">Sede:</span>
                      <span className="font-medium text-slate-700 dark:text-zinc-200 truncate ml-auto">
                        {group.location}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <CalendarDays className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
                      <span className="text-slate-500 dark:text-zinc-400 shrink-0">Horario:</span>
                      <span className="font-medium text-slate-700 dark:text-zinc-200 truncate ml-auto">
                        {group.schedule}
                      </span>
                    </div>
                  </div>

                  {/* Vista previa de deportistas inscritos */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Deportistas en el grupo
                    </p>
                    {previewStudents.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {previewStudents.map((student) => (
                          <span
                            key={student.id || student.name}
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-200 border border-slate-200/80 dark:border-zinc-700/80 max-w-full truncate"
                          >
                            {student.name}
                          </span>
                        ))}
                        {extraStudentsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenRoster(group)}
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors"
                          >
                            +{extraStudentsCount} más
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs italic text-slate-400 dark:text-zinc-500">
                        Sin deportistas asignados aún
                      </p>
                    )}
                  </div>
                </div>

                {/* Pie de tarjeta: Acciones principales */}
                <div className="pt-3.5 border-t border-slate-200/70 dark:border-zinc-800 flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenRoster(group)}
                    className="flex-1 text-xs h-9 gap-1.5 rounded-lg font-semibold"
                    title="Ver y gestionar la lista de deportistas del grupo"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>Alumnos ({group.studentsList.length})</span>
                  </Button>

                  {canManageGroups && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenMessagingPanel(group)}
                      className="text-xs h-9 px-2.5 gap-1.5 rounded-lg font-semibold border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                      title="Abrir panel de mensajes masivos (cobros, torneos, invitaciones)"
                    >
                      <Megaphone className="w-3.5 h-3.5 shrink-0" />
                      <span>Mensajes</span>
                    </Button>
                  )}

                  <Link
                    to={`/attendance?group=${encodeURIComponent(group.name)}`}
                    className="flex-1"
                  >
                    <Button
                      size="sm"
                      className="w-full text-xs h-9 gap-1.5 rounded-lg font-semibold"
                      title="Tomar asistencia a este grupo"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Asistencia</span>
                    </Button>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Confirmar Eliminación */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="agy-card w-full max-w-md p-6 relative space-y-4">
            <div className="flex items-center gap-3 text-rose-500">
              <div className="p-2.5 bg-rose-500/10 rounded-xl border border-rose-500/20">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">¿Eliminar Grupo?</h3>
                <p className="text-xs text-slate-500">Esta acción no se puede deshacer.</p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300">
              ¿Estás seguro de que deseas eliminar permanentemente el grupo{" "}
              <strong className="text-slate-900 dark:text-white">{deleteTarget.name}</strong>?
            </p>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl text-xs"
              >
                Cancelar
              </Button>
              <Button
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs"
              >
                {isDeleting ? "Eliminando..." : "Sí, Eliminar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Grupo */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="agy-card w-full max-w-lg p-5 sm:p-6 relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {editingGroup ? (
                  <Pencil className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                ) : (
                  <Plus className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                )}
                {editingGroup ? `Editar Grupo: ${editingGroup.name}` : "Crear Nuevo Grupo"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingGroup(null);
                }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGroup} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Nombre del Grupo *
                </label>
                <input
                  required
                  placeholder="Ej: Iniciación Mixta / Fundamentación U15 / Tecnificación Femenina"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className={inputFieldClass}
                />
                {editingGroup && formData.name.trim() && formData.name.trim() !== editingGroup.name && (
                  <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-1">
                    Al cambiar el nombre, los {editingGroup.studentsList.length} deportista(s) de este grupo se actualizarán automáticamente al nuevo nombre.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                    Categoría / Nivel
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className={inputFieldClass}
                  >
                    {OFFICIAL_CLUB_CATEGORY_TAGS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="Pre-Juvenil">Pre-Juvenil</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                    Capacidad / Cupo
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="20"
                    value={formData.athletes}
                    onChange={(e) => setFormData({ ...formData, athletes: e.target.value })}
                    className={inputFieldClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                    Entrenador Encargado
                  </label>
                  <input
                    required
                    list="soul-coaches-datalist"
                    placeholder="Nombre del entrenador"
                    value={formData.coach}
                    onChange={(e) => setFormData({ ...formData, coach: e.target.value })}
                    className={inputFieldClass}
                  />
                  <datalist id="soul-coaches-datalist">
                    {allCoaches.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                    Sede / Cancha
                  </label>
                  <input
                    required
                    placeholder="Ej: Sede Norte"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className={inputFieldClass}
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Horario de Entrenamiento
                </label>
                <input
                  required
                  placeholder="Ej: Lun-Mié-Vie 18:00"
                  value={formData.schedule}
                  onChange={(e) => setFormData({ ...formData, schedule: e.target.value })}
                  className={inputFieldClass}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingGroup(null);
                  }}
                  className="rounded-xl text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold"
                >
                  {submitting
                    ? "Guardando..."
                    : editingGroup
                    ? "Guardar Cambios"
                    : "Crear Grupo"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Lista y Edición de Deportistas del Grupo */}
      {activeRosterGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="agy-card max-w-2xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 relative space-y-4">
            <button
              type="button"
              onClick={() => setRosterGroupName(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1.5 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight truncate">
                  Deportistas: {activeRosterGroup.name}
                </h2>
                <p className="text-xs text-indigo-600 dark:text-indigo-400 truncate">
                  {activeRosterGroup.category} • {activeRosterGroup.location} • {activeRosterGroup.schedule}
                </p>
              </div>
            </div>

            {/* Agregar deportista al grupo directamente (Admin / Coordinador / Asistente) */}
            {canManageGroups && (
              <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-500/30 space-y-2.5">
                <label className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Agregar o trasladar deportista a "{activeRosterGroup.name}"
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                  <input
                    placeholder="Escribe nombre o documento del deportista (mín. 2 letras)..."
                    value={addAthleteQuery}
                    onChange={(e) => setAddAthleteQuery(e.target.value)}
                    className={`${inputFieldClass} pl-8 h-9 text-xs`}
                  />
                </div>
                {availableAthletesToAdd.length > 0 && (
                  <div className="rounded-lg border border-indigo-200/80 dark:border-zinc-700 bg-white dark:bg-zinc-900 divide-y divide-slate-100 dark:divide-zinc-800 max-h-44 overflow-y-auto">
                    {availableAthletesToAdd.map((cand) => (
                      <div
                        key={cand.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                            {cand.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                            Doc: {cand.documento || "—"} • Grupo actual: <strong>{cand.group || "Sin asignar"}</strong>
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={updatingAthleteId === cand.id}
                          onClick={() => handleAssignAthleteToGroup(cand, activeRosterGroup.name)}
                          className="h-7 px-2.5 text-[11px] bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                        >
                          <Plus className="w-3 h-3 mr-1" />
                          Agregar
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Filtro dentro de la lista del grupo */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                placeholder="Filtrar alumnos dentro de este grupo..."
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                className={`${inputFieldClass} pl-8 h-9 text-xs`}
              />
            </div>

            <div className="max-h-80 overflow-y-auto agy-surface-subtle divide-y divide-slate-200/70 dark:divide-zinc-800">
              {currentRosterStudents.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-xs">
                  No hay deportistas asignados con ese filtro todavía.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/80 dark:bg-zinc-900/90 text-slate-500 uppercase text-[10px] sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Deportista</th>
                      <th className="py-2.5 px-3">Estado</th>
                      {canManageGroups && <th className="py-2.5 px-3 text-right">Mover / Quitar</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-zinc-800 text-slate-700 dark:text-zinc-300">
                    {currentRosterStudents.map((s, idx) => (
                      <tr
                        key={s.id}
                        className="hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 text-slate-400 font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900 dark:text-white leading-tight">
                            {s.name}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono">
                            {s.documento || "—"} • {s.category || activeRosterGroup.category}
                          </p>
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge
                            variant={s.status === "Inactivo" ? "destructive" : "success"}
                            className="text-[10px]"
                          >
                            {s.status || "Activo"}
                          </Badge>
                        </td>
                        {canManageGroups && (
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <select
                                value={activeRosterGroup.name}
                                disabled={updatingAthleteId === s.id}
                                onChange={(e) => handleAssignAthleteToGroup(s, e.target.value)}
                                className="h-7 rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 px-2 text-[11px] text-slate-700 dark:text-zinc-200 max-w-[140px]"
                                title="Mover deportista a otro grupo"
                              >
                                {allGroups.map((gOpt) => (
                                  <option key={gOpt.id} value={gOpt.name}>
                                    {gOpt.name}
                                  </option>
                                ))}
                              </select>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                disabled={updatingAthleteId === s.id}
                                onClick={() => handleAssignAthleteToGroup(s, "Sin asignar")}
                                className="h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                                title="Quitar de este grupo"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                <UserCheck className="w-4 h-4" />
                Total: {activeRosterGroup.studentsList.length} deportistas
              </span>
              <div className="flex items-center gap-2">
                {canManageGroups && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const grp = activeRosterGroup;
                      setRosterGroupName(null);
                      handleOpenMessagingPanel(grp);
                    }}
                    className="text-xs h-8 gap-1.5 rounded-lg border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    <span>Mensajes</span>
                  </Button>
                )}
                <Link to={`/attendance?group=${encodeURIComponent(activeRosterGroup.name)}`}>
                  <Button size="sm" className="text-xs h-8 gap-1.5 rounded-lg">
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>Tomar Asistencia</span>
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setRosterGroupName(null)}
                  className="text-xs h-8 rounded-lg"
                >
                  Cerrar
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Panel de Mensajes Masivos por Grupo (Cobros, Torneos, Invitaciones, Avisos) */}
      {activeMessagingGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="agy-card max-w-3xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 relative space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
                    Panel de Mensajes Masivos — {activeMessagingGroup.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Prepara avisos de cobro, convocatorias a torneos o invitaciones personalizadas para los integrantes del grupo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMessagingGroup(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1.5 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Aviso explícito de modo seguro (sin disparos automáticos del bot) */}
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Modo seguro activo:</strong> el bot automático de WhatsApp está pausado y <strong>ningún mensaje se envía automáticamente</strong>. Puedes abrir cada chat manualmente en WhatsApp, copiar los números o descargar la lista personalizada en CSV.
              </span>
            </div>

            {/* Selector de Plantillas */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-zinc-300">
                1. Elige una plantilla rápida (editable)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {GROUP_MESSAGE_TEMPLATES.map((tpl) => {
                  const active = messageTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        active
                          ? "bg-indigo-50 dark:bg-indigo-500/15 border-indigo-500 ring-1 ring-indigo-500 text-indigo-950 dark:text-indigo-100"
                          : "bg-slate-50 dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-300"
                      }`}
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 block">
                        {tpl.badge}
                      </span>
                      <span className="text-xs font-bold block mt-0.5 leading-snug">
                        {tpl.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editor de Mensaje */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
                  2. Redacta o personaliza el mensaje
                </label>
                <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono">
                  Variables: {"{nombre}"} {"{grupo}"} {"{sede}"} {"{horario}"}
                </span>
              </div>
              <textarea
                rows={4}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                className="w-full rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-3 text-xs sm:text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {/* Destinatarios y Filtro */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700 dark:text-zinc-300">
                  3. Destinatarios ({selectedMessagingRecipients.length} seleccionados de {filteredMessagingRecipients.length})
                </p>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "todos", label: "Todos" },
                      { id: "activos", label: "Solo Al día" },
                      { id: "mora", label: "Solo En mora" }
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setAudienceFilter(f.id);
                        const matching = activeMessagingGroup.studentsList.filter((s) => {
                          const inMora = isAthleteInMora(s) || String(s.status || "").toLowerCase() === "inactivo";
                          if (f.id === "mora") return inMora;
                          if (f.id === "activos") return !inMora;
                          return true;
                        });
                        setSelectedRecipientIds(new Set(matching.map((s) => s.id)));
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        audienceFilter === f.id
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-zinc-800 divide-y divide-slate-100 dark:divide-zinc-800 bg-white dark:bg-zinc-900/60">
                {filteredMessagingRecipients.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                    No hay deportistas en este grupo con el filtro seleccionado.
                  </div>
                ) : (
                  filteredMessagingRecipients.map((student) => {
                    const checked = selectedRecipientIds.has(student.id);
                    const rawPhone = student.phone || student.telefono || "";
                    const e164 = sanitizePhoneColombia(rawPhone);
                    const personalized = personalizeGroupMessage(messageText, student, activeMessagingGroup);
                    const waUrl = e164
                      ? `https://wa.me/${e164}?text=${encodeURIComponent(personalized)}`
                      : "";

                    return (
                      <div
                        key={student.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-zinc-800/40"
                      >
                        <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleRecipient(student.id)}
                            className="rounded border-indigo-400"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                              {student.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono">
                              {rawPhone || "Sin teléfono"} • {student.financialStatus || student.status || "Activo"}
                            </p>
                          </div>
                        </label>

                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-500/25 shrink-0"
                            title="Abrir chat manual en WhatsApp con el mensaje personalizado"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>WhatsApp</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic shrink-0">Sin teléfono</span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Acciones seguras de exportación y copiado */}
            <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={selectedMessagingRecipients.length === 0}
                  onClick={handleCopyPhones}
                  className="text-xs h-8 gap-1.5 rounded-lg"
                >
                  {copiedFeedback === "phones" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedFeedback === "phones" ? "Teléfonos copiados" : "Copiar teléfonos"}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopyMessageTemplate}
                  className="text-xs h-8 gap-1.5 rounded-lg"
                >
                  {copiedFeedback === "message" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedFeedback === "message" ? "Mensaje copiado" : "Copiar mensaje"}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={selectedMessagingRecipients.length === 0}
                  onClick={handleDownloadBroadcastCsv}
                  className="text-xs h-8 gap-1.5 rounded-lg border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar lista CSV</span>
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setMessagingGroup(null)}
                className="text-xs h-8 rounded-lg"
              >
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
