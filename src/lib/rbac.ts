import type { UserRole } from "@/store/authStore";

export type NonNullUserRole = Exclude<UserRole, null>;
export type AssignableRole = "admin" | "finance" | "marketing" | "coach";

export interface RoleDefinition {
  id: NonNullUserRole;
  label: string;
  shortLabel: string;
  portalTitle: string;
  description: string;
  defaultPath: string;
  modules: string[];
  badgeClass: string;
}

export const ROLE_DEFINITIONS: Record<NonNullUserRole, RoleDefinition> = {
  admin: {
    id: "admin",
    label: "Administrador Total",
    shortLabel: "Admin",
    portalTitle: "Panel Administrativo",
    description:
      "Permisos completos sobre todos los módulos desarrollados, finanzas, inventario, diseños y creación de usuarios con roles.",
    defaultPath: "/dashboard",
    modules: [
      "Todos los módulos del sistema",
      "Usuarios y Roles",
      "Finanzas e Inventario",
      "Galería de Diseños",
      "Deportistas, Grupos, Asistencia y Planificador"
    ],
    badgeClass:
      "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30"
  },
  finance: {
    id: "finance",
    label: "Finanzas",
    shortLabel: "Finanzas",
    portalTitle: "Módulo de Finanzas",
    description:
      "Acceso exclusivo a entradas y salidas de dinero, notificaciones de pago e inventario. Sin acceso a otros módulos.",
    defaultPath: "/finances",
    modules: [
      "Finanzas (Entradas y Salidas)",
      "Notificaciones de Pago",
      "Inventario"
    ],
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
  },
  marketing: {
    id: "marketing",
    label: "Marketing",
    shortLabel: "Marketing",
    portalTitle: "Estudio de Diseños",
    description:
      "Acceso exclusivo a la galería de diseños y temas del sitio público para ver, crear, previsualizar y editar diseños. Nada más.",
    defaultPath: "/admin/disenos",
    modules: ["Galería y Editor de Diseños (/admin/disenos)"],
    badgeClass:
      "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 dark:border-fuchsia-500/30"
  },
  coach: {
    id: "coach",
    label: "Entrenador",
    shortLabel: "Entrenador",
    portalTitle: "Portal Entrenador",
    description:
      "Acceso operativo de cancha: resumen propio, planificador, asistencia, grupos y materiales de cancha (sin datos financieros).",
    defaultPath: "/dashboard",
    modules: [
      "Dashboard Entrenador",
      "Planificador",
      "Asistencia & Cancha",
      "Grupos",
      "Materiales de Cancha"
    ],
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
  },
  management: {
    id: "management",
    label: "Coordinación / Gestión",
    shortLabel: "Gestión",
    portalTitle: "Panel de Gestión",
    description:
      "Acceso administrativo operativo heredado para gestión de inscripciones, deportistas, grupos y finanzas.",
    defaultPath: "/dashboard",
    modules: ["Gestión Operativa y Finanzas"],
    badgeClass:
      "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30"
  }
};

export const ASSIGNABLE_ROLES: AssignableRole[] = ["admin", "finance", "marketing", "coach"];

export function normalizeUserRole(raw: unknown, fallback: NonNullUserRole = "coach"): NonNullUserRole {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "admin" || val === "administrador") return "admin";
  if (val === "finance" || val === "finanzas" || val === "fianzas") return "finance";
  if (val === "marketing" || val === "marqueting" || val === "diseno" || val === "diseño") return "marketing";
  if (val === "coach" || val === "entrenador" || val === "profesor") return "coach";
  if (val === "management" || val === "gestion" || val === "coordinacion") return "management";
  return fallback;
}

export function getDefaultRouteForRole(role: UserRole): string {
  if (!role) return "/login";
  return ROLE_DEFINITIONS[role]?.defaultPath || "/dashboard";
}

export function getRoleDefinition(role: UserRole): RoleDefinition {
  if (!role) return ROLE_DEFINITIONS.coach;
  return ROLE_DEFINITIONS[role] || ROLE_DEFINITIONS.coach;
}
