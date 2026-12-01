export type AttendanceCsvStatus = "present" | "absent" | "excused" | "none";

export interface AttendanceCsvStudentInput {
  id: string;
  name: string;
  documento?: string;
  status: AttendanceCsvStatus;
  isBlocked?: boolean;
  isCourtesy?: boolean;
}

export interface ParsedAttendanceCsvRow {
  documento: string;
  name: string;
  status: AttendanceCsvStatus;
}

export interface AttendanceCsvParseResult {
  rows: ParsedAttendanceCsvRow[];
  warnings: string[];
  totalRowsRead: number;
}

function normKey(raw: unknown): string {
  return String(raw || "")
    .replace(/^\uFEFF/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function detectDelimiter(text: string): "," | ";" | "\t" {
  const sample = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 5)
    .join("\n");
  const count = (ch: string) => {
    let inQuotes = false;
    let total = 0;
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === '"') {
        if (inQuotes && sample[i + 1] === '"') i++;
        else inQuotes = !inQuotes;
      } else if (!inQuotes && sample[i] === ch) {
        total++;
      }
    }
    return total;
  };
  const commas = count(",");
  const semis = count(";");
  const tabs = count("\t");
  if (tabs > commas && tabs > semis) return "\t";
  if (semis > commas) return ";";
  return ",";
}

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

