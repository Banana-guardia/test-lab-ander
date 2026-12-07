import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  type Auth
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  type Firestore
} from 'firebase/firestore';
import { initialCoaches, initialAthletes, initialGroups, initialFinances, initialInventory } from '@/lib/seedData';
import { EXCLUDED_INACTIVE_ATHLETE_IDS, EXCLUDED_INACTIVE_ATHLETE_DOCS } from '@/lib/clubAthletesData';
import { isLegacyFakeFinanceRecord, isSupersededDemoFinanceRecord } from '@/lib/demoFinances';
import {
  OFFICIAL_CLUB_GROUPS,
  DEFAULT_OFFICIAL_GROUP,
  isLegacyDemoGroupName,
  resolveOfficialClubCategory
} from '@/lib/clubCategories';
import type { UserRole } from '@/store/authStore';
import { normalizeUserRole } from '@/lib/rbac';
import {
  isExplicitSpecialClubStatus,
  normalizeAthleteClubStatus,
  type AthleteCartaLibertadInfo,
  type AthleteClubStatus,
  type AthleteStatusHistoryEntry
} from '@/lib/athleteStatus';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Inicializar Auth con persistencia compatible con móviles (iOS Safari, Android Chrome y WebViews de WhatsApp/Instagram)
// evitando bloqueos de IndexedDB en navegadores móviles o modo privado.
function createMobileSafeAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence]
    });
  } catch {
    return getAuth(app);
  }
}

// Inicializar Firestore con detección automática de long-polling para redes móviles (4G/5G/proxies)
function createMobileSafeFirestore(): Firestore {
  try {
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true
    });
  } catch {
    return getFirestore(app);
  }
}

export const auth = createMobileSafeAuth();
export const db = createMobileSafeFirestore();

const STAFF_PROFILE_URL_PREFIX = "https://soul-voley.internal/staff?";

/**
 * Codifica metadatos mínimos de rol de personal en `photoURL` de Firebase Auth.
 * Permite que cuentas creadas desde PC funcionen inmediatamente en cualquier celular
 * incluso si las reglas de Firestore restringen lecturas o escrituras.
 */
export function buildStaffProfileTag(params: {
  role: Exclude<UserRole, null>;
  username: string;
  mustChangePassword?: boolean;
}): string {
  const sp = new URLSearchParams();
  sp.set("r", params.role);
  if (params.username) sp.set("u", normalizeUsername(params.username));
  sp.set("mc", params.mustChangePassword ? "1" : "0");
  return `${STAFF_PROFILE_URL_PREFIX}${sp.toString()}`;
}

export function parseStaffProfileTag(photoURL?: string | null): {
  role: Exclude<UserRole, null>;
  username: string;
  mustChangePassword: boolean;
} | null {
  const raw = String(photoURL || "").trim();
  if (!raw.startsWith(STAFF_PROFILE_URL_PREFIX)) return null;
  try {
    const sp = new URLSearchParams(raw.slice(STAFF_PROFILE_URL_PREFIX.length));
    const roleRaw = (sp.get("r") || "").trim().toLowerCase();
    if (!roleRaw || !VALID_STAFF_ROLES.has(roleRaw as Exclude<UserRole, null>)) {
      return null;
    }
    return {
      role: roleRaw as Exclude<UserRole, null>,
      username: normalizeUsername(sp.get("u") || ""),
      mustChangePassword: sp.get("mc") === "1"
    };
  } catch {
    return null;
  }
}

export interface StaffAuthProvisionProfile {
  displayName?: string;
  role?: Exclude<UserRole, null>;
  username?: string;
  mustChangePassword?: boolean;
}

// Helper para crear cuenta de personal en Firebase Auth sin cerrar la sesión del admin activo
// y sincronizar su nombre/rol directamente en la nube para acceso inmediato desde celular o PC.
export async function createCoachAuthUser(
  email: string,
  password = "Soul2026*",
  profile?: StaffAuthProvisionProfile
): Promise<string> {
  const secondaryAppName = "SoulSecondaryAuth";
  const { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, signOut } =
    await import("firebase/auth");

  let secondaryApp;
  if (getApps().some((a) => a.name === secondaryAppName)) {
    secondaryApp = getApp(secondaryAppName);
  } else {
    secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  }

  let secondaryAuth: Auth;
  try {
    secondaryAuth = initializeAuth(secondaryApp, {
      persistence: inMemoryPersistence
    });
  } catch {
    secondaryAuth = getAuth(secondaryApp);
  }

  let userCred;
  try {
    userCred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
  } catch (createErr: any) {
    // Si la cuenta ya existía en Firebase Auth con esa misma clave, sincronizamos su perfil y recuperamos su UID real
    if (createErr?.code === "auth/email-already-in-use") {
      try {
        userCred = await signInWithEmailAndPassword(secondaryAuth, email, password);
      } catch {
        throw createErr;
      }
    } else {
      throw createErr;
    }
  }

  if (profile) {
    try {
      const updates: { displayName?: string; photoURL?: string } = {};
      if (profile.displayName) {
        updates.displayName = profile.displayName.trim();
      }
      if (profile.role) {
        updates.photoURL = buildStaffProfileTag({
          role: profile.role,
          username: profile.username || extractUsername(email),
          mustChangePassword: profile.mustChangePassword !== false
        });
      }
      if (updates.displayName || updates.photoURL) {
        await updateProfile(userCred.user, updates);
      }
    } catch {
      // No bloquear creación si falla updateProfile
    }
  }

  const uid = userCred.user.uid;
  try {
    await signOut(secondaryAuth);
  } catch {}
  return uid;
}

async function withFirestoreTimeout<T>(promise: Promise<T>, timeoutMs = 4500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("firestore-timeout")), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const SESSION_STORAGE_KEY = "soul_active_session";

export const OWNER_ADMIN_EMAIL = "andirojas0821@gmail.com";
export const OWNER_ADMIN_USERNAME = "admin";
export const OWNER_ADMIN_ALIASES = new Set(["admin", "andirojas", "andirojas0821"]);
export const INTERNAL_AUTH_DOMAIN = "soul.com";

// Administradores oficiales designados del Club SOUL (permiso total garantizado en PC y celular)
export const CLUB_ADMIN_DIRECTORY: Record<string, { displayName: string; username: string; email: string }> = {
  jhairsoul: {
    displayName: "Jhair (Admin SOUL)",
    username: "jhairsoul",
    email: `jhairsoul@${INTERNAL_AUTH_DOMAIN}`
  }
};

export function findDesignatedClubAdmin(identifier?: string | null): {
  displayName: string;
  username: string;
  email: string;
} | null {
  const raw = String(identifier || "").trim().replace(/^@+/, "").toLowerCase();
  if (!raw) return null;
  const uname = raw.includes("@") ? normalizeUsername(raw.split("@")[0]) : normalizeUsername(raw);
  const direct = CLUB_ADMIN_DIRECTORY[uname];
  if (!direct) return null;
  if (!raw.includes("@") || raw === direct.email) {
    return direct;
  }
  return null;
}

/**
 * Normaliza un nombre de usuario a formato limpio (minúsculas, sin acentos, sin espacios).
 * Ej: "@Laura Gómez" -> "laura.gomez"
 */
export function normalizeUsername(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "");
}

/**
 * Sugiere un usuario corto a partir del nombre completo.
 * Ej: "Laura Gómez Ruiz" -> "laura.gomez"
 */
