import { useState, useEffect } from "react";
import {
  db,
  createCoachAuthUser,
  normalizeUsername,
  suggestUsernameFromName,
  isValidUsername,
  usernameToAuthEmail,
  extractUsername,
  isOwnerAdminAccount,
  CLUB_ADMIN_DIRECTORY,
  OWNER_ADMIN_EMAIL,
  OWNER_ADMIN_USERNAME
} from "@/lib/firebase";
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  getDocs,
  query,
  where
} from "firebase/firestore";
import { useAuthStore } from "@/store/authStore";
import {
  ASSIGNABLE_ROLES,
  ROLE_DEFINITIONS,
  normalizeUserRole,
  type AssignableRole,
  type NonNullUserRole
} from "@/lib/rbac";
import { DEFAULT_OFFICIAL_GROUP } from "@/lib/clubCategories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ShieldCheck,
  UserPlus,
  Users,
  KeyRound,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Lock,
  AtSign,
  X,
  Search,
  Sparkles,
  Smartphone
} from "lucide-react";

export interface SystemUser {
  id: string;
  uid?: string;
  username: string;
  email: string;
  displayName: string;
  role: NonNullUserRole;
  mustChangePassword?: boolean;
  coachDocId?: string;
  createdAt?: any;
  updatedAt?: any;
}

const LOCAL_USERS_KEY = "soul_local_users";
const LOCAL_PASSWORDS_KEY = "soul_user_passwords";

function readLocalUsers(): SystemUser[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((u: any) => u && (u.email || u.username))
      .map((u: any) => {
        const cleanEmail = String(u.email || usernameToAuthEmail(u.username || "")).trim().toLowerCase();
        const cleanUsername = extractUsername(cleanEmail, u.username);
        return {
          id: u.id || `local_${cleanEmail.replace(/[^a-zA-Z0-9]/g, "_")}`,
          uid: u.uid,
          username: cleanUsername,
          email: cleanEmail,
          displayName: u.displayName || u.name || cleanUsername || "Usuario SOUL",
          role: normalizeUserRole(u.role, "coach"),
          mustChangePassword: Boolean(u.mustChangePassword)
        };
      });
  } catch {
    return [];
  }
}

function upsertLocalUser(userObj: {
  id?: string;
  uid?: string;
  username?: string;
  email: string;
  displayName: string;
  role: NonNullUserRole;
  mustChangePassword: boolean;
}) {
  try {
    const cleanEmail = userObj.email.trim().toLowerCase();
    const cleanUsername = extractUsername(cleanEmail, userObj.username);
    const existing = JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || "[]");
    const filtered = Array.isArray(existing)
      ? existing.filter((u: any) => {
          const uEmail = (u.email || "").trim().toLowerCase();
          const uName = extractUsername(uEmail, u.username);
          return uEmail !== cleanEmail && (!cleanUsername || uName !== cleanUsername);
        })
      : [];
    filtered.push({
      id: userObj.id || userObj.uid || cleanEmail.replace(/[^a-zA-Z0-9]/g, "_"),
      uid: userObj.uid,
      username: cleanUsername,
      email: cleanEmail,
      displayName: userObj.displayName,
      role: userObj.role,
      mustChangePassword: userObj.mustChangePassword
    });
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(filtered));
  } catch {}
}

function removeLocalUser(email: string, username?: string) {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = extractUsername(cleanEmail, username);
    const existing = JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || "[]");
    if (!Array.isArray(existing)) return;
    const filtered = existing.filter((u: any) => {
      const uEmail = (u.email || "").trim().toLowerCase();
      const uName = extractUsername(uEmail, u.username);
      return uEmail !== cleanEmail && (!cleanUsername || uName !== cleanUsername);
    });
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(filtered));
  } catch {}
}

