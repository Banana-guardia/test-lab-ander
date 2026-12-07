import { normalizePlanName } from "@/lib/plans";
import { resolveOfficialClubCategory, isLegacyDemoGroupName } from "@/lib/clubCategories";
import {
  isExplicitSpecialClubStatus,
  normalizeAthleteClubStatus,
  type AthleteCartaLibertadInfo,
  type AthleteClubStatus
} from "@/lib/athleteStatus";

export interface AthleteCsvColumnDef {
  key: string;
  header: string;
  aliases: string[];
}

/**
 * Esquema oficial del CSV global de deportistas (SOLO deportistas e información referente a ellos).
 * Excluye entrenadores, usuarios/roles del panel, egresos e inventario.
 */
export const ATHLETE_CSV_COLUMNS: AthleteCsvColumnDef[] = [
  {
    key: "name",
    header: "nombre",
    aliases: ["nombre", "nombres", "nombre_completo", "nombres_completos", "deportista", "estudiante", "jugador", "alumno", "name", "full_name"]
  },
  {
    key: "tipoDocumento",
    header: "tipo_documento",
    aliases: ["tipo_documento", "tipo_doc", "tipo_de_documento", "tipodocumento", "doc_type"]
  },
  {
    key: "documento",
    header: "documento",
    aliases: ["documento", "numero_documento", "numero_de_documento", "num_documento", "cedula", "numero_identidad", "identificacion", "id_documento", "doc", "ti", "cc"]
  },
  {
    key: "age",
    header: "edad",
    aliases: ["edad", "anos", "age"]
  },
  {
    key: "fechaNacimiento",
    header: "fecha_nacimiento",
    aliases: ["fecha_nacimiento", "fecha_de_nacimiento", "nacimiento", "birthdate", "dob"]
  },
  {
    key: "genero",
    header: "genero",
    aliases: ["genero", "sexo", "gender"]
  },
  {
    key: "alturaCm",
    header: "altura_cm",
    aliases: ["altura_cm", "altura", "estatura", "estatura_cm", "height", "height_cm"]
  },
  {
    key: "pesoKg",
    header: "peso_kg",
    aliases: ["peso_kg", "peso", "weight", "weight_kg"]
  },
  {
    key: "imc",
    header: "imc",
    aliases: ["imc", "bmi"]
  },
  {
    key: "category",
    header: "categoria",
    aliases: ["categoria", "category", "rama"]
  },
  {
    key: "group",
    header: "grupo",
    aliases: ["grupo", "equipo", "nivel", "nivel_actual", "group", "team"]
  },
  {
    key: "status",
    header: "estado",
    aliases: ["estado", "estado_deportista", "activo", "status"]
  },
  {
    key: "statusReason",
    header: "motivo_estado",
    aliases: ["motivo_estado", "novedad", "observacion_estado", "motivo_retiro"]
  },
  {
    key: "statusExpectedReturnDate",
    header: "fecha_regreso_estimado",
    aliases: ["fecha_regreso_estimado", "fecha_regreso", "regreso_estimado"]
  },
  {
    key: "cartaLibertadRadicado",
    header: "carta_libertad_radicado",
    aliases: ["carta_libertad_radicado", "radicado_carta_libertad", "carta_libertad"]
  },
  {
    key: "plan",
    header: "plan",
    aliases: ["plan", "plan_pago", "plan_mensual", "mensualidad", "plan_actual"]
  },
  {
    key: "financialStatus",
    header: "estado_pago",
    aliases: ["estado_pago", "estado_de_pago", "estado_financiero", "pago", "cartera", "financial_status", "payment_status"]
  },
  {
    key: "valorPendiente",
    header: "valor_pendiente",
    aliases: ["valor_pendiente", "saldo_pendiente", "saldo", "deuda", "monto_pendiente", "pending_amount"]
  },
  {
    key: "fechaVencimiento",
    header: "fecha_vencimiento",
    aliases: ["fecha_vencimiento", "vencimiento", "fecha_corte", "fecha_limite", "due_date"]
  },
  {
    key: "phone",
    header: "telefono",
    aliases: ["telefono", "celular", "whatsapp", "telefono_contacto", "telefono_de_contacto", "numero_de_whatsapp_para_enviar_facturacion", "movil", "phone", "tel"]
  },
  {
    key: "email",
    header: "correo",
    aliases: ["correo", "email", "correo_electronico", "direccion_de_correo_electronico", "e_mail", "mail"]
  },
  {
    key: "parentName",
    header: "acudiente",
    aliases: ["acudiente", "acudientes", "padre", "madre", "nombre_acudiente", "nombre_completo_del_padre_madre_o_tutor_legal", "padres", "parent_name", "guardian"]
  },
  {
    key: "parentPhone",
    header: "telefono_acudiente",
    aliases: ["telefono_acudiente", "celular_acudiente", "whatsapp_acudiente", "contacto_acudiente", "telefono_del_responsable_legal", "parent_phone"]
  },
  {
    key: "eps",
    header: "eps",
    aliases: ["eps", "e_p_s", "salud", "aseguradora", "entidad_salud"]
  },
  {
    key: "alergias",
    header: "alergias",
    aliases: ["alergias", "alergia", "condiciones_medicas", "observaciones_medicas", "describa_cual", "allergies"]
  },
  {
    key: "talla",
    header: "talla",
    aliases: ["talla", "talla_uniforme", "talla_de_uniforme", "talla_camiseta", "uniforme", "size"]
  },
  {
    key: "tallaSudadera",
    header: "talla_sudadera",
    aliases: ["talla_sudadera", "talla_buzo", "talla_buso", "sudadera", "buzo", "buso", "talla_chaqueta", "hoodie_size"]
  },
  {
    key: "localidad",
    header: "localidad",
    aliases: ["localidad", "localidad_de_residencia", "zona", "comuna", "municipio", "ciudad"]
  },
  {
    key: "barrio",
    header: "barrio",
    aliases: ["barrio", "barrio_donde_vive", "sector", "neighborhood"]
  },
  {
    key: "direccion",
    header: "direccion",
    aliases: ["direccion", "direccion_de_residencia", "domicilio", "residencia", "address"]
  },
  {
    key: "experiencia",
    header: "experiencia",
    aliases: ["experiencia", "tiempo_entrenando", "cuanto_tiempo_llevas_entrenando", "nivel_experiencia", "experience"]
  },
  {
    key: "pertenecioOtroClub",
    header: "otro_club",
    aliases: ["otro_club", "pertenecio_otro_club", "club_anterior", "ha_pertenecido_a_otro_club", "ha_pertenecido_anteriormente_a_otro_club_de_voleibol", "nombre_de_club"]
  }
];

