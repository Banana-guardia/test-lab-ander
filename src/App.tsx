import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useEffect } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  auth,
  db,
  resolveDatabaseAccount,
  saveActiveSession,
  getActiveSession,
  clearActiveSession,
  OWNER_ADMIN_EMAIL,
  OWNER_ADMIN_USERNAME
} from "@/lib/firebase";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { useAuthStore } from "@/store/authStore";

// Pages & Components
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Layout from "@/components/Layout";
import ProtectedRoute from "@/components/ProtectedRoute";

import Athletes from "@/pages/Athletes";
import Groups from "@/pages/Groups";
import Coaches from "@/pages/Coaches";
import Attendance from "@/pages/Attendance";
import Finances from "@/pages/Finances";
import Prospects from "@/pages/Prospects";
import CourtesyClasses from "@/pages/CourtesyClasses";
import PaymentNotifications from "@/pages/PaymentNotifications";
import AthletePaymentPortal from "@/pages/AthletePaymentPortal";
import PortalPagosWompi from "@/pages/PortalPagosWompi";
import EnrollmentWizard from "@/pages/EnrollmentWizard";
import Inventory from "@/pages/Inventory";
import ThemeManager from "@/pages/ThemeManager";
import UsersRoles from "@/pages/UsersRoles";
import CatalogoDisenosSoul from "@/pages/CatalogoDisenosSoul";
import ClassPlanner from "@/pages/ClassPlanner";
import Tournaments from "@/pages/Tournaments";
import { ThemeProvider } from "@/context/ThemeContext";
import { getDefaultRouteForRole } from "@/lib/rbac";

function AdminHomeRedirect() {
  const role = useAuthStore((state) => state.role);
  return <Navigate to={getDefaultRouteForRole(role)} replace />;
}