export function suggestUsernameFromName(fullName: string): string {
  const parts = String(fullName || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return normalizeUsername(parts[0]);
  return normalizeUsername(`${parts[0]}.${parts[1]}`);
}

export function isValidUsername(raw: string): boolean {
  const clean = normalizeUsername(raw);
  return /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/.test(clean);
}

/**
 * Verifica si un usuario o correo corresponde a la cuenta del Administrador Principal.
 */
export function isOwnerAdminAccount(identifier?: string | null): boolean {
  const raw = String(identifier || "").trim().replace(/^@+/, "").toLowerCase();
  if (!raw) return false;
  if (raw === OWNER_ADMIN_EMAIL) return true;
  if (raw.includes("@")) return false;
  return OWNER_ADMIN_ALIASES.has(normalizeUsername(raw));
}

/**
 * Convierte un nombre de usuario (o correo legado) al correo técnico requerido internamente por Firebase Auth.
 */
export function usernameToAuthEmail(input: string): string {
  const raw = String(input || "").trim().replace(/^@+/, "").toLowerCase();
  if (!raw) return "";
  if (raw.includes("@")) return raw;
  const clean = normalizeUsername(raw);
  if (!clean) return "";
  if (OWNER_ADMIN_ALIASES.has(clean)) return OWNER_ADMIN_EMAIL;
  return `${clean}@${INTERNAL_AUTH_DOMAIN}`;
}

/**
 * Extrae el nombre de usuario visible a partir de un correo técnico o campo `username` explícito.
 */
export function extractUsername(emailOrUsername?: string | null, explicitUsername?: string | null): string {
  const explicitClean = normalizeUsername(explicitUsername || "");
  if (explicitClean) return explicitClean;

  const raw = String(emailOrUsername || "").trim().replace(/^@+/, "").toLowerCase();
  if (!raw) return "";
  if (raw === OWNER_ADMIN_EMAIL) return OWNER_ADMIN_USERNAME;
  if (raw.includes("@")) {
    return normalizeUsername(raw.split("@")[0]);
  }
  return normalizeUsername(raw);
}

/**
 * Formatea un identificador para mostrarlo como @usuario en la interfaz.
 */
export function formatUsernameHandle(emailOrUsername?: string | null, explicitUsername?: string | null): string {
  const u = extractUsername(emailOrUsername, explicitUsername);
  return u ? `@${u}` : "";
}

export interface ResolvedAccountInfo {
  found: boolean;
  isStaff: boolean;
  role: UserRole;
  displayName: string;
  username: string;
  authEmail: string;
  mustChangePassword: boolean;
  documento?: string;
}

export interface AuthUserHint {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
}

const VALID_STAFF_ROLES = new Set<Exclude<UserRole, null>>([
  "admin",
  "coordinator",
  "assistant",
  "coach",
  "finance",
  "marketing",
  "management"
]);

/**
 * Resuelve la cuenta y el rol de STAFF aceptando nombre de usuario (ej. `juan.perez`, `admin`, `laura.finanzas`)
 * o correo legado, buscando únicamente en fuentes autorizadas de personal:
 * 1. Administrador principal
 * 2. Firestore (`users`, `coaches`) — por UID, por ID de correo sanitizado, por `username` o por `email`
 * 3. Almacenamiento local de personal (`soul_local_users`, `soul_local_coaches`) e `initialCoaches`
 * 4. Metadatos de personal guardados en Firebase Auth (`photoURL` con etiqueta `soul-voley.internal/staff`)
 * 5. Respaldo mínimo (`coach`) únicamente para cuentas `@soul.com` ya autenticadas en Firebase Auth
 *    cuando Firestore no está accesible desde el dispositivo (ej. celular con reglas restringidas)
 *
 * IMPORTANTE DE SEGURIDAD:
 * - Jamás asigna `role: "admin"` a deportistas ni a usuarios desconocidos.
 * - Si el usuario no pertenece al personal autorizado, retorna `{ found: false, isStaff: false, role: null }`.
 */
export async function resolveDatabaseAccount(
  identifierInput: string,
  uid?: string,
  authUser?: AuthUserHint | null
): Promise<ResolvedAccountInfo> {
  const rawInput = (identifierInput || authUser?.email || "").trim().replace(/^@+/, "").toLowerCase();
  const hasAt = rawInput.includes("@");
  const cleanUsername = hasAt ? extractUsername(rawInput) : normalizeUsername(rawInput);
  const candidateAuthEmail = usernameToAuthEmail(rawInput);
  const sanitizedEmailDocId = candidateAuthEmail
    ? candidateAuthEmail.replace(/[^a-zA-Z0-9]/g, "_")
    : "";

  const isPasswordChangedLocally = (authEmail: string, uname: string): boolean => {
    try {
      if (authEmail && localStorage.getItem(`soul_password_changed_${authEmail}`) === "true") return true;
      if (uname && localStorage.getItem(`soul_password_changed_${uname}`) === "true") return true;
    } catch {}
    return false;
  };

  // 1. Verificar Administrador Principal (soporta "admin", "andirojas", "andirojas0821" y su correo real)
  if (isOwnerAdminAccount(rawInput) || candidateAuthEmail === OWNER_ADMIN_EMAIL) {
    return {
      found: true,
      isStaff: true,
      role: "admin",
      displayName: "Andi Rojas (Admin)",
      username: OWNER_ADMIN_USERNAME,
      authEmail: OWNER_ADMIN_EMAIL,
      mustChangePassword: false,
      documento: "1093496820"
    };
  }

  // 1B. Verificar Administradores Oficiales del Club (ej. jhairsoul -> permiso total garantizado en PC y celular)
  const designatedAdmin =
    findDesignatedClubAdmin(rawInput) ||
    findDesignatedClubAdmin(candidateAuthEmail) ||
    findDesignatedClubAdmin(authUser?.email);
  if (designatedAdmin) {
    const profileMeta = parseStaffProfileTag(authUser?.photoURL);
    const changedLocally = isPasswordChangedLocally(designatedAdmin.email, designatedAdmin.username);
    return {
      found: true,
      isStaff: true,
      role: "admin",
      displayName: authUser?.displayName || designatedAdmin.displayName,
      username: designatedAdmin.username,
      authEmail: designatedAdmin.email,
      mustChangePassword: profileMeta ? profileMeta.mustChangePassword && !changedLocally : false
    };
  }

  // Helper para determinar si un registro de usuario debe cambiar contraseña en su primer ingreso
  const resolveMustChange = (data: Record<string, any>, authEmail: string, uname: string): boolean => {
    if (data.mustChangePassword === true) return true;
    if (data.mustChangePassword === false) return false;
    return !data.passwordUpdatedAt && !isPasswordChangedLocally(authEmail, uname);
  };

  const buildStaffResult = (
    data: Record<string, any>,
    fallbackRole: Exclude<UserRole, null>,
    fallbackEmail: string,
    fallbackUsername: string
  ): ResolvedAccountInfo => {
    const resolvedEmail = String(data.email || fallbackEmail).trim().toLowerCase();
    const resolvedUsername = extractUsername(resolvedEmail, data.username || fallbackUsername);
    const normalizedRole = normalizeUserRole(data.role, fallbackRole);
    return {
      found: true,
      isStaff: true,
      role: normalizedRole,
      displayName: data.displayName || data.name || authUser?.displayName || resolvedUsername || "Staff SOUL",
      username: resolvedUsername,
      authEmail: resolvedEmail,
      mustChangePassword: resolveMustChange(data, resolvedEmail, resolvedUsername)
    };
  };

  const fsTimeoutMs = auth.currentUser || uid ? 4500 : 2000;
  let firestoreCollectionDenied = false;

  // 2. Consultar en Firestore colección 'users' (por UID, por ID de correo, por username o por email)
  if (uid && !uid.startsWith("db-") && !uid.startsWith("local-")) {
    try {
      const userDoc = await withFirestoreTimeout(getDoc(doc(db, "users", uid)), fsTimeoutMs);
      if (userDoc.exists()) {
        const d = userDoc.data();
        const rawRole = String(d.role || "").trim().toLowerCase();
        if (rawRole) {
          return buildStaffResult(d, "coach", candidateAuthEmail, cleanUsername);
        }
      }
    } catch {
      // Continuar con siguientes lookups
    }
  }

  if (sanitizedEmailDocId && sanitizedEmailDocId !== uid) {
    try {
      const emailIdDoc = await withFirestoreTimeout(getDoc(doc(db, "users", sanitizedEmailDocId)), fsTimeoutMs);
      if (emailIdDoc.exists()) {
        const d = emailIdDoc.data();
        const rawRole = String(d.role || "").trim().toLowerCase();
        if (rawRole) {
          return buildStaffResult(d, "coach", candidateAuthEmail, cleanUsername);
        }
      }
    } catch {
      // Continuar con siguientes lookups
    }
  }

  if (cleanUsername) {
    try {
      const qByUsername = query(collection(db, "users"), where("username", "==", cleanUsername));
      const snapByUsername = await withFirestoreTimeout(getDocs(qByUsername), fsTimeoutMs);
      if (!snapByUsername.empty) {
        const d = snapByUsername.docs[0].data();
        const rawRole = String(d.role || "").trim().toLowerCase();
        if (rawRole) {
          return buildStaffResult(d, "coach", candidateAuthEmail, cleanUsername);
        }
      }
    } catch (err: any) {
      if (err?.code === "permission-denied" || err?.message === "firestore-timeout") {
        firestoreCollectionDenied = true;
      }
    }
  }

  if (!firestoreCollectionDenied && candidateAuthEmail) {
    try {
      const qUsers = query(collection(db, "users"), where("email", "==", candidateAuthEmail));
      const snapUsers = await withFirestoreTimeout(getDocs(qUsers), fsTimeoutMs);
      if (!snapUsers.empty) {
        const d = snapUsers.docs[0].data();
        const rawRole = String(d.role || "").trim().toLowerCase();
        if (rawRole) {
          return buildStaffResult(d, "coach", candidateAuthEmail, cleanUsername);
        }
      }
    } catch (err: any) {
      if (err?.code === "permission-denied" || err?.message === "firestore-timeout") {
        firestoreCollectionDenied = true;
      }
    }
  }

  const matchesRecord = (rec: any): boolean => {
    const recEmail = String(rec?.email || "").trim().toLowerCase();
    const recUsername = extractUsername(recEmail, rec?.username);
    if (candidateAuthEmail && recEmail && recEmail === candidateAuthEmail) return true;
    if (cleanUsername && recUsername && recUsername === cleanUsername) return true;
    return false;
  };

  // 3. Buscar en usuarios de staff configurados localmente (`soul_local_users`) — respeta cambios de rol inmediatos
  try {
    const localUsers = JSON.parse(localStorage.getItem("soul_local_users") || "[]");
    const matchedLocalUser = Array.isArray(localUsers) ? localUsers.find(matchesRecord) : null;
    if (matchedLocalUser && matchedLocalUser.role) {
      const resolvedEmail = String(matchedLocalUser.email || candidateAuthEmail).trim().toLowerCase();
      const resolvedUsername = extractUsername(resolvedEmail, matchedLocalUser.username || cleanUsername);
      const changedLocally = isPasswordChangedLocally(resolvedEmail, resolvedUsername);
      return {
        found: true,
        isStaff: true,
        role: normalizeUserRole(matchedLocalUser.role, "coach"),
        displayName: matchedLocalUser.displayName || matchedLocalUser.name || authUser?.displayName || resolvedUsername,
        username: resolvedUsername,
        authEmail: resolvedEmail,
        mustChangePassword:
          typeof matchedLocalUser.mustChangePassword === "boolean"
            ? matchedLocalUser.mustChangePassword && !changedLocally
            : !changedLocally
      };
    }
  } catch {}

  // 4. Leer metadatos de rol guardados en Firebase Auth (`photoURL`) — acceso multi-dispositivo (celular/PC)
  // IMPORTANTE: Se evalúa ANTES de `coaches`/`initialCoaches` para que cualquier usuario promovido a
  // Admin, Finanzas o Marketing conserve su rol exacto y nunca sea degradado a Entrenador.
  const effectiveAuthUser: AuthUserHint | null =
    authUser ||
    (auth.currentUser &&
    ((uid && auth.currentUser.uid === uid) ||
      (candidateAuthEmail && auth.currentUser.email?.toLowerCase() === candidateAuthEmail))
      ? auth.currentUser
      : null);

  const isRealFirebaseAuthUser = Boolean(
    effectiveAuthUser?.uid &&
      !String(effectiveAuthUser.uid).startsWith("db-") &&
      !String(effectiveAuthUser.uid).startsWith("local-")
  );

  if (isRealFirebaseAuthUser && effectiveAuthUser) {
    const profileMeta = parseStaffProfileTag(effectiveAuthUser.photoURL);
    if (profileMeta) {
      const resolvedEmail = String(effectiveAuthUser.email || candidateAuthEmail).trim().toLowerCase();
      const resolvedUsername = extractUsername(resolvedEmail, profileMeta.username || cleanUsername);
      const changedLocally = isPasswordChangedLocally(resolvedEmail, resolvedUsername);
      return {
        found: true,
        isStaff: true,
        role: profileMeta.role,
        displayName: effectiveAuthUser.displayName || resolvedUsername || "Staff SOUL",
        username: resolvedUsername,
        authEmail: resolvedEmail,
        mustChangePassword: profileMeta.mustChangePassword && !changedLocally
      };
    }
  }

  // 5. Consultar en Firestore colección 'coaches' (solo entrenadores registrados)
  if (!firestoreCollectionDenied) {
    try {
      if (cleanUsername) {
        const qCoachesByUser = query(collection(db, "coaches"), where("username", "==", cleanUsername));
        const snapCoachesByUser = await withFirestoreTimeout(getDocs(qCoachesByUser), fsTimeoutMs);
        if (!snapCoachesByUser.empty) {
          const d = snapCoachesByUser.docs[0].data();
          const resolvedEmail = String(d.email || candidateAuthEmail).trim().toLowerCase();
          const resolvedUsername = extractUsername(resolvedEmail, d.username || cleanUsername);
          return {
            found: true,
            isStaff: true,
            role: "coach",
            displayName: d.name || authUser?.displayName || resolvedUsername,
            username: resolvedUsername,
            authEmail: resolvedEmail,
            mustChangePassword: !isPasswordChangedLocally(resolvedEmail, resolvedUsername)
          };
        }
      }
      if (candidateAuthEmail) {
        const qCoaches = query(collection(db, "coaches"), where("email", "==", candidateAuthEmail));
        const snapCoaches = await withFirestoreTimeout(getDocs(qCoaches), fsTimeoutMs);
        if (!snapCoaches.empty) {
          const d = snapCoaches.docs[0].data();
          const resolvedEmail = String(d.email || candidateAuthEmail).trim().toLowerCase();
          const resolvedUsername = extractUsername(resolvedEmail, d.username || cleanUsername);
          return {
            found: true,
            isStaff: true,
            role: "coach",
            displayName: d.name || authUser?.displayName || resolvedUsername,
            username: resolvedUsername,
            authEmail: resolvedEmail,
            mustChangePassword: !isPasswordChangedLocally(resolvedEmail, resolvedUsername)
          };
        }
      }
    } catch {}
  }

  // 6. Buscar en entrenadores locales (`soul_local_coaches`) e `initialCoaches`
  try {
    const localCoaches = JSON.parse(localStorage.getItem("soul_local_coaches") || "[]");
    const allCoaches = [...(Array.isArray(localCoaches) ? localCoaches : []), ...initialCoaches];
    const matchedCoach = allCoaches.find(matchesRecord);
    if (matchedCoach) {
      const resolvedEmail = String(matchedCoach.email || candidateAuthEmail).trim().toLowerCase();
      const resolvedUsername = extractUsername(resolvedEmail, (matchedCoach as any).username || cleanUsername);
      return {
        found: true,
        isStaff: true,
        role: "coach",
        displayName: matchedCoach.name || authUser?.displayName || resolvedUsername,
        username: resolvedUsername,
        authEmail: resolvedEmail,
        mustChangePassword: !isPasswordChangedLocally(resolvedEmail, resolvedUsername)
      };
    }
  } catch {}

  // 7. Respaldo para cualquier cuenta de personal ya creada en Firebase Auth
  // (tanto @soul.com como correos legados creados antes del cambio a @usuario o desde Firebase Console)
  // cuando Firestore no responde o restringe lectura desde otro dispositivo (ej. celular).
  // Nota de seguridad: el sitio no tiene auto-registro público; solo el Admin crea cuentas en Firebase Auth.
  // Otorga perfil operativo mínimo ('coach'), jamás eleva a 'admin' ni 'finance' sin registro explícito.
  if (isRealFirebaseAuthUser && effectiveAuthUser) {
    const verifiedEmail = String(effectiveAuthUser.email || candidateAuthEmail).trim().toLowerCase();
    if (verifiedEmail) {
      const resolvedUsername = extractUsername(verifiedEmail, cleanUsername);
      return {
        found: true,
        isStaff: true,
        role: "coach",
        displayName: effectiveAuthUser.displayName || resolvedUsername || "Staff SOUL",
        username: resolvedUsername,
        authEmail: verifiedEmail,
        mustChangePassword: false
      };
    }
  }

  // 8. Cualquier otra cuenta (deportistas, acudientes, visitantes o usuarios externos) NO es staff
  return {
    found: false,
    isStaff: false,
    role: null,
    displayName: cleanUsername || "Visitante",
    username: cleanUsername,
    authEmail: candidateAuthEmail,
    mustChangePassword: false
  };
}

export function saveActiveSession(
  user: { uid: string; email: string | null; displayName?: string | null; username?: string | null },
  role: UserRole,
  mustChangePassword = false
) {
  try {
    if (!role || !VALID_STAFF_ROLES.has(role)) {
      clearActiveSession();
      return;
    }
    const resolvedUsername = extractUsername(user.email, user.username);
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        uid: user.uid,
        email: user.email,
        username: resolvedUsername,
        displayName: user.displayName || resolvedUsername || "Staff SOUL",
        role,
        mustChangePassword,
        savedAt: Date.now()
      })
    );
  } catch {}
}

export function getActiveSession(): { user: any; role: UserRole; mustChangePassword: boolean } | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || (!parsed.email && !parsed.username) || !parsed.role) return null;
    const rawRole = String(parsed.role).trim().toLowerCase();
    if (!VALID_STAFF_ROLES.has(rawRole as Exclude<UserRole, null>)) {
      clearActiveSession();
      return null;
    }
    const resolvedEmail = parsed.email || usernameToAuthEmail(parsed.username || "");
    const resolvedUsername = extractUsername(resolvedEmail, parsed.username);
    return {
      user: {
        uid: parsed.uid || `local-${resolvedEmail.replace(/[^a-zA-Z0-9]/g, "_")}`,
        email: resolvedEmail,
        username: resolvedUsername,
        displayName: parsed.displayName || resolvedUsername || "Staff SOUL"
      },
      role: rawRole as Exclude<UserRole, null>,
      mustChangePassword: !!parsed.mustChangePassword
    };
  } catch {
    return null;
  }
}

export function clearActiveSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {}
}

export interface UnifiedAthlete {
  id: string;
  name: string;
  nombres?: string;
  documento?: string;
  age?: number;
  category?: string;
  group: string;
  status?: AthleteClubStatus | string;
  statusReason?: string | null;
  statusStartDate?: string | null;
  statusExpectedReturnDate?: string | null;
  statusUpdatedAt?: string | null;
  statusHistory?: AthleteStatusHistoryEntry[];
  cartaLibertad?: AthleteCartaLibertadInfo | null;
  phone?: string;
  telefono?: string;
  email?: string;
  plan?: string;
  estado_pago?: "al_dia" | "en_mora" | string;
  financialStatus?: "Al día" | "Pago parcial" | "En mora" | string;
  fechaVencimiento?: string | null;
  valorPendiente?: number | null;
  valorAbonado?: number;
  parentName?: string;
  parentPhone?: string;
  eps?: string;
  lastPaymentDate?: string;
  lastPaymentReference?: string;
  originalId?: string;
  originalDocumento?: string;
  originalName?: string;
}

export interface UnifiedCoach {
  id: string;
  name: string;
  role: string;
  username?: string;
  email: string;
  phone: string;
  groups: string[];
  assignedGroups?: string[];
}

export interface UnifiedGroup {
  id: string;
  name: string;
  category: string;
  coach: string;
  location: string;
  schedule: string;
  athletes: number;
  studentsList: UnifiedAthlete[];
}

/**
 * Unifica entrenadores desde Firestore + localStorage (`soul_local_coaches`) + `initialCoaches`
 */
