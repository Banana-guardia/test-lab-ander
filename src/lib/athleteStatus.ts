export type AthleteClubStatus =
  | "Activo"
  | "Inactivo"
  | "Enfermo / Lesionado"
  | "Vacaciones"
  | "Retiro solicitado"
  | "Retirado (Carta de Libertad)";

export interface AthleteStatusHistoryEntry {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO
  previousStatus?: AthleteClubStatus | string;
  newStatus: AthleteClubStatus;
  reason?: string;
  startDate?: string | null;
  expectedReturnDate?: string | null;
  recordedBy?: string;
  cartaNumero?: string | null;
}

export interface AthleteCartaLibertadInfo {
  solicitada?: boolean;
  fechaSolicitud?: string | null;
  motivoRetiro?: string | null;
  clubDestino?: string | null;
  expedida?: boolean;
  numeroRadicado?: string | null; // Ej. CL-2026-001
  fechaExpedicion?: string | null;
  expedidoPor?: string | null;
  pazYSalvoVerificado?: boolean;
  observaciones?: string | null;
  archivoFirmadoNombre?: string | null;
  archivoFirmadoDataUrl?: string | null;
}

export interface AthleteStatusMeta {
  value: AthleteClubStatus;
  label: string;
  shortLabel: string;
  description: string;
  blocksAttendance: boolean;
  suggestsExcusedInAttendance: boolean;
  needsDateRange: boolean;
  badgeClass: string;
  dotClass: string;
  cardBorderClass: string;
}

export const ATHLETE_STATUS_OPTIONS: AthleteStatusMeta[] = [
  {
    value: "Activo",
    label: "Activo",
    shortLabel: "Activos",
    description: "Entrenando normalmente y habilitado para pasar lista en cancha.",
    blocksAttendance: false,
    suggestsExcusedInAttendance: false,
    needsDateRange: false,
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    dotClass: "bg-emerald-500",
    cardBorderClass: "border-emerald-200/80 dark:border-emerald-500/30"
  },
  {
    value: "Inactivo",
    label: "Inactivo",
    shortLabel: "Inactivos",
    description: "Suspendido temporalmente, en mora o sin asistencia vigente.",
    blocksAttendance: true,
    suggestsExcusedInAttendance: false,
    needsDateRange: false,
    badgeClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
    dotClass: "bg-rose-500",
    cardBorderClass: "border-rose-200/80 dark:border-rose-500/30"
  },
  {
    value: "Enfermo / Lesionado",
    label: "Enfermo / Lesionado",
    shortLabel: "Enfermos / Lesión",
    description: "Ausencia temporal por incapacidad médica, enfermedad o lesión deportiva.",
    blocksAttendance: false,
    suggestsExcusedInAttendance: true,
    needsDateRange: true,
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    dotClass: "bg-amber-500",
    cardBorderClass: "border-amber-200/80 dark:border-amber-500/30"
  },
  {
    value: "Vacaciones",
    label: "Vacaciones",
    shortLabel: "Vacaciones",
    description: "Permiso programado por viaje familiar o periodo de descanso.",
    blocksAttendance: false,
    suggestsExcusedInAttendance: true,
    needsDateRange: true,
    badgeClass:
      "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30",
    dotClass: "bg-sky-500",
    cardBorderClass: "border-sky-200/80 dark:border-sky-500/30"
  },
  {
    value: "Retiro solicitado",
    label: "Retiro solicitado",
    shortLabel: "Retiro pendiente",
    description: "El deportista solicitó retirarse; pendiente verificar paz y salvo y expedir Carta de Libertad.",
    blocksAttendance: true,
    suggestsExcusedInAttendance: false,
    needsDateRange: false,
    badgeClass:
      "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30",
    dotClass: "bg-purple-500",
    cardBorderClass: "border-purple-200/80 dark:border-purple-500/30"
  },
  {
    value: "Retirado (Carta de Libertad)",
    label: "Retirado (Carta de Libertad)",
    shortLabel: "Carta expedida",
    description: "Retiro formal completado con Carta de Libertad oficial expedida por el club.",
    blocksAttendance: true,
    suggestsExcusedInAttendance: false,
    needsDateRange: false,
    badgeClass:
      "bg-slate-100 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
    dotClass: "bg-slate-500",
    cardBorderClass: "border-slate-300/80 dark:border-zinc-700"
  }
];

