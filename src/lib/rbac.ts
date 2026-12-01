import type { UserRole } from "@/store/authStore";

export type NonNullUserRole = Exclude<UserRole, null>;
export type AssignableRole = "admin" | "coordinator" | "assistant" | "coach" | "finance" | "marketing";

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
  coordinator: {
    id: "coordinator",
    label: "Coordinador Deportivo",
    shortLabel: "Coordinador",
    portalTitle: "Coordinación Deportiva",
    description:
      "Dirección técnica y operativa: supervisa y aprueba planificaciones, gestiona deportistas, grupos, asistencia, profesores, inscripciones e inventario (sin acceso a finanzas ni diseños).",
    defaultPath: "/dashboard",
    modules: [
      "Dashboard Operativo",
      "Planificador (Supervisión y Aprobación)",
      "Asistencia & Cancha",
      "Grupos y Deportistas",
      "Nuevas Inscripciones y Cortesías",
      "Entrenadores e Inventario"
    ],
    badgeClass:
      "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30"
  },
  assistant: {
    id: "assistant",
    label: "Asistente",
    shortLabel: "Asistente",
    portalTitle: "Portal Asistente",
    description:
      "Apoyo administrativo y de cancha: toma asistencia, consulta grupos, gestiona fichas de deportistas, nuevas inscripciones, clases de cortesía y materiales (sin finanzas ni usuarios).",
    defaultPath: "/dashboard",
    modules: [
      "Dashboard Operativo",
      "Asistencia & Cancha",
      "Grupos y Deportistas",
      "Nuevas Inscripciones y Cortesías",
      "Materiales e Inventario"
    ],
    badgeClass:
      "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30"
  },
  coach: {
    id: "coach",
    label: "Profesor / Entrenador",
    shortLabel: "Profesor",
    portalTitle: "Portal Profesor",
    description:
      "Acceso operativo de cancha: resumen propio, planificador de clases, asistencia, grupos y materiales de cancha (sin datos financieros).",
    defaultPath: "/dashboard",
    modules: [
      "Dashboard Profesor",
      "Planificador de Clases",
      "Asistencia & Cancha",
      "Grupos",
      "Materiales de Cancha"
    ],
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
  },
  finance: {
    id: "finance",
    label: "Contador / Finanzas",
    shortLabel: "Contador",
    portalTitle: "Módulo Contable y Finanzas",
    description:
      "Acceso exclusivo a contabilidad, entradas y salidas de dinero, cartera, notificaciones de pago e inventario. Sin acceso a módulos deportivos ni diseños.",
    defaultPath: "/finances",
    modules: [
      "Finanzas (Entradas, Salidas y Cartera)",
      "Notificaciones y Validación de Pagos",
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

export const ASSIGNABLE_ROLES: AssignableRole[] = [
  "admin",
  "coordinator",
  "assistant",
  "coach",
  "finance",
  "marketing"
];

export function normalizeUserRole(raw: unknown, fallback: NonNullUserRole = "coach"): NonNullUserRole {
  const val = String(raw || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (val === "admin" || val === "administrador" || val === "administrador total") return "admin";
  if (
    val === "coordinator" ||
    val === "coordinador" ||
    val === "coordinador deportivo" ||
    val === "coordinador_deportivo" ||
    val === "coordinacion deportiva"
  ) {
    return "coordinator";
  }
  if (val === "assistant" || val === "asistente" || val === "auxiliar") return "assistant";
  if (
    val === "finance" ||
    val === "finanzas" ||
    val === "fianzas" ||
    val === "contador" ||
    val === "contabilidad" ||
    val === "tesoreria" ||
    val === "tesorero"
  ) {
    return "finance";
  }
  if (val === "marketing" || val === "marqueting" || val === "diseno") return "marketing";
  if (val === "coach" || val === "entrenador" || val === "profesor" || val === "profe") return "coach";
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
