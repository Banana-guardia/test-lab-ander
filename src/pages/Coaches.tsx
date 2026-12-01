import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { db, mergeAthletesData } from "@/lib/firebase";
import {
  collection,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
  setDoc,
  getDocs,
  query,
  where,
  serverTimestamp
} from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import CoachHoursReport from "@/components/CoachHoursReport";
import {
  Plus,
  AtSign,
  Phone,
  Trash2,
  RefreshCw,
  X,
  Database,
  UserCheck2,
  AlertTriangle,
  Check,
  Layers,
  Lock,
  KeyRound,
  FileSpreadsheet,
  CheckCircle2,
  Download,
  Search,
  Filter,
  Users,
  Award,
  UserCog,
  Briefcase,
  Edit3,
  ExternalLink,
  Clock
} from "lucide-react";
import { initialCoaches, seedInitialDataIfEmpty } from "@/lib/seedData";
import {
  createCoachAuthUser,
  normalizeUsername,
  suggestUsernameFromName,
  isValidUsername,
  usernameToAuthEmail,
  extractUsername
} from "@/lib/firebase";

export interface Coach {
  id: string;
  name: string;
  role: string;
  username?: string;
  email: string;
  phone: string;
  groups: string[];
  createdAt?: any;
}

export interface AthleteSimple {
  id: string;
  name?: string;
  group?: string;
  status?: string;
}