export function mergeCoachesData(firestoreCoaches: any[] = []): UnifiedCoach[] {
  let localCoaches: any[] = [];
  try {
    localCoaches = JSON.parse(localStorage.getItem("soul_local_coaches") || "[]");
  } catch {}

  const map = new Map<string, UnifiedCoach>();

  const sanitizeCoachGroups = (groups: unknown, fallbackGroups: string[] = []): string[] => {
    const cleaned = Array.isArray(groups)
      ? groups
          .map((g) => String(g || "").trim())
          .filter((g) => Boolean(g) && !isLegacyDemoGroupName(g))
      : [];
    if (cleaned.length > 0) return Array.from(new Set(cleaned));
    if (fallbackGroups.length > 0) return fallbackGroups;
    return [DEFAULT_OFFICIAL_GROUP];
  };

  // 1. Base semilla
  initialCoaches.forEach((ic, idx) => {
    const key = (ic.email || ic.name || "").trim().toLowerCase();
    map.set(key, {
      id: `init-coach-${idx}`,
      name: ic.name,
      role: ic.role,
      username: extractUsername(ic.email, (ic as any).username),
      email: ic.email,
      phone: ic.phone,
      groups: sanitizeCoachGroups(ic.groups)
    });
  });

  // 2. LocalStorage (sobreescribe o agrega nuevos entrenadores creados en el panel)
  localCoaches.forEach((lc, idx) => {
    const resolvedEmail = lc.email || (lc.username ? usernameToAuthEmail(lc.username) : "");
    const key = (resolvedEmail || lc.name || `local-${idx}`).trim().toLowerCase();
    const prev = map.get(key);
    map.set(key, {
      id: lc.id || `local-coach-${idx}`,
      name: lc.name || "Entrenador SOUL",
      role: lc.role || "Entrenador",
      username: extractUsername(resolvedEmail, lc.username),
      email: resolvedEmail,
      phone: lc.phone || "",
      groups: sanitizeCoachGroups(lc.groups, prev?.groups || [])
    });
  });

  // 3. Firestore (prioridad en tiempo real)
  firestoreCoaches.forEach((fc) => {
    const resolvedEmail = fc.email || (fc.username ? usernameToAuthEmail(fc.username) : "");
    const key = (resolvedEmail || fc.name || fc.id).trim().toLowerCase();
    const prev = map.get(key);
    map.set(key, {
      id: fc.id,
      name: fc.name || "Entrenador SOUL",
      role: fc.role || "Entrenador",
      username: extractUsername(resolvedEmail, fc.username),
      email: resolvedEmail,
      phone: fc.phone || "",
      groups: sanitizeCoachGroups(fc.groups, prev?.groups || [])
    });
  });

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function isAthleteInMora(
  athlete?: { estado_pago?: string | null; financialStatus?: string | null } | null
): boolean {
  if (!athlete) return false;
  const fin = String(athlete.financialStatus || "").trim().toLowerCase();
  const est = String(athlete.estado_pago || "").trim().toLowerCase();
  if (fin === "en mora") return true;
  if (est === "en_mora" && fin !== "pago parcial") return true;
  return false;
}

const ATHLETES_SUPPRESS_DEMO_KEY = "soul_athletes_replace_demo";
const OFFICIAL_ROSTER_VERSION_KEY = "soul_official_roster_version";
export const OFFICIAL_ROSTER_VERSION = "2026-12-active-roster-105-v3";

const EXCLUDED_INACTIVE_ID_SET = new Set(EXCLUDED_INACTIVE_ATHLETE_IDS);
const EXCLUDED_INACTIVE_DOC_SET = new Set(EXCLUDED_INACTIVE_ATHLETE_DOCS);

// Identificadores exactos de los 19 deportistas ficticios de prueba anteriores + registro basura del Excel
// NOTA: La deportista real "Angelica Maria Guzman Ramirez" (doc 1021312829, id ath_1021312829) se preserva intacta;
// únicamente se depura su registro demo anterior (id WV5q6R9yc200hwJFGUdJ / doc 1098765123 / angelica.guzman@gmail.com).
const LEGACY_DEMO_ATHLETE_IDS = new Set([
  "DVnGOXAzGKw6b9dZSdO9",
  "WV5q6R9yc200hwJFGUdJ",
  "ath_1093496820",
  "ath_1098765123",
  "ath_1023456789",
  "ath_1098765432",
  "ath_1014567890",
  "ath_1032654987",
  "ath_1019876543",
  "ath_1028765432",
  "ath_1017894561",
  "ath_1034567812",
  "ath_1021987654",
  "ath_1012345678",
  "ath_1035678901",
  "ath_1024567891",
  "ath_1016789012",
  "ath_1025678912",
  "ath_1013456789",
  "ath_1031245678",
  "ath_1026789123",
  "ath_23412341234"
]);

const LEGACY_DEMO_ATHLETE_DOCS = new Set([
  "1093496820",
  "1098765123",
  "1023456789",
  "1098765432",
  "1014567890",
  "1032654987",
  "1019876543",
  "1028765432",
  "1017894561",
  "1034567812",
  "1021987654",
  "1012345678",
  "1035678901",
  "1024567891",
  "1016789012",
  "1025678912",
  "1013456789",
  "1031245678",
  "1026789123",
  "23412341234"
]);

const LEGACY_DEMO_ATHLETE_EMAILS = new Set([
  "angelica.guzman@gmail.com",
  "carlos.ramirez@gmail.com",
  "sofia.m@gmail.com",
  "diego.gomez@hotmail.com",
  "valen.torres@gmail.com",
  "andres.silva@outlook.com",
  "mariana.restrepo@gmail.com",
  "juanp.castano@gmail.com",
  "camila.vargas@outlook.com",
  "santiago.mendoza@hotmail.com",
  "isabella.morales@gmail.com",
  "mateo.hernandez@gmail.com",
  "gaby.rincon@gmail.com",
  "sebastian.quintero@hotmail.com",
  "lucia.fernandez@gmail.com",
  "samuel.ospina@gmail.com",
  "valeria.duarte@gmail.com",
  "nicolas.bermudez@gmail.com"
]);

const LEGACY_DEMO_ONLY_NAMES = new Set([
  "andi rojas",
  "carlos ramirez",
  "sofia martinez",
  "diego gomez",
  "valentina torres",
  "andres silva",
  "mariana restrepo",
  "juan pablo castano",
  "camila andrea vargas",
  "santiago mendoza",
  "isabella morales",
  "mateo hernandez",
  "gabriela rincon",
  "sebastian quintero",
  "lucia fernandez",
  "samuel david ospina",
  "valeria duarte",
  "nicolas bermudez",
  "wefwed wefwefaw"
]);

function normalizeTextForMatch(raw?: unknown): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detecta si un registro corresponde a uno de los deportistas ficticios de prueba anteriores
 * o a una fila basura, para excluirlo y depurarlo permanentemente sin afectar a los 239 deportistas reales.
 */
export function isLegacyDemoAthlete(raw: any): boolean {
  if (!raw || typeof raw !== "object") return false;
  const idStr = String(raw.id || "").trim();
  const docStr = String(raw.documento || raw.numeroIdentidad || raw.cedula || "")
    .replace(/[\s.,-]/g, "")
    .trim();
  const emailStr = String(raw.email || "").trim().toLowerCase();
  const nameNorm = normalizeTextForMatch(raw.name || raw.nombres || "");

  if (idStr && (LEGACY_DEMO_ATHLETE_IDS.has(idStr) || idStr.startsWith("demo-"))) return true;
  if (docStr && LEGACY_DEMO_ATHLETE_DOCS.has(docStr)) return true;
  if (emailStr && LEGACY_DEMO_ATHLETE_EMAILS.has(emailStr)) return true;
  if (nameNorm && (LEGACY_DEMO_ONLY_NAMES.has(nameNorm) || nameNorm.includes("wefwed"))) return true;
  return false;
}

/**
 * Detecta si un deportista del archivo anterior quedó por fuera del listado oficial de deportistas ACTIVOS
 * (SIN PAGO, BLOQUEADO ADM, PAUSADO, INACTIVO, LESION/ENFERMEDAD o retirado del control vigente),
 * para depurarlo de caché local y Firestore. Si el admin lo reactiva manualmente después (`reactivatedAt`), se permite.
 */
export function isExcludedInactiveAthlete(raw: any): boolean {
  if (!raw || typeof raw !== "object") return false;
  if (raw.reactivatedAt) return false;
  const idStr = String(raw.id || "").trim();
  const docStr = String(raw.documento || raw.numeroIdentidad || raw.cedula || "")
    .replace(/\D/g, "")
    .trim();
  if (idStr && EXCLUDED_INACTIVE_ID_SET.has(idStr)) return true;
  if (docStr && EXCLUDED_INACTIVE_DOC_SET.has(docStr)) return true;
  return false;
}

// Índice rápido de los 105 deportistas oficiales ACTIVOS con sus categorías y planes actualizados
const OFFICIAL_ATHLETE_BY_ID = new Map<string, any>();
const OFFICIAL_ATHLETE_BY_NAME = new Map<string, any>();
const OFFICIAL_ATHLETE_BY_DOC = new Map<string, any>();
initialAthletes.forEach((ia: any) => {
  const idKey = String(ia.id || "").trim();
  const nameKey = normalizeTextForMatch(ia.name || ia.nombres || "");
  const docKey = String(ia.documento || "").replace(/[\s.,-]/g, "").trim();
  if (idKey) OFFICIAL_ATHLETE_BY_ID.set(idKey, ia);
  if (nameKey) OFFICIAL_ATHLETE_BY_NAME.set(nameKey, ia);
  if (docKey && !OFFICIAL_ATHLETE_BY_DOC.has(docKey)) OFFICIAL_ATHLETE_BY_DOC.set(docKey, ia);
});

function findOfficialAthleteMatch(raw: any): any | null {
  if (!raw || typeof raw !== "object") return null;
  const idKey = String(raw.id || raw.originalId || "").trim();
  if (idKey && OFFICIAL_ATHLETE_BY_ID.has(idKey)) return OFFICIAL_ATHLETE_BY_ID.get(idKey);
  const nameKey = normalizeTextForMatch(raw.name || raw.nombres || raw.originalName || "");
  if (nameKey && OFFICIAL_ATHLETE_BY_NAME.has(nameKey)) return OFFICIAL_ATHLETE_BY_NAME.get(nameKey);
  const docKey = String(raw.documento || raw.originalDocumento || "").replace(/[\s.,-]/g, "").trim();
  if (docKey && OFFICIAL_ATHLETE_BY_DOC.has(docKey)) return OFFICIAL_ATHLETE_BY_DOC.get(docKey);
  return null;
}

function resolveMigratedCategoryForAthlete(raw: any): { group: string; category: string } {
  const rawGroup = String(raw?.group || "").trim();
  // Si ya tiene un grupo válido no heredado de los 5 grupos de prueba descartados, conservarlo
  if (rawGroup && !isLegacyDemoGroupName(rawGroup)) {
    const exactOfficial = OFFICIAL_CLUB_GROUPS.find(
      (g) => normalizeTextForMatch(g.name) === normalizeTextForMatch(rawGroup)
    );
    return {
      group: exactOfficial ? exactOfficial.name : rawGroup,
      category: raw?.category || exactOfficial?.category || "Iniciación"
    };
  }
  // Si trae un grupo descartado (Selección A/B, Formativo Mañana/Tarde, Juvenil Especial) o viene vacío:
  const officialMatch = findOfficialAthleteMatch(raw);
  if (officialMatch?.group) {
    return {
      group: officialMatch.group,
      category: officialMatch.category || "Iniciación"
    };
  }
  return resolveOfficialClubCategory({
    nivelActual: raw?.nivelActual || raw?.nivel,
    genero: raw?.genero,
    age: raw?.age,
    rawGroup: undefined
  });
}

/**
 * Migración automática única por navegador al listado oficial de 239 deportistas reales y las 12 categorías oficiales:
 * - Limpia la bandera heredada de supresión de datos semilla para mostrar los 239 deportistas reales.
 * - Elimina los registros ficticios cacheados en `localStorage` y migra cualquier grupo de prueba descartado a su categoría oficial.
 * - Elimina los 5 grupos de prueba descartados del caché local (`soul_local_groups`, `soul_local_coaches`).
 */
export function ensureOfficialRosterMigration(): void {
  if (typeof window === "undefined") return;
  try {
    if (localStorage.getItem(OFFICIAL_ROSTER_VERSION_KEY) === OFFICIAL_ROSTER_VERSION) {
      return;
    }

    // Limpiar supresión antigua para habilitar la nueva base oficial del Excel
    localStorage.removeItem(ATHLETES_SUPPRESS_DEMO_KEY);

    // 1. Depurar deportistas ficticios e inactivos/retirados y sincronizar categorías/planes de activos en `soul_local_athletes`
    const storedLocal: any[] = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
    if (Array.isArray(storedLocal)) {
      const cleanedLocal = storedLocal
        .filter((item) => !isLegacyDemoAthlete(item) && !isExcludedInactiveAthlete(item))
        .map((item) => {
          const official = findOfficialAthleteMatch(item);
          if (official) {
            return {
              ...item,
              id: official.id,
              documento: official.documento,
              group: official.group,
              category: official.category,
              plan: official.plan,
              status: "Activo",
              financialStatus: "Al día",
              estado_pago: "al_dia",
              valorPendiente: null,
              nivelActual: official.nivelActual || item.nivelActual || "",
              jornada: official.jornada || item.jornada || "",
              ultimoMesCancelado: official.ultimoMesCancelado || null,
              beneficio: official.beneficio || "REGULAR",
              obsTesoreria: official.obsTesoreria || null,
              obsAdmin: official.obsAdmin || null,
              rosterSyncVersion: OFFICIAL_ROSTER_VERSION
            };
          }
          if (!item?.group || isLegacyDemoGroupName(item.group)) {
            const migrated = resolveMigratedCategoryForAthlete(item);
            return { ...item, group: migrated.group, category: migrated.category };
          }
          return item;
        });
      localStorage.setItem("soul_local_athletes", JSON.stringify(cleanedLocal));
    }

    const storedDeleted: any[] = JSON.parse(localStorage.getItem("soul_deleted_athletes") || "[]");
    if (Array.isArray(storedDeleted)) {
      const cleanedDeleted = storedDeleted.filter(
        (item) => !isLegacyDemoAthlete(item) && !isExcludedInactiveAthlete(item)
      );
      localStorage.setItem("soul_deleted_athletes", JSON.stringify(cleanedDeleted));
    }

    // 2. Descartar grupos de prueba anteriores de `soul_local_groups` y rehabilitar los 12 grupos oficiales
    const storedGroups: any[] = JSON.parse(localStorage.getItem("soul_local_groups") || "[]");
    if (Array.isArray(storedGroups)) {
      const cleanedGroups = storedGroups.filter((g) => !isLegacyDemoGroupName(g?.name));
      localStorage.setItem("soul_local_groups", JSON.stringify(cleanedGroups));
    }

    const officialGroupKeys = new Set<string>();
    OFFICIAL_CLUB_GROUPS.forEach((g) => {
      officialGroupKeys.add(g.name.trim().toLowerCase());
      officialGroupKeys.add(g.id.trim().toLowerCase());
    });
    const storedDeletedGroups: string[] = JSON.parse(localStorage.getItem("soul_deleted_groups") || "[]");
    if (Array.isArray(storedDeletedGroups)) {
      const cleanedDeletedGroups = storedDeletedGroups.filter(
        (k) => !officialGroupKeys.has(String(k || "").trim().toLowerCase())
      );
      localStorage.setItem("soul_deleted_groups", JSON.stringify(cleanedDeletedGroups));
    }

    // 3. Limpiar referencias a grupos viejos en `soul_local_coaches`
    const storedCoaches: any[] = JSON.parse(localStorage.getItem("soul_local_coaches") || "[]");
    if (Array.isArray(storedCoaches)) {
      const seedCoachMap = new Map(
        initialCoaches.map((c) => [(c.email || c.name).trim().toLowerCase(), c.groups])
      );
      const cleanedCoaches = storedCoaches.map((c) => {
        const key = String(c?.email || c?.name || "").trim().toLowerCase();
        const validGroups = Array.isArray(c?.groups)
          ? c.groups.filter((g: string) => Boolean(g) && !isLegacyDemoGroupName(g))
          : [];
        const fallbackGroups = seedCoachMap.get(key) || [DEFAULT_OFFICIAL_GROUP];
        return {
          ...c,
          groups: validGroups.length > 0 ? validGroups : fallbackGroups
        };
      });
      localStorage.setItem("soul_local_coaches", JSON.stringify(cleanedCoaches));
    }

    localStorage.setItem(OFFICIAL_ROSTER_VERSION_KEY, OFFICIAL_ROSTER_VERSION);
  } catch {}
}

let officialRosterFirestoreSyncPromise: Promise<{ purged: number; synced: number }> | null = null;
let officialRosterFirestoreSyncedSession = false;

/**
 * Elimina de Firestore todos los documentos de deportistas ficticios anteriores,
 * sincroniza los deportistas reales faltantes del Excel oficial (IDs `ath_*`)
 * y actualiza cualquier deportista real que todavía tenga un grupo antiguo descartado a su categoría oficial.
 * NO envía ni dispara ningún mensaje del bot de WhatsApp.
 */
export async function purgeFakeAthletesAndSyncOfficialRoster(
  firestoreAthletes: Array<Record<string, any>> = [],
  force = false
): Promise<{ purged: number; synced: number }> {
  if (!force && officialRosterFirestoreSyncedSession) {
    return { purged: 0, synced: 0 };
  }
  if (officialRosterFirestoreSyncPromise) {
    return officialRosterFirestoreSyncPromise;
  }

  officialRosterFirestoreSyncPromise = (async () => {
    try {
      const { deleteDoc, setDoc, serverTimestamp } = await import("firebase/firestore");

      // 1. Detectar y borrar en Firestore todos los documentos ficticios anteriores y deportistas no activos excluidos
      const staleDocs = firestoreAthletes.filter(
        (fa) => fa?.id && (isLegacyDemoAthlete(fa) || isExcludedInactiveAthlete(fa))
      );
      let purged = 0;
      if (staleDocs.length > 0) {
        const CHUNK_DEL = 15;
        for (let i = 0; i < staleDocs.length; i += CHUNK_DEL) {
          const chunk = staleDocs.slice(i, i + CHUNK_DEL);
          const delResults = await Promise.allSettled(
            chunk.map((fd) => withFirestoreTimeout(deleteDoc(doc(db, "athletes", String(fd.id))), 4500))
          );
          const okCount = delResults.filter((r) => r.status === "fulfilled").length;
          purged += okCount;
          if (i === 0 && okCount === 0) {
            return { purged: 0, synced: 0 };
          }
        }
      }

      // 2. Sincronizar en Firestore los 105 deportistas ACTIVOS oficiales (altas + categorías/planes actualizados)
      const existingValidById = new Map<string, Record<string, any>>();
      firestoreAthletes
        .filter((fa) => fa?.id && !isLegacyDemoAthlete(fa) && !isExcludedInactiveAthlete(fa))
        .forEach((fa) => existingValidById.set(String(fa.id).trim(), fa));

      const toSyncOfficial: Array<{ id: string; payload: Record<string, any> }> = [];

      initialAthletes.forEach((ia: any) => {
        const targetId = String(ia.id || `ath_${String(ia.documento || "").trim()}`).trim();
        if (!targetId) return;
        const existing = existingValidById.get(targetId);
        if (!existing) {
          toSyncOfficial.push({
            id: targetId,
            payload: {
              ...ia,
              estado_pago: "al_dia",
              rosterSyncVersion: OFFICIAL_ROSTER_VERSION,
              updatedAt: serverTimestamp()
            }
          });
        } else if (
          existing.rosterSyncVersion !== OFFICIAL_ROSTER_VERSION ||
          !existing.group ||
          isLegacyDemoGroupName(existing.group)
        ) {
          toSyncOfficial.push({
            id: targetId,
            payload: {
              documento: ia.documento,
              group: ia.group,
              category: ia.category,
              plan: ia.plan,
              status: "Activo",
              financialStatus: "Al día",
              estado_pago: "al_dia",
              valorPendiente: null,
              nivelActual: ia.nivelActual || existing.nivelActual || "",
              jornada: ia.jornada || existing.jornada || "",
              ultimoMesCancelado: ia.ultimoMesCancelado || null,
              beneficio: ia.beneficio || "REGULAR",
              obsTesoreria: ia.obsTesoreria || null,
              obsAdmin: ia.obsAdmin || null,
              rosterSyncVersion: OFFICIAL_ROSTER_VERSION,
              updatedAt: serverTimestamp()
            }
          });
        }
      });

      // También migrar cualquier deportista manual en Firestore que aún apunte a un grupo descartado
      existingValidById.forEach((fa, docId) => {
        if (toSyncOfficial.some((item) => item.id === docId)) return;
        if (!fa.group || isLegacyDemoGroupName(fa.group)) {
          const migrated = resolveMigratedCategoryForAthlete(fa);
          toSyncOfficial.push({
            id: docId,
            payload: {
              group: migrated.group,
              category: migrated.category,
              updatedAt: serverTimestamp()
            }
          });
        }
      });

      let synced = 0;
      if (toSyncOfficial.length > 0) {
        const CHUNK_WRITE = 20;
        for (let i = 0; i < toSyncOfficial.length; i += CHUNK_WRITE) {
          const chunk = toSyncOfficial.slice(i, i + CHUNK_WRITE);
          const writeResults = await Promise.allSettled(
            chunk.map((entry) =>
              withFirestoreTimeout(
                setDoc(doc(db, "athletes", entry.id), entry.payload, { merge: true }),
                4500
              )
            )
          );
          const okCount = writeResults.filter((r) => r.status === "fulfilled").length;
          synced += okCount;
          if (i === 0 && okCount === 0) {
            return { purged, synced: 0 };
          }
        }
      }

      officialRosterFirestoreSyncedSession = true;
      if (purged > 0 || synced > 0) {
        console.log(
          `[OfficialRosterSync] Firestore depurado: ${purged} deportista(s) ficticio(s) eliminado(s), ${synced} deportista(s) sincronizado(s) con categorías oficiales. (0 mensajes WhatsApp)`
        );
      }
      return { purged, synced };
    } catch {
      return { purged: 0, synced: 0 };
    } finally {
      officialRosterFirestoreSyncPromise = null;
    }
  })();

  return officialRosterFirestoreSyncPromise;
}

let officialGroupsFirestoreSyncPromise: Promise<{ purged: number; synced: number }> | null = null;
let officialGroupsFirestoreSyncedSession = false;

/**
 * Elimina de Firestore los 5 grupos de prueba descartados (Selección A/B, Formativo Mañana/Tarde, Juvenil Especial)
 * y garantiza que las 12 categorías oficiales del Club SOUL existan en Firestore (con ID determinístico `grp_*`).
 * NO dispara ningún mensaje del bot de WhatsApp.
 */
export async function purgeLegacyDemoGroupsAndSyncOfficialGroups(
  firestoreGroups: Array<Record<string, any>> = [],
  force = false
): Promise<{ purged: number; synced: number }> {
  if (!force && officialGroupsFirestoreSyncedSession) {
    return { purged: 0, synced: 0 };
  }
  if (officialGroupsFirestoreSyncPromise) {
    return officialGroupsFirestoreSyncPromise;
  }

  officialGroupsFirestoreSyncPromise = (async () => {
    try {
      const { deleteDoc, setDoc, serverTimestamp } = await import("firebase/firestore");

      // 1. Eliminar en Firestore los grupos de prueba descartados
      const legacyGroupDocs = firestoreGroups.filter((fg) => fg?.id && isLegacyDemoGroupName(fg?.name));
      let purged = 0;
      if (legacyGroupDocs.length > 0) {
        const delResults = await Promise.allSettled(
          legacyGroupDocs.map((lg) =>
            withFirestoreTimeout(deleteDoc(doc(db, "groups", String(lg.id))), 4500)
          )
        );
        purged = delResults.filter((r) => r.status === "fulfilled").length;
        if (purged === 0) {
          return { purged: 0, synced: 0 };
        }
      }

      // 2. Sincronizar las 12 categorías oficiales faltantes en Firestore
      const existingNames = new Set(
        firestoreGroups
          .filter((fg) => fg?.name && !isLegacyDemoGroupName(fg.name))
          .map((fg) => normalizeTextForMatch(fg.name))
      );
      const existingIds = new Set(
        firestoreGroups.filter((fg) => fg?.id).map((fg) => String(fg.id).trim())
      );

      let deletedKeys = new Set<string>();
      try {
        const delLocal: string[] = JSON.parse(localStorage.getItem("soul_deleted_groups") || "[]");
        if (Array.isArray(delLocal)) {
          deletedKeys = new Set(delLocal.map((k) => String(k || "").trim().toLowerCase()));
        }
      } catch {}

      const missingGroups = OFFICIAL_CLUB_GROUPS.filter((grp) => {
        const nameNorm = normalizeTextForMatch(grp.name);
        if (deletedKeys.has(grp.name.trim().toLowerCase()) || deletedKeys.has(grp.id.toLowerCase())) {
          return false;
        }
        return !existingIds.has(grp.id) && !existingNames.has(nameNorm);
      });

      let synced = 0;
      if (missingGroups.length > 0) {
        const writeResults = await Promise.allSettled(
          missingGroups.map((grp) =>
            withFirestoreTimeout(
              setDoc(
                doc(db, "groups", grp.id),
                {
                  ...grp,
                  updatedAt: serverTimestamp()
                },
                { merge: true }
              ),
              4500
            )
          )
        );
        synced = writeResults.filter((r) => r.status === "fulfilled").length;
      }

      officialGroupsFirestoreSyncedSession = true;
      if (purged > 0 || synced > 0) {
        console.log(
          `[OfficialGroupsSync] Firestore actualizado: ${purged} grupo(s) antiguo(s) descartado(s), ${synced} categoría(s) oficial(es) creada(s).`
        );
      }
      return { purged, synced };
    } catch {
      return { purged: 0, synced: 0 };
    } finally {
      officialGroupsFirestoreSyncPromise = null;
    }
  })();

  return officialGroupsFirestoreSyncPromise;
}

export function isDemoAthletesSuppressed(): boolean {
  ensureOfficialRosterMigration();
  try {
    return localStorage.getItem(ATHLETES_SUPPRESS_DEMO_KEY) === "true";
  } catch {
    return false;
  }
}

export function setDemoAthletesSuppressed(suppressed: boolean): void {
  try {
    if (suppressed) {
      localStorage.setItem(ATHLETES_SUPPRESS_DEMO_KEY, "true");
    } else {
      localStorage.removeItem(ATHLETES_SUPPRESS_DEMO_KEY);
    }
  } catch {}
}

/**
 * Unifica deportistas desde Firestore + localStorage (`soul_local_athletes`) + `initialAthletes`
 * eliminando siempre los antiguos deportistas ficticios y respetando ediciones, bajas y cargas CSV.
 */
export function mergeAthletesData(firestoreAthletes: any[] = []): UnifiedAthlete[] {
  ensureOfficialRosterMigration();
  let localAthletes: any[] = [];
  let deletedEntries: Array<{ id?: string; documento?: string; name?: string }> = [];
  const suppressDemoSeeds = isDemoAthletesSuppressed();
  try {
    localAthletes = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
  } catch {}
  try {
    deletedEntries = JSON.parse(localStorage.getItem("soul_deleted_athletes") || "[]");
  } catch {}

  const list: UnifiedAthlete[] = [];

  const normalizeAthlete = (raw: any, fallbackId: string): UnifiedAthlete => {
    const nameStr = String(raw.name || raw.nombres || "Deportista SOUL").trim();
    const docStr = raw.documento ? String(raw.documento).trim() : "";
    const phoneStr = String(raw.phone || raw.telefono || "").trim();
    const finStatus =
      raw.financialStatus ||
      (raw.estado_pago === "en_mora"
        ? "En mora"
        : raw.estado_pago === "pago_parcial"
        ? "Pago parcial"
        : "Al día");
    const estPago =
      raw.estado_pago ||
      (finStatus === "Al día"
        ? "al_dia"
        : finStatus === "Pago parcial"
        ? "pago_parcial"
        : "en_mora");
    const inMora = isAthleteInMora({ financialStatus: finStatus, estado_pago: estPago });
    const normalizedRawStatus = normalizeAthleteClubStatus(raw.status);
    const resolvedStatus: AthleteClubStatus = isExplicitSpecialClubStatus(normalizedRawStatus)
      ? normalizedRawStatus
      : inMora
      ? "Inactivo"
      : normalizedRawStatus;
    const resolvedCat = resolveMigratedCategoryForAthlete(raw);

    return {
      ...raw,
      id: raw.id || fallbackId,
      name: nameStr,
      nombres: nameStr,
      documento: docStr,
      age: raw.age !== undefined && raw.age !== null ? Number(raw.age) : 16,
      category: resolvedCat.category || "Iniciación",
      group: resolvedCat.group || DEFAULT_OFFICIAL_GROUP,
      status: resolvedStatus,
      phone: phoneStr,
      telefono: phoneStr,
      email: raw.email || "",
      plan: raw.plan || "Plan Básico",
      financialStatus: finStatus,
      estado_pago: estPago
    };
  };

  const findMatchIndex = (candidate: any): number => {
    const cId = String(candidate.id || "").trim();
    const cOrigId = String(candidate.originalId || "").trim();
    const cDoc = String(candidate.documento || "").trim();
    const cOrigDoc = String(candidate.originalDocumento || "").trim();
    const cName = String(candidate.name || candidate.nombres || "").trim().toLowerCase();
    const cOrigName = String(candidate.originalName || "").trim().toLowerCase();

    // 1. Priorizar coincidencia exacta por ID (protege a dos estudiantes distintos con documento duplicado por error)
    if (cId || cOrigId) {
      const byId = list.findIndex((item) => {
        const iId = String(item.id || "").trim();
        return Boolean(iId && ((cId && iId === cId) || (cOrigId && iId === cOrigId)));
      });
      if (byId >= 0) return byId;
    }

    // 2. Coincidencia exacta por nombre (original o actual)
    if (cName || cOrigName) {
      const byName = list.findIndex((item) => {
        const iName = String(item.name || "").trim().toLowerCase();
        return Boolean(iName && ((cOrigName && iName === cOrigName) || (cName && iName === cName)));
      });
      if (byName >= 0) return byName;
    }

    // 3. Coincidencia por documento (solo si no existe un conflicto de ID distinto)
    if (cDoc || cOrigDoc) {
      const byDoc = list.findIndex((item) => {
        const iDoc = String(item.documento || "").trim();
        const iId = String(item.id || "").trim();
        if (cId && iId && cId !== iId && cId.startsWith("ath_") && iId.startsWith("ath_")) {
          return false;
        }
        return Boolean(iDoc && ((cOrigDoc && iDoc === cOrigDoc) || (cDoc && iDoc === cDoc)));
      });
      if (byDoc >= 0) return byDoc;
    }

    return -1;
  };

  // 1. Base global oficial de deportistas — se omite únicamente si el admin reemplazó la base con otro CSV
  if (!suppressDemoSeeds) {
    initialAthletes.forEach((ia: any, idx) => {
      list.push(normalizeAthlete(ia, ia.id || `demo-${idx}`));
    });
  }

  // 2. Datos en vivo de Firestore (excluyendo siempre ficticios y deportistas inactivos/retirados)
  firestoreAthletes.forEach((fa: any, idx) => {
    if (isLegacyDemoAthlete(fa) || isExcludedInactiveAthlete(fa)) return;
    const normalized = normalizeAthlete(fa, fa.id || `fs-${idx}`);
    const matchIdx = findMatchIndex(normalized);
    if (matchIdx >= 0) {
      const base = list[matchIdx];
      // Si el documento de Firestore aún es de una versión anterior a la depuración de activos (v3),
      // preservar la categoría, plan y estado vigente del archivo de activos mientras sincroniza Firestore
      if (fa.rosterSyncVersion !== OFFICIAL_ROSTER_VERSION) {
        list[matchIdx] = {
          ...normalized,
          ...base,
          id: base.id || normalized.id,
          lastPaymentDate: normalized.lastPaymentDate || base.lastPaymentDate,
          lastPaymentReference: normalized.lastPaymentReference || base.lastPaymentReference
        };
      } else {
        list[matchIdx] = { ...base, ...normalized };
      }
    } else {
      list.push(normalized);
    }
  });

  // 3. Modificaciones y creaciones locales (`soul_local_athletes`) tienen máxima prioridad (excluyendo ficticios e inactivos)
  localAthletes.forEach((la: any, idx) => {
    if (isLegacyDemoAthlete(la) || isExcludedInactiveAthlete(la)) return;
    const normalized = normalizeAthlete(la, la.id || `local-ath-${idx}`);
    const matchIdx = findMatchIndex(la);
    if (matchIdx >= 0) {
      list[matchIdx] = {
        ...list[matchIdx],
        ...normalized,
        id: normalized.id || list[matchIdx].id
      };
    } else {
      list.push(normalized);
    }
  });

  // 4. Filtrar eliminados
  const isDeleted = (item: UnifiedAthlete) => {
    const iId = String(item.id || "").trim();
    const iDoc = String(item.documento || "").trim();
    const iName = String(item.name || "").trim().toLowerCase();

    return deletedEntries.some((del) => {
      if (del.id && iId === del.id) return true;
      if (del.id && iId && del.id !== iId && del.id.startsWith("ath_") && iId.startsWith("ath_")) {
        return false;
      }
      if (del.name && iName === del.name.trim().toLowerCase()) return true;
      if (del.documento && iDoc && iDoc === del.documento && !del.id) return true;
      return false;
    });
  };

  return list
    .filter((item) => !isDeleted(item))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Guarda o actualiza un deportista en Firestore (`setDoc` con merge) y persiste inmediatamente
 * en `soul_local_athletes` para que las modificaciones funcionen siempre incluso con reglas restringidas.
 */
export async function saveAthleteToDatabase(
  payload: Record<string, any>,
  editingAthlete?: { id?: string; documento?: string; name?: string } | null
): Promise<UnifiedAthlete> {
  const { setDoc, addDoc, serverTimestamp } = await import("firebase/firestore");

  let targetId = editingAthlete?.id || payload.id || "";
  const isLocalOrDemoId =
    !targetId ||
    targetId.startsWith("demo-") ||
    targetId.startsWith("init-ath-") ||
    targetId.startsWith("seed-") ||
    targetId.startsWith("offline-");

  // Copia limpia para LocalStorage (sin objetos centinela de Firebase)
  // Regla global: si un estudiante está en mora, automáticamente queda en estado "Inactivo".
  const cleanPayload: Record<string, any> = {
    ...payload,
    rosterSyncVersion: OFFICIAL_ROSTER_VERSION
  };
  delete cleanPayload.updatedAt;
  delete cleanPayload.createdAt;
  const normalizedPayloadStatus = normalizeAthleteClubStatus(cleanPayload.status);
  if (isAthleteInMora(cleanPayload) && !isExplicitSpecialClubStatus(normalizedPayloadStatus)) {
    cleanPayload.status = "Inactivo";
  } else {
    cleanPayload.status = normalizedPayloadStatus;
  }
  // Si el administrador crea o reactiva manualmente a un deportista que antes estaba inactivo, permitirlo explícitamente
  if (isExcludedInactiveAthlete({ ...cleanPayload, id: targetId })) {
    cleanPayload.reactivatedAt = Date.now();
  }

  const cleanDocForId = String(cleanPayload.documento || "").replace(/\D/g, "").trim();
  const resolvedTargetId =
    targetId && !isLocalOrDemoId
      ? targetId
      : cleanDocForId
      ? `ath_${cleanDocForId}`
      : targetId || `athlete-local-${Date.now()}`;

  const savedRecord: UnifiedAthlete = {
    ...(cleanPayload as any),
    id: resolvedTargetId,
    originalId: editingAthlete?.id || resolvedTargetId,
    originalDocumento: editingAthlete?.documento || cleanPayload.documento || "",
    originalName: editingAthlete?.name || cleanPayload.name || ""
  };

  // 1. Persistencia local inmediata (0 ms) para evitar bloqueos de interfaz en conexiones lentas o sin red
  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
    const filtered = stored.filter((item) => {
      if (item.id && (item.id === savedRecord.id || item.id === editingAthlete?.id)) return false;
      // Si ambos tienen IDs oficiales distintos (`ath_...`), no sobreescribir aunque compartan documento repetido
      if (
        item.id &&
        savedRecord.id &&
        item.id !== savedRecord.id &&
        String(item.id).startsWith("ath_") &&
        String(savedRecord.id).startsWith("ath_")
      ) {
        return true;
      }
      if (
        editingAthlete?.name &&
        item.name &&
        String(item.name).trim().toLowerCase() === String(editingAthlete.name).trim().toLowerCase()
      ) {
        return false;
      }
      if (
        editingAthlete?.documento &&
        item.documento &&
        String(item.documento).trim() === String(editingAthlete.documento).trim()
      ) {
        return false;
      }
      if (
        savedRecord.documento &&
        item.documento &&
        String(item.documento).trim() === String(savedRecord.documento).trim()
      ) {
        return false;
      }
      return true;
    });
    filtered.push(savedRecord);
    localStorage.setItem("soul_local_athletes", JSON.stringify(filtered));

    // Si estaba marcado como eliminado antes, quitarlo de la lista de eliminados
    const deleted: any[] = JSON.parse(localStorage.getItem("soul_deleted_athletes") || "[]");
    const cleanDeleted = deleted.filter(
      (d) =>
        d.id !== savedRecord.id &&
        d.documento !== savedRecord.documento &&
        (d.name || "").toLowerCase() !== (savedRecord.name || "").toLowerCase()
    );
    localStorage.setItem("soul_deleted_athletes", JSON.stringify(cleanDeleted));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-athletes-updated"));
  }

  // 2. Sincronización no bloqueante con Firestore (con timeout de seguridad)
  void (async () => {
    try {
      if (resolvedTargetId && !resolvedTargetId.startsWith("athlete-local-")) {
        await withFirestoreTimeout(
          setDoc(
            doc(db, "athletes", resolvedTargetId),
            {
              ...cleanPayload,
              updatedAt: serverTimestamp()
            },
            { merge: true }
          ),
          4000
        );
      } else {
        await withFirestoreTimeout(
          addDoc(collection(db, "athletes"), {
            ...cleanPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          }),
          4000
        );
      }
    } catch {
      // Sin conexión o reglas restringidas: cambios ya persistidos localmente
    }
  })();

  return savedRecord;
}

/**
 * Elimina un deportista de Firestore y registra su baja en `soul_deleted_athletes` y `soul_local_athletes`
 */
export async function deleteAthleteFromDatabase(target: {
  id: string;
  name?: string;
  documento?: string;
}): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");

  try {
    await deleteDoc(doc(db, "athletes", target.id));
  } catch {}

  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
    const filtered = stored.filter((a) => {
      if (a.id === target.id) return false;
      if (
        a.id &&
        target.id &&
        a.id !== target.id &&
        String(a.id).startsWith("ath_") &&
        String(target.id).startsWith("ath_")
      ) {
        return true;
      }
      if (target.name && (a.name || "").trim().toLowerCase() === target.name.trim().toLowerCase()) {
        return false;
      }
      if (target.documento && a.documento === target.documento && !target.id) {
        return false;
      }
      return true;
    });
    localStorage.setItem("soul_local_athletes", JSON.stringify(filtered));

    const deleted: any[] = JSON.parse(localStorage.getItem("soul_deleted_athletes") || "[]");
    deleted.push({
      id: target.id,
      name: target.name || "",
      documento: target.documento || ""
    });
    localStorage.setItem("soul_deleted_athletes", JSON.stringify(deleted));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-athletes-updated"));
  }
}