export interface ParsedCsvAthlete {
  name: string;
  nombres: string;
  tipoDocumento?: string;
  documento: string;
  age: number;
  fechaNacimiento?: string | null;
  genero?: string | null;
  alturaCm?: number | null;
  pesoKg?: number | null;
  imc?: number | null;
  category: string;
  group: string;
  status: AthleteClubStatus;
  statusReason?: string | null;
  statusExpectedReturnDate?: string | null;
  cartaLibertad?: AthleteCartaLibertadInfo;
  plan: string;
  financialStatus: "Al día" | "Pago parcial" | "En mora";
  estado_pago: "al_dia" | "pago_parcial" | "en_mora";
  valorPendiente?: number | null;
  fechaVencimiento?: string | null;
  phone: string;
  telefono: string;
  email: string;
  parentName?: string;
  acudientes?: string | null;
  parentPhone?: string;
  eps?: string;
  alergias?: string | null;
  talla?: string | null;
  tallaSudadera?: string | null;
  localidad?: string | null;
  barrio?: string | null;
  direccion?: string | null;
  experiencia?: string | null;
  pertenecioOtroClub?: string | null;
}

export interface CsvParseResult {
  records: ParsedCsvAthlete[];
  delimiter: "," | ";" | "\t";
  detectedHeaders: string[];
  ignoredHeaders: string[];
  warnings: string[];
  totalRowsRead: number;
}

function normalizeHeaderKey(raw: string): string {
  return String(raw || "")
    .replace(/^\uFEFF/, "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function detectDelimiter(text: string): "," | ";" | "\t" {
  const firstLines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 5);

  const sample = firstLines.join("\n");
  const countOutsideQuotes = (char: string) => {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < sample.length; i++) {
      const ch = sample[i];
      if (ch === '"') {
        if (inQuotes && sample[i + 1] === '"') {
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes && ch === char) {
        count++;
      }
    }
    return count;
  };

  const commas = countOutsideQuotes(",");
  const semis = countOutsideQuotes(";");
  const tabs = countOutsideQuotes("\t");

  if (tabs > commas && tabs > semis) return "\t";
  if (semis > commas) return ";";
  return ",";
}

