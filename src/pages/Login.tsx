import { useState } from "react";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import {
  auth,
  db,
  resolveDatabaseAccount,
  saveActiveSession,
  clearActiveSession,
  isOwnerAdminAccount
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
import { AtSign } from "lucide-react";

export default function Login() {
  const [usernameInput, setUsernameInput] = useState("");
  const [password, setPassword] = useState("");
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
      // 1. Verificar PRIMERO si el usuario pertenece a personal autorizado (Staff / Admin / Finanzas / Marketing / Entrenador)
      // Seguridad crítica: ningún deportista, visitante o cuenta desconocida puede auto-registrarse ni entrar al panel.
      const dbAccount = await resolveDatabaseAccount(cleanIdentifier);
      if (!dbAccount.found || !dbAccount.isStaff || !dbAccount.role) {
        clearActiveSession();
        setError(
          "Acceso denegado: este usuario no pertenece al personal autorizado del club. Si eres estudiante o acudiente, usa el Portal de Pagos o Inscripción Web."
        );
        setLoading(false);
        return;
      }

      const authEmail = dbAccount.authEmail;
      const resolvedUsername = dbAccount.username;
      const isOwner = isOwnerAdminAccount(authEmail);

      let authenticatedUser: any = null;
      let isFirstLogin = false;

      // 2. Intentar inicio de sesión estándar en Firebase Authentication (SIN auto-crear cuentas nuevas)
      try {
        const userCredential = await signInWithEmailAndPassword(auth, authEmail, cleanPassword);
        authenticatedUser = Object.assign(userCredential.user, { username: resolvedUsername });
      } catch (authErr: any) {
        // 3. Respaldo controlado SOLO para cuentas de staff previamente registradas por el Admin
        const customPasswords = JSON.parse(localStorage.getItem("soul_user_passwords") || "{}");
        const savedPass = customPasswords[authEmail] || customPasswords[resolvedUsername];

        const matchesStaffProvisionedPassword =
          (savedPass && savedPass === cleanPassword) ||
          (!savedPass && cleanPassword === "Soul2026*" && !isOwner);

        if (matchesStaffProvisionedPassword) {
          if (!savedPass || cleanPassword === "Soul2026*") {
            isFirstLogin = true;
          }
          authenticatedUser = {
            uid: `db-${authEmail.replace(/[^a-zA-Z0-9]/g, "_")}`,
            email: authEmail,
            username: resolvedUsername,
            displayName: dbAccount.displayName
          };
        }

        if (!authenticatedUser) {
          throw authErr;
        }
      }

      // 4. Re-validar rol final tras autenticar en Firebase Auth
      const isProvisionalLogin = cleanPassword === "Soul2026*";
      if (isProvisionalLogin && !isOwner) {
        try {
          localStorage.removeItem(`soul_password_changed_${authEmail}`);
          localStorage.removeItem(`soul_password_changed_${resolvedUsername}`);
        } catch {}
      }

      const finalAccount = await resolveDatabaseAccount(authEmail, authenticatedUser.uid);
      if (!finalAccount.isStaff || !finalAccount.role) {
        try {
          await signOut(auth);
        } catch {}
        clearActiveSession();
        setError("Acceso restringido: tu cuenta no cuenta con permisos de personal administrativo.");
        setLoading(false);
        return;
      }

      const role = finalAccount.role;
      const mustChangePassword = isOwner
        ? false
        : finalAccount.mustChangePassword || isProvisionalLogin || isFirstLogin;

      // Intentar sincronizar documento en Firestore 'users' de forma silenciosa (no bloqueante)
      try {
        if (authenticatedUser.uid && !String(authenticatedUser.uid).startsWith("db-")) {
          await setDoc(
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
          );
        }
      } catch {
        // Ignorar si las reglas de Firestore restringen escritura
      }

      authenticatedUser.username = finalAccount.username;
      saveActiveSession(authenticatedUser, role, mustChangePassword);
      setUser(authenticatedUser, role, mustChangePassword);
      navigate(getDefaultRouteForRole(role), { replace: true });
    } catch (err: any) {
      console.error(err);
      if (
        err?.code === "auth/invalid-credential" ||
        err?.code === "auth/user-not-found" ||
        err?.code === "auth/wrong-password"
      ) {
        setError("Usuario o contraseña incorrectos. Verifica tus datos e intenta nuevamente.");
      } else {
        setError(err?.message || "Credenciales inválidas. Por favor, intenta de nuevo.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-zinc-950 p-4 relative overflow-hidden transition-colors">
      {/* Regresar al sitio público (arriba izquierda) */}
      <div className="absolute top-5 left-5 z-20">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400 shadow-2xs transition-colors"
        >
          <span aria-hidden="true">←</span>
          <span>Volver al sitio público</span>
        </Link>
      </div>

      {/* Switch de Modo Claro / Oscuro */}
      <div className="absolute top-5 right-5 z-20">
        <ThemeToggle compact />
      </div>

      <Card className="w-full max-w-md z-10 border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
        <CardHeader className="space-y-2.5 text-center pb-6">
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
                <AtSign className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-3 pointer-events-none" />
                <Input 
                  id="username" 
                  name="username"
                  type="text" 
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Ej: admin, juan.perez o finanzas" 
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  required 
                  className="h-10 pl-9 rounded-lg border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Ingresa tu nombre de usuario sin espacios (sin necesidad de correo).
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-slate-700 dark:text-zinc-300 text-xs font-semibold">Contraseña</Label>
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                  ¿Problemas? Pide reinicio al Admin
                </span>
              </div>
              <Input 
                id="password" 
                type="password" 
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required 
                className="h-10 rounded-lg border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {error && (
              <div className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 p-3 rounded-lg border border-rose-200 dark:border-rose-500/20">
                {error}
              </div>
            )}

            <Button 
              type="submit" 
              className="w-full h-10 rounded-lg bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-semibold transition-all shadow-sm"
              disabled={loading}
            >
              {loading ? "Iniciando sesión..." : "Ingresar al Panel"}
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