export interface BatchImportAthletesSummary {
  totalProcessed: number;
  addedCount: number;
  updatedCount: number;
  syncedFirestoreCount: number;
  mode: "merge" | "replace";
}

function buildDeterministicAthleteDocId(rec: Record<string, any>, index: number): string {
  const cleanDoc = String(rec.documento || "").replace(/[^\w]/g, "").trim();
  if (cleanDoc.length >= 4) {
    return `ath_${cleanDoc}`;
  }
  const slug = String(rec.name || rec.nombres || `deportista_${index}`)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 42);
  return `ath_csv_${slug || index}`;
}

/**
 * Importación masiva global de deportistas desde CSV.
 * - mode === "replace": sustituye los deportistas de prueba dejando únicamente los del CSV.
 * - mode === "merge": combina sin duplicados (actualiza coincidencias por documento o nombre y agrega los nuevos).
 */
export async function importAthletesBatchToDatabase(
  records: Array<Record<string, any>>,
  mode: "merge" | "replace",
  existingAthletes: Array<Record<string, any>> = []
): Promise<BatchImportAthletesSummary> {
  const { setDoc, deleteDoc, serverTimestamp } = await import("firebase/firestore");

  let addedCount = 0;
  let updatedCount = 0;
  let syncedFirestoreCount = 0;

  const existingByDoc = new Map<string, any>();
  const existingByName = new Map<string, any>();
  existingAthletes.forEach((ex) => {
    const d = String(ex.documento || "").replace(/[\s.,-]/g, "").trim();
    const n = String(ex.name || ex.nombres || "").trim().toLowerCase();
    if (d) existingByDoc.set(d, ex);
    if (n) existingByName.set(n, ex);
  });

  const preparedRecords: UnifiedAthlete[] = records.map((raw, idx) => {
    const cleanDoc = String(raw.documento || "").replace(/[\s.,-]/g, "").trim();
    const cleanName = String(raw.name || raw.nombres || "").trim();
    const matchedExisting =
      mode === "merge"
        ? (cleanDoc ? existingByDoc.get(cleanDoc) : null) || existingByName.get(cleanName.toLowerCase()) || null
        : null;

    if (matchedExisting) {
      updatedCount += 1;
    } else {
      addedCount += 1;
    }

    const existingId = matchedExisting?.id ? String(matchedExisting.id) : "";
    const isDemoOrTempId =
      !existingId ||
      existingId.startsWith("demo-") ||
      existingId.startsWith("init-ath-") ||
      existingId.startsWith("seed-");

    const finalId = !isDemoOrTempId ? existingId : buildDeterministicAthleteDocId(raw, idx);

    const inMora = isAthleteInMora(raw);
    const resolvedStatus = inMora ? "Inactivo" : raw.status || matchedExisting?.status || "Activo";

    return {
      ...(matchedExisting || {}),
      ...raw,
      id: finalId,
      name: cleanName,
      nombres: cleanName,
      documento: cleanDoc,
      status: resolvedStatus,
      phone: String(raw.phone || raw.telefono || "").trim(),
      telefono: String(raw.phone || raw.telefono || "").trim(),
      archivos: matchedExisting?.archivos || raw.archivos || null,
      originalId: matchedExisting?.id || finalId,
      originalDocumento: matchedExisting?.documento || cleanDoc,
      originalName: matchedExisting?.name || cleanName
    } as UnifiedAthlete;
  });

  // 1. Actualizar almacenamiento local inmediatamente (sincronización global instantánea en todos los módulos)
  try {
    if (mode === "replace") {
      setDemoAthletesSuppressed(true);
      localStorage.setItem("soul_deleted_athletes", "[]");
      localStorage.setItem("soul_local_athletes", JSON.stringify(preparedRecords));
    } else {
      const stored: any[] = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
      const nextStored = Array.isArray(stored) ? [...stored] : [];

      preparedRecords.forEach((rec) => {
        const recDoc = String(rec.documento || "").trim();
        const recName = String(rec.name || "").trim().toLowerCase();
        const idx = nextStored.findIndex((item) => {
          const iDoc = String(item.documento || "").trim();
          const iName = String(item.name || item.nombres || "").trim().toLowerCase();
          if (item.id && item.id === rec.id) return true;
          if (recDoc && iDoc && iDoc === recDoc) return true;
          if (recName && iName && iName === recName) return true;
          return false;
        });
        if (idx >= 0) {
          nextStored[idx] = { ...nextStored[idx], ...rec };
        } else {
          nextStored.push(rec);
        }
      });

      localStorage.setItem("soul_local_athletes", JSON.stringify(nextStored));

      // Quitar de eliminados cualquier deportista que venga de nuevo en el CSV
      const deleted: any[] = JSON.parse(localStorage.getItem("soul_deleted_athletes") || "[]");
      if (Array.isArray(deleted) && deleted.length > 0) {
        const importedDocs = new Set(preparedRecords.map((r) => String(r.documento || "").trim()).filter(Boolean));
        const importedNames = new Set(preparedRecords.map((r) => String(r.name || "").trim().toLowerCase()));
        const cleanDeleted = deleted.filter(
          (d) =>
            !importedDocs.has(String(d.documento || "").trim()) &&
            !importedNames.has(String(d.name || "").trim().toLowerCase())
        );
        localStorage.setItem("soul_deleted_athletes", JSON.stringify(cleanDeleted));
      }
    }
  } catch {}

  // 2. Sincronizar con Firestore (en bloques controlados y sin bloquear si las reglas restringen escritura)
  const newIds = new Set(preparedRecords.map((r) => r.id));

  if (mode === "replace") {
    try {
      const existingSnap = await withFirestoreTimeout(getDocs(collection(db, "athletes")), 4500);
      const staleDocs = existingSnap.docs.filter((d) => !newIds.has(d.id));
      await Promise.allSettled(staleDocs.map((d) => deleteDoc(doc(db, "athletes", d.id))));
    } catch {
      // Firestore sin permisos o sin conexión
    }
  }

  const CHUNK_SIZE = 15;
  for (let i = 0; i < preparedRecords.length; i += CHUNK_SIZE) {
    const chunk = preparedRecords.slice(i, i + CHUNK_SIZE);
    const results = await Promise.allSettled(
      chunk.map((rec) => {
        const cleanFirestorePayload: Record<string, any> = { ...rec };
        delete cleanFirestorePayload.createdAt;
        delete cleanFirestorePayload.updatedAt;
        delete cleanFirestorePayload.originalId;
        delete cleanFirestorePayload.originalDocumento;
        delete cleanFirestorePayload.originalName;
        return withFirestoreTimeout(
          setDoc(
            doc(db, "athletes", rec.id),
            {
              ...cleanFirestorePayload,
              updatedAt: serverTimestamp()
            },
            { merge: true }
          ),
          4500
        );
      })
    );
    syncedFirestoreCount += results.filter((r) => r.status === "fulfilled").length;
    // Si el primer lote falló completo por permisos de Firestore, no retrasar los demás lotes
    if (i === 0 && syncedFirestoreCount === 0) {
      break;
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-athletes-updated"));
  }

  return {
    totalProcessed: preparedRecords.length,
    addedCount,
    updatedCount,
    syncedFirestoreCount,
    mode
  };
}

/**
 * Unifica grupos desde Firestore + localStorage (`soul_local_groups`) + `initialGroups`
 * y vincula automáticamente los deportistas reales de cada grupo y los grupos asignados a cada profe.
 */
export function mergeGroupsData(
  firestoreGroups: any[] = [],
  coaches: UnifiedCoach[] = [],
  athletes: UnifiedAthlete[] = []
): UnifiedGroup[] {
  ensureOfficialRosterMigration();
  let localGroups: any[] = [];
  let deletedGroupKeys: string[] = [];
  try {
    localGroups = JSON.parse(localStorage.getItem("soul_local_groups") || "[]");
  } catch {}
  try {
    deletedGroupKeys = JSON.parse(localStorage.getItem("soul_deleted_groups") || "[]");
  } catch {}
  const deletedSet = new Set(deletedGroupKeys.map((k) => String(k || "").trim().toLowerCase()));

  const map = new Map<string, Omit<UnifiedGroup, "athletes" | "studentsList">>();
  const officialOrder = new Map<string, number>(
    OFFICIAL_CLUB_GROUPS.map((g, idx) => [g.name.trim().toLowerCase(), idx])
  );

  // 1. Base oficial de las 12 categorías del Club SOUL (respetando renombrados o eliminados)
  initialGroups.forEach((ig, idx) => {
    const key = ig.name.trim().toLowerCase();
    const id = ig.id || `init-grp-${idx}`;
    if (isLegacyDemoGroupName(ig.name)) return;
    if (deletedSet.has(key) || deletedSet.has(id.toLowerCase())) return;
    map.set(key, {
      id,
      name: ig.name,
      category: ig.category,
      coach: ig.coach,
      location: ig.location,
      schedule: ig.schedule
    });
  });

  // 2. Firestore (excluyendo siempre los 5 grupos de prueba descartados)
  firestoreGroups.forEach((fg) => {
    if (!fg?.name || isLegacyDemoGroupName(fg.name)) return;
    const key = fg.name.trim().toLowerCase();
    if (deletedSet.has(key) || (fg.id && deletedSet.has(String(fg.id).toLowerCase()))) return;
    const prev = map.get(key);
    map.set(key, {
      id: fg.id,
      name: fg.name,
      category: fg.category || prev?.category || "Iniciación",
      coach: fg.coach || prev?.coach || "Por asignar",
      location: fg.location || prev?.location || "Parque del Country Sur",
      schedule: fg.schedule || prev?.schedule || "Horario por definir"
    });
  });

  // 3. LocalStorage (`soul_local_groups`) tiene prioridad sobre ediciones recientes (excluyendo grupos descartados)
  localGroups.forEach((lg, idx) => {
    if (!lg?.name || isLegacyDemoGroupName(lg.name)) return;
    const key = lg.name.trim().toLowerCase();
    if (deletedSet.has(key) || (lg.id && deletedSet.has(String(lg.id).toLowerCase()))) return;
    const prev = map.get(key);
    map.set(key, {
      id: lg.id || prev?.id || `local-grp-${idx}`,
      name: lg.name,
      category: lg.category || prev?.category || "Iniciación",
      coach: lg.coach || prev?.coach || "Por asignar",
      location: lg.location || prev?.location || "Parque del Country Sur",
      schedule: lg.schedule || prev?.schedule || "Horario por definir"
    });
  });

  // 4. Asegurar que cualquier grupo válido asignado a un entrenador exista en el mapa (excluyendo grupos descartados)
  coaches.forEach((c) => {
    (c.groups || []).forEach((gName) => {
      const cleanG = (gName || "").trim();
      if (!cleanG || isLegacyDemoGroupName(cleanG)) return;
      const key = cleanG.toLowerCase();
      if (deletedSet.has(key)) return;
      if (!map.has(key)) {
        map.set(key, {
          id: `coach-grp-${key.replace(/[^a-z0-9]/g, "_")}`,
          name: cleanG,
          category: cleanG.toLowerCase().includes("juvenil")
            ? "Juvenil"
            : cleanG.toLowerCase().includes("infantil")
            ? "Infantil"
            : cleanG.toLowerCase().includes("iniciación") || cleanG.toLowerCase().includes("iniciacion")
            ? "Iniciación"
            : cleanG.toLowerCase().includes("fundament")
            ? "Fundamentación"
            : cleanG.toLowerCase().includes("tecnific")
            ? "Tecnificación"
            : cleanG.toLowerCase().includes("mayor")
            ? "Mayores"
            : cleanG.toLowerCase().includes("especializ")
            ? "Especialización"
            : "Iniciación",
          coach: c.name,
          location: "Parque del Country Sur",
          schedule: "Horario por definir"
        });
      }
    });
  });

  // 5. Vincular los deportistas reales de cada categoría y ordenar según progresión oficial del club
  return Array.from(map.values())
    .map((grp) => {
      const studentsList = athletes.filter(
        (a) => (a.group || "").trim().toLowerCase() === grp.name.trim().toLowerCase()
      );
      return {
        ...grp,
        athletes: studentsList.length,
        studentsList
      };
    })
    .sort((a, b) => {
      const orderA = officialOrder.get(a.name.trim().toLowerCase());
      const orderB = officialOrder.get(b.name.trim().toLowerCase());
      if (orderA !== undefined && orderB !== undefined) return orderA - orderB;
      if (orderA !== undefined) return -1;
      if (orderB !== undefined) return 1;
      return a.name.localeCompare(b.name);
    });
}

/**
 * Crea o edita un grupo en Firestore + `soul_local_groups`.
 * Si cambia el nombre del grupo, propaga automáticamente el nuevo nombre a todos sus deportistas y entrenadores
 * y oculta el nombre anterior para que no quede duplicado.
 */
export async function saveGroupToDatabase(
  payload: {
    name: string;
    category: string;
    coach: string;
    location: string;
    schedule: string;
    athletes?: number;
  },
  editingGroup?: { id?: string; name: string } | null,
  affectedAthletes: UnifiedAthlete[] = []
): Promise<{ id: string; renamedFrom?: string; movedAthletesCount: number }> {
  const { addDoc, setDoc, serverTimestamp } = await import("firebase/firestore");

  const cleanName = payload.name.trim();
  const oldName = editingGroup?.name ? editingGroup.name.trim() : "";
  const wasRenamed = Boolean(oldName && oldName.toLowerCase() !== cleanName.toLowerCase());

  let targetId = editingGroup?.id || "";
  const isSyntheticId =
    !targetId ||
    targetId.startsWith("init-grp-") ||
    targetId.startsWith("local-grp-") ||
    targetId.startsWith("coach-grp-");

  const groupData = {
    name: cleanName,
    category: payload.category || "Iniciación",
    coach: payload.coach.trim() || "Por asignar",
    location: payload.location.trim() || "Parque del Country Sur",
    schedule: payload.schedule.trim() || "Horario por definir",
    athletes: Number(payload.athletes) || 0
  };

  // 1. Persistir inmediatamente en localStorage (`soul_local_groups`, `soul_deleted_groups` y atletas renombrados) -> 0 ms
  try {
    if (!targetId) targetId = `local-grp-${Date.now()}`;
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_groups") || "[]");
    const filtered = Array.isArray(stored)
      ? stored.filter((g) => {
          const gName = String(g?.name || "").trim().toLowerCase();
          if (g?.id && (g.id === targetId || (editingGroup?.id && g.id === editingGroup.id))) return false;
          if (gName === cleanName.toLowerCase()) return false;
          if (wasRenamed && gName === oldName.toLowerCase()) return false;
          return true;
        })
      : [];
    filtered.push({ id: targetId, ...groupData });
    localStorage.setItem("soul_local_groups", JSON.stringify(filtered));

    const deleted: string[] = JSON.parse(localStorage.getItem("soul_deleted_groups") || "[]");
    const nextDeleted = new Set(
      (Array.isArray(deleted) ? deleted : []).map((k) => String(k || "").trim().toLowerCase())
    );
    nextDeleted.delete(cleanName.toLowerCase());
    nextDeleted.delete(targetId.toLowerCase());
    if (wasRenamed) {
      nextDeleted.add(oldName.toLowerCase());
      if (editingGroup?.id && editingGroup.id !== targetId) {
        nextDeleted.add(editingGroup.id.toLowerCase());
      }
    }
    localStorage.setItem("soul_deleted_groups", JSON.stringify(Array.from(nextDeleted)));
  } catch {}

  // Si se renombró el grupo, actualizar en bloque todos sus deportistas en localStorage (1 sola escritura) y entrenadores
  const toUpdateAthletes = wasRenamed
    ? affectedAthletes.filter(
        (a) => (a.group || "").trim().toLowerCase() === oldName.toLowerCase()
      )
    : [];
  const movedAthletesCount = toUpdateAthletes.length;

  if (wasRenamed && toUpdateAthletes.length > 0) {
    try {
      const storedAth: any[] = JSON.parse(localStorage.getItem("soul_local_athletes") || "[]");
      const mapById = new Map<string, any>();
      (Array.isArray(storedAth) ? storedAth : []).forEach((item) => {
        if (item?.id) mapById.set(String(item.id), item);
      });
      toUpdateAthletes.forEach((ath) => {
        const cleanCopy: Record<string, any> = { ...ath, group: cleanName };
        delete cleanCopy.createdAt;
        delete cleanCopy.updatedAt;
        mapById.set(String(ath.id), {
          ...cleanCopy,
          originalId: ath.id,
          originalDocumento: ath.documento || "",
          originalName: ath.name || ""
        });
      });
      localStorage.setItem("soul_local_athletes", JSON.stringify(Array.from(mapById.values())));
    } catch {}

    try {
      const localCoaches: any[] = JSON.parse(localStorage.getItem("soul_local_coaches") || "[]");
      if (Array.isArray(localCoaches) && localCoaches.length > 0) {
        const updatedCoaches = localCoaches.map((c) => ({
          ...c,
          groups: Array.isArray(c.groups)
            ? c.groups.map((g: string) =>
                String(g || "").trim().toLowerCase() === oldName.toLowerCase() ? cleanName : g
              )
            : c.groups
        }));
        localStorage.setItem("soul_local_coaches", JSON.stringify(updatedCoaches));
      }
    } catch {}
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-groups-updated"));
    window.dispatchEvent(new Event("soul-athletes-updated"));
  }

  // 2. Sincronizar con Firestore en segundo plano (en lotes paralelos con timeout corto, sin congelar la interfaz)
  void (async () => {
    try {
      if (targetId && !isSyntheticId) {
        await withFirestoreTimeout(
          setDoc(
            doc(db, "groups", targetId),
            { ...groupData, updatedAt: serverTimestamp() },
            { merge: true }
          ),
          3500
        );
      } else {
        const ref = await withFirestoreTimeout(
          addDoc(collection(db, "groups"), {
            ...groupData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          }),
          3500
        );
        targetId = ref.id;
      }

      if (wasRenamed && toUpdateAthletes.length > 0) {
        const CHUNK = 20;
        for (let i = 0; i < toUpdateAthletes.length; i += CHUNK) {
          const batch = toUpdateAthletes.slice(i, i + CHUNK);
          const results = await Promise.allSettled(
            batch.map((ath) => {
              const docId =
                ath.id && !String(ath.id).startsWith("demo-")
                  ? String(ath.id)
                  : ath.documento
                  ? `ath_${String(ath.documento).trim()}`
                  : String(ath.id);
              return withFirestoreTimeout(
                setDoc(
                  doc(db, "athletes", docId),
                  { group: cleanName, updatedAt: serverTimestamp() },
                  { merge: true }
                ),
                3500
              );
            })
          );
          if (i === 0 && results.every((r) => r.status === "rejected")) break;
        }
      }
    } catch {
      // Sin conexión o reglas restringidas: cambios ya guardados localmente
    }
  })();

  return {
    id: targetId,
    renamedFrom: wasRenamed ? oldName : undefined,
    movedAthletesCount
  };
}

/**
 * Elimina un grupo de Firestore + `soul_local_groups` y registra su baja en `soul_deleted_groups`.
 */
export async function deleteGroupFromDatabase(target: { id: string; name: string }): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");
  try {
    if (
      target.id &&
      !target.id.startsWith("init-grp-") &&
      !target.id.startsWith("local-grp-") &&
      !target.id.startsWith("coach-grp-")
    ) {
      await deleteDoc(doc(db, "groups", target.id));
    }
  } catch {}

  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_groups") || "[]");
    const filtered = (Array.isArray(stored) ? stored : []).filter(
      (g) =>
        g?.id !== target.id &&
        String(g?.name || "").trim().toLowerCase() !== target.name.trim().toLowerCase()
    );
    localStorage.setItem("soul_local_groups", JSON.stringify(filtered));

    const deleted: string[] = JSON.parse(localStorage.getItem("soul_deleted_groups") || "[]");
    const nextDeleted = new Set(
      (Array.isArray(deleted) ? deleted : []).map((k) => String(k || "").trim().toLowerCase())
    );
    nextDeleted.add(target.name.trim().toLowerCase());
    if (target.id) nextDeleted.add(target.id.trim().toLowerCase());
    localStorage.setItem("soul_deleted_groups", JSON.stringify(Array.from(nextDeleted)));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-groups-updated"));
  }
}

