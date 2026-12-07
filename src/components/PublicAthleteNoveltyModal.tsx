import React, { useState } from "react";
import {
  WITHDRAWAL_REASONS,
  getTodayIsoDate
} from "@/lib/athleteStatus";
import {
  saveAthleteStatusRequest,
  type AthleteStatusRequestType
} from "@/lib/athleteRequests";
import { lookupPublicAthleteByDocument } from "@/lib/athleteLookup";
import {
  CheckCircle2,
  FileCheck2,
  HeartPulse,
  Palmtree,
  Send,
  X
} from "lucide-react";

interface PublicAthleteNoveltyModalProps {
  open: boolean;
  onClose: () => void;
  variant?: "beige" | "dynamic";
  whatsappDigits?: string;
}

export function PublicAthleteNoveltyModal({
  open,
  onClose,
  variant = "beige",
  whatsappDigits = "573054353865"
}: PublicAthleteNoveltyModalProps) {
  const [requestType, setRequestType] = useState<AthleteStatusRequestType>("Retiro solicitado");
  const [athleteName, setAthleteName] = useState("");
  const [documento, setDocumento] = useState("");
  const [phone, setPhone] = useState("");
  const [startDate, setStartDate] = useState(getTodayIsoDate());
  const [expectedReturnDate, setExpectedReturnDate] = useState("");
  const [withdrawalReason, setWithdrawalReason] = useState(WITHDRAWAL_REASONS[0]);
  const [clubDestino, setClubDestino] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRecordId, setSubmittedRecordId] = useState<string | null>(null);

  if (!open) return null;

  const isBeige = variant === "beige";

  const resetAndClose = () => {
    setSubmittedRecordId(null);
    setAthleteName("");
    setDocumento("");
    setPhone("");
    setExpectedReturnDate("");
    setClubDestino("");
    setNotes("");
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!athleteName.trim() || !documento.trim()) return;
    setSubmitting(true);
    try {
      let matchedAthleteId: string | null = null;
      let matchedGroup = "";
      try {
        const lookup = await lookupPublicAthleteByDocument(documento.trim());
        if (lookup) {
          matchedAthleteId = lookup.id;
          matchedGroup = lookup.group || "";
        }
      } catch {}

      const finalReason =
        requestType === "Retiro solicitado"
          ? notes.trim()
            ? `${withdrawalReason} — ${notes.trim()}`
            : withdrawalReason
          : notes.trim() || (requestType === "Vacaciones" ? "Periodo de vacaciones programado" : "Incapacidad / novedad médica");

      const saved = await saveAthleteStatusRequest({
        athleteId: matchedAthleteId,
        athleteName: athleteName.trim(),
        documento: documento.trim(),
        phone: phone.trim(),
        group: matchedGroup,
        requestType,
        reason: finalReason,
        startDate: requestType === "Retiro solicitado" ? getTodayIsoDate() : startDate || getTodayIsoDate(),
        expectedReturnDate: requestType === "Retiro solicitado" ? null : expectedReturnDate || null,
        clubDestino: requestType === "Retiro solicitado" ? clubDestino.trim() || null : null,
        origin: "portal_publico"
      });

      setSubmittedRecordId(saved.id);
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappSummaryUrl = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
    `Hola Club SOUL, acabo de radicar una solicitud en la página web:\n• Tipo: ${requestType}\n• Deportista: ${athleteName}\n• Documento: ${documento}\n• Detalle: ${
      requestType === "Retiro solicitado" ? `${withdrawalReason}${notes ? ` (${notes})` : ""}` : notes || "Novedad reportada"
    }`
  )}`;

  const typeCards: Array<{
    type: AthleteStatusRequestType;
    label: string;
    desc: string;
    icon: typeof HeartPulse;
  }> = [
    {
      type: "Enfermo / Lesionado",
      label: "Enfermedad / Lesión",
      desc: "Incapacidad médica temporal",
      icon: HeartPulse
    },
    {
      type: "Vacaciones",
      label: "Vacaciones / Viaje",
      desc: "Permiso con fecha de regreso",
      icon: Palmtree
    },
    {
      type: "Retiro solicitado",
      label: "Retiro y Carta de Libertad",
      desc: "Solicitud formal de salida",
      icon: FileCheck2
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div
        className={`w-full max-w-xl max-h-[92vh] overflow-y-auto relative text-left ${
          isBeige
            ? "rounded-none bg-[#140B0D] text-[#FFFFFF] border-[3px] border-[#8A0F24] sport-card-shadow-red"
            : "rounded-[28px] soul-pill-black text-white border border-[color:rgb(var(--color-accent-rgb)/0.7)] shadow-[0_24px_60px_rgba(0,0,0,0.8)]"
        }`}
      >
        {isBeige && <div className="h-2 w-full sport-stripes" />}
        <div className="p-6 sm:p-8 relative">
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Cerrar ventana"
            className="absolute top-5 right-5 text-zinc-400 hover:text-white p-1"
          >
            <X className="w-6 h-6" />
          </button>

          <span
            className={`inline-block text-xs font-extrabold px-3.5 py-1 uppercase tracking-widest mb-3 ${
              isBeige
                ? "-skew-x-12 bg-[#8A0F24] text-white"
                : "rounded-full soul-gold-gradient text-[#140C02]"
            }`}
          >
            <span className={isBeige ? "inline-block skew-x-12" : ""}>
              Atención a Deportistas Activos
            </span>
          </span>

          <h3 className="font-sport font-black uppercase text-2xl sm:text-3xl text-white leading-tight">
            Reportar Novedad o Solicitar Carta de Libertad
          </h3>
          <p className="text-sm text-zinc-300 mt-1.5 leading-relaxed">
            Informa una incapacidad médica, vacaciones o solicita formalmente tu retiro del club. Tu solicitud llegará de inmediato al panel administrativo.
          </p>

          {submittedRecordId ? (
            <div className="mt-6 space-y-5">
              <div className="p-5 rounded-xl bg-emerald-950/60 border border-emerald-400/40 space-y-2">
                <div className="flex items-center gap-2.5 text-emerald-200 font-bold text-base">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>Solicitud radicada correctamente</span>
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed">
                  La administración del Club de Voleibol SOUL ya recibió tu reporte de{" "}
                  <strong>{requestType}</strong>.{" "}
                  {requestType === "Retiro solicitado"
                    ? "Verificaremos tu paz y salvo y expediremos tu Carta de Libertad oficial."
                    : "Actualizaremos tu estado y notificaremos a tu entrenador."}
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <a
                  href={whatsappSummaryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full py-3.5 px-5 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors ${
                    isBeige
                      ? "bg-[#F5F2EB] text-[#140B0D] hover:bg-[#DDD4C4]"
                      : "rounded-full soul-gold-gradient text-[#140C02]"
                  }`}
                >
                  <Send className="w-4 h-4" />
                  <span>Enviar copia rápida por WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className={`w-full py-3 px-5 font-bold text-sm border border-white/25 text-white hover:bg-white/10 ${
                    isBeige ? "rounded-none" : "rounded-full"
                  }`}
                >
                  Cerrar
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {/* Selector visual del tipo de solicitud */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-2">
                  ¿Qué deseas reportar o solicitar? *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {typeCards.map((item) => {
                    const Icon = item.icon;
                    const active = requestType === item.type;
                    return (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => setRequestType(item.type)}
                        className={`p-3 text-left border transition-all ${
                          isBeige ? "rounded-none" : "rounded-2xl"
                        } ${
                          active
                            ? "bg-[#8A0F24] border-white text-white shadow-md"
                            : "bg-white/5 border-white/15 text-zinc-200 hover:border-white/40"
                        }`}
                      >
                        <Icon className="w-4 h-4 mb-1.5" />
                        <p className="text-xs font-extrabold leading-tight">{item.label}</p>
                        <p className="text-[10px] opacity-80 mt-0.5 leading-snug">{item.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-200 mb-1">
                    Nombre completo del deportista *
                  </label>
                  <input
                    type="text"
                    required
                    value={athleteName}
                    onChange={(e) => setAthleteName(e.target.value)}
                    placeholder="Ej. Laura Sofía Mendoza"
                    className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-200 mb-1">
                    Número de documento *
                  </label>
                  <input
                    type="text"
                    required
                    value={documento}
                    onChange={(e) => setDocumento(e.target.value)}
                    placeholder="Sin puntos ni comas"
                    className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-200 mb-1">
                  WhatsApp / Teléfono de contacto *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej. 305 123 4567"
                  className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-white"
                />
              </div>

              {requestType === "Retiro solicitado" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-200 mb-1">
                      Motivo principal del retiro *
                    </label>
                    <select
                      value={withdrawalReason}
                      onChange={(e) => setWithdrawalReason(e.target.value)}
                      className="w-full bg-[#1C1216] border border-white/25 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-white"
                    >
                      {WITHDRAWAL_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-200 mb-1">
                      Club / Liga de destino (opcional)
                    </label>
                    <input
                      type="text"
                      value={clubDestino}
                      onChange={(e) => setClubDestino(e.target.value)}
                      placeholder="Ej. Liga de Bogotá / Otro club"
                      className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-white"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-200 mb-1">
                      Fecha de inicio *
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-200 mb-1">
                      Fecha estimada de regreso
                    </label>
                    <input
                      type="date"
                      value={expectedReturnDate}
                      onChange={(e) => setExpectedReturnDate(e.target.value)}
                      className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-zinc-200 mb-1">
                  Detalles u observaciones {requestType === "Retiro solicitado" ? "(opcional)" : "*"}
                </label>
                <textarea
                  rows={2}
                  required={requestType !== "Retiro solicitado"}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    requestType === "Retiro solicitado"
                      ? "Comentarios adicionales para la Carta de Libertad..."
                      : requestType === "Vacaciones"
                      ? "Ej. Viaje familiar fuera de la ciudad, regreso la segunda semana del mes."
                      : "Ej. Esguince de tobillo con incapacidad médica de 15 días."
                  }
                  className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-white resize-y"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className={`flex-1 py-3 px-5 font-extrabold text-sm uppercase tracking-wider transition-colors ${
                    isBeige
                      ? "bg-[#8A0F24] hover:bg-[#A8132D] text-white border-2 border-white/30"
                      : "rounded-full soul-gold-gradient text-[#140C02]"
                  }`}
                >
                  {submitting
                    ? "Enviando solicitud..."
                    : requestType === "Retiro solicitado"
                    ? "Solicitar Retiro y Carta de Libertad"
                    : "Enviar Reporte de Novedad"}
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className={`py-3 px-5 font-bold text-sm border border-white/25 text-zinc-200 hover:bg-white/10 ${
                    isBeige ? "rounded-none" : "rounded-full"
                  }`}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