function App() {
  const { setUser, setLoading } = useAuthStore();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const cleanEmail = (user.email || "").trim().toLowerCase();
          const accountInfo = await resolveDatabaseAccount(cleanEmail, user.uid, user);

          // Seguridad estricta: si la cuenta NO pertenece a personal autorizado con rol válido, cerrar sesión inmediatamente
          if (!accountInfo.isStaff || !accountInfo.role) {
            clearActiveSession();
            try {
              await signOut(auth);
            } catch {}
            setUser(null, null, false);
            setLoading(false);
            return;
          }

          // Sincronizar registro en Firestore en segundo plano (nunca bloquear arranque en datos móviles)
          void setDoc(
            doc(db, "users", user.uid),
            {
              uid: user.uid,
              username: accountInfo.username,
              email: cleanEmail,
              displayName: accountInfo.displayName || user.displayName || accountInfo.username || cleanEmail.split("@")[0],
              role: accountInfo.role,
              mustChangePassword: accountInfo.mustChangePassword,
              createdAt: serverTimestamp()
            },
            { merge: true }
          ).catch(() => {
            // Ignorar si las reglas de Firestore están restringidas
          });

          const enrichedUser = Object.assign(user, { username: accountInfo.username });
          saveActiveSession(enrichedUser, accountInfo.role, accountInfo.mustChangePassword);
          setUser(enrichedUser, accountInfo.role, accountInfo.mustChangePassword);
        } catch (error) {
          console.error("Error verificando rol de usuario:", error);
          if (user.email?.toLowerCase() === OWNER_ADMIN_EMAIL) {
            const enrichedOwner = Object.assign(user, { username: OWNER_ADMIN_USERNAME });
            saveActiveSession(enrichedOwner, "admin", false);
            setUser(enrichedOwner, "admin", false);
          } else {
            clearActiveSession();
            setUser(null, null, false);
          }
        }
      } else {
        // Verificar si existe una sesión local de staff y revalidar que siga autorizada
        const savedSession = getActiveSession();
        const savedIdentifier = savedSession?.user?.username || savedSession?.user?.email;
        if (savedIdentifier && savedSession?.role) {
          const verified = await resolveDatabaseAccount(savedIdentifier, savedSession.user.uid, savedSession.user);
          if (verified.isStaff && verified.role) {
            const hydratedUser = {
              ...savedSession.user,
              email: verified.authEmail || savedSession.user.email,
              username: verified.username || savedSession.user.username,
              displayName: verified.displayName || savedSession.user.displayName
            };
            setUser(hydratedUser, verified.role, savedSession.mustChangePassword);
          } else {
            clearActiveSession();
            setUser(null, null, false);
          }
        } else {
          clearActiveSession();
          setUser(null, null, false);
        }
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [setUser, setLoading]);

  return (
    <BrowserRouter>
      <ThemeProvider>
      <Routes>
        {/* Entrada Pública Principal (lo primero que carga en Netlify "/") */}
        <Route path="/" element={<PortalPagosWompi />} />
        <Route path="/login" element={<Login />} />
        
        {/* Protected Routes for All Authenticated Staff */}
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            {/* Redirección automática según el rol activo */}
            <Route path="/admin" element={<AdminHomeRedirect />} />

            {/* Módulos de Cancha / Operación (Admin, Coordinador, Asistente, Profesor, Gestión) */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "coordinator", "assistant", "coach", "management"]} />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/groups" element={<Groups />} />
              <Route path="/attendance" element={<Attendance />} />
            </Route>

            {/* Planificador de Clases (Admin, Coordinador Deportivo, Profesor, Gestión) */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "coordinator", "coach", "management"]} />}>
              <Route path="/planner" element={<ClassPlanner />} />
              <Route path="/planificador" element={<Navigate to="/planner" replace />} />
            </Route>

            {/* Inventario (Admin, Coordinador, Asistente, Contador/Finanzas, Profesor, Gestión) — Bloqueado para Marketing */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "coordinator", "assistant", "finance", "coach", "management"]} />}>
              <Route path="/inventory" element={<Inventory />} />
              <Route path="/inventario" element={<Navigate to="/inventory" replace />} />
            </Route>

            {/* Finanzas y Notificaciones de Pago (Exclusivo Admin, Contador/Finanzas y Gestión) */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "finance", "management"]} />}>
              <Route path="/finances" element={<Finances />} />
              <Route path="/payment-notifications" element={<PaymentNotifications />} />
            </Route>

            {/* Gestión Operativa de Deportistas e Inscripciones (Admin, Coordinador Deportivo, Asistente y Gestión) */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "coordinator", "assistant", "management"]} />}>
              <Route path="/prospects" element={<Prospects />} />
              <Route path="/courtesy-classes" element={<CourtesyClasses />} />
              <Route path="/cortesias" element={<Navigate to="/courtesy-classes" replace />} />
              <Route path="/athletes" element={<Athletes />} />
              <Route path="/plans" element={<Navigate to="/dashboard" replace />} />
            </Route>

            {/* Gestión de Torneos, Convocados y Cobros (Admin, Coordinador, Asistente, Finanzas y Gestión) */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "coordinator", "assistant", "finance", "management"]} />}>
              <Route path="/tournaments" element={<Tournaments />} />
              <Route path="/torneos" element={<Navigate to="/tournaments" replace />} />
            </Route>

            {/* Gestión de Entrenadores / Profesores (Admin, Coordinador Deportivo y Gestión) */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "coordinator", "management"]} />}>
              <Route path="/coaches" element={<Coaches />} />
            </Route>

            {/* Galería y Editor de Diseños (Exclusivo Admin y Marketing) */}
            <Route element={<ProtectedRoute allowedRoles={["admin", "marketing"]} />}>
              <Route path="/admin/disenos" element={<ThemeManager />} />
              <Route path="/admin/temas" element={<Navigate to="/admin/disenos" replace />} />
            </Route>

            {/* Módulos estrictamente exclusivos del Administrador Total */}
            <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
              <Route path="/users-roles" element={<UsersRoles />} />
              <Route path="/usuarios" element={<Navigate to="/users-roles" replace />} />
              {/* Módulo Marketing & Web deshabilitado */}
              <Route path="/marketing" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Route>
        </Route>
        
        {/* Direct Public Athlete Payment Portal & Step-by-Step Enrollment Wizard (100% aislados del panel admin) */}
        <Route path="/inscripcion" element={<div className="min-h-screen bg-gradient-to-b from-slate-50 via-slate-50 to-slate-100 text-slate-900 px-2.5 py-4 sm:p-8"><EnrollmentWizard /></div>} />
        <Route path="/pagos" element={<PortalPagosWompi initialSpace="pagos" />} />
        <Route path="/portal-pagos" element={<Navigate to="/pagos" replace />} />
        <Route path="/estilosoul" element={<PortalPagosWompi />} />
        <Route path="/pagos-portal" element={<div className="min-h-screen bg-zinc-950 px-2.5 py-3 sm:p-6"><AthletePaymentPortal /></div>} />
        <Route path="/catalogo" element={<CatalogoDisenosSoul />} />
        <Route path="/disenos" element={<CatalogoDisenosSoul />} />
        
        {/* Fallback hacia la página pública principal */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