/**
 * Identifica al entrenador logueado (por usuario, correo o nombre) y devuelve sus grupos asignados junto con sus deportistas.
 */
export function resolveCoachAssignedGroups(
  user: { email?: string | null; displayName?: string | null; username?: string | null } | null,
  coaches: UnifiedCoach[],
  groups: UnifiedGroup[]
): {
  coachProfile: UnifiedCoach | null;
  assignedGroups: UnifiedGroup[];
  assignedGroupNames: string[];
} {
  if (!user) {
    return { coachProfile: null, assignedGroups: groups, assignedGroupNames: groups.map((g) => g.name) };
  }

  const cleanEmail = (user.email || "").trim().toLowerCase();
  const cleanUsername = extractUsername(cleanEmail, user.username);
  const cleanDisplayName = (user.displayName || "").trim().toLowerCase();

  // Buscar perfil del entrenador por usuario, email o nombre
  const coachProfile =
    coaches.find((c) => {
      const cUser = extractUsername(c.email, c.username);
      return cleanUsername !== "" && cUser === cleanUsername;
    }) ||
    coaches.find((c) => (c.email || "").trim().toLowerCase() === cleanEmail && cleanEmail !== "") ||
    coaches.find((c) => (c.name || "").trim().toLowerCase() === cleanDisplayName && cleanDisplayName !== "") ||
    null;

  const assignedNamesSet = new Set<string>();

  if (coachProfile) {
    (coachProfile.groups || []).forEach((g) => {
      if (g) assignedNamesSet.add(g.trim().toLowerCase());
    });
  }

  // También incluir cualquier grupo cuyo campo `coach` coincida con el nombre del entrenador
  const targetCoachName = (coachProfile?.name || cleanDisplayName || "").trim().toLowerCase();
  if (targetCoachName) {
    groups.forEach((g) => {
      const gCoach = (g.coach || "").trim().toLowerCase();
      if (gCoach && (gCoach === targetCoachName || gCoach.includes(targetCoachName) || targetCoachName.includes(gCoach))) {
        assignedNamesSet.add(g.name.trim().toLowerCase());
      }
    });
  }

  const assignedGroups = groups.filter((g) => assignedNamesSet.has(g.name.trim().toLowerCase()));

  // Si un entrenador recién creado no tenía grupos específicos encontrados, mostrar los grupos de su perfil o todos como respaldo
  const finalAssigned = assignedGroups.length > 0 ? assignedGroups : groups;

  return {
    coachProfile,
    assignedGroups: finalAssigned,
    assignedGroupNames: finalAssigned.map((g) => g.name)
  };
}