function escCsv(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadBlobCsv(content: string, filename: string): void {
  const blob = new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function statusToSpanishLabel(status: AttendanceCsvStatus, isBlocked?: boolean): string {
  if (isBlocked) return "Bloqueado (Inactivo)";
  if (status === "present") return "Presente";
  if (status === "absent") return "Ausente";
  if (status === "excused") return "Excusa";
  return "";
}

function parseAttendanceStatusValue(raw: string): AttendanceCsvStatus {
  const n = normKey(raw);
  if (!n || n.includes("bloquead") || n.includes("inactiv")) return "none";
  if (
    n === "presente" ||
    n === "p" ||
    n === "si" ||
    n === "asistio" ||
    n === "1" ||
    n === "x" ||
    n === "a_tiempo" ||
    n === "ok"
  ) {
    return "present";
  }
  if (
    n === "ausente" ||
    n === "a" ||
    n === "no" ||
    n === "falta" ||
    n === "no_asistio" ||
    n === "0" ||
    n === "inasistencia"
  ) {
    return "absent";
  }
  if (
    n === "excusa" ||
    n === "e" ||
    n === "permiso" ||
    n === "justificado" ||
    n === "justificada" ||
    n === "incapacidad"
  ) {
    return "excused";
  }
  return "none";
}

/**
 * Descarga una plantilla .CSV prellenada con los deportistas del grupo actual para diligenciar en Excel.
 */
export function downloadAttendanceCsvTemplate(
  students: AttendanceCsvStudentInput[],
  groupName: string,
  dateStr: string
): void {
  const headers = ["documento", "deportista", "grupo", "fecha", "asistencia", "observaciones"];
  const rows = students.map((s) => [
    s.documento || "",
    s.name,
    groupName,
    dateStr,
    s.isBlocked ? "Bloqueado (Inactivo)" : "Presente",
    s.isBlocked
      ? "Bloqueado por estado inactivo — no habilitar en lista"
      : "Valores válidos en columna asistencia: Presente, Ausente o Excusa"
  ]);

  const lines = [headers.join(","), ...rows.map((r) => r.map(escCsv).join(","))];
  const safeGroup = normKey(groupName) || "grupo";
  downloadBlobCsv(lines.join("\r\n"), `plantilla_asistencia_${safeGroup}_${dateStr}.csv`);
}

/**
 * Exporta la lista de asistencia actual del grupo y fecha a .CSV compatible con Excel.
 */
export function exportAttendanceCsv(
  students: AttendanceCsvStudentInput[],
  groupName: string,
  dateStr: string
): void {
  const headers = ["documento", "deportista", "grupo", "fecha", "asistencia", "tipo"];
  const rows = students.map((s) => [
    s.documento || "",
    s.name,
    groupName,
    dateStr,
    statusToSpanishLabel(s.status, s.isBlocked),
    s.isCourtesy ? "Clase de Cortesía" : s.isBlocked ? "Inactivo (Bloqueado)" : "Deportista Regular"
  ]);
  const lines = [headers.join(","), ...rows.map((r) => r.map(escCsv).join(","))];
  const safeGroup = normKey(groupName) || "grupo";
  downloadBlobCsv(lines.join("\r\n"), `asistencia_${safeGroup}_${dateStr}.csv`);
}

/**
 * Exporta el historial consolidado de sesiones de asistencia a .CSV.
 */
export function exportAttendanceHistoryCsv(
  sessions: Array<{
    date: string;
    group: string;
    coachName?: string;
    location?: string;
    totalPresentes?: number;
    totalAusentes?: number;
    totalJustificados?: number;
    trainingTopic?: string;
  }>
): void {
  const headers = [
    "fecha",
    "grupo",
    "profesor",
    "sede",
    "presentes",
    "ausentes",
    "excusas",
    "tema_entrenamiento"
  ];
  const rows = sessions.map((s) => [
    s.date || "",
    s.group || "",
    s.coachName || "",
    s.location || "",
    s.totalPresentes ?? 0,
    s.totalAusentes ?? 0,
    s.totalJustificados ?? 0,
    s.trainingTopic || ""
  ]);
  const lines = [headers.join(","), ...rows.map((r) => r.map(escCsv).join(","))];
  const today = new Date().toISOString().slice(0, 10);
  downloadBlobCsv(lines.join("\r\n"), `historial_asistencias_soul_${today}.csv`);
}

/**
 * Parsea un archivo .CSV de lista de asistencia para marcar automáticamente los estados en cancha.
 */
export function parseAttendanceCsv(rawText: string): AttendanceCsvParseResult {
  const warnings: string[] = [];
  const delimiter = detectDelimiter(rawText);
  const matrix = parseCsvMatrix(rawText, delimiter);

  if (matrix.length < 2) {
    return {
      rows: [],
      warnings: ["El archivo CSV de asistencia no contiene filas de datos."],
      totalRowsRead: 0
    };
  }

  const headers = matrix[0].map((h) => normKey(h));
  const docIdx = headers.findIndex((h) =>
    ["documento", "doc", "cedula", "identificacion", "numero_documento", "numero_de_documento"].includes(h)
  );
  const nameIdx = headers.findIndex((h) =>
    ["deportista", "nombre", "nombres", "nombre_completo", "estudiante", "alumno", "jugador"].includes(h)
  );
  const statusIdx = headers.findIndex((h) =>
    ["asistencia", "estado", "estado_asistencia", "marca", "status", "registro"].includes(h)
  );

  if ((nameIdx < 0 && docIdx < 0) || statusIdx < 0) {
    warnings.push(
      'No se detectaron las columnas requeridas ("deportista" o "documento" y "asistencia"). Descarga primero la plantilla CSV.'
    );
    return { rows: [], warnings, totalRowsRead: matrix.length - 1 };
  }

  const rows: ParsedAttendanceCsvRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i];
    const documento = docIdx >= 0 ? String(cells[docIdx] || "").replace(/[\s.,-]/g, "").trim() : "";
    const name = nameIdx >= 0 ? String(cells[nameIdx] || "").trim() : "";
    const rawStatus = statusIdx >= 0 ? String(cells[statusIdx] || "").trim() : "";
    if (!documento && !name) continue;
    const status = parseAttendanceStatusValue(rawStatus);
    if (status === "none" && rawStatus && !normKey(rawStatus).includes("bloquead")) {
      warnings.push(`Fila ${i + 1} (${name || documento}): valor "${rawStatus}" no reconocido (usa Presente, Ausente o Excusa).`);
      continue;
    }
    rows.push({ documento, name, status });
  }

  return { rows, warnings, totalRowsRead: matrix.length - 1 };
}