export default function UsersRoles() {
  const { user: currentUser, role: currentRole } = useAuthStore();

  const [users, setUsers] = useState<SystemUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [usernameTouched, setUsernameTouched] = useState(false);

  const [formData, setFormData] = useState({
    displayName: "",
    username: "",
    password: "Soul2026*",
    role: "finance" as AssignableRole,
    mustChangePassword: true
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const mergeAllUsers = (fsUsers: SystemUser[], coachUsers: SystemUser[]): SystemUser[] => {
    const byKey = new Map<string, SystemUser>();

    const keyFor = (u: SystemUser) => (u.email || u.username).toLowerCase().trim();

    // Prioridad: Firestore -> localStorage -> coaches
    fsUsers.forEach((u) => byKey.set(keyFor(u), u));
    readLocalUsers().forEach((lu) => {
      const key = keyFor(lu);
      if (!byKey.has(key)) {
        byKey.set(key, lu);
      }
    });
    coachUsers.forEach((cu) => {
      const key = keyFor(cu);
      if (!byKey.has(key)) {
        byKey.set(key, cu);
      }
    });

    // Asegurar que los administradores oficiales designados del club (ej. @jhairsoul) aparezcan con rol Administrador Total
    Object.values(CLUB_ADMIN_DIRECTORY).forEach((adminRec) => {
      const key = adminRec.email.toLowerCase().trim();
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          id: `club_admin_${adminRec.username}`,
          username: adminRec.username,
          email: key,
          displayName: adminRec.displayName,
          role: "admin",
          mustChangePassword: false
        });
      } else if (existing.role !== "admin") {
        byKey.set(key, { ...existing, role: "admin" });
      }
    });

    if (currentUser?.email || currentUser?.username) {
      const cleanEmail = (currentUser.email || usernameToAuthEmail(currentUser.username || "")).toLowerCase().trim();
      const cleanUsername = extractUsername(cleanEmail, currentUser.username);
      if (cleanEmail && !byKey.has(cleanEmail)) {
        byKey.set(cleanEmail, {
          id: currentUser.uid,
          uid: currentUser.uid,
          username: cleanUsername || OWNER_ADMIN_USERNAME,
          email: cleanEmail,
          displayName: currentUser.displayName || "Administrador Principal SOUL",
          role: isOwnerAdminAccount(cleanEmail) ? "admin" : normalizeUserRole(currentRole, "admin"),
          mustChangePassword: false
        });
      }
    }

    const order: Record<NonNullUserRole, number> = {
      admin: 0,
      coordinator: 1,
      assistant: 2,
      coach: 3,
      finance: 4,
      marketing: 5,
      management: 6
    };

    return Array.from(byKey.values()).sort((a, b) => {
      const diff = (order[a.role] ?? 9) - (order[b.role] ?? 9);
      if (diff !== 0) return diff;
      return (a.displayName || "").localeCompare(b.displayName || "");
    });
  };

  // Escuchar colección 'users' en tiempo real + respaldo local y coaches
  useEffect(() => {
    let latestFsUsers: SystemUser[] = [];
    let latestCoachUsers: SystemUser[] = [];

    const refreshMerged = () => {
      setUsers(mergeAllUsers(latestFsUsers, latestCoachUsers));
      setLoading(false);
    };

    const loadCoaches = async () => {
      try {
        const coachesSnap = await getDocs(collection(db, "coaches"));
        const list: SystemUser[] = [];
        coachesSnap.forEach((cDoc) => {
          const cData = cDoc.data();
          const cEmail = (cData.email || usernameToAuthEmail(cData.username || "")).trim().toLowerCase();
          const cUsername = extractUsername(cEmail, cData.username);
          if (cEmail || cUsername) {
            list.push({
              id: `coach_${cDoc.id}`,
              username: cUsername,
              email: cEmail,
              displayName: cData.name || cUsername,
              role: "coach",
              mustChangePassword: true,
              coachDocId: cDoc.id
            });
          }
        });
        latestCoachUsers = list;
        refreshMerged();
      } catch {
        refreshMerged();
      }
    };

    loadCoaches();

    const unsubscribe = onSnapshot(
      collection(db, "users"),
      async (snapshot) => {
        const list: SystemUser[] = [];
        let currentFound = false;

        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          const cleanEmail = String(d.email || usernameToAuthEmail(d.username || "")).trim().toLowerCase();
          const cleanUsername = extractUsername(cleanEmail, d.username);
          if (currentUser && (docSnap.id === currentUser.uid || cleanEmail === currentUser.email?.toLowerCase())) {
            currentFound = true;
          }
          list.push({
            id: docSnap.id,
            uid: d.uid || docSnap.id,
            username: cleanUsername || "usuario",
            email: cleanEmail || "sin-usuario@soul.com",
            displayName: d.displayName || d.name || cleanUsername || "Usuario SOUL",
            role: normalizeUserRole(d.role, isOwnerAdminAccount(cleanEmail) ? "admin" : "coach"),
            mustChangePassword: Boolean(d.mustChangePassword),
            coachDocId: d.coachDocId,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt
          });
        });

        if (currentUser && !currentFound && currentUser.email) {
          const cleanCurrentEmail = currentUser.email.toLowerCase();
          const cleanCurrentUsername = extractUsername(cleanCurrentEmail, currentUser.username);
          const defaultRole: NonNullUserRole = isOwnerAdminAccount(cleanCurrentEmail)
            ? "admin"
            : normalizeUserRole(currentRole, "admin");
          try {
            await setDoc(
              doc(db, "users", currentUser.uid),
              {
                uid: currentUser.uid,
                username: cleanCurrentUsername,
                email: cleanCurrentEmail,
                displayName: currentUser.displayName || "Administrador Principal SOUL",
                role: defaultRole,
                mustChangePassword: false,
                createdAt: serverTimestamp()
              },
              { merge: true }
            );
          } catch {}
        }

        latestFsUsers = list;
        refreshMerged();
      },
      () => {
        refreshMerged();
      }
    );

    return () => unsubscribe();
  }, [currentUser, currentRole]);

  // Helper para sincronizar cuenta y rol directamente en Firebase Auth + Firestore (acceso garantizado PC/celular)
  const syncUserToCloudAccess = async (
    targetUser: SystemUser,
    overrideRole?: NonNullUserRole,
    overrideMustChange?: boolean
  ): Promise<{ synced: boolean; uid?: string; reason?: string }> => {
    const cleanEmail = targetUser.email.trim().toLowerCase();
    const cleanUsername = extractUsername(cleanEmail, targetUser.username);
    if (!cleanEmail || isOwnerAdminAccount(cleanEmail)) {
      return { synced: true, uid: targetUser.uid || targetUser.id };
    }

    const finalRole = overrideRole || targetUser.role;
    const finalMustChange =
      typeof overrideMustChange === "boolean" ? overrideMustChange : Boolean(targetUser.mustChangePassword);

    let knownPass = "Soul2026*";
    try {
      const customPasswords = JSON.parse(localStorage.getItem(LOCAL_PASSWORDS_KEY) || "{}");
      if (customPasswords[cleanEmail]) knownPass = customPasswords[cleanEmail];
      else if (cleanUsername && customPasswords[cleanUsername]) knownPass = customPasswords[cleanUsername];
    } catch {}

    let resolvedUid =
      targetUser.uid && !targetUser.uid.startsWith("coach_") && !targetUser.uid.startsWith("local_")
        ? targetUser.uid
        : cleanEmail.replace(/[^a-zA-Z0-9]/g, "_");
    let authSynced = false;
    let reason = "";

    try {
      resolvedUid = await createCoachAuthUser(cleanEmail, knownPass, {
        displayName: targetUser.displayName || cleanUsername,
        role: finalRole,
        username: cleanUsername,
        mustChangePassword: finalMustChange
      });
      authSynced = true;
    } catch (err: any) {
      reason = String(err?.code || err?.message || "auth-sync-failed");
    }

    upsertLocalUser({
      id: resolvedUid,
      uid: resolvedUid,
      username: cleanUsername,
      email: cleanEmail,
      displayName: targetUser.displayName,
      role: finalRole,
      mustChangePassword: finalMustChange
    });

    try {
      await setDoc(
        doc(db, "users", resolvedUid),
        {
          uid: resolvedUid,
          username: cleanUsername,
          email: cleanEmail,
          displayName: targetUser.displayName,
          role: finalRole,
          mustChangePassword: finalMustChange,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    } catch {}

    return { synced: authSynced, uid: resolvedUid, reason };
  };

  // Sincronizar un usuario existente a la nube para habilitar su ingreso inmediato desde PC y celular
  const handleSyncSingleUser = async (targetUser: SystemUser) => {
    const cleanUsername = extractUsername(targetUser.email, targetUser.username);
    try {
      setUpdatingId(targetUser.id);
      const res = await syncUserToCloudAccess(targetUser);
      if (res.synced) {
        showToast(
          `Acceso habilitado en la nube para @${cleanUsername} (${ROLE_DEFINITIONS[targetUser.role].label}). Ya puede ingresar desde PC y celular.`
        );
      } else if (res.reason === "auth/email-already-in-use") {
        showToast(
          `@${cleanUsername} ya tiene su propia clave personal activa en la nube; su perfil de rol quedó actualizado.`
        );
      } else {
        showToast(`No se pudo sincronizar @${cleanUsername} con la nube. Verifica tu conexión a internet.`);
      }
    } finally {
      setUpdatingId(null);
    }
  };

  // Sincronizar todos los usuarios listados a la nube en un clic
  const handleSyncAllUsersToCloud = async () => {
    const targets = users.filter((u) => !isOwnerAdminAccount(u.email) && Boolean(u.email));
    if (targets.length === 0) {
      showToast("No hay usuarios adicionales para sincronizar.");
      return;
    }
    try {
      setSyncingAll(true);
      let syncedCount = 0;
      let alreadyPersonalCount = 0;
      for (const u of targets) {
        const res = await syncUserToCloudAccess(u);
        if (res.synced) syncedCount++;
        else if (res.reason === "auth/email-already-in-use") alreadyPersonalCount++;
      }
      const parts: string[] = [];
      if (syncedCount > 0) parts.push(`${syncedCount} habilitado(s) en la nube`);
      if (alreadyPersonalCount > 0) parts.push(`${alreadyPersonalCount} ya activos con clave personal`);
      showToast(
        parts.length > 0
          ? `Sincronización completada: ${parts.join(" • ")}. Listos para ingresar desde PC y celular.`
          : "No se pudieron sincronizar los usuarios. Verifica tu conexión a internet."
      );
    } finally {
      setSyncingAll(false);
    }
  };

  // Cambiar rol de un usuario en tiempo real
  const handleRoleChange = async (targetUser: SystemUser, newRole: AssignableRole) => {
    const cleanEmail = targetUser.email.trim().toLowerCase();
    const cleanUsername = extractUsername(cleanEmail, targetUser.username);
    if (isOwnerAdminAccount(cleanEmail) && newRole !== "admin") {
      showToast("El administrador propietario principal siempre conserva el rol Administrador Total.");
      return;
    }

    try {
      setUpdatingId(targetUser.id);
      const docId =
        targetUser.id.startsWith("coach_") || targetUser.id.startsWith("local_")
          ? cleanEmail.replace(/[^a-zA-Z0-9]/g, "_")
          : targetUser.id;

      upsertLocalUser({
        id: docId,
        uid: targetUser.uid || docId,
        username: cleanUsername,
        email: cleanEmail,
        displayName: targetUser.displayName,
        role: newRole,
        mustChangePassword: Boolean(targetUser.mustChangePassword)
      });

      setUsers((prev) => prev.map((u) => (u.email === cleanEmail ? { ...u, role: newRole } : u)));

      await syncUserToCloudAccess(targetUser, newRole);

      showToast(`Rol de ${targetUser.displayName} (@${cleanUsername}) actualizado a "${ROLE_DEFINITIONS[newRole].label}".`);
    } finally {
      setUpdatingId(null);
    }
  };

  // Alternar cambio obligatorio de contraseña en próximo inicio de sesión
  const handleToggleForcePassword = async (targetUser: SystemUser) => {
    try {
      setUpdatingId(targetUser.id);
      const nextState = !targetUser.mustChangePassword;
      const cleanEmail = targetUser.email.trim().toLowerCase();
      const cleanUsername = extractUsername(cleanEmail, targetUser.username);
      const docId =
        targetUser.id.startsWith("coach_") || targetUser.id.startsWith("local_")
          ? cleanEmail.replace(/[^a-zA-Z0-9]/g, "_")
          : targetUser.id;

      try {
        if (nextState) {
          localStorage.removeItem(`soul_password_changed_${cleanEmail}`);
          if (cleanUsername) localStorage.removeItem(`soul_password_changed_${cleanUsername}`);
        } else {
          localStorage.setItem(`soul_password_changed_${cleanEmail}`, "true");
          if (cleanUsername) localStorage.setItem(`soul_password_changed_${cleanUsername}`, "true");
        }
      } catch {}

      upsertLocalUser({
        id: docId,
        uid: targetUser.uid || docId,
        username: cleanUsername,
        email: cleanEmail,
        displayName: targetUser.displayName,
        role: targetUser.role,
        mustChangePassword: nextState
      });

      setUsers((prev) =>
        prev.map((u) => (u.email === cleanEmail ? { ...u, mustChangePassword: nextState } : u))
      );

      await syncUserToCloudAccess(targetUser, targetUser.role, nextState);

      showToast(
        nextState
          ? `Se exigirá cambio de clave a @${cleanUsername} al ingresar.`
          : `Se desactivó el cambio obligatorio de clave para @${cleanUsername}.`
      );
    } finally {
      setUpdatingId(null);
    }
  };

  // Crear usuario en Firebase Authentication + Asignar Rol en Firestore + Respaldo Local
  const handleCreateUserWithRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUserInput = formData.username.trim();
    const cleanName = formData.displayName.trim();
    const cleanPass = formData.password.trim() || "Soul2026*";

    const cleanUsername = extractUsername(rawUserInput);
    const cleanEmail = usernameToAuthEmail(rawUserInput);

    if (!cleanName) return;
    if (!cleanUsername || !isValidUsername(cleanUsername)) {
      alert("Ingresa un usuario válido (mínimo 3 caracteres, solo letras, números, punto, guión o guión bajo, sin espacios).");
      return;
    }
    if (cleanEmail === OWNER_ADMIN_EMAIL) {
      alert('El usuario "admin" está reservado para el Administrador Principal.');
      return;
    }
    if (cleanPass.length < 6) {
      alert("La contraseña debe tener mínimo 6 caracteres.");
      return;
    }

    try {
      setSubmitting(true);
      let newUid = cleanEmail.replace(/[^a-zA-Z0-9]/g, "_");
      let cloudAuthSynced = false;
      let cloudAuthWarning = "";

      try {
        newUid = await createCoachAuthUser(cleanEmail, cleanPass, {
          displayName: cleanName,
          role: formData.role,
          username: cleanUsername,
          mustChangePassword: formData.mustChangePassword
        });
        cloudAuthSynced = true;
      } catch (authErr: any) {
        console.warn("Aviso de Firebase Auth:", authErr?.code, authErr?.message);
        if (authErr?.code === "auth/email-already-in-use") {
          cloudAuthWarning = " (la cuenta ya existía en la nube con su clave anterior)";
        } else {
          cloudAuthWarning = " (sin conexión con la nube; verifica tu internet para habilitar acceso desde celular)";
        }
        try {
          const existingQ = query(collection(db, "users"), where("email", "==", cleanEmail));
          const existingSnap = await getDocs(existingQ);
          if (!existingSnap.empty) {
            newUid = existingSnap.docs[0].id;
          }
        } catch {}
      }

      // Guardar respaldo local de usuario y clave inicial para login inmediato
      try {
        if (formData.mustChangePassword) {
          localStorage.removeItem(`soul_password_changed_${cleanEmail}`);
          localStorage.removeItem(`soul_password_changed_${cleanUsername}`);
        } else {
          localStorage.setItem(`soul_password_changed_${cleanEmail}`, "true");
          localStorage.setItem(`soul_password_changed_${cleanUsername}`, "true");
        }
        const customPasswords = JSON.parse(localStorage.getItem(LOCAL_PASSWORDS_KEY) || "{}");
        customPasswords[cleanEmail] = cleanPass;
        customPasswords[cleanUsername] = cleanPass;
        localStorage.setItem(LOCAL_PASSWORDS_KEY, JSON.stringify(customPasswords));
      } catch {}

      upsertLocalUser({
        id: newUid,
        uid: newUid,
        username: cleanUsername,
        email: cleanEmail,
        displayName: cleanName,
        role: formData.role,
        mustChangePassword: formData.mustChangePassword
      });

      try {
        await setDoc(
          doc(db, "users", newUid),
          {
            uid: newUid,
            username: cleanUsername,
            email: cleanEmail,
            displayName: cleanName,
            role: formData.role,
            mustChangePassword: formData.mustChangePassword,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );

        // Si el rol es entrenador, reflejar también en directorio de entrenadores
        if (formData.role === "coach") {
          const coachesQ = query(collection(db, "coaches"), where("email", "==", cleanEmail));
          const coachesSnap = await getDocs(coachesQ);
          if (coachesSnap.empty) {
            await setDoc(doc(collection(db, "coaches")), {
              name: cleanName,
              role: "Entrenador Principal",
              username: cleanUsername,
              email: cleanEmail,
              phone: "",
              groups: [DEFAULT_OFFICIAL_GROUP],
              createdAt: serverTimestamp()
            });
          }
        }
      } catch (fsErr) {
        console.warn("Usuario guardado localmente (Firestore sin permisos de escritura):", fsErr);
      }

      setUsers((prev) =>
        mergeAllUsers(
          [
            ...prev.filter((u) => u.email.toLowerCase() !== cleanEmail && u.username !== cleanUsername),
            {
              id: newUid,
              uid: newUid,
              username: cleanUsername,
              email: cleanEmail,
              displayName: cleanName,
              role: formData.role,
              mustChangePassword: formData.mustChangePassword
            }
          ],
          []
        )
      );

      showToast(
        cloudAuthSynced
          ? `Usuario "${cleanName}" (@${cleanUsername}) creado con rol ${ROLE_DEFINITIONS[formData.role].label} y listo para PC y celular.`
          : `Usuario "${cleanName}" (@${cleanUsername}) guardado con rol ${ROLE_DEFINITIONS[formData.role].label}${cloudAuthWarning}.`
      );
      setFormData({
        displayName: "",
        username: "",
        password: "Soul2026*",
        role: "finance",
        mustChangePassword: true
      });
      setUsernameTouched(false);
      setIsModalOpen(false);
    } catch (err: any) {
      console.error("Error creando usuario:", err);
      alert("Error al registrar usuario: " + (err?.message || "Verifica la consola."));
    } finally {
      setSubmitting(false);
    }
  };

  // Eliminar perfil de usuario
  const handleDeleteUserRole = async (targetUser: SystemUser) => {
    const cleanEmail = targetUser.email.toLowerCase();
    const cleanUsername = extractUsername(cleanEmail, targetUser.username);
    if (isOwnerAdminAccount(cleanEmail)) {
      alert("No puedes eliminar al Administrador Principal del sistema.");
      return;
    }
    if (!confirm(`¿Quitar el acceso de ${targetUser.displayName} (@${cleanUsername})?`)) return;

    removeLocalUser(cleanEmail, cleanUsername);
    setUsers((prev) => prev.filter((u) => u.email.toLowerCase() !== cleanEmail && u.username !== cleanUsername));

    try {
      await deleteDoc(doc(db, "users", targetUser.id));
    } catch {}

    showToast(`Perfil de ${targetUser.displayName} (@${cleanUsername}) eliminado.`);
  };

  const filteredUsers = users.filter((u) => {
    const q = searchTerm.toLowerCase().replace(/^@/, "");
    const roleLabel = ROLE_DEFINITIONS[u.role]?.label.toLowerCase() || "";
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q) ||
      roleLabel.includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Toast Flotante */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 bg-emerald-950 border border-emerald-500/50 text-emerald-100 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold animate-in slide-in-from-bottom-5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Encabezado Principal */}
      <div className="agy-card p-5 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-zinc-100 tracking-tight">
              Usuarios y Control de Roles
            </h1>
            <p className="text-slate-600 dark:text-zinc-400 text-sm mt-0.5">
              Crea cuentas con <strong>nombre de usuario</strong> (sin correo) y asigna permisos estrictos por rol:{" "}
              <strong>Administrador</strong>, <strong>Coordinador Deportivo</strong>, <strong>Asistente</strong>,{" "}
              <strong>Profesor</strong>, <strong>Contador</strong> o <strong>Marketing</strong>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            disabled={syncingAll}
            onClick={handleSyncAllUsersToCloud}
            className="font-semibold text-xs sm:text-sm"
            title="Habilita en la nube todos los usuarios creados para que puedan ingresar desde PC y celular"
          >
            <Smartphone className="w-4 h-4 mr-2 text-indigo-600 dark:text-indigo-400" />
            {syncingAll ? "Sincronizando..." : "Habilitar acceso móvil"}
          </Button>
          <Button
            onClick={() => {
              setUsernameTouched(false);
              setIsModalOpen(true);
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
          >
            <UserPlus className="w-4 h-4 mr-2" />
            Crear Usuario con Rol
          </Button>
        </div>
      </div>

      {/* Tabla de Usuarios y Selector Directo de Rol */}
      <div className="agy-card overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar por nombre, usuario o rol..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>
          <div className="text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>Cambia el rol en el desplegable para aplicar permisos al instante</span>
          </div>
        </div>

        <div className="hidden md:block">
          <Table>
            <TableHeader className="bg-slate-50 dark:bg-zinc-800/60">
              <TableRow className="border-slate-200 dark:border-zinc-800">
                <TableHead>Nombre / Usuario</TableHead>
                <TableHead>Rol Asignado</TableHead>
                <TableHead>Seguridad de Clave</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-12 text-slate-500 dark:text-zinc-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                    Cargando usuarios registrados...
                  </TableCell>
                </TableRow>
              ) : filteredUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-12 text-slate-500 dark:text-zinc-400">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    No se encontraron usuarios.
                  </TableCell>
                </TableRow>
              ) : (
                filteredUsers.map((u) => {
                  const isMainAdmin = isOwnerAdminAccount(u.email);
                  const displayUsername = u.username || extractUsername(u.email);
                  const roleDef = ROLE_DEFINITIONS[u.role] || ROLE_DEFINITIONS.coach;
                  const selectValue: AssignableRole = ASSIGNABLE_ROLES.includes(u.role as AssignableRole)
                    ? (u.role as AssignableRole)
                    : "admin";
                  return (
                    <TableRow
                      key={u.id}
                      className="border-slate-200/80 dark:border-zinc-800 hover:bg-slate-50/70 dark:hover:bg-zinc-800/40"
                    >
                      <TableCell className="min-w-[190px] max-w-[260px]">
                        <div className="font-semibold text-slate-900 dark:text-zinc-100 text-xs sm:text-sm flex flex-wrap items-center gap-1.5">
                          <span className="break-words">{u.displayName}</span>
                          {isMainAdmin && (
                            <Badge variant="outline" className={`${ROLE_DEFINITIONS.admin.badgeClass} text-[10px] whitespace-nowrap`}>
                              Propietario
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-300 font-mono mt-0.5">
                          <AtSign className="w-3 h-3 text-indigo-500 shrink-0" />
                          <span
                            className="truncate font-semibold"
                            title={isMainAdmin ? "Usuario: admin (o andirojas)" : `Usuario: ${displayUsername}`}
                          >
                            {displayUsername}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <select
                          value={selectValue}
                          disabled={updatingId === u.id || isMainAdmin}
                          onChange={(e) => handleRoleChange(u, e.target.value as AssignableRole)}
                          className={`text-xs font-bold rounded-lg px-2.5 py-1.5 border outline-none cursor-pointer transition-all w-full max-w-[215px] ${roleDef.badgeClass} disabled:opacity-75 disabled:cursor-not-allowed`}
                        >
                          <option value="admin" className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">
                            Administrador Total
                          </option>
                          <option value="coordinator" className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">
                            Coordinador Deportivo
                          </option>
                          <option value="assistant" className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">
                            Asistente
                          </option>
                          <option value="coach" className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">
                            Profesor / Entrenador
                          </option>
                          <option value="finance" className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">
                            Contador / Finanzas
                          </option>
                          <option value="marketing" className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">
                            Marketing (Diseños)
                          </option>
                        </select>
                      </TableCell>

                      <TableCell className="whitespace-nowrap">
                        {u.mustChangePassword ? (
                          <Badge
                            variant="outline"
                            className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40 text-[11px] whitespace-nowrap"
                          >
                            <KeyRound className="w-3 h-3 mr-1 shrink-0" />
                            Pedirá cambiar clave
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 text-[11px] whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3 h-3 mr-1 shrink-0" />
                            Clave activa
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell className="text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {!isMainAdmin && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={updatingId === u.id}
                              onClick={() => handleSyncSingleUser(u)}
                              className="h-7 px-2 text-[11px] text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/40"
                              title="Habilitar y sincronizar acceso de este usuario en la nube para PC y celular"
                            >
                              <Smartphone className="w-3 h-3 mr-1 shrink-0" />
                              Habilitar
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleForcePassword(u)}
                            className="h-7 px-2 text-[11px]"
                            title="Exigir o quitar cambio obligatorio de contraseña en su próximo login"
                          >
                            <KeyRound className="w-3 h-3 mr-1 shrink-0" />
                            {u.mustChangePassword ? "Quitar aviso" : "Exigir clave"}
                          </Button>

                          {!isMainAdmin && (
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => handleDeleteUserRole(u)}
                              className="h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                              title="Eliminar perfil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Vista Móvil Usuarios y Roles */}
        <div className="md:hidden divide-y divide-slate-200 dark:divide-zinc-800">
          {loading ? (
            <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">Cargando usuarios...</div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">No se encontraron usuarios.</div>
          ) : (
            filteredUsers.map((u) => {
              const isMainAdmin = isOwnerAdminAccount(u.email);
              const displayUsername = u.username || extractUsername(u.email);
              const roleDef = ROLE_DEFINITIONS[u.role] || ROLE_DEFINITIONS.coach;
              const selectValue: AssignableRole = ASSIGNABLE_ROLES.includes(u.role as AssignableRole)
                ? (u.role as AssignableRole)
                : "admin";
              return (
                <div key={u.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-900 dark:text-zinc-100 break-words">{u.displayName}</p>
                      <p className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400 truncate">@{displayUsername}</p>
                    </div>
                    {isMainAdmin && (
                      <Badge variant="outline" className={`${ROLE_DEFINITIONS.admin.badgeClass} text-[10px] shrink-0`}>
                        Propietario
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      value={selectValue}
                      disabled={updatingId === u.id || isMainAdmin}
                      onChange={(e) => handleRoleChange(u, e.target.value as AssignableRole)}
                      className={`text-xs font-bold rounded-lg px-2.5 py-1.5 border outline-none ${roleDef.badgeClass} disabled:opacity-75`}
                    >
                      <option value="admin">Administrador Total</option>
                      <option value="coordinator">Coordinador Deportivo</option>
                      <option value="assistant">Asistente</option>
                      <option value="coach">Profesor / Entrenador</option>
                      <option value="finance">Contador / Finanzas</option>
                      <option value="marketing">Marketing (Diseños)</option>
                    </select>
                    <div className="flex flex-wrap items-center gap-1">
                      {!isMainAdmin && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={updatingId === u.id}
                          onClick={() => handleSyncSingleUser(u)}
                          className="h-7 px-2 text-[11px] text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/40"
                        >
                          <Smartphone className="w-3 h-3 mr-1 shrink-0" />
                          Habilitar
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => handleToggleForcePassword(u)} className="h-7 px-2 text-[11px]">
                        {u.mustChangePassword ? "Quitar aviso" : "Exigir clave"}
                      </Button>
                      {!isMainAdmin && (
                        <Button size="icon" variant="ghost" onClick={() => handleDeleteUserRole(u)} className="h-7 w-7 text-rose-500">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal para Crear / Vincular Usuario con Rol */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                    Crear Usuario con Rol
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Crea la cuenta con usuario corto y define qué módulos puede abrir.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUserWithRole} className="space-y-4 text-xs">
              <div>
                <label className="text-slate-700 dark:text-zinc-300 font-semibold block mb-1">
                  Nombre Completo *
                </label>
                <Input
                  required
                  placeholder="Ej: Carlos López (Coordinador) / Laura Gómez (Contador)"
                  value={formData.displayName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      displayName: nextName,
                      username: usernameTouched ? prev.username : suggestUsernameFromName(nextName)
                    }));
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 dark:text-zinc-300 font-semibold block mb-1">
                    Usuario de Acceso (Login) *
                  </label>
                  <div className="relative">
                    <AtSign className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <Input
                      required
                      type="text"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="ej: laura.finanzas"
                      value={formData.username}
                      onChange={(e) => {
                        setUsernameTouched(true);
                        const cleaned = e.target.value.replace(/^@+/, "").replace(/\s+/g, ".").toLowerCase();
                        setFormData({ ...formData, username: cleaned });
                      }}
                      className="pl-8 font-mono"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-1">
                    Sin espacios ni correo. Ej: <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">@{normalizeUsername(formData.username) || "usuario"}</span>
                  </p>
                </div>

                <div>
                  <label className="text-slate-700 dark:text-zinc-300 font-semibold block mb-1">
                    Contraseña Inicial *
                  </label>
                  <Input
                    required
                    type="text"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className="font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-700 dark:text-zinc-300 font-semibold block mb-1.5">
                  Selecciona el Rol y Nivel de Acceso *
                </label>
                <div className="space-y-2">
                  {ASSIGNABLE_ROLES.map((rOpt) => {
                    const info = ROLE_DEFINITIONS[rOpt];
                    const selected = formData.role === rOpt;
                    return (
                      <div
                        key={rOpt}
                        onClick={() => setFormData({ ...formData, role: rOpt })}
                        className={`p-3 rounded-xl border cursor-pointer transition-all ${
                          selected
                            ? "bg-indigo-50/80 dark:bg-indigo-500/15 border-indigo-500 ring-1 ring-indigo-500"
                            : "bg-slate-50/60 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 hover:border-indigo-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-zinc-100 text-xs">
                            {info.label}
                          </span>
                          {selected && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1 leading-relaxed">
                          {info.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.mustChangePassword}
                  onChange={(e) => setFormData({ ...formData, mustChangePassword: e.target.checked })}
                  className="rounded border-indigo-500"
                />
                <div className="text-xs">
                  <span className="font-semibold text-slate-900 dark:text-zinc-100 block">
                    Exigir cambio de contraseña en su primer inicio de sesión
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Al ingresar con "{formData.password}", se le pedirá definir su clave personal.
                  </span>
                </div>
              </label>

              <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/30 rounded-xl flex items-start gap-2 text-[11px] text-indigo-900 dark:text-indigo-200">
                <Lock className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                <span>
                  El usuario ingresará directamente con su <strong>nombre de usuario</strong> y contraseña, sin necesidad de recordar un correo electrónico.
                </span>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={submitting} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                  {submitting ? "Guardando..." : "Guardar Usuario y Rol"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