export type FinanceTxStatus = "completed" | "partial" | "pending" | "declined";

export interface UnifiedFinanceTx {
  id: string;
  txCode: string;
  sortIso?: string;
  date: string;
  athlete: string;
  athleteId?: string;
  athleteDocument?: string;
  type: "income" | "expense";
  paymentCategory?: "suscripcion" | "torneo" | "otro";
  amount: number;
  status: FinanceTxStatus;
  approvalType?: "full" | "partial";
  totalExpectedAmount?: number;
  remainingBalance?: number;
  approvalNotes?: string;
  concept: string;
  paymentMethod?: string;
  planName?: string;
  period?: string;
  payerName?: string;
  payerPhone?: string;
  receiptUrl?: string;
  receiptUrls?: string[];
  wompiReference?: string;
  wompiTxId?: string;
  tournamentId?: string;
  tournamentName?: string;
  revisado?: boolean;
  isDemoData?: boolean;
  createdAt?: any;
}

const SPANISH_MONTH_TO_NUM: Record<string, string> = {
  ene: "01",
  feb: "02",
  mar: "03",
  abr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  ago: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dic: "12"
};

function inferSortIsoFromTx(tx: Partial<UnifiedFinanceTx>): string {
  if (tx.sortIso && /^\d{4}-\d{2}-\d{2}/.test(tx.sortIso)) {
    return tx.sortIso;
  }
  const rawDate = String(tx.date || "").trim();
  const dmy = rawDate.match(/^(\d{1,2})\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]{3})[a-zñáéíóú]*\.?\s+(\d{4})/i);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const monKey = dmy[2]
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const mm = SPANISH_MONTH_TO_NUM[monKey];
    if (mm) {
      return `${dmy[3]}-${mm}-${dd} 12:00:00`;
    }
  }
  const isoMatch = rawDate.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]} 12:00:00`;
  }
  return "9999-12-31 23:59:59";
}

function normalizeFinanceStatus(rawStatus: unknown): FinanceTxStatus {
  const s = String(rawStatus || "").trim().toLowerCase();
  if (s === "pending") return "pending";
  if (s === "partial") return "partial";
  if (s === "declined") return "declined";
  return "completed";
}

/**
 * Unifica movimientos financieros desde `initialFinances` + Firestore + `soul_local_finances`
 * respetando estados editados (completado, parcial, pendiente, rechazado) y eliminaciones.
 */
export function mergeFinancesData(firestoreFinances: any[] = []): UnifiedFinanceTx[] {
  let localFinances: any[] = [];
  let deletedIds: string[] = [];
  try {
    localFinances = JSON.parse(localStorage.getItem("soul_local_finances") || "[]");
  } catch {}
  try {
    deletedIds = JSON.parse(localStorage.getItem("soul_deleted_finances") || "[]");
  } catch {}

  const map = new Map<string, UnifiedFinanceTx>();

  const normalizeTx = (raw: any, fallbackId: string): UnifiedFinanceTx => {
    const resolvedType: "income" | "expense" = raw.type === "expense" ? "expense" : "income";
    const inferredCategory: "suscripcion" | "torneo" | "otro" | undefined =
      raw.paymentCategory === "suscripcion" || raw.paymentCategory === "torneo" || raw.paymentCategory === "otro"
        ? raw.paymentCategory
        : raw.tournamentId
        ? "torneo"
        : resolvedType === "income" && /suscripci[oó]n|mensualidad|matr[ií]cula/i.test(String(raw.concept || ""))
        ? "suscripcion"
        : undefined;
    const rawReceipts = Array.isArray(raw.receiptUrls)
      ? raw.receiptUrls.map((u: any) => String(u || "").trim()).filter(Boolean)
      : raw.receiptUrl
      ? [String(raw.receiptUrl).trim()]
      : undefined;

    return {
      ...raw,
      id: raw.id || fallbackId,
      txCode: raw.txCode || raw.wompiReference || `TX-${String(raw.id || fallbackId).slice(-6)}`,
      sortIso: raw.sortIso || undefined,
      date: raw.date || "Oct 2026",
      athlete: raw.athlete || "Deportista SOUL",
      athleteId: raw.athleteId,
      athleteDocument: raw.athleteDocument,
      type: resolvedType,
      paymentCategory: inferredCategory,
      amount: Number(raw.amount) || 0,
      status: normalizeFinanceStatus(raw.status),
      approvalType:
        raw.approvalType === "partial" || raw.status === "partial"
          ? "partial"
          : raw.approvalType === "full"
          ? "full"
          : undefined,
      totalExpectedAmount:
        raw.totalExpectedAmount !== undefined && raw.totalExpectedAmount !== null
          ? Number(raw.totalExpectedAmount)
          : undefined,
      remainingBalance:
        raw.remainingBalance !== undefined && raw.remainingBalance !== null
          ? Number(raw.remainingBalance)
          : undefined,
      approvalNotes: raw.approvalNotes ? String(raw.approvalNotes) : undefined,
      concept: raw.concept || "Mensualidad",
      paymentMethod: raw.paymentMethod || "Nequi / Wompi",
      planName: raw.planName ? String(raw.planName) : undefined,
      period: raw.period ? String(raw.period) : undefined,
      payerName: raw.payerName ? String(raw.payerName) : undefined,
      payerPhone: raw.payerPhone ? String(raw.payerPhone) : undefined,
      receiptUrl: raw.receiptUrl ? String(raw.receiptUrl) : rawReceipts?.[0],
      receiptUrls: rawReceipts && rawReceipts.length > 0 ? rawReceipts : undefined,
      wompiReference: raw.wompiReference,
      wompiTxId: raw.wompiTxId,
      tournamentId: raw.tournamentId ? String(raw.tournamentId) : undefined,
      tournamentName: raw.tournamentName ? String(raw.tournamentName) : undefined,
      revisado: Boolean(raw.revisado),
      isDemoData: Boolean(raw.isDemoData)
    };
  };

  // 1. Datos semilla (1.200 pagos reales de suscripción 2026 importados del Excel oficial)
  initialFinances.forEach((item: any, idx) => {
    const tx = normalizeTx(item, item.id || `seed-fin-${idx}`);
    map.set(tx.txCode || tx.id, tx);
  });

  // 2. Datos Firestore (excluye registros ficticios heredados y cualquier registro demo anterior)
  firestoreFinances.forEach((item: any, idx) => {
    const tx = normalizeTx(item, item.id || `fs-fin-${idx}`);
    if (isLegacyFakeFinanceRecord(tx.txCode, tx.athlete)) return;
    if (isSupersededDemoFinanceRecord(tx.id, tx.txCode, tx.isDemoData, tx.wompiReference)) return;
    const key = tx.txCode || tx.id;
    map.set(key, { ...(map.get(key) || ({} as any)), ...tx });
  });

  // 3. Modificaciones y creaciones locales (`soul_local_finances`)
  localFinances.forEach((item: any, idx) => {
    const tx = normalizeTx(item, item.id || `local-fin-${idx}`);
    if (isLegacyFakeFinanceRecord(tx.txCode, tx.athlete)) return;
    if (isSupersededDemoFinanceRecord(tx.id, tx.txCode, tx.isDemoData, tx.wompiReference)) return;
    const key = tx.txCode || tx.id;
    map.set(key, { ...(map.get(key) || ({} as any)), ...tx });
  });

  return Array.from(map.values())
    .filter(
      (tx) =>
        !deletedIds.includes(tx.id) &&
        !deletedIds.includes(tx.txCode) &&
        !isLegacyFakeFinanceRecord(tx.txCode, tx.athlete) &&
        !isSupersededDemoFinanceRecord(tx.id, tx.txCode, tx.isDemoData, tx.wompiReference)
    )
    .sort((a, b) => inferSortIsoFromTx(b).localeCompare(inferSortIsoFromTx(a)));
}

export async function saveFinanceTransaction(
  payload: Record<string, any>,
  editingId?: string
): Promise<UnifiedFinanceTx> {
  const { setDoc, addDoc, serverTimestamp } = await import("firebase/firestore");

  let targetId = editingId || payload.id || "";
  const isLocalId =
    !targetId ||
    targetId.startsWith("fin-") ||
    targetId.startsWith("sub-pay-") ||
    targetId.startsWith("seed-fin-") ||
    targetId.startsWith("local-fin-");

  const cleanPayload: Record<string, any> = { ...payload };
  delete cleanPayload.createdAt;
  delete cleanPayload.updatedAt;
  if (!cleanPayload.sortIso) {
    cleanPayload.sortIso = new Date().toISOString().replace("T", " ").slice(0, 19);
  }

  const resolvedId = targetId || `local-fin-${Date.now()}`;
  const savedTx: UnifiedFinanceTx = {
    ...(cleanPayload as any),
    id: resolvedId,
    txCode: cleanPayload.txCode || `TX-${Date.now().toString().slice(-5)}`,
    date: cleanPayload.date || "Hoy",
    athlete: cleanPayload.athlete || "Deportista SOUL",
    type: cleanPayload.type === "expense" ? "expense" : "income",
    amount: Number(cleanPayload.amount) || 0,
    status: normalizeFinanceStatus(cleanPayload.status),
    concept: cleanPayload.concept || "Mensualidad"
  };

  // 1. Persistencia local inmediata (0 ms) para actualización instantánea en Finanzas y Notificaciones
  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_finances") || "[]");
    const filtered = stored.filter(
      (t) => t.id !== savedTx.id && (!savedTx.txCode || t.txCode !== savedTx.txCode)
    );
    filtered.push(savedTx);
    localStorage.setItem("soul_local_finances", JSON.stringify(filtered));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-finances-updated"));
  }

  // 2. Sincronización no bloqueante con Firestore (con timeout de seguridad)
  void (async () => {
    try {
      if (targetId && !isLocalId) {
        await withFirestoreTimeout(
          setDoc(
            doc(db, "finances", targetId),
            { ...cleanPayload, updatedAt: serverTimestamp() },
            { merge: true }
          ),
          4000
        );
      } else if (editingId && targetId) {
        await withFirestoreTimeout(
          setDoc(
            doc(db, "finances", targetId),
            { ...cleanPayload, updatedAt: serverTimestamp() },
            { merge: true }
          ),
          4000
        );
      } else {
        await withFirestoreTimeout(
          addDoc(collection(db, "finances"), {
            ...cleanPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          }),
          4000
        );
      }
    } catch {
      // Sin conexión o reglas restringidas: ya guardado localmente
    }
  })();

  return savedTx;
}

/**
 * Envía una notificación automática de pago (estado pendiente por revisar)
 * al módulo de Notificaciones de Pago cuando el usuario hace clic en pagar desde el portal.
 */
export async function sendPortalPaymentNotification(params: {
  athleteName: string;
  athleteId?: string;
  athleteDocument?: string;
  amount: number;
  concept: string;
  paymentMethod?: string;
  source?: string;
  tournamentId?: string;
  tournamentName?: string;
}): Promise<{ reference: string; dateLabel: string }> {
  const reference = `SOUL-INT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
  const now = new Date();
  const dateLabel = now.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });

  const cleanPayload = {
    txCode: reference,
    wompiReference: reference,
    date: dateLabel,
    athlete: params.athleteName || "Deportista SOUL",
    athleteId: params.athleteId || "",
    athleteDocument: params.athleteDocument || "",
    type: "income" as const,
    amount: Number(params.amount) || 0,
    status: "pending" as const,
    concept: params.concept || "Pago desde Portal",
    paymentMethod: params.paymentMethod || "Nequi / Wompi (Por revisar)",
    ...(params.tournamentId ? { tournamentId: params.tournamentId } : {}),
    ...(params.tournamentName ? { tournamentName: params.tournamentName } : {}),
    revisado: false,
    source: params.source || "portal_pagos",
    deviceTimestamp: now.toISOString()
  };

  const localFinId = `local-fin-${Date.now()}`;
  const localNotifId = `local-notif-${Date.now()}`;

  // 1. Persistencia local inmediata (0 ms) y notificación instantánea entre pestañas
  try {
    const storedFin: any[] = JSON.parse(localStorage.getItem("soul_local_finances") || "[]");
    const filteredFin = storedFin.filter((t) => t.txCode !== reference);
    filteredFin.push({ id: localFinId, ...cleanPayload });
    localStorage.setItem("soul_local_finances", JSON.stringify(filteredFin));
  } catch {}

  try {
    const storedNotifs: any[] = JSON.parse(localStorage.getItem("soul_local_payment_notifications") || "[]");
    const filteredNotifs = storedNotifs.filter((n) => n.txCode !== reference && n.wompiReference !== reference);
    filteredNotifs.unshift({ id: localNotifId, ...cleanPayload });
    localStorage.setItem("soul_local_payment_notifications", JSON.stringify(filteredNotifs));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-finances-updated"));
    window.dispatchEvent(new Event("soul-payment-notifications-updated"));
    try {
      const bc = new BroadcastChannel("soul-payment-notifications");
      bc.postMessage({ type: "new-notification", payload: { id: localNotifId, ...cleanPayload } });
      bc.close();
    } catch {}
  }

  // 2. Enviar de inmediato al servidor local (/api/pagos/notificar -> SSE push instantáneo)
  if (typeof fetch !== "undefined") {
    fetch("/api/pagos/notificar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cleanPayload),
      keepalive: true
    }).catch(() => {});
  }

  // 3. Sincronizar con Firestore de forma segura (payment_notifications público + finances protegido)
  try {
    const { addDoc, serverTimestamp } = await import("firebase/firestore");
    await addDoc(collection(db, "payment_notifications"), {
      ...cleanPayload,
      createdAt: serverTimestamp()
    }).catch((err) => {
      console.warn("Aviso Firestore al crear payment_notifications:", err);
    });

    // Replicar en finances solo si hay sesión activa con permisos
    addDoc(collection(db, "finances"), {
      ...cleanPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }).catch(() => {});
  } catch {}

  return { reference, dateLabel };
}

