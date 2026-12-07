import React, { useMemo, useState } from "react";
import {
  ATHLETE_STATUS_OPTIONS,
  WITHDRAWAL_REASONS,
  buildCartaLibertadPrintableHtml,
  formatReadableDateEs,
  generateNextCartaLibertadNumber,
  getAthleteStatusMeta,
  getTodayIsoDate,
  normalizeAthleteClubStatus,
  openCartaLibertadPrintView,
  type AthleteCartaLibertadInfo,
  type AthleteClubStatus,
  type AthleteStatusHistoryEntry
} from "@/lib/athleteStatus";
import { isAthleteInMora } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  HeartPulse,
  History,
  Palmtree,
  Printer,
  ShieldCheck,
  Upload,
  UserCheck,
  UserX,
  X
} from "lucide-react";

export interface AthleteStatusTarget {
  id: string;
  name: string;
  tipoDocumento?: string;
  documento?: string;
  numeroIdentidad?: string;
  cedula?: string;
  category: string;
  group: string;
  status?: AthleteClubStatus | string;
  statusReason?: string | null;
  statusStartDate?: string | null;
  statusExpectedReturnDate?: string | null;
  statusHistory?: AthleteStatusHistoryEntry[];
  cartaLibertad?: AthleteCartaLibertadInfo | null;
  estado_pago?: string;
  financialStatus?: string;
  valorPendiente?: number | null;
}

export interface AthleteStatusModalPrefill {
  initialStatus?: AthleteClubStatus;
  reason?: string;
  startDate?: string | null;
  expectedReturnDate?: string | null;
  clubDestino?: string | null;
  requestId?: string | null;
}

interface AthleteStatusModalProps {
  athlete: AthleteStatusTarget;
  allAthletes: Array<{ cartaLibertad?: AthleteCartaLibertadInfo | null }>;
  actorName: string;
  prefill?: AthleteStatusModalPrefill | null;
  onClose: () => void;
  onSaveStatus: (updates: {
    status: AthleteClubStatus;
    statusReason: string | null;
    statusStartDate: string | null;
    statusExpectedReturnDate: string | null;
    statusUpdatedAt: string;
    statusHistory: AthleteStatusHistoryEntry[];
    cartaLibertad: AthleteCartaLibertadInfo | null;
    requestId?: string | null;
    issueCartaNow?: boolean;
  }) => Promise<void>;
}

const STATUS_ICON_MAP: Record<AthleteClubStatus, typeof UserCheck> = {
  Activo: UserCheck,
  Inactivo: UserX,
  "Enfermo / Lesionado": HeartPulse,
  Vacaciones: Palmtree,
  "Retiro solicitado": Clock,
  "Retirado (Carta de Libertad)": FileCheck2
};