export const WITHDRAWAL_REASONS = [
  "Cambio de ciudad / residencia",
  "Motivos académicos o cruce de horarios",
  "Traslado a otro club deportivo",
  "Lesión o recomendación médica prolongada",
  "Motivos económicos o familiares",
  "Decisión personal / pausa deportiva",
  "Otro motivo"
];

function stripAccentsLower(raw?: unknown): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function normalizeAthleteClubStatus(raw?: unknown): AthleteClubStatus {
  const norm = stripAccentsLower(raw);
  if (!norm || norm === "activo" || norm === "si" || norm === "1" || norm === "true") {
    return "Activo";
  }
  if (norm.includes("carta") || (norm.includes("retirado") && !norm.includes("solicit"))) {
    return "Retirado (Carta de Libertad)";
  }
  if (norm.includes("retiro") && norm.includes("solicit")) {
    return "Retiro solicitado";
  }
  if (norm.includes("enferm") || norm.includes("lesion") || norm.includes("incapac") || norm.includes("medic")) {
    return "Enfermo / Lesionado";
  }
  if (norm.includes("vacacion") || norm.includes("viaje") || norm.includes("permiso")) {
    return "Vacaciones";
  }
  if (
    norm === "inactivo" ||
    norm.includes("suspend") ||
    norm.includes("pausad") ||
    norm.includes("bloquead") ||
    norm === "no" ||
    norm === "0" ||
    norm === "false"
  ) {
    return "Inactivo";
  }
  return "Activo";
}

export function isExplicitSpecialClubStatus(raw?: unknown): boolean {
  const status = normalizeAthleteClubStatus(raw);
  return (
    status === "Enfermo / Lesionado" ||
    status === "Vacaciones" ||
    status === "Retiro solicitado" ||
    status === "Retirado (Carta de Libertad)"
  );
}

export function getAthleteStatusMeta(raw?: unknown): AthleteStatusMeta {
  const normalized = normalizeAthleteClubStatus(raw);
  return (
    ATHLETE_STATUS_OPTIONS.find((item) => item.value === normalized) || ATHLETE_STATUS_OPTIONS[0]
  );
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Genera un radicado consecutivo legible para la Carta de Libertad (ej. CL-2026-001).
 */
export function generateNextCartaLibertadNumber(
  allAthletes: Array<{ cartaLibertad?: AthleteCartaLibertadInfo | null }>
): string {
  const year = new Date().getFullYear();
  const prefix = `CL-${year}-`;
  let maxSeq = 0;

  allAthletes.forEach((ath) => {
    const code = String(ath?.cartaLibertad?.numeroRadicado || "").trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const seq = parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  });

  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export function formatReadableDateEs(isoDate?: string | null): string {
  if (!isoDate) return "";
  const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate);
  const months = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre"
  ];
  const day = parseInt(match[3], 10);
  const monthIdx = parseInt(match[2], 10) - 1;
  const year = match[1];
  return `${day} de ${months[monthIdx] || match[2]} de ${year}`;
}

function escapeHtml(raw?: string | null): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Construye el HTML oficial imprimible (listo para Guardar como PDF) de la Carta de Libertad
 * expedida por el Club de Voleibol SOUL.
 */