export default function Coaches() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSection: "directory" | "hours" =
    searchParams.get("tab") === "hours" ? "hours" : "directory";

  const setActiveSection = (section: "directory" | "hours") => {
    if (section === "hours") {
      setSearchParams({ tab: "hours" });
    } else {
      setSearchParams({});
    }
  };

  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [athletes, setAthletes] = useState<AthleteSimple[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingCoachId, setEditingCoachId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>("todos");

  // Lista de grupos disponibles
  const [availableGroups, setAvailableGroups] = useState<string[]>([
    "Selección A",
    "Selección B",
    "Formativo Mañana",
    "Formativo Tarde",
    "Iniciación",
    "Juvenil Especial"
  ]);

  // Grupos seleccionados en el formulario
  const [selectedGroups, setSelectedGroups] = useState<string[]>(["Selección A"]);
  const [customGroupInput, setCustomGroupInput] = useState("");

  // Estado para Diálogo de Eliminación
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form State
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [editingOriginalEmail, setEditingOriginalEmail] = useState("");
  const [editingOriginalUsername, setEditingOriginalUsername] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    role: "Entrenador Principal",
    username: "",
    phone: ""
  });

  // 1. Escuchar lista de entrenadores/asistentes en tiempo real
  useEffect(() => {
    const getLocalCoaches = (): Coach[] => {
      try {
        return JSON.parse(localStorage.getItem("soul_local_coaches") || "[]");
      } catch {
        return [];
      }
    };

    const unsubscribe = onSnapshot(
      collection(db, "coaches"),
      (snapshot) => {
        const list: Coach[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as Coach);
        });

        // Combinar con coaches guardados localmente para asegurar persistencia
        const localList = getLocalCoaches();
        const existingIds = new Set(list.map((c) => c.id));
        const existingNames = new Set(list.map((c) => (c.name || "").toLowerCase().trim()));

        localList.forEach((lc) => {
          if (!existingIds.has(lc.id) && !existingNames.has((lc.name || "").toLowerCase().trim())) {
            list.push(lc);
          }
        });

        // Si la base de datos está vacía, incluir los entrenadores de ejemplo iniciales
        if (list.length === 0) {
          initialCoaches.forEach((ic, idx) => {
            list.push({ id: `initial-${idx}`, ...ic } as Coach);
          });
        }

        list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setCoaches(list);
        setLoading(false);
      },
      (error) => {
        console.warn("Firestore listener de coaches con restricción o sin conexión, usando copia local:", error);
        const localList = getLocalCoaches();
        const fallback = [...initialCoaches.map((ic, idx) => ({ id: `init-${idx}`, ...ic })), ...localList];
        const unique = Array.from(new Map(fallback.map((c) => [c.name.toLowerCase(), c])).values());
        unique.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setCoaches(unique as Coach[]);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // 2. Escuchar deportistas reales unificados para calcular cuántos alumnos están bajo la tutela de cada profe/asistente
  useEffect(() => {
    let fsAthletes: any[] = [];

    const refreshAthletes = () => {
      const merged = mergeAthletesData(fsAthletes);
      setAthletes(
        merged.map((data) => ({
          id: data.id,
          name: data.name || data.nombres,
          group: data.group || "General",
          status: data.status || "Activo"
        }))
      );
    };

    refreshAthletes();

    const unsubAthletes = onSnapshot(
      collection(db, "athletes"),
      (snapshot) => {
        fsAthletes = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        refreshAthletes();
      },
      () => refreshAthletes()
    );

    window.addEventListener("soul-athletes-updated", refreshAthletes);

    return () => {
      unsubAthletes();
      window.removeEventListener("soul-athletes-updated", refreshAthletes);
    };
  }, []);

  // 3. Escuchar grupos de Firestore
  useEffect(() => {
    const unsubGroups = onSnapshot(collection(db, "groups"), (snapshot) => {
      if (!snapshot.empty) {
        const names: string[] = [];
        snapshot.forEach((d) => {
          const gName = d.data().name;
          if (gName) names.push(gName);
        });
        const combined = Array.from(
          new Set([...names, "Selección A", "Selección B", "Formativo Mañana", "Formativo Tarde"])
        );
        setAvailableGroups(combined);
      }
    });

    return () => unsubGroups();
  }, []);

  // Estadísticas del cuerpo técnico
  const stats = useMemo(() => {
    let profesores = 0;
    let asistentes = 0;
    let preparadores = 0;
    const allAssignedGroups = new Set<string>();

    coaches.forEach((c) => {
      const r = (c.role || "").toLowerCase();
      if (r.includes("asistente") || r.includes("monitor")) {
        asistentes++;
      } else if (r.includes("físico") || r.includes("fisico") || r.includes("fisioterapeuta")) {
        preparadores++;
      } else {
        profesores++;
      }

      (c.groups || []).forEach((g) => allAssignedGroups.add(g));
    });

    return {
      total: coaches.length,
      profesores,
      asistentes,
      preparadores,
      gruposCubiertos: allAssignedGroups.size
    };
  }, [coaches]);

  // Cruzar la cantidad de alumnos por profesor o asistente
  const getCoachAthletesCount = (coachGroups?: string[]) => {
    if (!coachGroups || coachGroups.length === 0) return 0;
    return athletes.filter((a) => a.group && coachGroups.includes(a.group)).length;
  };

  // Filtrado de la lista
  const filteredCoaches = useMemo(() => {
    const q = searchQuery.toLowerCase().trim().replace(/^@/, "");
    return coaches.filter((c) => {
      const coachUser = extractUsername(c.email, c.username);
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.role && c.role.toLowerCase().includes(q)) ||
        (coachUser && coachUser.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.groups && c.groups.some((g) => g.toLowerCase().includes(q)));

      if (!matchesSearch) return false;

      if (selectedRoleFilter === "todos") return true;
      const r = (c.role || "").toLowerCase();
      if (selectedRoleFilter === "profes") {
        return r.includes("principal") || r.includes("titular") || (!r.includes("asistente") && !r.includes("monitor") && !r.includes("físico") && !r.includes("fisico"));
      }
      if (selectedRoleFilter === "asistentes") {
        return r.includes("asistente") || r.includes("monitor");
      }
      if (selectedRoleFilter === "preparadores") {
        return r.includes("físico") || r.includes("fisico") || r.includes("fisioterapeuta");
      }

      return true;
    });
  }, [coaches, searchQuery, selectedRoleFilter]);

  // Alternar selección de un grupo
  const toggleGroup = (groupName: string) => {
    setSelectedGroups((prev) =>
      prev.includes(groupName) ? prev.filter((g) => g !== groupName) : [...prev, groupName]
    );
  };

  // Agregar nuevo grupo personalizado
  const handleAddCustomGroup = () => {
    const trimmed = customGroupInput.trim();
    if (!trimmed) return;
    if (!availableGroups.includes(trimmed)) {
      setAvailableGroups((prev) => [...prev, trimmed]);
    }
    if (!selectedGroups.includes(trimmed)) {
      setSelectedGroups((prev) => [...prev, trimmed]);
    }
    setCustomGroupInput("");
  };

  // Abrir modal de creación
  const handleOpenCreateModal = () => {
    setEditingCoachId(null);
    setEditingOriginalEmail("");
    setEditingOriginalUsername("");
    setUsernameTouched(false);
    setFormData({
      name: "",
      role: "Entrenador Principal",
      username: "",
      phone: ""
    });
    setSelectedGroups(["Selección A"]);
    setIsModalOpen(true);
  };

  // Abrir modal de edición
  const handleOpenEditModal = (coach: Coach) => {
    const existingUsername = extractUsername(coach.email, coach.username);
    setEditingCoachId(coach.id);
    setEditingOriginalEmail(coach.email || "");
    setEditingOriginalUsername(existingUsername);
    setUsernameTouched(true);
    setFormData({
      name: coach.name || "",
      role: coach.role || "Entrenador Principal",
      username: existingUsername,
      phone: coach.phone || ""
    });
    setSelectedGroups(coach.groups && coach.groups.length > 0 ? coach.groups : ["Selección A"]);
    setIsModalOpen(true);
  };

  // Guardar (Crear o Actualizar)
  const handleSaveCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    const rawUserInput = formData.username.trim();
    const cleanUsername = rawUserInput ? extractUsername(rawUserInput) : "";
    if (rawUserInput && !isValidUsername(cleanUsername)) {
      alert("El usuario debe tener mínimo 3 caracteres (solo letras, números, punto, guión o guión bajo, sin espacios).");
      return;
    }

    // Preservar correo técnico anterior si no se cambió el usuario durante la edición
    const resolvedAuthEmail = rawUserInput
      ? editingCoachId && cleanUsername === editingOriginalUsername && editingOriginalEmail
        ? editingOriginalEmail.trim().toLowerCase()
        : usernameToAuthEmail(rawUserInput)
      : "";

    setSubmitting(true);
    const dataToSave = {
      name: formData.name.trim(),
      role: formData.role.trim(),
      username: cleanUsername,
      email: resolvedAuthEmail,
      phone: formData.phone.trim(),
      groups: selectedGroups.length > 0 ? selectedGroups : ["General"]
    };

    let savedId = editingCoachId || "";

    // Si tiene usuario asignado (nuevo o recién agregado), asegurar su acceso Auth provisional
    const shouldProvisionAuth =
      Boolean(resolvedAuthEmail) &&
      (!editingCoachId || cleanUsername !== editingOriginalUsername || !editingOriginalEmail);

    if (shouldProvisionAuth) {
      const cleanCoachEmail = resolvedAuthEmail;
      try {
        localStorage.removeItem(`soul_password_changed_${cleanCoachEmail}`);
        if (cleanUsername) localStorage.removeItem(`soul_password_changed_${cleanUsername}`);
        const localUsers = JSON.parse(localStorage.getItem("soul_local_users") || "[]");
        const filteredUsers = Array.isArray(localUsers)
          ? localUsers.filter(
              (u: any) =>
                (u.email || "").trim().toLowerCase() !== cleanCoachEmail &&
                extractUsername(u.email, u.username) !== cleanUsername
            )
          : [];
        filteredUsers.push({
          username: cleanUsername,
          email: cleanCoachEmail,
          displayName: formData.name.trim(),
          role: "coach",
          mustChangePassword: true
        });
        localStorage.setItem("soul_local_users", JSON.stringify(filteredUsers));
      } catch {}

      try {
        const coachUid = await createCoachAuthUser(cleanCoachEmail, "Soul2026*", {
          displayName: formData.name.trim(),
          role: "coach",
          username: cleanUsername,
          mustChangePassword: true
        });
        try {
          await setDoc(
            doc(db, "users", coachUid),
            {
              uid: coachUid,
              username: cleanUsername,
              email: cleanCoachEmail,
              displayName: formData.name.trim(),
              role: "coach",
              mustChangePassword: true,
              createdAt: serverTimestamp()
            },
            { merge: true }
          );
        } catch {}
      } catch (authErr: any) {
        console.warn("Aviso Auth (no bloqueante):", authErr?.message);
      }
    }

    try {
      if (editingCoachId) {
        // Actualizar existente en Firestore
        await updateDoc(doc(db, "coaches", editingCoachId), {
          ...dataToSave,
          updatedAt: serverTimestamp()
        });
      } else {
        // Crear nuevo en Firestore
        const coachRef = await addDoc(collection(db, "coaches"), {
          ...dataToSave,
          createdAt: serverTimestamp()
        });
        savedId = coachRef.id;
      }
    } catch (err: any) {
      console.warn("Firestore restringido o sin conexión. Guardando localmente de forma segura:", err);
      if (!savedId) {
        savedId = `coach-local-${Date.now()}`;
      }
    }

    // Persistencia local inmediata para garantizar que NUNCA se pierdan datos
    const finalCoach: Coach = {
      id: savedId || `coach-local-${Date.now()}`,
      ...dataToSave
    };

    try {
      const stored: Coach[] = JSON.parse(localStorage.getItem("soul_local_coaches") || "[]");
      const filtered = stored.filter((c) => c.id !== finalCoach.id && c.name.toLowerCase() !== finalCoach.name.toLowerCase());
      filtered.push(finalCoach);
      localStorage.setItem("soul_local_coaches", JSON.stringify(filtered));
    } catch (e) {
      console.warn("Error en localStorage:", e);
    }

    setCoaches((prev) => {
      const filtered = prev.filter((c) => c.id !== finalCoach.id && c.name.toLowerCase() !== finalCoach.name.toLowerCase());
      const updated = [...filtered, finalCoach];
      updated.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      return updated;
    });

    setIsModalOpen(false);
    setEditingCoachId(null);
    setSubmitting(false);
  };

  // Reiniciar clave provisional
  const handleResetCoachPassword = async (coach: Coach) => {
    const coachUsername = extractUsername(coach.email, coach.username);
    const cleanCoachEmail = (coach.email || usernameToAuthEmail(coachUsername)).trim().toLowerCase();
    if (!cleanCoachEmail && !coachUsername) {
      alert("Este miembro no tiene un usuario de acceso registrado.");
      return;
    }
    if (
      !confirm(
        `¿Restablecer el acceso de ${coach.name} (@${coachUsername}) a la contraseña provisional "Soul2026*" y exigir cambio obligatorio en su próximo ingreso?`
      )
    )
      return;

    try {
      localStorage.removeItem(`soul_password_changed_${cleanCoachEmail}`);
      if (coachUsername) localStorage.removeItem(`soul_password_changed_${coachUsername}`);
      const customPasswords = JSON.parse(localStorage.getItem("soul_user_passwords") || "{}");
      delete customPasswords[cleanCoachEmail];
      if (coachUsername) delete customPasswords[coachUsername];
      localStorage.setItem("soul_user_passwords", JSON.stringify(customPasswords));

      const localUsers = JSON.parse(localStorage.getItem("soul_local_users") || "[]");
      const filteredUsers = Array.isArray(localUsers)
        ? localUsers.filter(
            (u: any) =>
              (u.email || "").trim().toLowerCase() !== cleanCoachEmail &&
              extractUsername(u.email, u.username) !== coachUsername
          )
        : [];
      filteredUsers.push({
        username: coachUsername,
        email: cleanCoachEmail,
        displayName: coach.name,
        role: "coach",
        mustChangePassword: true
      });
      localStorage.setItem("soul_local_users", JSON.stringify(filteredUsers));
    } catch {}

    try {
      const q = query(collection(db, "users"), where("email", "==", cleanCoachEmail));
      const snap = await getDocs(q);
      if (!snap.empty) {
        await Promise.all(
          snap.docs.map((d) =>
            setDoc(
              doc(db, "users", d.id),
              {
                username: coachUsername,
                mustChangePassword: true,
                updatedAt: serverTimestamp()
              },
              { merge: true }
            )
          )
        );
        alert(`Se configuró cambio obligatorio de contraseña para ${coach.name} (@${coachUsername}).`);
      } else {
        await setDoc(
          doc(db, "users", cleanCoachEmail.replace(/[^a-zA-Z0-9]/g, "_")),
          {
            username: coachUsername,
            email: cleanCoachEmail,
            displayName: coach.name,
            role: "coach",
            mustChangePassword: true,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
        alert(
          `Se configuró cambio obligatorio de contraseña para ${coach.name} (@${coachUsername}) en su próximo ingreso.`
        );
      }
    } catch (err: any) {
      console.error(err);
      alert(`Se exigirá cambio de contraseña en el próximo ingreso de @${coachUsername}.`);
    }
  };

  // Confirmar eliminación
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      await deleteDoc(doc(db, "coaches", deleteTarget.id));
    } catch (err) {
      console.warn("Aviso al eliminar en Firestore:", err);
    } finally {
      try {
        const stored: Coach[] = JSON.parse(localStorage.getItem("soul_local_coaches") || "[]");
        const filtered = stored.filter((c) => c.id !== deleteTarget.id);
        localStorage.setItem("soul_local_coaches", JSON.stringify(filtered));
      } catch {}

      setCoaches((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      setDeleteTarget(null);
      setIsDeleting(false);
    }
  };

  // Exportar reporte de profesores y asistentes a CSV
  const handleExportCSV = () => {
    if (coaches.length === 0) return;

    const headers = [
      "Nombre",
      "Cargo / Rol",
      "Tipo",
      "Teléfono",
      "Usuario de Acceso",
      "Grupos Asignados",
      "Total Alumnos a Cargo"
    ];

    const rows = coaches.map((c) => {
      const r = (c.role || "").toLowerCase();
      const tipo = r.includes("asistente") || r.includes("monitor")
        ? "Asistente Técnico"
        : r.includes("físico") || r.includes("fisico")
        ? "Preparador Físico"
        : "Profesor Titular";
      const alumnosCount = getCoachAthletesCount(c.groups);
      const gruposStr = (c.groups || []).join(" - ");
      const coachUser = extractUsername(c.email, c.username);

      return [
        `"${c.name || ""}"`,
        `"${c.role || ""}"`,
        `"${tipo}"`,
        `"${c.phone || ""}"`,
        `"${coachUser ? `@${coachUser}` : ""}"`,
        `"${gruposStr}"`,
        alumnosCount
      ];
    });

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `reporte_profes_y_asistentes_soul_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSeed = async () => {
    setLoading(true);
    await seedInitialDataIfEmpty(true);
    setLoading(false);
  };

  return (
    <div className="space-y-5 sm:space-y-6 animate-in fade-in duration-300 pb-12 max-w-7xl mx-auto">
      {/* Encabezado cómodo en móvil y escritorio */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-slate-200 dark:border-zinc-800 pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight flex items-center gap-2">
              <UserCog className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Entrenadores & Asistentes</span>
            </h1>
            <Badge variant="default" className="text-xs tabular-nums whitespace-nowrap">
              {coaches.length} miembros
            </Badge>
          </div>
          <p className="text-slate-500 dark:text-zinc-400 text-xs sm:text-sm mt-1 max-w-2xl leading-relaxed">
            Control consolidado del cuerpo técnico del Club SOUL: profesores titulares, asistentes de campo y preparadores físicos con asignación de grupos y conteo de alumnos.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          {coaches.length === 0 && !loading && activeSection === "directory" && (
            <Button
              variant="outline"
              onClick={handleSeed}
              className="text-xs h-10 w-full sm:w-auto"
            >
              <Database className="w-4 h-4 mr-1.5 text-indigo-600 dark:text-indigo-400" />
              Cargar Demo
            </Button>
          )}

          {activeSection === "directory" && (
            <Button
              type="button"
              variant="outline"
              onClick={handleExportCSV}
              disabled={coaches.length === 0}
              className="text-xs gap-1.5 h-10 w-full sm:w-auto"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </Button>
          )}

          <Button
            type="button"
            onClick={handleOpenCreateModal}
            className="text-xs gap-1.5 h-10 w-full sm:w-auto font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Añadir Profe / Asistente</span>
          </Button>
        </div>
      </div>

      {/* Selector de Sección: Directorio vs Reporte Contable de Horas & Clases */}
      <div className="flex items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-900 p-1 rounded-xl border border-slate-200 dark:border-zinc-800 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveSection("directory")}
            className={`px-3 sm:px-4 py-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 text-center ${
              activeSection === "directory"
                ? "bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-xs"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Directorio</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("hours")}
            className={`px-3 sm:px-4 py-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 text-center ${
              activeSection === "hours"
                ? "bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-xs"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>Horas & Clases</span>
          </button>
        </div>
      </div>

      {activeSection === "hours" ? (
        <CoachHoursReport coaches={coaches} />
      ) : (
        <>
      {/* Tarjetas KPI de Resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="agy-card p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-zinc-400 leading-tight">
              Cuerpo Técnico
            </span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">{stats.total}</p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Registrados</p>
        </div>

        <div className="agy-card p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-zinc-400 leading-tight">
              Profesores
            </span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">{stats.profesores}</p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Titulares</p>
        </div>

        <div className="agy-card p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-zinc-400 leading-tight">
              Asistentes
            </span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Briefcase className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">{stats.asistentes}</p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Apoyo en cancha</p>
        </div>

        <div className="agy-card p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-zinc-400 leading-tight">
              Grupos Cubiertos
            </span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">
            {stats.gruposCubiertos}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">{athletes.length} deportistas</p>
        </div>
      </div>

      {/* Barra de Búsqueda y Filtro por Cargo (adaptada a celular) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 agy-card p-3.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-3 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nombre, usuario, teléfono o grupo..."
            className="pl-9 pr-9 text-xs sm:text-sm h-10"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-3 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
              aria-label="Limpiar búsqueda"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 h-10 w-full sm:w-auto shrink-0">
          <Filter className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 shrink-0" />
          <select
            value={selectedRoleFilter}
            onChange={(e) => setSelectedRoleFilter(e.target.value)}
            aria-label="Filtrar por cargo"
            className="bg-transparent text-slate-900 dark:text-zinc-100 text-xs sm:text-sm outline-none cursor-pointer w-full sm:w-auto"
          >
            <option value="todos" className="bg-white dark:bg-zinc-900">Todos los Cargos</option>
            <option value="profes" className="bg-white dark:bg-zinc-900">Solo Profesores Titulares</option>
            <option value="asistentes" className="bg-white dark:bg-zinc-900">Solo Asistentes & Monitores</option>
            <option value="preparadores" className="bg-white dark:bg-zinc-900">Solo Preparadores Físicos</option>
          </select>
        </div>
      </div>

      {/* Contenido Principal: Cuadrícula de Tarjetas de Entrenadores (100% cómoda en celular, tablet y escritorio) */}
      {loading ? (
        <div className="agy-card py-16 text-center text-slate-500 dark:text-zinc-400 text-sm">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-indigo-600 dark:text-indigo-400" />
          Cargando cuerpo técnico en tiempo real...
        </div>
      ) : filteredCoaches.length === 0 ? (
        <div className="agy-card p-10 sm:p-12 text-center text-slate-500 dark:text-zinc-400 space-y-2">
          <UserCheck2 className="w-11 h-11 mx-auto text-slate-400 dark:text-zinc-600" />
          <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
            No se encontraron profesores ni asistentes
          </p>
          <p className="text-xs">Prueba ajustando la búsqueda o el filtro de cargo.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {filteredCoaches.map((coach) => {
            const r = (coach.role || "").toLowerCase();
            const isAssistant = r.includes("asistente") || r.includes("monitor");
            const isPhysicalTrainer = r.includes("físico") || r.includes("fisico");
            const studentsCount = getCoachAthletesCount(coach.groups);

            return (
              <div
                key={coach.id}
                className="agy-card agy-card-interactive p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-4 min-w-0">
                  {/* Cabecera de la tarjeta: Avatar, nombre, cargo y eliminar */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar className="h-11 w-11 sm:h-12 sm:w-12 border border-slate-200 dark:border-zinc-700 shrink-0">
                        <AvatarFallback className="bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-bold text-sm">
                          {coach.name
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-base text-slate-900 dark:text-zinc-100 leading-snug break-words">
                          {coach.name}
                        </h3>
                        <Badge
                          variant={isAssistant ? "warning" : isPhysicalTrainer ? "success" : "default"}
                          className="mt-1 text-[11px] whitespace-nowrap"
                        >
                          {coach.role || "Entrenador Principal"}
                        </Badge>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget({ id: coach.id, name: coach.name })}
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 h-9 w-9 shrink-0 -mr-1 -mt-1"
                      title="Eliminar del cuerpo técnico"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>

                  {/* Bloque de usuario, contacto y alumnos */}
                  <div className="agy-surface-subtle p-3.5 space-y-2.5 text-xs">
                    {(() => {
                      const coachUser = extractUsername(coach.email, coach.username);
                      return (
                        <div className="flex items-center gap-2 min-w-0">
                          <AtSign className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span
                            className={`truncate font-mono ${
                              coachUser
                                ? "text-indigo-700 dark:text-indigo-300 font-semibold"
                                : "text-slate-400 dark:text-zinc-500"
                            }`}
                            title={coachUser ? `Usuario de acceso: ${coachUser}` : "Sin usuario asignado"}
                          >
                            {coachUser || "Sin usuario registrado"}
                          </span>
                        </div>
                      );
                    })()}

                    {coach.phone ? (
                      <a
                        href={`https://wa.me/57${coach.phone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 hover:underline font-medium tabular-nums py-0.5"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>{coach.phone}</span>
                        <ExternalLink className="w-3 h-3 opacity-70 shrink-0" />
                      </a>
                    ) : (
                      <div className="flex items-center gap-2 text-slate-400 dark:text-zinc-500">
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>Sin teléfono registrado</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-zinc-800 text-xs tabular-nums">
                      <span className="text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        Alumnos a cargo:
                      </span>
                      <strong className="text-slate-900 dark:text-zinc-100 font-bold">
                        {studentsCount} {studentsCount === 1 ? "deportista" : "deportistas"}
                      </strong>
                    </div>
                  </div>

                  {/* Grupos asignados */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 uppercase font-semibold tracking-wider flex items-center gap-1.5 tabular-nums">
                      <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      Grupos asignados ({(coach.groups || []).length})
                    </p>
                    {(coach.groups || []).length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {(coach.groups || []).map((g) => (
                          <Badge
                            key={g}
                            variant="secondary"
                            className="text-[11px] px-2.5 py-0.5"
                          >
                            {g}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs italic text-slate-400 dark:text-zinc-500">
                        Sin grupos asignados
                      </p>
                    )}
                  </div>
                </div>

                {/* Pie táctil cómodo en celular: Editar y Reiniciar Clave */}
                <div className="pt-3.5 border-t border-slate-200/80 dark:border-zinc-800 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenEditModal(coach)}
                    className="flex-1 min-h-[38px] text-xs font-semibold rounded-lg gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>Editar</span>
                  </Button>

                  {(coach.username || coach.email) && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleResetCoachPassword(coach)}
                      className="flex-1 min-h-[38px] text-xs font-semibold rounded-lg gap-1.5 text-indigo-700 dark:text-indigo-300"
                      title="Restablecer clave provisional (Soul2026*)"
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>Reiniciar Clave</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Modal Añadir / Editar Entrenador o Asistente */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl w-full max-w-lg p-6 shadow-xl relative space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                <UserCog className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <span>{editingCoachId ? "Editar Profe / Asistente" : "Añadir Profe / Asistente"}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCoach} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Nombre Completo *</label>
                <Input
                  required
                  placeholder="Ej: David Morales"
                  value={formData.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      name: nextName,
                      username: !editingCoachId && !usernameTouched ? suggestUsernameFromName(nextName) : prev.username
                    }));
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Cargo / Rol *</label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="Entrenador Principal">Entrenador Principal (Profe Titular)</option>
                    <option value="Asistente Técnico">Asistente Técnico (Campo)</option>
                    <option value="Monitor Deportivo">Monitor Deportivo</option>
                    <option value="Preparador Físico">Preparador Físico</option>
                    <option value="Fisioterapeuta">Fisioterapeuta</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Teléfono / WhatsApp</label>
                  <Input
                    placeholder="+57 300 000 0000"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">
                  Usuario de Acceso (Login)
                </label>
                <div className="relative">
                  <AtSign className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <Input
                    type="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="ej: david.morales"
                    value={formData.username}
                    onChange={(e) => {
                      setUsernameTouched(true);
                      const cleaned = e.target.value.replace(/^@+/, "").replace(/\s+/g, ".").toLowerCase();
                      setFormData({ ...formData, username: cleaned });
                    }}
                    className="pl-8 font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                  Ingresará al panel con{" "}
                  <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                    @{normalizeUsername(formData.username) || "usuario"}
                  </span>{" "}
                  y clave provisional <span className="font-mono font-semibold">Soul2026*</span>.
                </p>
              </div>

              {/* Selector de Grupos */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 flex items-center gap-1.5 tabular-nums">
                    <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    Grupos Asignados ({selectedGroups.length} seleccionados)
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">Haz clic para agregar o quitar</span>
                </div>

                <div className="flex flex-wrap gap-2 p-3 agy-surface-subtle max-h-40 overflow-y-auto">
                  {availableGroups.map((groupName) => {
                    const isSelected = selectedGroups.includes(groupName);
                    return (
                      <button
                        key={groupName}
                        type="button"
                        onClick={() => toggleGroup(groupName)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                          isSelected
                            ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20"
                            : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                        }`}
                      >
                        {isSelected ? (
                          <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        ) : (
                          <Plus className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                        )}
                        <span>{groupName}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Input
                    placeholder="¿Falta algún grupo? Escribe el nombre aquí..."
                    value={customGroupInput}
                    onChange={(e) => setCustomGroupInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomGroup();
                      }
                    }}
                    className="text-xs h-9"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddCustomGroup}
                    className="text-xs h-9 px-3 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Agregar
                  </Button>
                </div>
              </div>

              {!editingCoachId && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 dark:bg-indigo-500/10 dark:border-indigo-500/20 rounded-lg flex items-start gap-2.5 text-xs text-slate-700 dark:text-zinc-300">
                  <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block text-slate-900 dark:text-zinc-100">Clave Provisional de Acceso</span>
                    Si ingresas correo, se creará el usuario con clave provisional{" "}
                    <code className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 px-1.5 py-0.5 rounded text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                      Soul2026*
                    </code>
                    .
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-zinc-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsModalOpen(false)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="text-xs"
                >
                  {submitting
                    ? "Guardando..."
                    : editingCoachId
                    ? "Actualizar Datos"
                    : "Guardar en Cuerpo Técnico"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Eliminación */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl w-full max-w-md p-6 shadow-xl relative space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="p-2.5 bg-rose-50 dark:bg-rose-500/10 rounded-lg border border-rose-200 dark:border-rose-500/20">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">¿Eliminar del Cuerpo Técnico?</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Esta acción no se puede deshacer.</p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-zinc-300">
              ¿Estás seguro de que deseas eliminar permanentemente a{" "}
              <strong className="text-slate-900 dark:text-zinc-100">{deleteTarget.name}</strong> de Firestore?
            </p>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-zinc-800">
              <Button
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="text-xs"
              >
                {isDeleting ? "Eliminando..." : "Sí, Eliminar"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