export function AthleteStatusModal({
  athlete,
  allAthletes,
  actorName,
  prefill,
  onClose,
  onSaveStatus
}: AthleteStatusModalProps) {
  const currentStatus = normalizeAthleteClubStatus(athlete.status);
  const inMora = isAthleteInMora(athlete);
  const docNumber = athlete.documento || athlete.numeroIdentidad || athlete.cedula || "";

  const [selectedStatus, setSelectedStatus] = useState<AthleteClubStatus>(
    prefill?.initialStatus || currentStatus
  );
  const [reason, setReason] = useState<string>(
    prefill?.reason ?? athlete.statusReason ?? athlete.cartaLibertad?.motivoRetiro ?? ""
  );
  const [withdrawalReasonSelect, setWithdrawalReasonSelect] = useState<string>(
    WITHDRAWAL_REASONS.find((r) =>
      (prefill?.reason || athlete.cartaLibertad?.motivoRetiro || "").startsWith(r)
    ) || WITHDRAWAL_REASONS[0]
  );
  const [startDate, setStartDate] = useState<string>(
    prefill?.startDate || athlete.statusStartDate || getTodayIsoDate()
  );
  const [expectedReturnDate, setExpectedReturnDate] = useState<string>(
    prefill?.expectedReturnDate || athlete.statusExpectedReturnDate || ""
  );

  // Campos de Carta de Libertad
  const suggestedRadicado = useMemo(
    () =>
      athlete.cartaLibertad?.numeroRadicado ||
      generateNextCartaLibertadNumber(allAthletes),
    [allAthletes, athlete.cartaLibertad?.numeroRadicado]
  );
  const [fechaSolicitud, setFechaSolicitud] = useState<string>(
    athlete.cartaLibertad?.fechaSolicitud || getTodayIsoDate()
  );
  const [clubDestino, setClubDestino] = useState<string>(
    prefill?.clubDestino ?? athlete.cartaLibertad?.clubDestino ?? ""
  );
  const [numeroRadicado, setNumeroRadicado] = useState<string>(suggestedRadicado);
  const [fechaExpedicion, setFechaExpedicion] = useState<string>(
    athlete.cartaLibertad?.fechaExpedicion || getTodayIsoDate()
  );
  const [expedidoPor, setExpedidoPor] = useState<string>(
    athlete.cartaLibertad?.expedidoPor || actorName || "Dirección Administrativa SOUL"
  );
  const [pazYSalvoVerificado, setPazYSalvoVerificado] = useState<boolean>(
    athlete.cartaLibertad?.pazYSalvoVerificado ?? !inMora
  );
  const [cartaObs, setCartaObs] = useState<string>(
    athlete.cartaLibertad?.observaciones || ""
  );
  const [signedFileName, setSignedFileName] = useState<string | null>(
    athlete.cartaLibertad?.archivoFirmadoNombre || null
  );
  const [signedFileDataUrl, setSignedFileDataUrl] = useState<string | null>(
    athlete.cartaLibertad?.archivoFirmadoDataUrl || null
  );
  const [saving, setSaving] = useState(false);

  const selectedMeta = getAthleteStatusMeta(selectedStatus);
  const isWithdrawalMode =
    selectedStatus === "Retiro solicitado" ||
    selectedStatus === "Retirado (Carta de Libertad)";

  const handleSignedFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3.5 * 1024 * 1024) {
      alert("El archivo supera 3.5 MB. Sube una imagen o PDF más liviano.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSignedFileName(file.name);
      setSignedFileDataUrl(typeof reader.result === "string" ? reader.result : null);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handlePreviewPrintCarta = (radicadoOverride?: string) => {
    const html = buildCartaLibertadPrintableHtml({
      athleteName: athlete.name,
      tipoDocumento: athlete.tipoDocumento,
      documento: docNumber,
      category: athlete.category,
      group: athlete.group,
      numeroRadicado: (radicadoOverride || numeroRadicado).trim() || suggestedRadicado,
      fechaExpedicion: fechaExpedicion || getTodayIsoDate(),
      fechaSolicitud: fechaSolicitud || null,
      motivoRetiro: reason.trim() || withdrawalReasonSelect,
      clubDestino: clubDestino.trim() || null,
      expedidoPor: expedidoPor.trim() || actorName,
      pazYSalvoVerificado,
      observaciones: cartaObs.trim() || null
    });
    openCartaLibertadPrintView(html);
  };

  const submitWithTargetStatus = async (
    finalStatus: AthleteClubStatus,
    printCartaAfter = false
  ) => {
    if (finalStatus === "Activo" && inMora) {
      alert(
        `No se puede pasar a Activo a ${athlete.name} mientras esté En mora. Registra su pago (Al día) primero.`
      );
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const todayIso = getTodayIsoDate();
      const resolvedRadicado = numeroRadicado.trim() || suggestedRadicado;

      const resolvedReason =
        finalStatus === "Retiro solicitado" || finalStatus === "Retirado (Carta de Libertad)"
          ? reason.trim() || withdrawalReasonSelect
          : reason.trim() || null;

      let nextCarta: AthleteCartaLibertadInfo | null = athlete.cartaLibertad || null;
      if (finalStatus === "Retiro solicitado") {
        nextCarta = {
          ...(athlete.cartaLibertad || {}),
          solicitada: true,
          fechaSolicitud: fechaSolicitud || todayIso,
          motivoRetiro: resolvedReason,
          clubDestino: clubDestino.trim() || null,
          expedida: false,
          pazYSalvoVerificado,
          observaciones: cartaObs.trim() || null
        };
      } else if (finalStatus === "Retirado (Carta de Libertad)") {
        nextCarta = {
          ...(athlete.cartaLibertad || {}),
          solicitada: true,
          fechaSolicitud: fechaSolicitud || todayIso,
          motivoRetiro: resolvedReason,
          clubDestino: clubDestino.trim() || null,
          expedida: true,
          numeroRadicado: resolvedRadicado,
          fechaExpedicion: fechaExpedicion || todayIso,
          expedidoPor: expedidoPor.trim() || actorName,
          pazYSalvoVerificado,
          observaciones: cartaObs.trim() || null,
          archivoFirmadoNombre: signedFileName,
          archivoFirmadoDataUrl: signedFileDataUrl
        };
      }

      const historyEntry: AthleteStatusHistoryEntry = {
        id: `hist_${Date.now()}`,
        date: todayIso,
        timestamp: nowIso,
        previousStatus: currentStatus,
        newStatus: finalStatus,
        reason: resolvedReason || undefined,
        startDate:
          finalStatus === "Enfermo / Lesionado" || finalStatus === "Vacaciones"
            ? startDate || todayIso
            : null,
        expectedReturnDate:
          finalStatus === "Enfermo / Lesionado" || finalStatus === "Vacaciones"
            ? expectedReturnDate || null
            : null,
        recordedBy: actorName || "Administración SOUL",
        cartaNumero: finalStatus === "Retirado (Carta de Libertad)" ? resolvedRadicado : null
      };

      const prevHistory = Array.isArray(athlete.statusHistory) ? athlete.statusHistory : [];

      await onSaveStatus({
        status: finalStatus,
        statusReason: finalStatus === "Activo" ? null : resolvedReason,
        statusStartDate:
          finalStatus === "Enfermo / Lesionado" || finalStatus === "Vacaciones"
            ? startDate || todayIso
            : null,
        statusExpectedReturnDate:
          finalStatus === "Enfermo / Lesionado" || finalStatus === "Vacaciones"
            ? expectedReturnDate || null
            : null,
        statusUpdatedAt: nowIso,
        statusHistory: [historyEntry, ...prevHistory].slice(0, 30),
        cartaLibertad: nextCarta,
        requestId: prefill?.requestId || null,
        issueCartaNow: finalStatus === "Retirado (Carta de Libertad)"
      });

      if (printCartaAfter) {
        handlePreviewPrintCarta(resolvedRadicado);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3.5">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <span>Estado, Novedades y Carta de Libertad</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              <strong className="text-slate-800 dark:text-zinc-200">{athlete.name}</strong> •{" "}
              {athlete.group} {docNumber ? `• Doc: ${docNumber}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Selector cómodo de los 6 estados */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            1. Selecciona el estado actual del deportista
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ATHLETE_STATUS_OPTIONS.map((opt) => {
              const Icon = STATUS_ICON_MAP[opt.value];
              const active = selectedStatus === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSelectedStatus(opt.value)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    active
                      ? "bg-indigo-50/90 dark:bg-indigo-500/15 border-indigo-500 ring-1 ring-indigo-500 shadow-xs"
                      : "bg-slate-50/60 dark:bg-zinc-950/50 border-slate-200 dark:border-zinc-800 hover:border-indigo-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                        active
                          ? "text-indigo-700 dark:text-indigo-300"
                          : "text-slate-800 dark:text-zinc-200"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{opt.label}</span>
                    </span>
                    <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`} />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Alerta automática si está en mora y se intenta activar */}
        {selectedStatus === "Activo" && inMora && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <span>
              Este deportista figura <strong>En mora</strong>. Para habilitarlo como{" "}
              <strong>Activo</strong> debes registrar su pago como <em>Al día</em> primero.
            </span>
          </div>
        )}

        {/* Campos específicos para Enfermo / Lesionado o Vacaciones */}
        {selectedMeta.needsDateRange && (
          <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800 space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-zinc-100">
              <Calendar className="w-4 h-4 text-indigo-500" />
              <span>
                2. Detalle de {selectedStatus === "Vacaciones" ? "vacaciones / permiso" : "incapacidad médica"}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Fecha de inicio
                </label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Fecha estimada de regreso
                </label>
                <Input
                  type="date"
                  value={expectedReturnDate}
                  onChange={(e) => setExpectedReturnDate(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                Motivo / Observación (visible en ficha y asistencia)
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  selectedStatus === "Vacaciones"
                    ? "Ej. Viaje familiar, retoma entrenamientos el próximo mes."
                    : "Ej. Esguince de tobillo derecho, reposo médico de 15 días."
                }
                className="w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>
        )}

        {/* Campo de motivo general para Inactivo */}
        {selectedStatus === "Inactivo" && (
          <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800 space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block">
              Motivo de inactividad (opcional)
            </label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Pausa temporal, mora pendiente, sin confirmación de horario..."
            />
          </div>
        )}

        {/* Sección Completa de Retiro y Expedición de Carta de Libertad */}
        {isWithdrawalMode && (
          <div className="p-4 sm:p-5 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/80 dark:border-purple-500/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-purple-900 dark:text-purple-200">
                <FileCheck2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>2. Gestión de Retiro y Carta de Libertad Oficial</span>
              </div>

              {/* Semáforo automático de Paz y Salvo */}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  !inMora
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                    : "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
                }`}
              >
                {!inMora ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Cartera Al día (Paz y Salvo)</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>
                      Tiene mora / saldo pendiente
                      {athlete.valorPendiente ? ` ($${athlete.valorPendiente.toLocaleString("es-CO")})` : ""}
                    </span>
                  </>
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Fecha de solicitud de retiro
                </label>
                <Input
                  type="date"
                  value={fechaSolicitud}
                  onChange={(e) => setFechaSolicitud(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Motivo principal
                </label>
                <select
                  value={withdrawalReasonSelect}
                  onChange={(e) => {
                    setWithdrawalReasonSelect(e.target.value);
                    if (!reason.trim() || WITHDRAWAL_REASONS.includes(reason.trim())) {
                      setReason(e.target.value);
                    }
                  }}
                  className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 px-3 text-xs text-slate-900 dark:text-zinc-100"
                >
                  {WITHDRAWAL_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Club / Liga de destino (opcional)
                </label>
                <Input
                  value={clubDestino}
                  onChange={(e) => setClubDestino(e.target.value)}
                  placeholder="Ej. Otro club, liga departamental..."
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Detalle del motivo
                </label>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Resumen claro del retiro"
                />
              </div>
            </div>

            {selectedStatus === "Retirado (Carta de Libertad)" && (
              <div className="pt-3 border-t border-purple-200/70 dark:border-purple-500/25 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                      N.º Radicado Oficial
                    </label>
                    <Input
                      value={numeroRadicado}
                      onChange={(e) => setNumeroRadicado(e.target.value)}
                      className="font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                      Fecha de expedición
                    </label>
                    <Input
                      type="date"
                      value={fechaExpedicion}
                      onChange={(e) => setFechaExpedicion(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                      Autorizado / Firmado por
                    </label>
                    <Input
                      value={expedidoPor}
                      onChange={(e) => setExpedidoPor(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                    Observaciones para la Carta de Libertad (opcional)
                  </label>
                  <Input
                    value={cartaObs}
                    onChange={(e) => setCartaObs(e.target.value)}
                    placeholder="Ej. Entrega de uniforme y paz y salvo validados por tesorería."
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pazYSalvoVerificado}
                    onChange={(e) => setPazYSalvoVerificado(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Confirmar Paz y Salvo administrativo y financiero en el documento</span>
                </label>

                {/* Adjuntar copia escaneada o firmada (opcional) */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-zinc-200">
                      Copia firmada / escaneada (opcional)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {signedFileName || "Puedes adjuntar el PDF o foto de la carta ya firmada."}
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{signedFileName ? "Reemplazar" : "Adjuntar archivo"}</span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={handleSignedFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Historial reciente de novedades del deportista */}
        {Array.isArray(athlete.statusHistory) && athlete.statusHistory.length > 0 && (
          <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-zinc-800 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              <span>Historial de Estados y Novedades ({athlete.statusHistory.length})</span>
            </p>
            <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
              {athlete.statusHistory.slice(0, 6).map((entry) => {
                const meta = getAthleteStatusMeta(entry.newStatus);
                return (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-start justify-between gap-2 text-xs p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeClass}`}>
                          {entry.newStatus}
                        </span>
                        {entry.cartaNumero && (
                          <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                            {entry.cartaNumero}
                          </span>
                        )}
                      </div>
                      {entry.reason && (
                        <p className="text-slate-600 dark:text-zinc-300 text-[11px]">{entry.reason}</p>
                      )}
                      {entry.expectedReturnDate && (
                        <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                          Regreso estimado: {formatReadableDateEs(entry.expectedReturnDate)}
                        </p>
                      )}
                    </div>
                    <div className="text-right text-[10px] text-slate-400 shrink-0">
                      <p className="tabular-nums font-medium">{entry.date}</p>
                      {entry.recordedBy && <p>{entry.recordedBy}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Botonera final */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            {(athlete.cartaLibertad?.expedida ||
              selectedStatus === "Retirado (Carta de Libertad)") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handlePreviewPrintCarta()}
                className="gap-1.5 text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Vista previa Carta PDF</span>
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>

            {selectedStatus === "Retiro solicitado" && (
              <Button
                type="button"
                disabled={saving}
                onClick={() => submitWithTargetStatus("Retirado (Carta de Libertad)", true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs sm:text-sm font-semibold"
              >
                <Printer className="w-4 h-4" />
                <span>Expedir Carta de Libertad</span>
              </Button>
            )}

            {selectedStatus === "Retirado (Carta de Libertad)" ? (
              <Button
                type="button"
                disabled={saving}
                onClick={() => submitWithTargetStatus("Retirado (Carta de Libertad)", true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 text-xs sm:text-sm font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? "Guardando..." : "Guardar y Expedir Carta (PDF)"}</span>
              </Button>
            ) : (
              <Button
                type="button"
                disabled={saving || (selectedStatus === "Activo" && inMora)}
                onClick={() => submitWithTargetStatus(selectedStatus, false)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 text-xs sm:text-sm font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? "Guardando..." : "Guardar Estado"}</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
