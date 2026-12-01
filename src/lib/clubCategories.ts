export interface OfficialClubGroupDef {
  id: string;
  name: string;
  category: string;
  coach: string;
  location: string;
  schedule: string;
  athletes: number;
}

/**
 * Categorías / grupos oficiales del Club de Voleibol SOUL (alineados 100% con los horarios oficiales del portal público).
 * Reemplazan definitivamente los grupos de prueba anteriores (Selección A, Selección B, Formativo Mañana, Formativo Tarde).
 */
export const OFFICIAL_CLUB_GROUPS: OfficialClubGroupDef[] = [
  {
    id: "grp_iniciacion_mixta",
    name: "Iniciación Mixta",
    category: "Iniciación",
    coach: "Ana López",
    location: "Parque del Country Sur",
    schedule: "Lun & Mié 4:00 PM – 5:30 PM",
    athletes: 0
  },
  {
    id: "grp_iniciacion_2",
    name: "Iniciación 2",
    category: "Iniciación",
    coach: "Ana López",
    location: "Parque del Country Sur",
    schedule: "Sáb & Dom 10:30 AM – 12:00 PM",
    athletes: 0
  },
  {
    id: "grp_fundamentacion_u15",
    name: "Fundamentación U15",
    category: "Fundamentación",
    coach: "María González",
    location: "Parque del Country Sur",
    schedule: "Lun & Mié 5:30 PM – 7:00 PM",
    athletes: 0
  },
  {
    id: "grp_fundamentacion_sub18",
    name: "Fundamentación Sub-18",
    category: "Fundamentación",
    coach: "María González",
    location: "Parque del Country Sur",
    schedule: "Sáb & Dom 7:00 AM – 9:00 AM",
    athletes: 0
  },
  {
    id: "grp_fundamentacion_2_mixta",
    name: "Fundamentación 2 Mixta",
    category: "Fundamentación",
    coach: "María González",
    location: "Parque del Country Sur",
    schedule: "Sáb & Dom 9:00 AM – 10:30 AM",
    athletes: 0
  },
  {
    id: "grp_infantil_femenino_u15",
    name: "Infantil Femenino U15",
    category: "Infantil",
    coach: "María González",
    location: "Parque del Country Sur",
    schedule: "Mar & Jue 5:00 PM – 7:00 PM",
    athletes: 0
  },
  {
    id: "grp_tecnificacion_femenina",
    name: "Tecnificación Femenina",
    category: "Tecnificación",
    coach: "Juan Pérez",
    location: "Parque del Country Sur",
    schedule: "Mié & Vie 5:00 PM – 7:00 PM",
    athletes: 0
  },
  {
    id: "grp_tecnificacion_masculina",
    name: "Tecnificación Masculina",
    category: "Tecnificación",
    coach: "Carlos Díaz",
    location: "Parque del Country Sur",
    schedule: "Mar & Jue 7:00 PM – 8:30 PM",
    athletes: 0
  },
  {
    id: "grp_menores_juvenil_femenino_u17",
    name: "Menores y Juvenil Femenino U17",
    category: "Juvenil",
    coach: "Juan Pérez",
    location: "Parque del Country Sur",
    schedule: "Mié & Vie 6:30 PM – 8:30 PM",
    athletes: 0
  },
  {
    id: "grp_sub21_mayores_femenino",
    name: "Sub-21 y Mayores Femenino",
    category: "Mayores",
    coach: "Juan Pérez",
    location: "Parque del Country Sur",
    schedule: "Mié & Vie 8:00 PM – 10:00 PM",
    athletes: 0
  },
  {
    id: "grp_mayores_masculinos",
    name: "Mayores Masculinos",
    category: "Mayores",
    coach: "Carlos Díaz",
    location: "Parque del Country Sur",
    schedule: "Mar & Jue 8:30 PM – 10:00 PM",
    athletes: 0
  },
  {
    id: "grp_especializacion",
    name: "Especialización",
    category: "Especialización",
    coach: "Carlos Díaz",
    location: "Parque del Country Sur",
    schedule: "Lun 7:00 PM – 8:00 PM",
    athletes: 0
  }
];

