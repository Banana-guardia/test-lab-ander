import React, { useState, useEffect, useMemo } from "react";
import { db, mergeAthletesData, mergeFinancesData, mergeGroupsData, type UnifiedAthlete, type UnifiedFinanceTx } from "@/lib/firebase";
import { collection, onSnapshot } from "firebase/firestore";
import { OFFICIAL_WOMPI_LINK } from "@/lib/plans";
import {
  subscribeTournaments,
  saveTournamentToDatabase,
  deleteTournamentFromDatabase,
  resolveTournamentRoster,
  buildTournamentCobroMessage,
  type ClubTournament,
  type TournamentRosterMember
} from "@/lib/tournamentsStore";
import { sendCobroMoraIndividual } from "@/lib/whatsappMoraService";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import {
  Trophy,
  Plus,
  ExternalLink,
  Edit3,
  Trash2,
  Calendar,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  X,
  CreditCard,
  Search,
  Check,
  Eye,
  EyeOff,
  Users,
  UserPlus,
  MessageSquare,
  Send,
  Copy,
  Layers
} from "lucide-react";

export default function Tournaments() {
  const [tournaments, setTournaments] = useState<ClubTournament[]>([]);
  const [athletes, setAthletes] = useState<UnifiedAthlete[]>([]);
  const [finances, setFinances] = useState<UnifiedFinanceTx[]>([]);
  const [groups, setGroups] = useState<Array<{ id: string; name: string; count: number }>>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // Modal Crear / Editar Torneo
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [athletePickerSearch, setAthletePickerSearch] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    categoryTag: "Copa Élite Interclubes",
    description: "",
    price: "65000",
    wompiLink: OFFICIAL_WOMPI_LINK,
    active: true,
    date: "",
    sede: "Parque del Country Sur",
    assignedGroups: [] as string[],
    assignedAthleteIds: [] as string[]
  });

  // Modal Gestión de Convocados y Cobros por WhatsApp
  const [rosterTournamentId, setRosterTournamentId] = useState<string | null>(null);
  const [rosterTab, setRosterTab] = useState<"convocados" | "asignar">("convocados");
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterPaymentFilter, setRosterPaymentFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [assignAthleteSearch, setAssignAthleteSearch] = useState("");

  // Modal Vista Previa / Envío de Cobro WhatsApp Individual para un Convocado
  const [cobroModalState, setCobroModalState] = useState<{
    tournament: ClubTournament;
    member: TournamentRosterMember;
  } | null>(null);
  const [sendingBot, setSendingBot] = useState(false);
  const [cobroFeedback, setCobroFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal Confirmación Eliminar
  const [deleteTarget, setDeleteTarget] = useState<ClubTournament | null>(null);

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "info" | "error"; title: string; message: string } | null>(null);
  const showToast = (type: "success" | "info" | "error", title: string, message: string) => {
    setToast({ type, title, message });
    setTimeout(() => setToast(null), 5000);
  };

  // 1. Suscripción en tiempo real a Torneos (Firestore + LocalStorage + BroadcastChannel)
  useEffect(() => {
    return subscribeTournaments((list) => setTournaments(list));
  }, []);

  // 2. Suscripción en tiempo real a Deportistas y Grupos oficiales
  useEffect(() => {
    let rawFsAthletes: any[] = [];
    let rawFsGroups: any[] = [];

    const sync = () => {
      const mergedAth = mergeAthletesData(rawFsAthletes);
      const mergedGrp = mergeGroupsData(rawFsGroups, [], mergedAth);
      setAthletes(mergedAth);
      setGroups(
        mergedGrp.map((g) => ({
          id: g.id,
          name: g.name,
          count: mergedAth.filter(
            (a) => String(a.group || a.category || "").trim().toLowerCase() === g.name.trim().toLowerCase()
          ).length
        }))
      );
    };

    sync();

    const unsubAth = onSnapshot(
      collection(db, "athletes"),
      (snap) => {
        rawFsAthletes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        sync();
      },
      () => sync()
    );
    const unsubGrp = onSnapshot(
      collection(db, "groups"),
      (snap) => {
        rawFsGroups = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        sync();
      },
      () => sync()
    );

    window.addEventListener("soul-athletes-updated", sync);
    window.addEventListener("soul-groups-updated", sync);
    return () => {
      unsubAth();
      unsubGrp();
      window.removeEventListener("soul-athletes-updated", sync);
      window.removeEventListener("soul-groups-updated", sync);
    };
  }, []);

  // 3. Suscripción en tiempo real a Finanzas para cruzar quién ya pagó cada torneo
  useEffect(() => {
    let rawFsFinances: any[] = [];
    const syncFin = () => setFinances(mergeFinancesData(rawFsFinances));
    syncFin();

    const unsubFin = onSnapshot(
      collection(db, "finances"),
      (snap) => {
        rawFsFinances = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        syncFin();
      },
      () => syncFin()
    );
    window.addEventListener("soul-finances-updated", syncFin);
    window.addEventListener("storage", syncFin);
    return () => {
      unsubFin();
      window.removeEventListener("soul-finances-updated", syncFin);
      window.removeEventListener("storage", syncFin);
    };
  }, []);

  // Nóminas calculadas por torneo
  const rostersByTournamentId = useMemo(() => {
    const map = new Map<string, TournamentRosterMember[]>();
    tournaments.forEach((t) => {
      map.set(t.id, resolveTournamentRoster(t, athletes, finances));
    });
    return map;
  }, [tournaments, athletes, finances]);

  const activeTournamentsCount = useMemo(() => tournaments.filter((t) => t.active).length, [tournaments]);

  const totalConvocadosActivos = useMemo(() => {
    return tournaments
      .filter((t) => t.active)
      .reduce((sum, t) => sum + (rostersByTournamentId.get(t.id)?.length || 0), 0);
  }, [tournaments, rostersByTournamentId]);

  const totalPorCobrarActivos = useMemo(() => {
    return tournaments
      .filter((t) => t.active)
      .reduce((sum, t) => {
        const roster = rostersByTournamentId.get(t.id) || [];
        return (
          sum +
          roster
            .filter((m) => m.paymentStatus === "unpaid" || m.paymentStatus === "partial")
            .reduce((s, m) => s + m.remainingBalance, 0)
        );
      }, 0);
  }, [tournaments, rostersByTournamentId]);

  const filteredTournaments = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return tournaments.filter((t) => {
      if (statusFilter === "active" && !t.active) return false;
      if (statusFilter === "inactive" && t.active) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.categoryTag.toLowerCase().includes(q) ||
        (t.sede || "").toLowerCase().includes(q) ||
        t.assignedGroups.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [tournaments, searchQuery, statusFilter]);

  const activeRosterTournament = useMemo(
    () => (rosterTournamentId ? tournaments.find((t) => t.id === rosterTournamentId) || null : null),
    [rosterTournamentId, tournaments]
  );

  const activeRosterMembers = useMemo(() => {
    if (!activeRosterTournament) return [];
    const list = rostersByTournamentId.get(activeRosterTournament.id) || [];
    const q = rosterSearch.toLowerCase().trim();
    return list.filter((m) => {
      if (rosterPaymentFilter === "unpaid" && m.paymentStatus === "paid") return false;
      if (rosterPaymentFilter === "paid" && m.paymentStatus !== "paid") return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.documento.toLowerCase().includes(q) ||
        m.group.toLowerCase().includes(q)
      );
    });
  }, [activeRosterTournament, rostersByTournamentId, rosterSearch, rosterPaymentFilter]);

  // Abrir modal de creación
  const handleOpenCreateModal = () => {
    setEditingId(null);
    setAthletePickerSearch("");
    setFormData({
      name: "",
      categoryTag: "Torneo Oficial SOUL",
      description: "",
      price: "65000",
      wompiLink: OFFICIAL_WOMPI_LINK,
      active: true,
      date: "",
      sede: "Parque del Country Sur",
      assignedGroups: [],
      assignedAthleteIds: []
    });
    setIsModalOpen(true);
  };

  // Abrir modal de edición
  const handleOpenEditModal = (t: ClubTournament) => {
    setEditingId(t.id);
    setAthletePickerSearch("");
    setFormData({
      name: t.name,
      categoryTag: t.categoryTag,
      description: t.description,
      price: String(t.price || 65000),
      wompiLink: t.wompiLink || OFFICIAL_WOMPI_LINK,
      active: t.active,
      date: t.date || "",
      sede: t.sede || "",
      assignedGroups: [...t.assignedGroups],
      assignedAthleteIds: [...t.assignedAthleteIds]
    });
    setIsModalOpen(true);
  };

  const toggleFormGroup = (groupName: string) => {
    setFormData((prev) => ({
      ...prev,
      assignedGroups: prev.assignedGroups.includes(groupName)
        ? prev.assignedGroups.filter((g) => g !== groupName)
        : [...prev.assignedGroups, groupName]
    }));
  };

  const toggleFormAthlete = (athleteId: string) => {
    setFormData((prev) => ({
      ...prev,
      assignedAthleteIds: prev.assignedAthleteIds.includes(athleteId)
        ? prev.assignedAthleteIds.filter((id) => id !== athleteId)
        : [...prev.assignedAthleteIds, athleteId]
    }));
  };

  // Guardar torneo (Crear o Actualizar)
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast("error", "Falta el nombre", "Ingresa el nombre del torneo.");
      return;
    }
    const priceNum = Math.round(Number(formData.price) || 0);
    if (priceNum <= 0) {
      showToast("error", "Valor inválido", "Ingresa un valor de inscripción mayor a $0.");
      return;
    }

    const saved = saveTournamentToDatabase(
      {
        name: formData.name.trim(),
        categoryTag: formData.categoryTag.trim() || "Torneo Oficial",
        description:
          formData.description.trim() || "Evento competitivo oficial del Club de Voleibol SOUL.",
        price: priceNum,
        wompiLink: formData.wompiLink.trim() || OFFICIAL_WOMPI_LINK,
        active: Boolean(formData.active),
        date: formData.date.trim() || "Próximamente",
        sede: formData.sede.trim() || "Parque del Country Sur",
        assignedGroups: formData.assignedGroups,
        assignedAthleteIds: formData.assignedAthleteIds
      },
      editingId
    );

    setIsModalOpen(false);
    setEditingId(null);
    showToast(
      "success",
      editingId ? "Torneo actualizado" : "Torneo creado correctamente",
      saved.active
        ? `«${saved.name}» ya está activo en la página pública y Portal de Pagos.`
        : `«${saved.name}» se guardó como inactivo (oculto del sitio público).`
    );
  };

  const handleToggleActive = (t: ClubTournament) => {
    const updated = saveTournamentToDatabase({ ...t, active: !t.active }, t.id);
    showToast(
      "info",
      updated.active ? "Torneo activado en sitio público" : "Torneo ocultado del sitio público",
      updated.active
        ? `«${updated.name}» ya se muestra en la página pública y acepta pagos.`
        : `«${updated.name}» fue pausado y ya no aparece en el portal público.`
    );
  };

  // Asignar / quitar grupo o deportista en tiempo real dentro del modal de Convocados
  const handleToggleRosterGroup = (t: ClubTournament, groupName: string) => {
    const nextGroups = t.assignedGroups.includes(groupName)
      ? t.assignedGroups.filter((g) => g !== groupName)
      : [...t.assignedGroups, groupName];
    saveTournamentToDatabase({ ...t, assignedGroups: nextGroups }, t.id);
  };

  const handleToggleRosterAthlete = (t: ClubTournament, athleteId: string) => {
    const nextIds = t.assignedAthleteIds.includes(athleteId)
      ? t.assignedAthleteIds.filter((id) => id !== athleteId)
      : [...t.assignedAthleteIds, athleteId];
    saveTournamentToDatabase({ ...t, assignedAthleteIds: nextIds }, t.id);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const name = deleteTarget.name;
    deleteTournamentFromDatabase(deleteTarget.id);
    if (rosterTournamentId === deleteTarget.id) setRosterTournamentId(null);
    setDeleteTarget(null);
    showToast("info", "Torneo eliminado", `«${name}» fue retirado del catálogo y del sitio público.`);
  };

  const handleCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2200);
  };

  const handleSendTournamentBotCobro = async (tournament: ClubTournament, member: TournamentRosterMember) => {
    if (!member.cleanPhone) {
      setCobroFeedback({
        type: "error",
        text: "Este deportista no tiene celular registrado. Usa «Abrir WhatsApp Directo» o actualiza su teléfono en Deportistas."
      });
      return;
    }

    try {
      setSendingBot(true);
      setCobroFeedback(null);
      await sendCobroMoraIndividual(member.id, {
        id: member.id,
        name: member.name,
        nombres: member.name,
        documento: member.documento,
        phone: member.cleanPhone,
        telefono: member.cleanPhone,
        plan: tournament.categoryTag,
        financialStatus: member.paymentStatus === "partial" ? "Pago parcial" : "En mora",
        estado_pago: member.paymentStatus === "partial" ? "pago_parcial" : "en_mora",
        valorPendiente: member.remainingBalance,
        valorAbonado: member.paidAmount,
        concepto: `Inscripción Torneo: ${tournament.name}`
      });
      setCobroFeedback({
        type: "success",
        text: `Cobro del torneo (${formatCurrency(member.remainingBalance)}) enviado por Bot a +${member.cleanPhone}.`
      });
      showToast(
        "success",
        "Cobro de torneo enviado",
        `Se envió el mensaje de cobro de «${tournament.name}» a ${member.name}.`
      );
    } catch (err: any) {
      setCobroFeedback({
        type: "error",
        text:
          err?.message ||
          "No se pudo conectar con el Bot local. Usa «Abrir WhatsApp Directo» para enviar el cobro de inmediato."
      });
    } finally {
      setSendingBot(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-12">
      {/* Toast flotante */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-xl border p-4 shadow-xl flex items-start gap-3 animate-in slide-in-from-bottom-4 duration-200 ${
            toast.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/90 dark:border-rose-500/30 dark:text-rose-100"
              : toast.type === "info"
              ? "bg-indigo-50 border-indigo-200 text-indigo-900 dark:bg-indigo-950/90 dark:border-indigo-500/30 dark:text-indigo-100"
              : "bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/90 dark:border-emerald-500/30 dark:text-emerald-100"
          }`}
        >
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <div className="text-xs flex-1">
            <p className="font-bold">{toast.title}</p>
            <p className="mt-0.5 opacity-90">{toast.message}</p>
          </div>
          <button type="button" onClick={() => setToast(null)} className="opacity-60 hover:opacity-100 p-0.5">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Encabezado */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-zinc-800 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight flex items-center gap-2.5">
              <Trophy className="w-7 h-7 text-amber-500 dark:text-amber-400 shrink-0" />
              <span>Gestión de Torneos</span>
            </h1>
            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 text-xs tabular-nums">
              {activeTournamentsCount} {activeTournamentsCount === 1 ? "activo en sitio público" : "activos en sitio público"}
            </Badge>
          </div>
          <p className="text-slate-500 dark:text-zinc-400 text-xs sm:text-sm mt-1 max-w-2xl">
            Crea torneos, asigna grupos completos o deportistas convocados, cobra su inscripción por WhatsApp y publícalos automáticamente en la página pública y el Portal de Pagos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/pagos?tab=torneos"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Ver en Portal Público</span>
          </a>
          <Button
            type="button"
            onClick={handleOpenCreateModal}
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Crear Torneo</span>
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Torneos Activos</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">{activeTournamentsCount}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Visibles al público</p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total Torneos</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-zinc-100 tabular-nums mt-1">{tournaments.length}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Activos + Pausados</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Convocados Activos</p>
              <p className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums mt-1">{totalConvocadosActivos}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Cupos asignados</p>
            </div>
            <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Por Cobrar</p>
              <p className="text-lg xl:text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1 whitespace-nowrap">
                {formatCurrency(totalPorCobrarActivos)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Inscripciones pendientes</p>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Buscador y Filtros */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <Input
            placeholder="Buscar torneo, categoría, sede o grupo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 text-xs bg-white dark:bg-zinc-900"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
          <Button
            type="button"
            size="sm"
            variant={statusFilter === "all" ? "default" : "outline"}
            onClick={() => setStatusFilter("all")}
            className="text-xs h-8"
          >
            Todos ({tournaments.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={statusFilter === "active" ? "default" : "outline"}
            onClick={() => setStatusFilter("active")}
            className={`text-xs h-8 ${statusFilter === "active" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}`}
          >
            Activos ({activeTournamentsCount})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={statusFilter === "inactive" ? "default" : "outline"}
            onClick={() => setStatusFilter("inactive")}
            className="text-xs h-8"
          >
            Pausados ({tournaments.length - activeTournamentsCount})
          </Button>
        </div>
      </div>

      {/* Grid de Torneos */}
      {filteredTournaments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-12 text-center space-y-3">
          <Trophy className="w-10 h-10 text-amber-500/70 mx-auto" />
          <p className="font-semibold text-slate-800 dark:text-zinc-200">No hay torneos que coincidan con tu búsqueda</p>
          <Button type="button" onClick={handleOpenCreateModal} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5">
            <Plus className="w-4 h-4" />
            <span>Crear primer torneo</span>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredTournaments.map((torneo) => {
            const roster = rostersByTournamentId.get(torneo.id) || [];
            const paidCount = roster.filter((m) => m.paymentStatus === "paid").length;
            const unpaidCount = roster.filter((m) => m.paymentStatus !== "paid").length;

            return (
              <div
                key={torneo.id}
                data-tournament-card={torneo.id}
                className={`rounded-xl border bg-white dark:bg-zinc-900 shadow-sm overflow-hidden flex flex-col justify-between transition-all ${
                  torneo.active
                    ? "border-slate-200 dark:border-zinc-800 hover:border-indigo-300 dark:hover:border-indigo-500/40"
                    : "border-slate-200/70 dark:border-zinc-800/70 opacity-80"
                }`}
              >
                <div className="p-5 space-y-4">
                  {/* Top row */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={
                            torneo.active
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 text-[11px] font-semibold"
                              : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700 text-[11px] font-semibold"
                          }
                        >
                          {torneo.active ? "Activo en Sitio Público" : "Pausado (Oculto)"}
                        </Badge>
                        <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 px-2 py-0.5 rounded-full">
                          {torneo.categoryTag}
                        </span>
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100 leading-snug break-words">
                        {torneo.name}
                      </h2>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">Inscripción</span>
                      <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                        {formatCurrency(torneo.price)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                    {torneo.description}
                  </p>

                  {/* Metadatos Fecha + Sede */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-zinc-300">
                    {torneo.date && (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span>{torneo.date}</span>
                      </span>
                    )}
                    {torneo.sede && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>{torneo.sede}</span>
                      </span>
                    )}
                  </div>

                  {/* Grupos y Deportistas asignados */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Nómina convocada: {roster.length} {roster.length === 1 ? "deportista" : "deportistas"}</span>
                      </span>
                      <div className="flex items-center gap-2 tabular-nums text-[11px]">
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{paidCount} pagados</span>
                        <span className="text-slate-300 dark:text-zinc-700">•</span>
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">{unpaidCount} por cobrar</span>
                      </div>
                    </div>

                    {torneo.assignedGroups.length > 0 || torneo.assignedAthleteIds.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {torneo.assignedGroups.map((g) => (
                          <span
                            key={g}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                          >
                            <Layers className="w-3 h-3 text-indigo-500" />
                            <span>{g}</span>
                          </span>
                        ))}
                        {torneo.assignedAthleteIds.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 text-amber-700 dark:text-amber-300">
                            <UserPlus className="w-3 h-3" />
                            <span>+{torneo.assignedAthleteIds.length} individuales</span>
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Sin grupos ni deportistas asignados todavía. Asigna quiénes jugarán para enviarles el cobro.</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Botonera inferior */}
                <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-zinc-800/40 border-t border-slate-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setRosterTournamentId(torneo.id);
                      setRosterTab("convocados");
                      setRosterSearch("");
                      setRosterPaymentFilter("all");
                      setAssignAthleteSearch("");
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Convocados y Cobros ({roster.length})</span>
                  </Button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleActive(torneo)}
                      className="h-8 px-2.5 text-xs gap-1"
                      title={torneo.active ? "Ocultar del sitio público" : "Publicar en sitio público"}
                    >
                      {torneo.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{torneo.active ? "Pausar" : "Activar"}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleOpenEditModal(torneo)}
                      className="h-8 px-2.5 text-xs gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteTarget(torneo)}
                      className="h-8 w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      title="Eliminar torneo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          MODAL 1: CREAR / EDITAR TORNEO + ASIGNAR GRUPOS Y DEPORTISTAS
          ===================================================================== */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-white dark:bg-zinc-900 px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-amber-500" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                  {editingId ? "Editar Torneo" : "Crear Nuevo Torneo"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                    Nombre del Torneo *
                  </label>
                  <Input
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Ej. Copa Navidad SOUL 2026"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                    Categoría / Etiqueta
                  </label>
                  <Input
                    value={formData.categoryTag}
                    onChange={(e) => setFormData({ ...formData, categoryTag: e.target.value })}
                    placeholder="Ej. Copa Interclubes, Liga Juvenil..."
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                  Descripción e información incluida
                </label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Incluye planillaje, arbitraje, hidratación, carnetización..."
                  className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                    Valor Inscripción (COP) *
                  </label>
                  <Input
                    type="number"
                    min={1000}
                    step={1000}
                    required
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                    Fecha del Torneo
                  </label>
                  <Input
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    placeholder="Ej. 15 - 20 Dic 2026"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                    Sede / Coliseo
                  </label>
                  <Input
                    value={formData.sede}
                    onChange={(e) => setFormData({ ...formData, sede: e.target.value })}
                    placeholder="Ej. Coliseo El Salitre"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                  Enlace de Pago (Wompi / Nequi)
                </label>
                <Input
                  value={formData.wompiLink}
                  onChange={(e) => setFormData({ ...formData, wompiLink: e.target.value })}
                  placeholder={OFFICIAL_WOMPI_LINK}
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/20 cursor-pointer text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <input
                  type="checkbox"
                  checked={formData.active}
                  onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                  className="w-4 h-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Torneo activo (mostrar automáticamente en la página pública y habilitar pagos)</span>
              </label>

              {/* Asignar Grupos completos */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100 uppercase tracking-wider">
                    1. Asignar Grupos / Categorías al Torneo ({formData.assignedGroups.length})
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-1">
                  {groups.map((grp) => {
                    const checked = formData.assignedGroups.includes(grp.name);
                    return (
                      <label
                        key={grp.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? "bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-900 dark:text-indigo-200 font-semibold"
                            : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFormGroup(grp.name)}
                            className="w-3.5 h-3.5 rounded text-indigo-600"
                          />
                          <span className="truncate">{grp.name}</span>
                        </span>
                        <span className="text-[11px] opacity-75 shrink-0 tabular-nums">{grp.count} jug.</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Asignar Deportistas Individuales */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100 uppercase tracking-wider">
                    2. Asignar Deportistas Individuales ({formData.assignedAthleteIds.length})
                  </p>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <Input
                      value={athletePickerSearch}
                      onChange={(e) => setAthletePickerSearch(e.target.value)}
                      placeholder="Buscar deportista..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-1 border border-slate-200 dark:border-zinc-800 rounded-xl bg-slate-50/50 dark:bg-zinc-950/40">
                  {athletes
                    .filter((a) => {
                      const q = athletePickerSearch.toLowerCase().trim();
                      if (!q) return true;
                      return (
                        a.name.toLowerCase().includes(q) ||
                        String(a.documento || "").includes(q) ||
                        String(a.group || "").toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 60)
                    .map((ath) => {
                      const checked = formData.assignedAthleteIds.includes(ath.id);
                      return (
                        <label
                          key={ath.id}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                            checked
                              ? "bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 font-semibold"
                              : "hover:bg-white dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFormAthlete(ath.id)}
                            className="w-3.5 h-3.5 rounded text-amber-600 shrink-0"
                          />
                          <span className="truncate flex-1">{ath.name}</span>
                          <span className="text-[10px] text-slate-400 truncate max-w-[90px]">{ath.group}</span>
                        </label>
                      );
                    })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="text-xs">
                  Cancelar
                </Button>
                <Button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">
                  {editingId ? "Guardar Cambios" : "Crear Torneo"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: CONVOCADOS Y COBROS DEL TORNEO (GRUPOS + DEPORTISTAS + WHATSAPP)
          ===================================================================== */}
      {activeRosterTournament && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-start justify-between gap-3 shrink-0">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-500" />
                  <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                    {activeRosterTournament.name}
                  </h2>
                  <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 text-xs font-mono">
                    {formatCurrency(activeRosterTournament.price)}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                  Administra los grupos y deportistas convocados y envía el cobro del torneo por WhatsApp a quienes aún no han pagado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRosterTournamentId(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Pestañas internas */}
            <div className="px-6 py-3 bg-slate-50 dark:bg-zinc-800/40 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRosterTab("convocados")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    rosterTab === "convocados"
                      ? "bg-indigo-600 text-white"
                      : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700"
                  }`}
                >
                  Convocados y Cobros ({(rostersByTournamentId.get(activeRosterTournament.id) || []).length})
                </button>
                <button
                  type="button"
                  onClick={() => setRosterTab("asignar")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    rosterTab === "asignar"
                      ? "bg-indigo-600 text-white"
                      : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700"
                  }`}
                >
                  Asignar Grupos / Deportistas
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const { portalUrl } = buildTournamentCobroMessage({
                    athleteName: "Deportista",
                    tournament: activeRosterTournament
                  });
                  handleCopyText(portalUrl, `link-${activeRosterTournament.id}`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
              >
                {copiedId === `link-${activeRosterTournament.id}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Enlace de pago copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar enlace de pago del torneo</span>
                  </>
                )}
              </button>
            </div>

            {/* Contenido Scrolleable */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {rosterTab === "convocados" ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <Input
                        value={rosterSearch}
                        onChange={(e) => setRosterSearch(e.target.value)}
                        placeholder="Filtrar convocado por nombre, doc o grupo..."
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={rosterPaymentFilter === "all" ? "default" : "outline"}
                        onClick={() => setRosterPaymentFilter("all")}
                        className="h-8 text-xs"
                      >
                        Todos
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={rosterPaymentFilter === "unpaid" ? "default" : "outline"}
                        onClick={() => setRosterPaymentFilter("unpaid")}
                        className={`h-8 text-xs ${rosterPaymentFilter === "unpaid" ? "bg-amber-600 hover:bg-amber-700 text-white" : ""}`}
                      >
                        Por cobrar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={rosterPaymentFilter === "paid" ? "default" : "outline"}
                        onClick={() => setRosterPaymentFilter("paid")}
                        className={`h-8 text-xs ${rosterPaymentFilter === "paid" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}`}
                      >
                        Pagados
                      </Button>
                    </div>
                  </div>

                  {activeRosterMembers.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 p-8 text-center space-y-2">
                      <Users className="w-8 h-8 text-slate-400 mx-auto" />
                      <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
                        No hay deportistas convocados en esta vista
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setRosterTab("asignar")}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
                      >
                        Asignar grupos o deportistas ahora
                      </Button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                      {activeRosterMembers.map((member) => (
                        <div
                          key={member.id}
                          className="p-3.5 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900 dark:text-zinc-100 break-words">
                                {member.name}
                              </span>
                              <Badge
                                variant="outline"
                                className={
                                  member.paymentStatus === "paid"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]"
                                    : member.paymentStatus === "partial"
                                    ? "bg-sky-50 text-sky-700 border-sky-200 text-[10px]"
                                    : member.paymentStatus === "pending"
                                    ? "bg-indigo-50 text-indigo-700 border-indigo-200 text-[10px]"
                                    : "bg-amber-50 text-amber-700 border-amber-200 text-[10px]"
                                }
                              >
                                {member.paymentStatus === "paid"
                                  ? "Pagado"
                                  : member.paymentStatus === "partial"
                                  ? `Parcial (Saldo ${formatCurrency(member.remainingBalance)})`
                                  : member.paymentStatus === "pending"
                                  ? "Pago en revisión"
                                  : `Sin pagar (${formatCurrency(member.remainingBalance)})`}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                              <span>{member.group}</span>
                              {member.documento && <span className="font-mono">Doc: {member.documento}</span>}
                              <span className="font-mono">
                                {member.cleanPhone ? `+${member.cleanPhone}` : "Sin celular"}
                              </span>
                              <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                                {member.assignedVia === "group"
                                  ? "Asignado por grupo"
                                  : member.assignedVia === "individual"
                                  ? "Asignado individual"
                                  : "Grupo + Individual"}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {member.paymentStatus !== "paid" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setCobroFeedback(null);
                                  setCobroModalState({ tournament: activeRosterTournament, member });
                                }}
                                className="h-8 px-3 text-xs font-semibold gap-1.5 border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Cobrar WhatsApp</span>
                              </Button>
                            ) : (
                              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-4 h-4" />
                                Al día
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-5">
                  {/* Grupos */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                      Grupos / Categorías completas que jugarán el torneo
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {groups.map((grp) => {
                        const checked = activeRosterTournament.assignedGroups.includes(grp.name);
                        return (
                          <label
                            key={grp.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? "bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-900 dark:text-indigo-200 font-semibold"
                                : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300"
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleRosterGroup(activeRosterTournament, grp.name)}
                                className="w-3.5 h-3.5 rounded text-indigo-600"
                              />
                              <span className="truncate">{grp.name}</span>
                            </span>
                            <span className="text-[11px] opacity-75 shrink-0 tabular-nums">{grp.count}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Deportistas individuales */}
                  <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                        Deportistas individuales adicionales ({activeRosterTournament.assignedAthleteIds.length})
                      </p>
                      <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                        <Input
                          value={assignAthleteSearch}
                          onChange={(e) => setAssignAthleteSearch(e.target.value)}
                          placeholder="Buscar deportista por nombre o doc..."
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto p-2 border border-slate-200 dark:border-zinc-800 rounded-xl bg-slate-50/50 dark:bg-zinc-950/40">
                      {athletes
                        .filter((a) => {
                          const q = assignAthleteSearch.toLowerCase().trim();
                          if (!q) return true;
                          return (
                            a.name.toLowerCase().includes(q) ||
                            String(a.documento || "").includes(q) ||
                            String(a.group || "").toLowerCase().includes(q)
                          );
                        })
                        .map((ath) => {
                          const checked = activeRosterTournament.assignedAthleteIds.includes(ath.id);
                          return (
                            <label
                              key={ath.id}
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                                checked
                                  ? "bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 font-semibold"
                                  : "hover:bg-white dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleRosterAthlete(activeRosterTournament, ath.id)}
                                className="w-3.5 h-3.5 rounded text-amber-600 shrink-0"
                              />
                              <span className="truncate flex-1">{ath.name}</span>
                              <span className="text-[10px] text-slate-400 truncate max-w-[95px]">{ath.group}</span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: VISTA PREVIA Y ENVÍO DE COBRO DE TORNEO POR WHATSAPP
          ===================================================================== */}
      {cobroModalState && (() => {
        const { tournament, member } = cobroModalState;
        const { message } = buildTournamentCobroMessage({
          athleteName: member.name,
          tournament,
          amountToPay: member.remainingBalance
        });
        const waMeUrl = member.cleanPhone
          ? `https://wa.me/${member.cleanPhone}?text=${encodeURIComponent(message)}`
          : `https://wa.me/?text=${encodeURIComponent(message)}`;

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
                      Enviar Cobro de Torneo por WhatsApp
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                      {member.name} • {member.cleanPhone ? `+${member.cleanPhone}` : "Sin celular"} •{" "}
                      {formatCurrency(member.remainingBalance)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCobroModalState(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <pre className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-xs text-slate-800 dark:text-zinc-200 whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto">
                {message}
              </pre>

              {cobroFeedback && (
                <div
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    cobroFeedback.type === "success"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-300"
                      : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-300"
                  }`}
                >
                  {cobroFeedback.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button type="button" variant="outline" size="sm" onClick={() => setCobroModalState(null)} className="text-xs">
                  Cerrar
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir WhatsApp Directo</span>
                  </a>
                  <Button
                    type="button"
                    size="sm"
                    disabled={sendingBot}
                    onClick={() => handleSendTournamentBotCobro(tournament, member)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingBot ? "Enviando..." : "Enviar por Bot WhatsApp"}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =====================================================================
          MODAL 4: CONFIRMAR ELIMINACIÓN
          ===================================================================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">Eliminar Torneo</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              ¿Deseas eliminar <strong>{deleteTarget.name}</strong>? Desaparecerá inmediatamente de la página pública y del Portal de Pagos.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDeleteTarget(null)} className="text-xs">
                Cancelar
              </Button>
              <Button type="button" size="sm" onClick={handleConfirmDelete} className="bg-rose-600 hover:bg-rose-700 text-white text-xs">
                Sí, eliminar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