/**
 * Parser RFC-4180 tolerante a coma, punto y coma (Excel español) y tabulaciones,
 * soportando saltos de línea y comillas escapadas dentro de celdas.
 */
function parseCsvMatrix(rawText: string, delimiter: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function parseOptionalNumber(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/[^\d.,-]/g, "")
    .trim();
  if (!cleaned) return null;

  // Formato colombiano de miles (ej. 130.000 o 1.250.000) vs decimal (1.72 o 62,5)
  let normalized = cleaned;
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "");
  } else if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",") && !cleaned.includes(".")) {
    normalized = cleaned.replace(",", ".");
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function computeAgeFromDate(dateStr?: string): number | null {
  if (!dateStr) return null;
  const isoMatch = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const dmyMatch = dateStr.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  let year = 0;
  let month = 0;
  let day = 0;
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (dmyMatch) {
    day = Number(dmyMatch[1]);
    month = Number(dmyMatch[2]);
    year = Number(dmyMatch[3]);
  } else {
    return null;
  }
  if (!year || !month || !day) return null;
  const today = new Date();
  let age = today.getFullYear() - year;
  const mDiff = today.getMonth() + 1 - month;
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < day)) {
    age--;
  }
  return age >= 4 && age <= 99 ? age : null;
}

function inferCategoryFromAge(age: number): string {
  if (age <= 12) return "Infantil";
  if (age <= 14) return "Pre-Juvenil";
  if (age <= 17) return "Juvenil";
  return "Mayores";
}

function normalizeStatus(raw?: string): AthleteClubStatus {
  return normalizeAthleteClubStatus(raw);
}

function normalizePaymentStatus(raw?: string): {
  financialStatus: "Al día" | "Pago parcial" | "En mora";
  estado_pago: "al_dia" | "pago_parcial" | "en_mora";
} {
  const v = normalizeHeaderKey(raw || "");
  if (v.includes("mora") || v.includes("vencid") || v.includes("pendiente") || v === "debe") {
    return { financialStatus: "En mora", estado_pago: "en_mora" };
  }
  if (v.includes("parcial") || v.includes("abono")) {
    return { financialStatus: "Pago parcial", estado_pago: "pago_parcial" };
  }
  return { financialStatus: "Al día", estado_pago: "al_dia" };
}

function cleanDocumentValue(raw?: string): string {
  if (!raw) return "";
  return String(raw).replace(/[.\s,-]/g, "").trim();
}

function cleanPhoneValue(raw?: string): string {
  if (!raw) return "";
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("57")) {
    return digits.slice(2);
  }
  return digits || String(raw).trim();
}

function resolveGroupAndCategoryFromCsv(
  rawGroup?: string,
  rawCategory?: string,
  genero?: string,
  age?: number
): { group: string; category: string } {
  const trimmedGroup = String(rawGroup || "").trim();
  const trimmedCategory = String(rawCategory || "").trim();
  const norm = normalizeHeaderKey(trimmedGroup);

  const isLevelKeyword =
    !trimmedGroup ||
    isLegacyDemoGroupName(trimmedGroup) ||
    norm === "competitivo" ||
    norm === "avanzado" ||
    norm === "intermedio" ||
    norm === "basico" ||
    norm === "principiante" ||
    norm === "iniciacion" ||
    norm === "formativo" ||
    /^\d+$/.test(norm);

  if (isLevelKeyword) {
    const resolved = resolveOfficialClubCategory({
      nivelActual: trimmedGroup,
      genero,
      age
    });
    return {
      group: resolved.group,
      category: trimmedCategory || resolved.category
    };
  }

  const officialMatch = resolveOfficialClubCategory({
    nivelActual: trimmedGroup,
    genero,
    age,
    rawGroup: trimmedGroup
  });

  return {
    group: trimmedGroup,
    category: trimmedCategory || officialMatch.category || inferCategoryFromAge(age || 15)
  };
}