export const OFFICIAL_CLUB_GROUP_NAMES: string[] = OFFICIAL_CLUB_GROUPS.map((g) => g.name);

export const OFFICIAL_CLUB_CATEGORY_TAGS: string[] = [
  "Iniciación",
  "Fundamentación",
  "Infantil",
  "Tecnificación",
  "Juvenil",
  "Mayores",
  "Especialización"
];

export const DEFAULT_OFFICIAL_GROUP = OFFICIAL_CLUB_GROUPS[0].name; // "Iniciación Mixta"

const LEGACY_DEMO_GROUP_NAMES = new Set([
  "seleccion a",
  "seleccion b",
  "formativo manana",
  "formativo tarde",
  "juvenil especial"
]);

function normCategoryText(raw?: unknown): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function isLegacyDemoGroupName(name?: unknown): boolean {
  const n = normCategoryText(name);
  if (!n) return false;
  return LEGACY_DEMO_GROUP_NAMES.has(n);
}

/**
 * Clasifica a un deportista en su categoría oficial exacta del Club SOUL
 * usando el Nivel Actual del Excel / inscripción, su género y su edad.
 */
export function resolveOfficialClubCategory(params: {
  nivelActual?: string | null;
  genero?: string | null;
  age?: number | null;
  rawGroup?: string | null;
}): { group: string; category: string } {
  // Si ya trae un nombre oficial exacto de los 12 grupos del club, conservarlo
  const rawGroupNorm = normCategoryText(params.rawGroup);
  if (rawGroupNorm && !LEGACY_DEMO_GROUP_NAMES.has(rawGroupNorm)) {
    const exact = OFFICIAL_CLUB_GROUPS.find((g) => normCategoryText(g.name) === rawGroupNorm);
    if (exact) {
      return { group: exact.name, category: exact.category };
    }
  }

  const nivelNorm = normCategoryText(params.nivelActual || params.rawGroup);
  const genderNorm = normCategoryText(params.genero);
  const isMale = genderNorm.startsWith("m");
  const age = Number.isFinite(Number(params.age)) && Number(params.age) > 0 ? Number(params.age) : 15;

  // 1. Competitivo / Avanzado / Especialización / Selección
  if (
    nivelNorm.includes("competitivo") ||
    nivelNorm.includes("avanzado") ||
    nivelNorm.includes("especializ") ||
    nivelNorm.includes("2.5") ||
    nivelNorm.includes("seleccion")
  ) {
    if (isMale) {
      return age >= 18
        ? { group: "Mayores Masculinos", category: "Mayores" }
        : { group: "Especialización", category: "Especialización" };
    }
    if (age <= 14) return { group: "Infantil Femenino U15", category: "Infantil" };
    if (age <= 17) return { group: "Menores y Juvenil Femenino U17", category: "Juvenil" };
    return { group: "Sub-21 y Mayores Femenino", category: "Mayores" };
  }

  // 2. Intermedio / Tecnificación
  if (nivelNorm.includes("intermedio") || nivelNorm.includes("tecnific")) {
    if (isMale) return { group: "Tecnificación Masculina", category: "Tecnificación" };
    if (age <= 14) return { group: "Infantil Femenino U15", category: "Infantil" };
    return { group: "Tecnificación Femenina", category: "Tecnificación" };
  }

  // 3. Básico / Fundamentación
  if (nivelNorm.includes("basico") || nivelNorm.includes("fundament")) {
    if (age <= 14) return { group: "Fundamentación U15", category: "Fundamentación" };
    if (age <= 17) return { group: "Fundamentación Sub-18", category: "Fundamentación" };
    return { group: "Fundamentación 2 Mixta", category: "Fundamentación" };
  }

  // 4. Principiante / Iniciación / sin nivel especificado
  if (age <= 14) {
    return { group: "Iniciación Mixta", category: "Iniciación" };
  }
  return { group: "Iniciación 2", category: "Iniciación" };
}