export async function deleteFinanceTransaction(target: { id: string; txCode?: string }): Promise<void> {
  // 1. Eliminación local inmediata (0 ms) para respuesta instantánea en Finanzas y Notificaciones
  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_finances") || "[]");
    const filtered = stored.filter(
      (t) => t.id !== target.id && (!target.txCode || t.txCode !== target.txCode)
    );
    localStorage.setItem("soul_local_finances", JSON.stringify(filtered));

    const deleted: string[] = JSON.parse(localStorage.getItem("soul_deleted_finances") || "[]");
    if (!deleted.includes(target.id)) deleted.push(target.id);
    if (target.txCode && !deleted.includes(target.txCode)) deleted.push(target.txCode);
    localStorage.setItem("soul_deleted_finances", JSON.stringify(deleted));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-finances-updated"));
  }

  // 2. Eliminación no bloqueante en Firestore (con timeout de seguridad)
  void (async () => {
    try {
      const { deleteDoc } = await import("firebase/firestore");
      await withFirestoreTimeout(deleteDoc(doc(db, "finances", target.id)), 4000);
    } catch {}
  })();
}

export interface UnifiedInventoryItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  minQuantity: number;
  condition: string;
  location: string;
  unitValue: number;
  notes?: string;
  assignedTo?: string;
  updatedAt?: any;
}