function isNonAthleteSummaryRow(name: string, documento: string): boolean {
  const n = normalizeHeaderKey(name);
  if (!n) return true;
  if (
    n.includes("camisas_de_entrenamiento") ||
    n === "item" ||
    n === "theraband" ||
    n === "total" ||
    n.includes("wefwed") ||
    documento === "23412341234" ||
    /^(xs|s|m|l|xl|xxl)$/.test(n)
  ) {
    return true;
  }
  return false;
}

/**
 * Parsea un archivo CSV de deportistas y devuelve los registros normalizados + advertencias.
 */
export function parseAthletesCsv(rawText: string): CsvParseResult {
  const warnings: string[] = [];
  const delimiter = detectDelimiter(rawText);
  const matrix = parseCsvMatrix(rawText, delimiter);

  if (matrix.length < 2) {
    return {
      records: [],
      delimiter,
      detectedHeaders: [],
      ignoredHeaders: [],
      warnings: ["El archivo CSV no contiene filas de datos debajo de los encabezados."],
      totalRowsRead: 0
    };
  }

  const rawHeaders = matrix[0];
  const aliasLookup = new Map<string, AthleteCsvColumnDef>();
  ATHLETE_CSV_COLUMNS.forEach((col) => {
    aliasLookup.set(normalizeHeaderKey(col.header), col);
    col.aliases.forEach((alias) => aliasLookup.set(normalizeHeaderKey(alias), col));
  });

  const colIndexToField = new Map<number, string>();
  const detectedHeaders: string[] = [];
  const ignoredHeaders: string[] = [];

  rawHeaders.forEach((h, idx) => {
    const norm = normalizeHeaderKey(h);
    const matched = aliasLookup.get(norm);
    if (matched) {
      colIndexToField.set(idx, matched.key);
      if (!detectedHeaders.includes(matched.header)) {
        detectedHeaders.push(matched.header);
      }
    } else if (h.trim()) {
      ignoredHeaders.push(h.trim());
    }
  });

  if (!Array.from(colIndexToField.values()).includes("name")) {
    warnings.push(
      'No se detectó la columna obligatoria "nombre" (o "Nombre Completo" / "Deportista"). Revisa los encabezados de la fila 1.'
    );
    return {
      records: [],
      delimiter,
      detectedHeaders,
      ignoredHeaders,
      warnings,
      totalRowsRead: matrix.length - 1
    };
  }

  const records: ParsedCsvAthlete[] = [];
  const seenKeys = new Map<string, number>();

  for (let rowIdx = 1; rowIdx < matrix.length; rowIdx++) {
    const cells = matrix[rowIdx];
    const rowObj: Record<string, string> = {};
    colIndexToField.forEach((fieldKey, colIdx) => {
      const val = (cells[colIdx] || "").trim();
      if (val) rowObj[fieldKey] = val;
    });

    const name = (rowObj.name || "").trim();
    const documento = cleanDocumentValue(rowObj.documento);
    if (!name || isNonAthleteSummaryRow(name, documento)) {
      warnings.push(`Fila ${rowIdx + 1}: omitida (fila resumen, vacía o registro de prueba).`);
      continue;
    }

    const fechaNacimiento = rowObj.fechaNacimiento || null;
    const parsedAge = parseOptionalNumber(rowObj.age);
    const derivedAge = computeAgeFromDate(fechaNacimiento || undefined);
    const age =
      parsedAge !== null && parsedAge >= 4 && parsedAge <= 99
        ? Math.round(parsedAge)
        : derivedAge ?? 16;

    const alturaCmRaw = parseOptionalNumber(rowObj.alturaCm);
    const alturaCm =
      alturaCmRaw !== null && alturaCmRaw > 0
        ? alturaCmRaw < 3
          ? Math.round(alturaCmRaw * 100) // Si pusieron 1.72 en metros -> 172 cm
          : Math.round(alturaCmRaw)
        : null;
    const pesoKgRaw = parseOptionalNumber(rowObj.pesoKg);
    const pesoKg = pesoKgRaw !== null && pesoKgRaw > 0 ? Math.round(pesoKgRaw * 10) / 10 : null;
    let imc = parseOptionalNumber(rowObj.imc);
    if (imc === null && alturaCm && pesoKg && alturaCm >= 80) {
      const m = alturaCm / 100;
      imc = Number((pesoKg / (m * m)).toFixed(1));
    }

    const payment = normalizePaymentStatus(rowObj.financialStatus);
    const valorPendiente = parseOptionalNumber(rowObj.valorPendiente);
    const phone = cleanPhoneValue(rowObj.phone);
    const parentPhone = cleanPhoneValue(rowObj.parentPhone);
    const plan = rowObj.plan ? normalizePlanName(rowObj.plan) : "Plan Básico";
    const resolvedPlacement = resolveGroupAndCategoryFromCsv(
      rowObj.group,
      rowObj.category,
      rowObj.genero,
      age
    );
    const category = resolvedPlacement.category;
    const group = resolvedPlacement.group;

    const parsedStatus = normalizeStatus(rowObj.status);
    const resolvedCsvStatus: AthleteClubStatus = isExplicitSpecialClubStatus(parsedStatus)
      ? parsedStatus
      : payment.estado_pago === "en_mora"
      ? "Inactivo"
      : parsedStatus;

    const parsedRecord: ParsedCsvAthlete = {
      name,
      nombres: name,
      tipoDocumento: rowObj.tipoDocumento || undefined,
      documento,
      age,
      fechaNacimiento,
      genero: rowObj.genero || null,
      alturaCm,
      pesoKg,
      imc,
      category,
      group,
      status: resolvedCsvStatus,
      statusReason: rowObj.statusReason || null,
      statusExpectedReturnDate: rowObj.statusExpectedReturnDate || null,
      cartaLibertad: rowObj.cartaLibertadRadicado
        ? {
            solicitada: true,
            expedida: resolvedCsvStatus === "Retirado (Carta de Libertad)",
            numeroRadicado: rowObj.cartaLibertadRadicado
          }
        : undefined,
      plan,
      financialStatus: payment.financialStatus,
      estado_pago: payment.estado_pago,
      valorPendiente: valorPendiente !== null && valorPendiente > 0 ? Math.round(valorPendiente) : null,
      fechaVencimiento: rowObj.fechaVencimiento || null,
      phone,
      telefono: phone,
      email: (rowObj.email || "").trim().toLowerCase(),
      parentName: rowObj.parentName || "",
      acudientes: rowObj.parentName || null,
      parentPhone: parentPhone || "",
      eps: rowObj.eps || "",
      alergias: rowObj.alergias || null,
      talla: rowObj.talla || null,
      tallaSudadera: rowObj.tallaSudadera || null,
      localidad: rowObj.localidad || null,
      barrio: rowObj.barrio || null,
      direccion: rowObj.direccion || null,
      experiencia: rowObj.experiencia || null,
      pertenecioOtroClub: rowObj.pertenecioOtroClub || null
    };

    const dedupeKey = documento ? `doc:${documento}` : `name:${name.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) {
      const prevIdx = seenKeys.get(dedupeKey)!;
      records[prevIdx] = parsedRecord;
      warnings.push(`Fila ${rowIdx + 1}: "${name}" repetido en el mismo CSV (se conservó la última fila).`);
    } else {
      seenKeys.set(dedupeKey, records.length);
      records.push(parsedRecord);
    }
  }

  return {
    records,
    delimiter,
    detectedHeaders,
    ignoredHeaders,
    warnings,
    totalRowsRead: matrix.length - 1
  };
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Genera el contenido CSV (UTF-8 con BOM para Excel) con ÚNICAMENTE deportistas y sus datos propios.
 */
export function buildAthletesCsvContent(athletes: Array<Record<string, any>>): string {
  const headers = ATHLETE_CSV_COLUMNS.map((c) => c.header);
  const lines: string[] = [headers.join(",")];

  athletes.forEach((a) => {
    const finStatus =
      a.financialStatus ||
      (a.estado_pago === "en_mora"
        ? "En mora"
        : a.estado_pago === "pago_parcial"
        ? "Pago parcial"
        : "Al día");

    const rowValues: Record<string, unknown> = {
      name: a.name || a.nombres || "",
      tipoDocumento: a.tipoDocumento || a.tipo_documento || "",
      documento: a.documento || a.numeroIdentidad || a.cedula || "",
      age: a.age ?? "",
      fechaNacimiento: a.fechaNacimiento || a.fecha_nacimiento || "",
      genero: a.genero || "",
      alturaCm: a.alturaCm ?? a.altura_cm ?? "",
      pesoKg: a.pesoKg ?? a.peso_kg ?? "",
      imc: a.imc ?? "",
      category: a.category || "",
      group: a.group || "",
      status: normalizeAthleteClubStatus(a.status),
      statusReason: a.statusReason || a.cartaLibertad?.motivoRetiro || "",
      statusExpectedReturnDate: a.statusExpectedReturnDate || "",
      cartaLibertadRadicado: a.cartaLibertad?.numeroRadicado || "",
      plan: a.plan || "",
      financialStatus: finStatus,
      valorPendiente: a.valorPendiente ?? "",
      fechaVencimiento: a.fechaVencimiento || "",
      phone: a.phone || a.telefono || a.celular || a.whatsapp || "",
      email: a.email || "",
      parentName: a.parentName || a.acudientes || "",
      parentPhone: a.parentPhone || "",
      eps: a.eps || "",
      alergias: a.alergias || "",
      talla: a.talla || "",
      tallaSudadera: a.tallaSudadera || a.talla_sudadera || "",
      localidad: a.localidad || "",
      barrio: a.barrio || "",
      direccion: a.direccion || "",
      experiencia: a.experiencia || "",
      pertenecioOtroClub: a.pertenecioOtroClub || a.pertenecio_otro_club || ""
    };

    const rowLine = ATHLETE_CSV_COLUMNS.map((col) => escapeCsvCell(rowValues[col.key])).join(",");
    lines.push(rowLine);
  });

  // Prefijo BOM UTF-8 (\uFEFF) para que Microsoft Excel muestre tildes y ñ sin errores
  return `\uFEFF${lines.join("\r\n")}`;
}

export function triggerCsvDownload(csvContent: string, fileName: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportAthletesToCsvFile(athletes: Array<Record<string, any>>): void {
  const today = new Date().toISOString().slice(0, 10);
  const content = buildAthletesCsvContent(athletes);
  triggerCsvDownload(content, `deportistas_soul_${today}.csv`);
}

export function downloadAthletesCsvTemplate(): void {
  const sampleRows = [
    {
      name: "Laura Sofía Mendoza",
      tipoDocumento: "TI",
      documento: "1025448899",
      age: 16,
      fechaNacimiento: "2010-04-18",
      genero: "Femenino",
      alturaCm: 171,
      pesoKg: 58,
      imc: 19.8,
      category: "Tecnificación",
      group: "Tecnificación Femenina",
      status: "Activo",
      plan: "Plan Alfa",
      financialStatus: "Al día",
      valorPendiente: "",
      fechaVencimiento: "2026-12-05",
      phone: "3104455667",
      email: "laura.mendoza@ejemplo.com",
      parentName: "Patricia Mendoza",
      parentPhone: "3128899001",
      eps: "Sura",
      alergias: "Ninguna",
      talla: "M",
      localidad: "San Cristóbal",
      barrio: "Country Sur",
      direccion: "Calle 27 Sur # 10-45",
      experiencia: "1.5 a 2 años (Tecnificación)",
      pertenecioOtroClub: "No"
    },
    {
      name: "Mateo Alejandro Torres",
      tipoDocumento: "CC",
      documento: "1019332211",
      age: 19,
      fechaNacimiento: "2007-09-02",
      genero: "Masculino",
      alturaCm: 184,
      pesoKg: 74,
      imc: 21.9,
      category: "Mayores",
      group: "Mayores Masculinos",
      status: "Activo",
      plan: "Plan Beta",
      financialStatus: "En mora",
      valorPendiente: 180000,
      fechaVencimiento: "2026-11-05",
      phone: "3207788990",
      email: "mateo.torres@ejemplo.com",
      parentName: "Carlos Torres",
      parentPhone: "3156677889",
      eps: "Compensar",
      alergias: "Ninguna",
      talla: "L",
      localidad: "Rafael Uribe Uribe",
      barrio: "Gustavo Restrepo",
      direccion: "Carrera 12 # 28 Sur-15",
      experiencia: "2.5 años o más (Selección)",
      pertenecioOtroClub: "Sí"
    }
  ];
  const content = buildAthletesCsvContent(sampleRows);
  triggerCsvDownload(content, "plantilla_deportistas_soul.csv");
}
