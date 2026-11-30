import { useState } from "react";
import { signInWithEmailAndPassword, signOut, updateProfile } from "firebase/auth";
import {
  auth,
  db,
  createCoachAuthUser,
  buildStaffProfileTag,
  parseStaffProfileTag,
  resolveDatabaseAccount,
  saveActiveSession,
  clearActiveSession,
  isOwnerAdminAccount,
  usernameToAuthEmail,
  extractUsername
} from "@/lib/firebase";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { useAuthStore } from "@/store/authStore";
import { getDefaultRouteForRole } from "@/lib/rbac";
import { useNavigate, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import ThemeToggle from "@/components/ThemeToggle";
import { AtSign, Eye, EyeOff } from "lucide-react";

export default function Login() {
  const [usernameInput, setUsernameInput] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const setUser = useAuthStore((state) => state.setUser);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const cleanIdentifier = usernameInput.trim().replace(/^@+/, "").toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanIdentifier || !cleanPassword) {
      setError("Por favor ingresa tu usuario y contraseña.");
      setLoading(false);
      return;
    }

    try {
      // 1. Consulta previa NO bloqueante (útil si el usuario tiene correo legado o caché local).
      // IMPORTANTE: En celulares / dispositivos nuevos, localStorage está vacío y Firestore puede rechazar
      // lecturas sin autenticar (403); por eso SIEMPRE intentamos Firebase Auth antes de denegar acceso.
      const preAccount = await resolveDatabaseAccount(cleanIdentifier);
      const derivedAuthEmail = usernameToAuthEmail(cleanIdentifier);

      const candidateEmails = Array.from(
        new Set(
          [
            preAccount.found ? preAccount.authEmail : "",
            derivedAuthEmail
          ].filter(Boolean)
        )
      );

      if (candidateEmails.length === 0) {
        setError("Por favor ingresa un nombre de usuario válido.");
        setLoading(false);
        return;
      }

      let authenticatedUser: any = null;
      let authenticatedEmail = candidateEmails[0];
      let isFirstLogin = false;
      let lastAuthErr: any = null;

      // 2. Autenticar PRIMERO contra Firebase Authentication (funciona en PC, Android e iOS)
      for (const emailCandidate of candidateEmails) {
        try {
          const userCredential = await signInWithEmailAndPassword(auth, emailCandidate, cleanPassword);
          authenticatedEmail = (userCredential.user.email || emailCandidate).trim().toLowerCase();
          authenticatedUser = Object.assign(userCredential.user, {
            username: extractUsername(authenticatedEmail, preAccount.username || cleanIdentifier)
          });
          lastAuthErr = null;
          break;
        } catch (authErr: any) {
          lastAuthErr = authErr;
        }
      }

      // 3. Respaldo controlado SOLO para cuentas de staff ya reconocidas localmente/semilla
      if (!authenticatedUser && preAccount.found && preAccount.isStaff) {
        const fallbackEmail = preAccount.authEmail || derivedAuthEmail;
        const fallbackUsername = preAccount.username || extractUsername(fallbackEmail, cleanIdentifier);
        const isOwner = isOwnerAdminAccount(fallbackEmail) || isOwnerAdminAccount(cleanIdentifier);
        let savedPass: string | undefined;
        try {
          const customPasswords = JSON.parse(localStorage.getItem("soul_user_passwords") || "{}");
          savedPass = customPasswords[fallbackEmail] || customPasswords[fallbackUsername];
        } catch {}

        const matchesStaffProvisionedPassword =
          (savedPass && savedPass === cleanPassword) ||
          (!savedPass && cleanPassword === "Soul2026*" && !isOwner);

        if (matchesStaffProvisionedPassword) {
          if (!savedPass || cleanPassword === "Soul2026*") {
            isFirstLogin = true;
          }
          authenticatedEmail = fallbackEmail;

          // Si la cuenta de staff existía localmente/semilla pero aún no estaba creada en Firebase Auth,
          // la aprovisionamos automáticamente en la nube para que también pueda ingresar desde celular.
          try {
            await createCoachAuthUser(fallbackEmail, cleanPassword, {
              displayName: preAccount.displayName || fallbackUsername,
              role: preAccount.role || "coach",
              username: fallbackUsername,
              mustChangePassword: !savedPass || cleanPassword === "Soul2026*"
            });
            const provisionedCred = await signInWithEmailAndPassword(auth, fallbackEmail, cleanPassword);
            authenticatedUser = Object.assign(provisionedCred.user, {
              username: fallbackUsername
            });
          } catch {
            authenticatedUser = {
              uid: `db-${fallbackEmail.replace(/[^a-zA-Z0-9]/g, "_")}`,
              email: fallbackEmail,
              username: fallbackUsername,
              displayName: preAccount.displayName
            };
          }
        }
      }

      if (!authenticatedUser) {
        throw lastAuthErr || new Error("Credenciales inválidas.");
      }

      // 4. Re-validar rol final CON sesión ya autenticada en Firebase Auth (Firestore + perfil Auth + local)
      const isOwner = isOwnerAdminAccount(authenticatedEmail) || isOwnerAdminAccount(cleanIdentifier);
      const isProvisionalLogin = cleanPassword === "Soul2026*";
      if (isProvisionalLogin && !isOwner) {
        try {
          localStorage.removeItem(`soul_password_changed_${authenticatedEmail}`);
          const resolvedU = extractUsername(authenticatedEmail, authenticatedUser.username);
          if (resolvedU) localStorage.removeItem(`soul_password_changed_${resolvedU}`);
        } catch {}
      }

      const finalAccount = await resolveDatabaseAccount(
        authenticatedEmail,
        authenticatedUser.uid,
        authenticatedUser
      );
      if (!finalAccount.isStaff || !finalAccount.role) {
        try {
          await signOut(auth);
        } catch {}
        clearActiveSession();
        setError(
          "Acceso denegado: este usuario no pertenece al personal autorizado del club. Si eres estudiante o acudiente, usa el Portal de Pagos o Inscripción Web."
        );
        setLoading(false);
        return;
      }

      const role = finalAccount.role;
      const mustChangePassword = isOwner
        ? false
        : finalAccount.mustChangePassword || isProvisionalLogin || isFirstLogin;

      // Auto-sincronizar el rol exacto en el perfil de Firebase Auth (en segundo plano)
      // para que futuros inicios de sesión desde celular/otros dispositivos respeten siempre el rol asignado.
      if (auth.currentUser && !isOwner) {
        const currentMeta = parseStaffProfileTag(auth.currentUser.photoURL);
        if (
          !currentMeta ||
          currentMeta.role !== role ||
          currentMeta.username !== finalAccount.username ||
          currentMeta.mustChangePassword !== mustChangePassword
        ) {
          void updateProfile(auth.currentUser, {
            displayName: auth.currentUser.displayName || finalAccount.displayName,
            photoURL: buildStaffProfileTag({
              role,
              username: finalAccount.username,
              mustChangePassword
            })
          }).catch(() => {});
        }
      }

      // Sincronizar documento en Firestore 'users' en segundo plano (nunca bloquear redirección en datos móviles)
      if (authenticatedUser.uid && !String(authenticatedUser.uid).startsWith("db-")) {
        void setDoc(
          doc(db, "users", authenticatedUser.uid),
          {
            uid: authenticatedUser.uid,
            username: finalAccount.username,
            email: finalAccount.authEmail,
            displayName: finalAccount.displayName,
            role,
            mustChangePassword,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        ).catch(() => {
          // Ignorar si las reglas de Firestore restringen escritura
        });
      }

      authenticatedUser.username = finalAccount.username;
      saveActiveSession(authenticatedUser, role, mustChangePassword);
      setUser(authenticatedUser, role, mustChangePassword);
      navigate(getDefaultRouteForRole(role), { replace: true });
    } catch (err: any) {
      console.error(err);
      const code = String(err?.code || "");
      if (
        code === "auth/invalid-credential" ||
        code === "auth/user-not-found" ||
        code === "auth/wrong-password" ||
        code === "auth/invalid-email"
      ) {
        setError("Usuario o contraseña incorrectos. Verifica tus datos e intenta nuevamente.");
      } else if (code === "auth/network-request-failed") {
        setError(
          "No se pudo conectar con el servidor de acceso. Verifica tu conexión a internet (Wi-Fi o datos móviles) e intenta nuevamente."
        );
      } else if (code === "auth/too-many-requests") {
        setError("Demasiados intentos fallidos. Espera unos minutos antes de volver a intentar.");
      } else if (code === "auth/unauthorized-domain") {
        setError("Dominio no autorizado en Firebase Authentication. Contacta al Administrador.");
      } else {
        setError(err?.message || "No se pudo iniciar sesión. Por favor, intenta de nuevo.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-zinc-950 px-4 py-6 relative overflow-x-hidden transition-colors">
      {/* Barra superior responsiva (sin solaparse en pantallas pequeñas de celular) */}
      <div className="w-full max-w-md flex items-center justify-between gap-2 mb-4 sm:mb-6 z-20">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400 shadow-2xs transition-colors"
        >
          <span aria-hidden="true">←</span>
          <span>Volver al sitio público</span>
        </Link>

        <ThemeToggle compact />
      </div>

      <Card className="w-full max-w-md z-10 border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
        <CardHeader className="space-y-2.5 text-center pb-5">
          <div className="mx-auto w-fit mb-1">
            <img
              src="/logo.png"
              alt="Club SOUL"
              className="w-16 h-16 rounded-xl border border-slate-200 dark:border-zinc-700 object-cover shadow-sm"
            />
          </div>
          <CardTitle className="text-2xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            SOUL <span className="text-indigo-600 dark:text-indigo-400 font-semibold">Admin</span>
          </CardTitle>
          <CardDescription className="text-slate-500 dark:text-zinc-400 text-xs sm:text-sm font-medium">
            Panel de Administración Deportiva
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="username" className="text-slate-700 dark:text-zinc-300 text-xs font-semibold">
                Usuario
              </Label>
              <div className="relative">
                <AtSign className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="username"
                  name="username"
                  type="text"
                  inputMode="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Ej: admin, juan.perez o finanzas"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  required
                  className="h-11 sm:h-10 pl-9 text-base sm:text-sm rounded-lg border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Ingresa tu nombre de usuario sin espacios (funciona en PC y celular).
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="password" className="text-slate-700 dark:text-zinc-300 text-xs font-semibold">
                  Contraseña
                </Label>
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                  ¿Problemas? Pide reinicio al Admin
                </span>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-11 sm:h-10 pr-10 text-base sm:text-sm rounded-lg border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 p-3 rounded-lg border border-rose-200 dark:border-rose-500/20 leading-relaxed"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              className="w-full h-11 sm:h-10 rounded-lg bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-semibold transition-all shadow-sm"
              disabled={loading}
            >
              {loading ? "Conectando..." : "Ingresar al Panel"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Portales Públicos para Alumnos, Familias y Visitantes */}
      <div className="w-full max-w-md mt-4 text-center space-y-2 z-10 animate-in fade-in duration-300">
        <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium">
          ¿Eres alumno, acudiente o buscas información del club?
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link
            to="/pagos"
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 text-slate-700 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-300 transition-all flex items-center gap-1.5 shadow-2xs"
          >
            💳 <span>Portal de Pagos</span>
          </Link>
          <Link
            to="/inscripcion"
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 text-slate-700 dark:text-zinc-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-300 transition-all flex items-center gap-1.5 shadow-2xs"
          >
            📝 <span>Inscripción Web</span>
          </Link>
          <Link
            to="/catalogo"
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 text-slate-700 dark:text-zinc-300 hover:text-purple-600 dark:hover:text-purple-400 hover:border-purple-300 transition-all flex items-center gap-1.5 shadow-2xs"
          >
            🎨 <span>Ver Catálogo Web</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