/**
 * Unifica el inventario deportivo desde `initialInventory` + Firestore + `soul_local_inventory`
 * respetando ajustes de stock, ediciones y eliminaciones (`soul_deleted_inventory`).
 */
export function mergeInventoryData(firestoreInventory: any[] = []): UnifiedInventoryItem[] {
  let localInventory: any[] = [];
  let deletedEntries: string[] = [];
  try {
    localInventory = JSON.parse(localStorage.getItem("soul_local_inventory") || "[]");
  } catch {}
  try {
    deletedEntries = JSON.parse(localStorage.getItem("soul_deleted_inventory") || "[]");
  } catch {}

  const list: UnifiedInventoryItem[] = [];

  const normalizeItem = (raw: any, fallbackId: string): UnifiedInventoryItem => ({
    ...raw,
    id: raw.id || fallbackId,
    name: String(raw.name || "Artículo Deportivo").trim(),
    category: raw.category || "Balones",
    quantity: raw.quantity !== undefined && raw.quantity !== null ? Number(raw.quantity) : 0,
    minQuantity: raw.minQuantity !== undefined && raw.minQuantity !== null ? Number(raw.minQuantity) : 2,
    condition: raw.condition || "Excelente",
    location: raw.location || "Sede Norte",
    unitValue: raw.unitValue !== undefined && raw.unitValue !== null ? Number(raw.unitValue) : 0,
    notes: raw.notes || "",
    assignedTo: raw.assignedTo || ""
  });

  const findMatchIndex = (candidate: any): number => {
    const cId = String(candidate.id || "").trim();
    const cOrigId = String(candidate.originalId || "").trim();
    const cName = String(candidate.name || "").trim().toLowerCase();
    const cOrigName = String(candidate.originalName || "").trim().toLowerCase();

    return list.findIndex((item) => {
      const iId = String(item.id || "").trim();
      const iName = String(item.name || "").trim().toLowerCase();
      if (cId && iId === cId) return true;
      if (cOrigId && iId === cOrigId) return true;
      if (cOrigName && iName === cOrigName) return true;
      if (cName && iName === cName) return true;
      return false;
    });
  };

  // 1. Base semilla (12 artículos de voleibol del club)
  initialInventory.forEach((ii: any, idx) => {
    list.push(normalizeItem(ii, ii.id || `inv-seed-${idx + 1}`));
  });

  // 2. Datos Firestore
  firestoreInventory.forEach((fi: any, idx) => {
    const normalized = normalizeItem(fi, fi.id || `inv-fs-${idx}`);
    const matchIdx = findMatchIndex(normalized);
    if (matchIdx >= 0) {
      list[matchIdx] = { ...list[matchIdx], ...normalized };
    } else {
      list.push(normalized);
    }
  });

  // 3. Modificaciones y creaciones locales (`soul_local_inventory`)
  localInventory.forEach((li: any, idx) => {
    const normalized = normalizeItem(li, li.id || `inv-local-${idx}`);
    const matchIdx = findMatchIndex(li);
    if (matchIdx >= 0) {
      list[matchIdx] = { ...list[matchIdx], ...normalized };
    } else {
      list.push(normalized);
    }
  });

  return list
    .filter(
      (item) =>
        !deletedEntries.includes(item.id) &&
        !deletedEntries.includes(item.name.trim().toLowerCase())
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveInventoryItem(
  payload: Record<string, any>,
  editingItem?: { id?: string; name?: string } | null
): Promise<UnifiedInventoryItem> {
  const { setDoc, addDoc, serverTimestamp } = await import("firebase/firestore");

  let targetId = editingItem?.id || payload.id || "";
  const isSeedOrLocalId =
    !targetId ||
    targetId.startsWith("inv-seed-") ||
    targetId.startsWith("inv-local-");

  const cleanPayload: Record<string, any> = { ...payload };
  delete cleanPayload.createdAt;
  delete cleanPayload.updatedAt;

  try {
    if (targetId && !isSeedOrLocalId) {
      await setDoc(
        doc(db, "inventory", targetId),
        { ...cleanPayload, updatedAt: serverTimestamp() },
        { merge: true }
      );
    } else if (editingItem && targetId) {
      await setDoc(
        doc(db, "inventory", targetId),
        { ...cleanPayload, updatedAt: serverTimestamp() },
        { merge: true }
      );
    } else {
      const ref = await addDoc(collection(db, "inventory"), {
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      targetId = ref.id;
    }
  } catch {
    if (!targetId) {
      targetId = `inv-local-${Date.now()}`;
    }
  }

  const savedItem: UnifiedInventoryItem = {
    ...(cleanPayload as any),
    id: targetId || `inv-local-${Date.now()}`,
    originalId: editingItem?.id || targetId,
    originalName: editingItem?.name || cleanPayload.name
  };

  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_inventory") || "[]");
    const filtered = stored.filter(
      (i) =>
        i.id !== savedItem.id &&
        i.id !== editingItem?.id &&
        (i.name || "").trim().toLowerCase() !== (editingItem?.name || savedItem.name || "").trim().toLowerCase()
    );
    filtered.push(savedItem);
    localStorage.setItem("soul_local_inventory", JSON.stringify(filtered));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-inventory-updated"));
  }

  return savedItem;
}

export async function deleteInventoryItem(target: { id: string; name?: string }): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");
  try {
    await deleteDoc(doc(db, "inventory", target.id));
  } catch {}

  try {
    const stored: any[] = JSON.parse(localStorage.getItem("soul_local_inventory") || "[]");
    const filtered = stored.filter(
      (i) =>
        i.id !== target.id &&
        (!target.name || (i.name || "").trim().toLowerCase() !== target.name.trim().toLowerCase())
    );
    localStorage.setItem("soul_local_inventory", JSON.stringify(filtered));

    const deleted: string[] = JSON.parse(localStorage.getItem("soul_deleted_inventory") || "[]");
    deleted.push(target.id);
    if (target.name) deleted.push(target.name.trim().toLowerCase());
    localStorage.setItem("soul_deleted_inventory", JSON.stringify(deleted));
  } catch {}

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("soul-inventory-updated"));
  }
}


