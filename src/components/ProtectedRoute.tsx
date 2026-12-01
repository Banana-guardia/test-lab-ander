import { Navigate, Outlet } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { getDefaultRouteForRole, type NonNullUserRole } from "@/lib/rbac";
import { clearActiveSession } from "@/lib/firebase";
import ForcePasswordChangeModal from "@/components/ForcePasswordChangeModal";

const AUTHORIZED_STAFF_ROLES: NonNullUserRole[] = [
  "admin",
  "coordinator",
  "assistant",
  "coach",
  "finance",
  "marketing",
  "management"
];

interface ProtectedRouteProps {
  allowedRoles?: NonNullUserRole[];
}

export default function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, role, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#070709] flex flex-col items-center justify-center">
        <div className="w-8 h-8 border-4 border-purple-500/20 border-t-purple-400 rounded-full animate-spin mb-4" />
        <p className="text-zinc-400 font-medium text-sm">Verificando acceso autorizado...</p>
      </div>
    );
  }

  // Bloqueo total: sin usuario autenticado o sin rol válido de personal -> redirigir inmediatamente a /login
  if (!user || !role || !AUTHORIZED_STAFF_ROLES.includes(role)) {
    clearActiveSession();
    return <Navigate to="/login" replace />;
  }

  // Si se definieron roles permitidos y el rol actual no está autorizado,
  // redirigir estrictamente a la pantalla inicial autorizada de su rol (sin bucles)
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getDefaultRouteForRole(role)} replace />;
  }

  return (
    <>
      {!allowedRoles && <ForcePasswordChangeModal />}
      <Outlet />
    </>
  );
}