export function buildCartaLibertadPrintableHtml(params: {
  athleteName: string;
  tipoDocumento?: string;
  documento: string;
  category?: string;
  group?: string;
  numeroRadicado: string;
  fechaExpedicion: string;
  fechaSolicitud?: string | null;
  motivoRetiro?: string | null;
  clubDestino?: string | null;
  expedidoPor?: string | null;
  pazYSalvoVerificado: boolean;
  observaciones?: string | null;
  logoUrl?: string;
}): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const resolvedLogo = params.logoUrl?.startsWith("http")
    ? params.logoUrl
    : `${origin}${params.logoUrl || "/logo.png"}`;

  const fechaTexto = formatReadableDateEs(params.fechaExpedicion);
  const docType = (params.tipoDocumento || "Documento de Identidad").trim();
  const docNum = params.documento?.trim() || "No registrado";

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Carta de Libertad ${escapeHtml(params.numeroRadicado)} — ${escapeHtml(params.athleteName)}</title>
  <style>
    @page { size: letter; margin: 18mm 20mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      color: #18181b;
      background: #ffffff;
      margin: 0;
      padding: 24px;
      line-height: 1.65;
    }
    .sheet {
      max-width: 760px;
      margin: 0 auto;
      border: 2px solid #140B0D;
      padding: 36px 42px;
      position: relative;
      background: #fff;
    }
    .top-bar {
      height: 8px;
      background: linear-gradient(90deg, #140B0D 0%, #8A0F24 55%, #E11D48 100%);
      margin: -36px -42px 28px -42px;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      border-bottom: 2px solid #e4e4e7;
      padding-bottom: 18px;
      margin-bottom: 26px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .logo {
      width: 68px;
      height: 68px;
      border-radius: 50%;
      object-fit: contain;
      background: #140B0D;
      border: 2px solid #8A0F24;
      padding: 4px;
    }
    .brand h1 {
      margin: 0;
      font-size: 21px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #140B0D;
    }
    .brand p {
      margin: 2px 0 0 0;
      font-size: 12px;
      color: #52525b;
    }
    .radicado {
      text-align: right;
      font-size: 12px;
    }
    .radicado strong {
      display: inline-block;
      padding: 4px 10px;
      background: #140B0D;
      color: #ffffff;
      font-family: ui-monospace, monospace;
      font-size: 13px;
      letter-spacing: 0.04em;
      border-radius: 4px;
      margin-bottom: 4px;
    }
    .doc-title {
      text-align: center;
      margin: 18px 0 24px 0;
    }
    .doc-title span {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.16em;
      color: #8A0F24;
      margin-bottom: 4px;
    }
    .doc-title h2 {
      margin: 0;
      font-size: 24px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #140B0D;
    }
    .city-date {
      font-size: 13px;
      color: #3f3f46;
      margin-bottom: 18px;
    }
    .body-p {
      font-size: 14px;
      text-align: justify;
      margin: 0 0 14px 0;
      color: #27272a;
    }
    .info-box {
      background: #faf8f5;
      border: 1px solid #e4ddd3;
      border-left: 4px solid #8A0F24;
      border-radius: 6px;
      padding: 14px 18px;
      margin: 18px 0 20px 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 18px;
      font-size: 13px;
    }
    .info-box .label {
      display: block;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #71717a;
      font-weight: 700;
    }
    .info-box .value {
      font-weight: 700;
      color: #18181b;
    }
    .paz-badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      background: ${params.pazYSalvoVerificado ? "#dcfce7" : "#fef3c7"};
      color: ${params.pazYSalvoVerificado ? "#166534" : "#92400e"};
      border: 1px solid ${params.pazYSalvoVerificado ? "#86efac" : "#fcd34d"};
    }
    .signatures {
      margin-top: 44px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 36px;
    }
    .sig-col {
      text-align: center;
      font-size: 12px;
    }
    .sig-line {
      border-top: 1.5px solid #27272a;
      margin-bottom: 8px;
      padding-top: 6px;
    }
    .sig-name {
      font-weight: 700;
      color: #140B0D;
      margin: 0;
    }
    .sig-role {
      color: #52525b;
      margin: 2px 0 0 0;
    }
    .footer-note {
      margin-top: 28px;
      padding-top: 12px;
      border-top: 1px solid #e4e4e7;
      font-size: 11px;
      color: #71717a;
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .actions-bar {
      max-width: 760px;
      margin: 0 auto 16px auto;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }
    .btn {
      padding: 9px 16px;
      border-radius: 8px;
      border: 1px solid #d4d4d8;
      background: #140B0D;
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn.secondary {
      background: #ffffff;
      color: #18181b;
    }
    @media print {
      body { padding: 0; }
      .actions-bar { display: none; }
      .sheet { border: 1.5px solid #140B0D; }
    }
  </style>
</head>
<body>
  <div class="actions-bar">
    <button class="btn secondary" onclick="window.close()">Cerrar</button>
    <button class="btn" onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>

  <div class="sheet">
    <div class="top-bar"></div>
    <div class="header">
      <div class="brand">
        <img class="logo" src="${escapeHtml(resolvedLogo)}" alt="Club de Voleibol SOUL" />
        <div>
          <h1>Club de Voleibol SOUL</h1>
          <p>Voleibol de Piso • Parque del Country Sur • Bogotá D.C., Colombia</p>
        </div>
      </div>
      <div class="radicado">
        <strong>${escapeHtml(params.numeroRadicado)}</strong><br />
        <span>Fecha de expedición:<br />${escapeHtml(fechaTexto)}</span>
      </div>
    </div>

    <div class="doc-title">
      <span>Constancia Oficial de Retiro y Transferencia</span>
      <h2>Carta de Libertad Deportiva</h2>
    </div>

    <p class="city-date">Bogotá D.C., ${escapeHtml(fechaTexto)}</p>

    <p class="body-p">
      A quien corresponda / Ligas y Clubes de Voleibol:
    </p>

    <p class="body-p">
      La Dirección Administrativa y Deportiva del <strong>Club de Voleibol SOUL</strong> hace constar que el/la deportista
      <strong>${escapeHtml(params.athleteName)}</strong>, identificado(a) con <strong>${escapeHtml(docType)} N.º ${escapeHtml(docNum)}</strong>,
      vinculado(a) en nuestra institución dentro del grupo <strong>${escapeHtml(params.group || "Club SOUL")}</strong>
      (categoría <strong>${escapeHtml(params.category || "General")}</strong>), presentó solicitud formal de retiro
      ${params.fechaSolicitud ? `el día <strong>${escapeHtml(formatReadableDateEs(params.fechaSolicitud))}</strong>` : "ante la administración del club"}.
    </p>

    <div class="info-box">
      <div>
        <span class="label">Deportista</span>
        <span class="value">${escapeHtml(params.athleteName)}</span>
      </div>
      <div>
        <span class="label">Documento de identidad</span>
        <span class="value">${escapeHtml(docType)} ${escapeHtml(docNum)}</span>
      </div>
      <div>
        <span class="label">Categoría / Grupo</span>
        <span class="value">${escapeHtml(params.category || "—")} • ${escapeHtml(params.group || "—")}</span>
      </div>
      <div>
        <span class="label">Estado administrativo y financiero</span>
        <span class="paz-badge">${
          params.pazYSalvoVerificado
            ? "✓ Paz y Salvo Verificado"
            : "Retiro Autorizado con Observación"
        }</span>
      </div>
      ${
        params.motivoRetiro
          ? `<div>
        <span class="label">Motivo registrado</span>
        <span class="value">${escapeHtml(params.motivoRetiro)}</span>
      </div>`
          : ""
      }
      ${
        params.clubDestino
          ? `<div>
        <span class="label">Club / Liga de destino</span>
        <span class="value">${escapeHtml(params.clubDestino)}</span>
      </div>`
          : ""
      }
    </div>

    <p class="body-p">
      En consecuencia, el <strong>Club de Voleibol SOUL</strong> expide la presente <strong>CARTA DE LIBERTAD</strong>,
      manifestando expresamente que el/la deportista se encuentra libre de todo compromiso deportivo con nuestra institución
      a partir de la fecha y cuenta con plena autorización para vincularse, entrenar o inscribirse en cualquier otro club,
      escuela deportiva o liga oficial de voleibol.
    </p>

    ${
      params.observaciones
        ? `<p class="body-p"><strong>Observaciones:</strong> ${escapeHtml(params.observaciones)}</p>`
        : ""
    }

    <p class="body-p">
      Agradecemos el compromiso, disciplina y tiempo compartido junto a nuestra familia deportiva <em>#EstiloSOUL</em>,
      deseándole el mayor éxito en sus futuros proyectos deportivos y personales.
    </p>

    <div class="signatures">
      <div class="sig-col">
        <div class="sig-line">
          <p class="sig-name">${escapeHtml(params.expedidoPor || "Dirección Administrativa")}</p>
          <p class="sig-role">Club de Voleibol SOUL</p>
        </div>
      </div>
      <div class="sig-col">
        <div class="sig-line">
          <p class="sig-name">${escapeHtml(params.athleteName)}</p>
          <p class="sig-role">Deportista / Acudiente (Recibido)</p>
        </div>
      </div>
    </div>

    <div class="footer-note">
      <span>Radicado oficial: ${escapeHtml(params.numeroRadicado)}</span>
      <span>Club de Voleibol SOUL • Bogotá D.C. • WhatsApp +57 305 435 3865</span>
    </div>
  </div>
</body>
</html>`;
}

export function openCartaLibertadPrintView(html: string): boolean {
  if (typeof window === "undefined") return false;
  const win = window.open("", "_blank");
  if (!win) {
    // Fallback: descargar archivo HTML imprimible si el navegador bloqueó el popup
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `carta_de_libertad_soul_${getTodayIsoDate()}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return false;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
