import { useState, useEffect, useMemo } from "react";
import {
  db,
  mergeFinancesData,
  mergeAthletesData,
  saveFinanceTransaction,
  saveAthleteToDatabase,
  type UnifiedAthlete
} from "@/lib/firebase";
import { 
  collection, 
  onSnapshot,
  doc,
  setDoc,
  serverTimestamp
} from "firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { isLegacyFakeFinanceRecord, isSupersededDemoFinanceRecord } from "@/lib/demoFinances";
import { getPlanDetails } from "@/lib/plans";
import {
  sanitizeColombianPhone,
  buildOverdueMessagePreview,
  sendCobroMoraIndividual
} from "@/lib/whatsappMoraService";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { 
  Bell, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  Search, 
  ExternalLink, 
  Copy, 
  Check, 
  DollarSign, 
  FileText, 
  X,
  CreditCard,
  Zap,
  Users,
  PieChart,
  MessageSquare,
  Send,
  ArrowRight
} from "lucide-react";
import { Link } from "react-router-dom";

export interface PaymentNotification {
  id: string;
  txCode: string;
  athlete: string;
  athleteId?: string;
  athleteDocument?: string;
  amount: number;
  concept: string;
  date: string;
  status: "completed" | "partial" | "pending" | "declined" | string;
  approvalType?: "full" | "partial";
  totalExpectedAmount?: number;
  remainingBalance?: number;
  approvalNotes?: string;
  paymentMethod?: string;
  wompiReference?: string;
  wompiTxId?: string;
  createdAt?: any;
  revisado?: boolean;
  notificationDocId?: string;
}

const isResolvedStatus = (s?: string) => s === "completed" || s === "partial" || s === "declined";

export default function PaymentNotifications() {
  const [notifications, setNotifications] = useState<PaymentNotification[]>([]);
  const [athletes, setAthletes] = useState<UnifiedAthlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<"todos" | "partial" | "pending" | "wompi">("todos");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentNotification | null>(null);

  // Modal de Cobro por WhatsApp para Pagos Parciales (solicitar saldo restante)
  const [whatsappCobroTarget, setWhatsappCobroTarget] = useState<PaymentNotification | null>(null);
  const [sendingBotCobro, setSendingBotCobro] = useState(false);
  const [whatsappCobroFeedback, setWhatsappCobroFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal de Aprobación (Pago Completo vs Pago Parcial)
  const [approvalTarget, setApprovalTarget] = useState<PaymentNotification | null>(null);
  const [approvalMode, setApprovalMode] = useState<"full" | "partial">("full");
  const [approvalForm, setApprovalForm] = useState({
    totalExpected: "",
    receivedAmount: "",
    remainingBalance: "",
    previousAbonado: 0,
    notes: ""
  });
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);

  // Toast visual de confirmación
  const [toast, setToast] = useState<{
    type: "success" | "partial" | "error";
    title: string;
    message: string;
    actionHref?: string;
    actionLabel?: string;
  } | null>(null);
  const showToast = (
    type: "success" | "partial" | "error",
    title: string,
    message: string,
    action?: { href: string; label: string }
  ) => {
    setToast({ type, title, message, actionHref: action?.href, actionLabel: action?.label });
    setTimeout(() => setToast(null), 6500);
  };

  // Cargar deportistas activos unificados para enlazar plan y saldos al aprobar
  useEffect(() => {
    let rawFsAthletes: any[] = [];
    const syncAthletes = () => {
      setAthletes(mergeAthletesData(rawFsAthletes));
    };
    syncAthletes();
    const unsubAth = onSnapshot(
      collection(db, "athletes"),
      (snap) => {
        rawFsAthletes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        syncAthletes();
      },
      () => syncAthletes()
    );
    window.addEventListener("soul-athletes-updated", syncAthletes);
    return () => {
      unsubAth();
      window.removeEventListener("soul-athletes-updated", syncAthletes);
    };
  }, []);

  // Escuchar transacciones de ingresos (`finances`) + alertas directas (`payment_notifications` y servidor `/api/pagos/notificaciones`) en tiempo real
  useEffect(() => {
    let rawFirestoreFinances: any[] = [];
    let rawFirestoreNotifs: any[] = [];
    let serverNotifs: any[] = [];

    const syncNotifications = () => {
      const mergedFinances = mergeFinancesData(rawFirestoreFinances);

      let localNotifs: any[] = [];
      try {
        localNotifs = JSON.parse(localStorage.getItem("soul_local_payment_notifications") || "[]");
      } catch {}

      const byRefOrId = new Map<string, PaymentNotification>();

      // 1. Cargar desde finances
      mergedFinances
        .filter((d) => d.type === "income" || d.wompiReference || d.wompiTxId)
        .forEach((d) => {
          const refKey = (d.wompiReference || d.txCode || d.id).toString();
          byRefOrId.set(refKey, {
            id: d.id,
            txCode: d.txCode || d.wompiReference || `TX-${String(d.id).slice(0, 6)}`,
            athlete: d.athlete || "Deportista No Especificado",
            athleteId: d.athleteId,
            athleteDocument: d.athleteDocument,
            amount: d.amount || 0,
            concept: d.concept || "Mensualidad de Voleibol",
            date: d.date || "Fecha Reciente",
            status: d.status || "completed",
            approvalType: d.approvalType,
            totalExpectedAmount: d.totalExpectedAmount,
            remainingBalance: d.remainingBalance,
            approvalNotes: d.approvalNotes,
            paymentMethod: d.paymentMethod || "Nequi / Wompi",
            wompiReference: d.wompiReference,
            wompiTxId: d.wompiTxId,
            createdAt: d.createdAt,
            revisado: Boolean(d.revisado)
          });
        });

      // 2. Fusionar alertas desde payment_notifications (Servidor + LocalStorage + Firestore)
      [...serverNotifs, ...localNotifs, ...rawFirestoreNotifs].forEach((n) => {
        if (isLegacyFakeFinanceRecord(n.txCode, n.athlete)) return;
        if (isSupersededDemoFinanceRecord(n.id, n.txCode, n.isDemoData, n.wompiReference)) return;
        const refKey = (n.wompiReference || n.txCode || n.id).toString();
        const existing = byRefOrId.get(refKey);
        if (existing) {
          const resolvedStatus = isResolvedStatus(existing.status)
            ? existing.status
            : n.status || existing.status;
          byRefOrId.set(refKey, {
            ...existing,
            notificationDocId: existing.notificationDocId || n.id,
            athleteDocument: existing.athleteDocument || n.athleteDocument,
            revisado: existing.revisado || Boolean(n.revisado),
            status: resolvedStatus,
            approvalType: existing.approvalType || n.approvalType,
            totalExpectedAmount: existing.totalExpectedAmount ?? n.totalExpectedAmount,
            remainingBalance: existing.remainingBalance ?? n.remainingBalance,
            approvalNotes: existing.approvalNotes || n.approvalNotes
          });
        } else {
          byRefOrId.set(refKey, {
            id: n.id,
            notificationDocId: n.id,
            txCode: n.txCode || n.wompiReference || `TX-${String(n.id).slice(0, 6)}`,
            athlete: n.athlete || "Deportista No Especificado",
            athleteId: n.athleteId,
            athleteDocument: n.athleteDocument,
            amount: Number(n.amount) || 0,
            concept: n.concept || "Pago desde Portal",
            date: n.date || "Reciente",
            status: n.status || "pending",
            approvalType: n.approvalType,
            totalExpectedAmount: n.totalExpectedAmount,
            remainingBalance: n.remainingBalance,
            approvalNotes: n.approvalNotes,
            paymentMethod: n.paymentMethod || "Nequi / Wompi (Por revisar)",
            wompiReference: n.wompiReference,
            wompiTxId: n.wompiTxId,
            createdAt: n.createdAt,
            revisado: Boolean(n.revisado)
          });
        }
      });

      const list = Array.from(byRefOrId.values()).sort((a, b) => {
        // Mostrar primero las notificaciones sin revisar o pendientes
        if (!a.revisado && b.revisado) return -1;
        if (a.revisado && !b.revisado) return 1;
        if (a.status === "pending" && b.status !== "pending") return -1;
        if (a.status !== "pending" && b.status === "pending") return 1;
        return 0;
      });

      setNotifications(list);
      setLoading(false);
    };

    const fetchServerNotifications = async () => {
      try {
        const res = await fetch("/api/pagos/notificaciones");
        if (!res.ok) return;
        const json = await res.json();
        if (json?.ok && Array.isArray(json.notifications)) {
          serverNotifs = json.notifications;
          syncNotifications();
        }
      } catch {}
    };

    syncNotifications();
    fetchServerNotifications();

    const unsubFinances = onSnapshot(
      collection(db, "finances"),
      (snapshot) => {
        rawFirestoreFinances = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        syncNotifications();
      },
      () => syncNotifications()
    );

    const unsubNotifs = onSnapshot(
      collection(db, "payment_notifications"),
      (snapshot) => {
        rawFirestoreNotifs = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        syncNotifications();
      },
      () => syncNotifications()
    );

    const handleLocalUpdate = () => {
      syncNotifications();
    };
    window.addEventListener("soul-finances-updated", handleLocalUpdate);
    window.addEventListener("soul-payment-notifications-updated", handleLocalUpdate);
    window.addEventListener("storage", handleLocalUpdate);
    window.addEventListener("focus", fetchServerNotifications);

    // Canal instantáneo entre pestañas del mismo navegador (0 ms)
    let broadcastChannel: BroadcastChannel | null = null;
    try {
      broadcastChannel = new BroadcastChannel("soul-payment-notifications");
      broadcastChannel.onmessage = () => {
        syncNotifications();
      };
    } catch {}

    // Stream SSE en tiempo real desde el servidor (/api/pagos/stream)
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource("/api/pagos/stream");
      eventSource.addEventListener("notifications", (evt: MessageEvent) => {
        try {
          const parsed = JSON.parse(evt.data);
          if (parsed?.ok && Array.isArray(parsed.notifications)) {
            serverNotifs = parsed.notifications;
            syncNotifications();
          }
        } catch {}
      });
    } catch {}

    const pollId = window.setInterval(fetchServerNotifications, 15000);

    return () => {
      unsubFinances();
      unsubNotifs();
      window.removeEventListener("soul-finances-updated", handleLocalUpdate);
      window.removeEventListener("soul-payment-notifications-updated", handleLocalUpdate);
      window.removeEventListener("storage", handleLocalUpdate);
      window.removeEventListener("focus", fetchServerNotifications);
      if (broadcastChannel) broadcastChannel.close();
      if (eventSource) eventSource.close();
      window.clearInterval(pollId);
    };
  }, []);

  const syncNotificationDocState = async (notif: PaymentNotification, patch: Record<string, any>) => {
    // 1. Actualización local inmediata (0 ms)
    try {
      const localNotifs: any[] = JSON.parse(localStorage.getItem("soul_local_payment_notifications") || "[]");
      const updated = localNotifs.map((n) =>
        n.id === notif.notificationDocId ||
        n.id === notif.id ||
        n.txCode === notif.txCode ||
        (notif.wompiReference && n.wompiReference === notif.wompiReference)
          ? { ...n, ...patch }
          : n
      );
      localStorage.setItem("soul_local_payment_notifications", JSON.stringify(updated));
      window.dispatchEvent(new Event("soul-payment-notifications-updated"));
    } catch {}

    // 2. Sincronización en segundo plano (Firestore + servidor local) sin bloquear el modal
    if (
      notif.notificationDocId &&
      !notif.notificationDocId.startsWith("local-notif-") &&
      !notif.notificationDocId.startsWith("srv-notif-")
    ) {
      void setDoc(
        doc(db, "payment_notifications", notif.notificationDocId),
        { ...patch, updatedAt: serverTimestamp() },
        { merge: true }
      ).catch(() => {});
    }
    void fetch("/api/pagos/notificaciones", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: notif.notificationDocId || notif.id,
        txCode: notif.txCode,
        wompiReference: notif.wompiReference,
        ...patch
      })
    }).catch(() => {});
  };

  // Marcar como revisado
  const handleMarkAsReviewed = async (id: string, currentState: boolean) => {
    try {
      const target = notifications.find((n) => n.id === id);
      const nextState = !currentState;
      await saveFinanceTransaction(
        {
          ...(target || {}),
          revisado: nextState
        },
        id
      );
      if (target) {
        await syncNotificationDocState(target, { revisado: nextState });
      }
    } catch (err) {
      console.error("Error al actualizar estado de revisión:", err);
    }
  };

  // Buscar perfil real del deportista para prellenar valor de plan y abonos previos
  const findMatchedAthlete = (notif: PaymentNotification): UnifiedAthlete | null => {
    const cleanDoc = String(notif.athleteDocument || "").replace(/\D/g, "");
    const cleanName = String(notif.athlete || "").trim().toLowerCase();
    return (
      (notif.athleteId ? athletes.find((a) => a.id === notif.athleteId) : null) ||
      (cleanDoc ? athletes.find((a) => String(a.documento || "").replace(/\D/g, "") === cleanDoc) : null) ||
      (cleanName ? athletes.find((a) => String(a.name || "").trim().toLowerCase() === cleanName) : null) ||
      null
    );
  };

  // Construye vista previa y enlace de cobro por WhatsApp para un Pago Parcial
  const buildPartialWhatsAppDetails = (notif: PaymentNotification) => {
    const matched = findMatchedAthlete(notif);
    const planInfo = getPlanDetails(matched?.plan || "Plan Básico");
    const planName = planInfo?.name || matched?.plan || "Plan Básico";
    const totalPlan = Math.max(
      Number(notif.totalExpectedAmount) || 0,
      (Number(notif.amount) || 0) + (Number(notif.remainingBalance) || 0),
      planInfo?.normalPrice || 120000
    );
    const abonado = Math.max(0, Number(notif.amount) || 0);
    const saldoPendiente =
      notif.remainingBalance !== undefined && notif.remainingBalance !== null && Number(notif.remainingBalance) > 0
        ? Number(notif.remainingBalance)
        : Math.max(0, totalPlan - abonado);

    const rawPhone =
      (matched as any)?.telefono ||
      (matched as any)?.phone ||
      (matched as any)?.parentPhone ||
      "";
    const cleanPhone = sanitizeColombianPhone(rawPhone);
    const previewMessage = buildOverdueMessagePreview({
      nombres: notif.athlete,
      plan: planName,
      concepto: notif.concept,
      valorTotalPlan: totalPlan,
      valorAbonado: abonado,
      valorPendiente: saldoPendiente,
      esPagoParcial: true,
      fechaVencimiento: (matched as any)?.fechaVencimiento
    });
    const waMeUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(previewMessage)}`
      : `https://wa.me/?text=${encodeURIComponent(previewMessage)}`;

    return {
      matched,
      rawPhone,
      cleanPhone,
      planName,
      totalPlan,
      abonado,
      saldoPendiente,
      previewMessage,
      waMeUrl
    };
  };

  const openWhatsAppCobroModal = (notif: PaymentNotification) => {
    setWhatsappCobroFeedback(null);
    setWhatsappCobroTarget(notif);
  };

  const handleSendWhatsAppBotCobro = async (notif: PaymentNotification) => {
    const details = buildPartialWhatsAppDetails(notif);
    if (!details.cleanPhone) {
      setWhatsappCobroFeedback({
        type: "error",
        text: "Este deportista no tiene un teléfono registrado. Usa «Abrir WhatsApp Directo» o actualiza su celular en Deportistas."
      });
      return;
    }

    try {
      setSendingBotCobro(true);
      setWhatsappCobroFeedback(null);
      const targetId = details.matched?.id || notif.athleteId || notif.id;
      const res = await sendCobroMoraIndividual(targetId, {
        id: targetId,
        name: notif.athlete,
        nombres: notif.athlete,
        documento: notif.athleteDocument || details.matched?.documento || "",
        phone: details.cleanPhone,
        telefono: details.cleanPhone,
        plan: details.planName,
        financialStatus: "Pago parcial",
        estado_pago: "pago_parcial",
        valorAbonado: details.abonado,
        valorPendiente: details.saldoPendiente,
        concepto: notif.concept
      });
      if (res.ultimoRecordatorioEnviado && details.matched) {
        await saveAthleteToDatabase(
          {
            ...details.matched,
            ultimoRecordatorioEnviado: res.ultimoRecordatorioEnviado
          },
          { id: details.matched.id, name: details.matched.name, documento: details.matched.documento }
        );
      }
      setWhatsappCobroFeedback({
        type: "success",
        text: `Recordatorio de saldo (${formatCurrency(details.saldoPendiente)}) enviado por Bot a +${details.cleanPhone}.`
      });
      showToast(
        "success",
        "Cobro enviado por WhatsApp",
        `Se solicitó el pago del saldo restante (${formatCurrency(details.saldoPendiente)}) a ${notif.athlete}.`
      );
    } catch (err: any) {
      setWhatsappCobroFeedback({
        type: "error",
        text:
          err?.message ||
          "No se pudo conectar con el Bot local. Puedes usar «Abrir WhatsApp Directo» para enviar el mensaje al instante."
      });
    } finally {
      setSendingBotCobro(false);
    }
  };

  // Abrir modal interactivo para aprobar como Pago Completo o Pago Parcial (Abono)
  const openApprovalModal = (notif: PaymentNotification, initialMode: "full" | "partial") => {
    const matched = findMatchedAthlete(notif);
    const planInfo = getPlanDetails(matched?.plan || "Plan Básico");
    const planTotal = planInfo?.normalPrice || 120000;
    const isCompletingExistingPartial = notif.status === "partial";
    const prevAbonado = isCompletingExistingPartial
      ? Math.max(0, Number(notif.amount) || 0)
      : matched?.financialStatus === "Pago parcial"
      ? Math.max(0, Number(matched.valorAbonado || 0))
      : 0;
    const prevPending = isCompletingExistingPartial
      ? Math.max(0, Number(notif.remainingBalance || 0))
      : matched?.valorPendiente && matched.valorPendiente > 0
      ? Number(matched.valorPendiente)
      : 0;

    const totalExpected = Math.max(
      planTotal,
      Number(notif.totalExpectedAmount) || 0,
      prevPending > 0 ? prevAbonado + prevPending : 0,
      Number(notif.amount) || 0
    );

    const incomingAmount = isCompletingExistingPartial && initialMode === "full"
      ? totalExpected
      : Number(notif.amount) || totalExpected;
    const defaultPartialReceived =
      incomingAmount > 0 && incomingAmount < totalExpected - prevAbonado
        ? incomingAmount
        : Math.max(10000, Math.round((totalExpected - prevAbonado) / 2));
    const defaultPartialRemaining = Math.max(0, totalExpected - prevAbonado - defaultPartialReceived);

    setApprovalTarget(notif);
    setApprovalMode(initialMode);
    setApprovalError(null);
    setApprovalForm({
      totalExpected: String(totalExpected),
      receivedAmount: String(initialMode === "full" ? incomingAmount : defaultPartialReceived),
      remainingBalance: String(initialMode === "full" ? 0 : defaultPartialRemaining),
      previousAbonado: prevAbonado,
      notes: isCompletingExistingPartial && initialMode === "full"
        ? `Saldo restante (${formatCurrency(prevPending)}) completado — movido a Finanzas`
        : ""
    });
  };

  // Cambiar entre Completo y Parcial dentro del modal manteniendo cálculos coherentes
  const handleSwitchApprovalMode = (nextMode: "full" | "partial") => {
    setApprovalMode(nextMode);
    setApprovalError(null);
    if (!approvalTarget) return;

    const totalNum = Math.max(0, Number(approvalForm.totalExpected) || 0);
    const prevAbonado = approvalForm.previousAbonado;
    const incomingAmount = Number(approvalTarget.amount) || totalNum;

    if (nextMode === "full") {
      setApprovalForm((prev) => ({
        ...prev,
        receivedAmount: String(incomingAmount),
        remainingBalance: "0"
      }));
    } else {
      const currentReceived = Number(approvalForm.receivedAmount) || 0;
      const suggestedReceived =
        currentReceived > 0 && currentReceived < totalNum - prevAbonado
          ? currentReceived
          : Math.max(10000, Math.round(Math.max(0, totalNum - prevAbonado) / 2));
      const suggestedRemaining = Math.max(0, totalNum - prevAbonado - suggestedReceived);
      setApprovalForm((prev) => ({
        ...prev,
        receivedAmount: String(suggestedReceived),
        remainingBalance: String(suggestedRemaining)
      }));
    }
  };

  // Confirmar aprobación (Completo -> Al día | Parcial -> Pago parcial con saldo restante)
  const handleConfirmApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvalTarget) return;

    const receivedNum = Math.max(0, Math.round(Number(String(approvalForm.receivedAmount).replace(/\D/g, "")) || 0));
    const totalExpectedNum = Math.max(
      receivedNum,
      Math.round(Number(String(approvalForm.totalExpected).replace(/\D/g, "")) || 0)
    );
    const remainingNum =
      approvalMode === "full"
        ? 0
        : Math.max(0, Math.round(Number(String(approvalForm.remainingBalance).replace(/\D/g, "")) || 0));

    if (receivedNum <= 0) {
      setApprovalError("Ingresa el valor real recibido (mayor a $0).");
      return;
    }

    if (approvalMode === "partial" && remainingNum <= 0) {
      setApprovalError(
        'Para aprobar como "Pago Parcial", el saldo pendiente debe ser mayor a $0. Si ya cubrió la totalidad, selecciona "Pago Completo".'
      );
      return;
    }

    const isPartial = approvalMode === "partial";
    const cleanBaseMethod = (approvalTarget.paymentMethod || "Nequi / Wompi")
      .replace(" (Por revisar)", "")
      .replace(" (Verificado)", "")
      .replace(" (Pago Completo)", "")
      .replace(" (Pago Parcial)", "")
      .trim();
    const resolvedMethod = isPartial
      ? `${cleanBaseMethod} (Pago Parcial)`
      : `${cleanBaseMethod} (Pago Completo)`;

    const baseConcept = (approvalTarget.concept || "Mensualidad").replace(/\s*\(Pago Parcial.*?\)$/i, "").trim();
    const resolvedConcept = isPartial
      ? `${baseConcept} (Pago Parcial — Saldo: ${formatCurrency(remainingNum)})`
      : baseConcept;

    const resolvedNotes = approvalForm.notes.trim();

    try {
      setApproving(true);
      const txPatch = {
        ...approvalTarget,
        type: "income" as const,
        amount: receivedNum,
        status: isPartial ? ("partial" as const) : ("completed" as const),
        approvalType: isPartial ? ("partial" as const) : ("full" as const),
        totalExpectedAmount: totalExpectedNum,
        remainingBalance: remainingNum,
        approvalNotes: resolvedNotes || undefined,
        concept: resolvedConcept,
        paymentMethod: resolvedMethod,
        revisado: true
      };

      await saveFinanceTransaction(txPatch, approvalTarget.id);
      await syncNotificationDocState(approvalTarget, {
        status: txPatch.status,
        approvalType: txPatch.approvalType,
        amount: receivedNum,
        totalExpectedAmount: totalExpectedNum,
        remainingBalance: remainingNum,
        approvalNotes: resolvedNotes,
        concept: resolvedConcept,
        paymentMethod: resolvedMethod,
        revisado: true
      });

      const matchedAthlete = findMatchedAthlete(approvalTarget);
      const targetAthleteRef = matchedAthlete
        ? { id: matchedAthlete.id, name: matchedAthlete.name, documento: matchedAthlete.documento }
        : approvalTarget.athleteId
        ? { id: approvalTarget.athleteId, name: approvalTarget.athlete, documento: approvalTarget.athleteDocument }
        : null;

      if (targetAthleteRef) {
        if (isPartial) {
          const accumulatedAbono = approvalForm.previousAbonado + receivedNum;
          await saveAthleteToDatabase(
            {
              ...(matchedAthlete || {}),
              financialStatus: "Pago parcial",
              estado_pago: "pago_parcial",
              status: "Activo",
              valorAbonado: accumulatedAbono,
              valorPendiente: remainingNum,
              lastPaymentDate: approvalTarget.date,
              lastPaymentReference: approvalTarget.txCode
            },
            targetAthleteRef
          );
        } else {
          await saveAthleteToDatabase(
            {
              ...(matchedAthlete || {}),
              financialStatus: "Al día",
              estado_pago: "al_dia",
              status: "Activo",
              valorAbonado: 0,
              valorPendiente: 0,
              lastPaymentDate: approvalTarget.date,
              lastPaymentReference: approvalTarget.txCode
            },
            targetAthleteRef
          );
        }
      }

      if (selectedReceipt?.id === approvalTarget.id) {
        setSelectedReceipt(null);
      }

      showToast(
        isPartial ? "partial" : "success",
        isPartial ? "Pago parcial mantenido en bandeja" : "Pago completo movido a Finanzas",
        isPartial
          ? `${approvalTarget.athlete}: Abono de ${formatCurrency(receivedNum)} confirmado (saldo: ${formatCurrency(remainingNum)}). Permanece aquí para cobrar el saldo por WhatsApp.`
          : `${approvalTarget.athlete}: Pago de ${formatCurrency(receivedNum)} aceptado como completo. Pasó al Libro Diario de Finanzas y el deportista quedó Al día.`,
        isPartial
          ? undefined
          : {
              href: `/finances?tab=transacciones&q=${encodeURIComponent(approvalTarget.athlete)}`,
              label: "Ver en Finanzas"
            }
      );
      setApprovalTarget(null);
    } catch (err) {
      console.error("Error al aprobar pago pendiente:", err);
      setApprovalError("No se pudo guardar la aprobación. Intenta nuevamente.");
    } finally {
      setApproving(false);
    }
  };

  // Rechazar intento de pago sin soporte (mantiene al deportista En mora / Inactivo, nunca Al día)
  const handleRejectPending = async (notif: PaymentNotification) => {
    if (
      !confirm(
        `¿Rechazar el aviso de pago ${notif.txCode} de ${notif.athlete}? El deportista permanecerá en estado En mora (Inactivo) hasta confirmar un pago real.`
      )
    ) {
      return;
    }
    try {
      await saveFinanceTransaction(
        {
          ...notif,
          type: "income",
          status: "declined",
          revisado: true,
          paymentMethod: (notif.paymentMethod || "Nequi / Wompi").replace(" (Por revisar)", " (No verificado)")
        },
        notif.id
      );
      await syncNotificationDocState(notif, { status: "declined", revisado: true });

      if (notif.athleteId) {
        await saveAthleteToDatabase(
          {
            financialStatus: "En mora",
            estado_pago: "en_mora",
            status: "Inactivo"
          },
          { id: notif.athleteId, name: notif.athlete }
        );
      }
    } catch (err) {
      console.error("Error al rechazar aviso de pago pendiente:", err);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  // Clasificación del flujo:
  // - Pagos aceptados como "completed" se mueven automáticamente al módulo de Finanzas (Libro Diario).
  // - En Notificaciones de Pago permanecen ÚNICAMENTE los pagos pendientes de revisión y los pagos parciales con saldo por cobrar.
  const isActivePartial = (n: PaymentNotification) =>
    n.status === "partial" && (n.remainingBalance === undefined || Number(n.remainingBalance) > 0);

  const activeNotifications = useMemo(() => {
    return notifications.filter((n) => n.status === "pending" || isActivePartial(n));
  }, [notifications]);

  const completedInFinances = useMemo(() => {
    return notifications.filter((n) => n.status === "completed");
  }, [notifications]);

  // Filtrado sobre la bandeja activa (Pendientes + Parciales con saldo)
  const filteredNotifications = useMemo(() => {
    return activeNotifications.filter((item) => {
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        item.athlete.toLowerCase().includes(q) ||
        String(item.athleteDocument || "").toLowerCase().includes(q) ||
        item.txCode.toLowerCase().includes(q) ||
        item.concept.toLowerCase().includes(q);

      if (!matchSearch) return false;

      if (filterStatus === "partial") return isActivePartial(item);
      if (filterStatus === "pending") return item.status === "pending";
      if (filterStatus === "wompi") return Boolean(item.paymentMethod?.toLowerCase().includes("wompi"));
      return true;
    });
  }, [activeNotifications, searchTerm, filterStatus]);

  // Métricas rápidas del flujo Bandeja Activa -> Finanzas
  const totalPendientes = useMemo(() => {
    return activeNotifications.filter((n) => n.status === "pending").length;
  }, [activeNotifications]);

  const totalParciales = useMemo(() => {
    return activeNotifications.filter((n) => isActivePartial(n)).length;
  }, [activeNotifications]);

  const totalSaldoParciales = useMemo(() => {
    return activeNotifications
      .filter((n) => isActivePartial(n))
      .reduce((acc, curr) => acc + Math.max(0, Number(curr.remainingBalance) || 0), 0);
  }, [activeNotifications]);

  const totalRecaudadoFinanzas = useMemo(() => {
    return completedInFinances.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
  }, [completedInFinances]);

  const totalActiveWompi = useMemo(() => {
    return activeNotifications.filter((n) => n.paymentMethod?.toLowerCase().includes("wompi")).length;
  }, [activeNotifications]);

  const nuevasSinRevisar = useMemo(() => {
    return activeNotifications.filter((n) => !n.revisado || n.status === "pending").length;
  }, [activeNotifications]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Toast de confirmación de aprobación */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-xl border p-4 shadow-xl flex items-start gap-3 animate-in slide-in-from-bottom-4 duration-200 ${
            toast.type === "partial"
              ? "bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-950/90 dark:border-sky-500/30 dark:text-sky-100"
              : toast.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/90 dark:border-rose-500/30 dark:text-rose-100"
              : "bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/90 dark:border-emerald-500/30 dark:text-emerald-100"
          }`}
        >
          {toast.type === "partial" ? (
            <PieChart className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="text-xs flex-1">
            <p className="font-bold">{toast.title}</p>
            <p className="mt-0.5 opacity-90">{toast.message}</p>
            {toast.actionHref && toast.actionLabel && (
              <Link
                to={toast.actionHref}
                onClick={() => setToast(null)}
                className="inline-flex items-center gap-1 mt-1.5 font-bold underline underline-offset-2 hover:opacity-80"
              >
                <span>{toast.actionLabel}</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-60 hover:opacity-100 p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header con enlace directo a la App Independiente del Portal de Pagos */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-indigo-600 dark:text-indigo-400">
              <Bell className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight">Notificaciones de Pago</h1>
                {nuevasSinRevisar > 0 && (
                  <Badge className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20 font-semibold text-xs tabular-nums">
                    {nuevasSinRevisar} pendientes de revisar
                  </Badge>
                )}
              </div>
              <p className="text-slate-500 dark:text-zinc-400 text-sm mt-0.5">
                Bandeja activa de pagos pendientes y abonos parciales por cobrar; los pagos completos se mueven automáticamente a Finanzas.
              </p>
            </div>
          </div>
        </div>

        {/* Accesos directos */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <Link
            to="/finances?tab=transacciones"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20 transition-all w-full sm:w-auto tabular-nums"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Completos en Finanzas ({completedInFinances.length})</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </Link>
          <a
            href="/pagos"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white shadow-sm transition-all group w-full sm:w-auto"
          >
            <span>Abrir Portal de Pagos de Deportistas</span>
            <ExternalLink className="w-4 h-4 text-white/90 group-hover:translate-x-0.5 transition-transform" />
          </a>
        </div>
      </div>

      {/* Banner Informativo de Desacople */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-zinc-300">
        <div className="flex items-center gap-2.5">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
          <span>
            <strong className="text-slate-900 dark:text-zinc-100">Portal de Pagos sincronizado:</strong> Los pagos aceptados como <strong>Completo</strong> se trasladan automáticamente a Finanzas; los <strong>Parciales</strong> permanecen aquí para cobrar el saldo por WhatsApp.
          </span>
        </div>
        <span className="text-indigo-600 dark:text-indigo-400 font-mono text-[11px] bg-indigo-50 dark:bg-indigo-500/10 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-500/20 shrink-0">
          Gateway: Wompi Bancolombia
        </span>
      </div>

      {/* Métricas del Módulo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">En Bandeja Activa</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100 mt-1">{activeNotifications.length}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Pendientes + Parciales</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Bell className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Pendientes por Aprobar</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-amber-600 dark:text-amber-400 mt-1">{totalPendientes}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Requieren validación</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-amber-600 dark:text-amber-400 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Parciales con Saldo</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-sky-600 dark:text-sky-400 mt-1">{totalParciales}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5 tabular-nums">
                Por cobrar: {formatCurrency(totalSaldoParciales)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-sky-600 dark:text-sky-400 shrink-0">
              <PieChart className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Link to="/finances?tab=transacciones" className="block group">
          <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 hover:border-emerald-300 dark:hover:border-emerald-500/40 shadow-sm transition-colors h-full">
            <CardContent className="p-5 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 flex items-center gap-1">
                  <span>Movidos a Finanzas</span>
                  <ArrowRight className="w-3 h-3 text-emerald-600 group-hover:translate-x-0.5 transition-transform" />
                </p>
                <p className="text-lg xl:text-xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400 mt-1 whitespace-nowrap">
                  {formatCurrency(totalRecaudadoFinanzas)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5 tabular-nums">
                  {completedInFinances.length} pagos completos
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                <DollarSign className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Guía de Validación de Pagos del Portal */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-indigo-950 dark:text-indigo-100">
        <div className="flex items-start gap-2.5">
          <Zap className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Flujo de aprobación:</strong> al aceptar un pago como <strong>Pago Completo</strong> se mueve directamente al <strong>Libro Diario de Finanzas</strong> y el deportista queda «Al día». Si lo apruebas como <strong>Pago Parcial</strong>, se mantiene en esta bandeja para que puedas solicitar el saldo restante con el botón <strong>Cobrar WhatsApp</strong> y luego dar clic en <strong>Completar Pago</strong> cuando cancele la totalidad.
          </p>
        </div>
      </div>

      {/* Contenedor Principal: Filtros y Listado Completo sin Scroll Horizontal */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden w-full max-w-full">
        {/* Barra de Filtros (ajustable en múltiples líneas sin deslizar) */}
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 lg:max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-zinc-500" />
            <Input 
              placeholder="Buscar por deportista, referencia o concepto..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={filterStatus === "todos" ? "default" : "ghost"}
              onClick={() => setFilterStatus("todos")}
              className={filterStatus === "todos" 
                ? "bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 tabular-nums" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8 tabular-nums"}
            >
              Bandeja Activa ({activeNotifications.length})
            </Button>
            <Button
              size="sm"
              variant={filterStatus === "pending" ? "default" : "ghost"}
              onClick={() => setFilterStatus("pending")}
              className={filterStatus === "pending" 
                ? "bg-amber-600 hover:bg-amber-500 text-white text-xs h-8 tabular-nums" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8 tabular-nums"}
            >
              Pendientes ({totalPendientes})
            </Button>
            <Button
              size="sm"
              variant={filterStatus === "partial" ? "default" : "ghost"}
              onClick={() => setFilterStatus("partial")}
              className={filterStatus === "partial" 
                ? "bg-sky-600 hover:bg-sky-500 text-white text-xs h-8 tabular-nums" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8 tabular-nums"}
            >
              Parciales ({totalParciales})
            </Button>
            <Button
              size="sm"
              variant={filterStatus === "wompi" ? "default" : "ghost"}
              onClick={() => setFilterStatus("wompi")}
              className={filterStatus === "wompi" 
                ? "bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 tabular-nums" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8 tabular-nums"}
            >
              Wompi ({totalActiveWompi})
            </Button>
          </div>
        </div>

        {/* Feed Responsivo Unificado: Muestra el 100% de la información sin desplazamiento horizontal en ningún ancho */}
        <div className="divide-y divide-slate-200/80 dark:divide-zinc-800">
          {loading ? (
            <div className="p-10 text-center text-slate-500 dark:text-zinc-400 text-sm">
              <Clock className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
              Cargando notificaciones en tiempo real desde Firestore...
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="p-10 text-center text-slate-500 dark:text-zinc-400 text-sm">
              <Bell className="w-8 h-8 mx-auto mb-2 text-slate-400 dark:text-zinc-600" />
              No hay notificaciones de pago registradas con estos filtros.
            </div>
          ) : (
            filteredNotifications.map((notif) => {
              const isCompleted = notif.status === "completed";
              const isPartial = notif.status === "partial";
              const isDeclined = notif.status === "declined";
              const athleteDoc = notif.athleteDocument;

              return (
                <article
                  key={notif.id}
                  data-notification-row={notif.id}
                  className={`p-4 hover:bg-slate-50/90 dark:hover:bg-zinc-800/40 transition-colors ${
                    !notif.revisado ? "bg-indigo-50/40 dark:bg-indigo-500/5" : ""
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 sm:gap-4 min-w-0">
                    {/* Bloque Principal: Estado, Deportista, Concepto completo, Referencia, Método y Fecha */}
                    <div className="min-w-0 flex-1 space-y-2">
                      {/* Línea 1: Estado + Saldo parcial + Fecha + Método de pago */}
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            isCompleted
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                              : isPartial
                              ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20"
                              : isDeclined
                              ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
                              : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
                          }`}
                        >
                          {isCompleted ? (
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                          ) : isPartial ? (
                            <PieChart className="w-3 h-3 shrink-0" />
                          ) : isDeclined ? (
                            <X className="w-3 h-3 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                          )}
                          <span>
                            {isCompleted
                              ? "Pago Completo"
                              : isPartial
                              ? "Pago Parcial"
                              : isDeclined
                              ? "Rechazado"
                              : "Pendiente"}
                          </span>
                        </Badge>

                        {isPartial && Number(notif.remainingBalance || 0) > 0 && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20 tabular-nums">
                            Saldo: {formatCurrency(Number(notif.remainingBalance))}
                          </span>
                        )}

                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20">
                          {notif.paymentMethod || "Wompi"}
                        </span>

                        <span className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums font-medium">
                          {notif.date}
                        </span>

                        {!notif.revisado && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400"
                            title="Nuevo sin revisar"
                          >
                            <span className="w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                            Nuevo
                          </span>
                        )}
                      </div>

                      {/* Línea 2: Nombre completo del deportista + Documento */}
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <h3 className="font-bold text-slate-900 dark:text-zinc-100 text-sm sm:text-[15px] leading-snug break-words">
                          {notif.athlete}
                        </h3>
                        {athleteDoc && (
                          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                            Doc: {athleteDoc}
                          </span>
                        )}
                      </div>

                      {/* Línea 3: Concepto completo + Referencia copiable */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <p className="text-slate-700 dark:text-zinc-300 leading-snug break-words">
                          {notif.concept}
                        </p>
                        <div className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800/80 px-2 py-0.5 rounded border border-slate-200/70 dark:border-zinc-700/70">
                          <span className="break-all">Ref: {notif.txCode}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(notif.txCode, notif.id)}
                            className="text-slate-400 hover:text-slate-900 dark:hover:text-zinc-100 p-0.5 rounded shrink-0"
                            title="Copiar Referencia"
                          >
                            {copiedId === notif.id ? (
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>

                      {notif.approvalNotes && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 italic break-words">
                          Nota: {notif.approvalNotes}
                        </p>
                      )}
                    </div>

                    {/* Bloque Derecho: Monto destacado + Acciones completas siempre visibles */}
                    <div className="flex flex-col md:items-end justify-between gap-2.5 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-zinc-800/80">
                      <div className="flex items-center justify-between md:justify-end gap-3">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500 md:hidden">
                          Monto recibido
                        </span>
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums text-base sm:text-lg whitespace-nowrap">
                          {formatCurrency(notif.amount)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center md:justify-end gap-1.5">
                        {notif.status === "pending" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openApprovalModal(notif, "full")}
                              className="h-7 px-2.5 text-xs font-semibold gap-1 border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20"
                              title="Aprobar como pago completo y mover al módulo de Finanzas"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Completo</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openApprovalModal(notif, "partial")}
                              className="h-7 px-2.5 text-xs font-semibold gap-1 border-sky-200 bg-sky-50/70 text-sky-700 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-400 dark:hover:bg-sky-500/20"
                              title="Aprobar como pago parcial y mantener aquí para cobrar el saldo"
                            >
                              <PieChart className="w-3.5 h-3.5 shrink-0" />
                              <span>Parcial</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleRejectPending(notif)}
                              className="h-7 px-2 text-xs font-semibold gap-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                              title="Rechazar aviso sin soporte"
                            >
                              <X className="w-3.5 h-3.5 shrink-0" />
                              <span>Rechazar</span>
                            </Button>
                          </>
                        )}
                        {notif.status === "partial" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openWhatsAppCobroModal(notif)}
                              className="h-7 px-2.5 text-xs font-semibold gap-1.5 border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                              title="Solicitar el pago del saldo restante por WhatsApp"
                            >
                              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                              <span>Cobrar WhatsApp</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openApprovalModal(notif, "full")}
                              className="h-7 px-2.5 text-xs font-semibold gap-1 border-indigo-200 bg-indigo-50/80 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
                              title="Confirmar pago completo del saldo restante y mover a Finanzas"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Completar Pago</span>
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedReceipt(notif)}
                          className="h-7 px-2.5 text-xs font-medium gap-1 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                          title="Ver comprobante detallado"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span>Detalles</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleMarkAsReviewed(notif.id, notif.revisado || false)}
                          className={`h-7 px-2 text-xs gap-1 ${
                            notif.revisado
                              ? "text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300"
                              : "text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 font-semibold"
                          }`}
                          title={notif.revisado ? "Marcar como no leído" : "Marcar como revisado"}
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>{notif.revisado ? "Revisado" : "Visto"}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>

      {/* Modal / Comprobante de Notificación Detallada */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl relative space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-2 text-slate-900 dark:text-zinc-100 font-bold text-lg">
                <CreditCard className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <span>Detalle de Transacción</span>
              </div>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-100 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="bg-slate-50 dark:bg-zinc-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-zinc-800 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-500 dark:text-zinc-400">Estado</span>
                  <Badge
                    className={
                      selectedReceipt.status === "completed"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                        : selectedReceipt.status === "partial"
                        ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20"
                        : selectedReceipt.status === "declined"
                        ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
                        : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
                    }
                  >
                    {selectedReceipt.status === "completed"
                      ? "Pago Completo Verificado"
                      : selectedReceipt.status === "partial"
                      ? "Pago Parcial (Abono) Verificado"
                      : selectedReceipt.status === "declined"
                      ? "Rechazado"
                      : "Pendiente de Revisión"}
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-500 dark:text-zinc-400">
                    {selectedReceipt.status === "partial" ? "Monto Abonado" : "Monto Cancelado"}
                  </span>
                  <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                    {formatCurrency(selectedReceipt.amount)}
                  </span>
                </div>
                {selectedReceipt.status === "partial" && Number(selectedReceipt.remainingBalance || 0) > 0 && (
                  <div className="flex justify-between items-center pt-1 border-t border-slate-200/70 dark:border-zinc-700/70">
                    <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">Saldo Pendiente</span>
                    <span className="text-sm font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                      {formatCurrency(Number(selectedReceipt.remainingBalance))}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-zinc-800">
                  <span className="text-slate-500 dark:text-zinc-400">Deportista:</span>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">{selectedReceipt.athlete}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-zinc-800">
                  <span className="text-slate-500 dark:text-zinc-400">Concepto:</span>
                  <span className="text-slate-700 dark:text-zinc-300 text-right">{selectedReceipt.concept}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-zinc-800">
                  <span className="text-slate-500 dark:text-zinc-400">Referencia Única:</span>
                  <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">{selectedReceipt.txCode}</span>
                </div>
                {selectedReceipt.wompiTxId && (
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-zinc-800">
                    <span className="text-slate-500 dark:text-zinc-400">ID Wompi:</span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-zinc-300">{selectedReceipt.wompiTxId}</span>
                  </div>
                )}
                {selectedReceipt.approvalNotes && (
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-zinc-800 gap-3">
                    <span className="text-slate-500 dark:text-zinc-400 shrink-0">Nota de verificación:</span>
                    <span className="text-slate-700 dark:text-zinc-300 text-right">{selectedReceipt.approvalNotes}</span>
                  </div>
                )}
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-zinc-800">
                  <span className="text-slate-500 dark:text-zinc-400">Método:</span>
                  <span className="text-slate-700 dark:text-zinc-300">{selectedReceipt.paymentMethod || "Wompi Widget"}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-500 dark:text-zinc-400">Fecha y Hora:</span>
                  <span className="text-slate-700 dark:text-zinc-300 tabular-nums">{selectedReceipt.date}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
              <Link
                to="/athletes"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 rounded-lg transition-colors"
                onClick={() => setSelectedReceipt(null)}
              >
                <Users className="w-3.5 h-3.5" />
                Ver en Deportistas
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                {selectedReceipt.status === "pending" && (
                  <>
                    <Button
                      onClick={() => openApprovalModal(selectedReceipt, "partial")}
                      className="bg-sky-600 hover:bg-sky-500 text-white text-xs"
                    >
                      Aprobar Parcial
                    </Button>
                    <Button
                      onClick={() => openApprovalModal(selectedReceipt, "full")}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs"
                    >
                      Aprobar Completo
                    </Button>
                  </>
                )}
                {selectedReceipt.status === "partial" && (
                  <>
                    <Button
                      onClick={() => {
                        const target = selectedReceipt;
                        setSelectedReceipt(null);
                        openWhatsAppCobroModal(target);
                      }}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Cobrar WhatsApp
                    </Button>
                    <Button
                      onClick={() => openApprovalModal(selectedReceipt, "full")}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs"
                    >
                      Completar Pago
                    </Button>
                  </>
                )}
                <Button
                  variant="outline"
                  onClick={() => setSelectedReceipt(null)}
                  className="text-xs"
                >
                  Cerrar
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Interactivo de Aprobación: Pago Completo vs Pago Parcial (Abono) */}
      {approvalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-zinc-100">
                  Validar y Aprobar Pago Entrante
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {approvalTarget.athlete} • Ref: <span className="font-mono">{approvalTarget.txCode}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalTarget(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-100 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmApproval} className="space-y-4">
              {/* Selector de Tipo de Aprobación */}
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-2">
                  ¿Cómo deseas aprobar este pago?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchApprovalMode("full")}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      approvalMode === "full"
                        ? "border-emerald-500 bg-emerald-50/80 dark:bg-emerald-500/15 ring-2 ring-emerald-500/20"
                        : "border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          approvalMode === "full" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
                        }`}
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">Pago Completo</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
                      Cubre el 100%. El deportista queda <strong>Al día</strong> y <strong>Activo</strong> ($0 pendiente).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSwitchApprovalMode("partial")}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      approvalMode === "partial"
                        ? "border-sky-500 bg-sky-50/80 dark:bg-sky-500/15 ring-2 ring-sky-500/20"
                        : "border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <PieChart
                        className={`w-4 h-4 shrink-0 ${
                          approvalMode === "partial" ? "text-sky-600 dark:text-sky-400" : "text-slate-400"
                        }`}
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">Pago Parcial (Abono)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
                      Registra el abono recibido y deja el saldo restante en estado <strong>Pago parcial</strong>.
                    </p>
                  </button>
                </div>
              </div>

              {/* Montos */}
              {approvalMode === "full" ? (
                <div className="space-y-3 bg-emerald-50/50 dark:bg-emerald-500/5 border border-emerald-200/70 dark:border-emerald-500/20 rounded-xl p-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                      Monto Confirmado Recibido (COP) *
                    </label>
                    <Input
                      type="number"
                      min="1"
                      required
                      value={approvalForm.receivedAmount}
                      onChange={(e) =>
                        setApprovalForm((prev) => ({
                          ...prev,
                          receivedAmount: e.target.value,
                          remainingBalance: "0"
                        }))
                      }
                      className="font-mono tabular-nums text-sm font-bold"
                    />
                  </div>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    Al confirmar, el movimiento quedará como <strong>Pago Completo</strong> y{" "}
                    <strong>{approvalTarget.athlete}</strong> pasará inmediatamente a <strong>Al día</strong> (saldo $0).
                  </p>
                </div>
              ) : (
                <div className="space-y-3 bg-sky-50/50 dark:bg-sky-500/5 border border-sky-200/70 dark:border-sky-500/20 rounded-xl p-4">
                  {approvalForm.previousAbonado > 0 && (
                    <div className="text-[11px] text-sky-800 dark:text-sky-300 bg-sky-100/70 dark:bg-sky-500/15 rounded-lg px-3 py-1.5">
                      Abono previo registrado en cartera:{" "}
                      <strong className="font-mono">{formatCurrency(approvalForm.previousAbonado)}</strong>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                        Total Mensualidad
                      </label>
                      <Input
                        type="number"
                        min="1"
                        value={approvalForm.totalExpected}
                        onChange={(e) => {
                          const totalVal = Math.max(0, Number(e.target.value) || 0);
                          const recVal = Math.max(0, Number(approvalForm.receivedAmount) || 0);
                          const nextRem = Math.max(0, totalVal - approvalForm.previousAbonado - recVal);
                          setApprovalForm((prev) => ({
                            ...prev,
                            totalExpected: e.target.value,
                            remainingBalance: String(nextRem)
                          }));
                        }}
                        className="font-mono tabular-nums text-xs"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                        Abono Recibido *
                      </label>
                      <Input
                        type="number"
                        min="1"
                        required
                        value={approvalForm.receivedAmount}
                        onChange={(e) => {
                          const recVal = Math.max(0, Number(e.target.value) || 0);
                          const totalVal = Math.max(0, Number(approvalForm.totalExpected) || 0);
                          const nextRem = Math.max(0, totalVal - approvalForm.previousAbonado - recVal);
                          setApprovalForm((prev) => ({
                            ...prev,
                            receivedAmount: e.target.value,
                            remainingBalance: String(nextRem)
                          }));
                        }}
                        className="font-mono tabular-nums text-xs font-bold border-sky-300 dark:border-sky-600"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 block mb-1">
                        Saldo Restante *
                      </label>
                      <Input
                        type="number"
                        min="1"
                        required
                        value={approvalForm.remainingBalance}
                        onChange={(e) =>
                          setApprovalForm((prev) => ({
                            ...prev,
                            remainingBalance: e.target.value
                          }))
                        }
                        className="font-mono tabular-nums text-xs font-bold border-amber-300 dark:border-amber-600"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-sky-800 dark:text-sky-200 leading-relaxed">
                    Resultado: se registra ingreso por{" "}
                    <strong>{formatCurrency(Number(approvalForm.receivedAmount) || 0)}</strong> y{" "}
                    <strong>{approvalTarget.athlete}</strong> queda en <strong>Pago parcial</strong> con saldo pendiente de{" "}
                    <strong>{formatCurrency(Number(approvalForm.remainingBalance) || 0)}</strong> (podrá pagar solo ese
                    saldo en <code>/pagos</code>).
                  </p>
                </div>
              )}

              {/* Nota opcional */}
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  Nota / Referencia de Comprobante (Opcional)
                </label>
                <Input
                  placeholder="Ej: Comprobante Nequi verificado, acuerda pagar resto el día 15..."
                  value={approvalForm.notes}
                  onChange={(e) => setApprovalForm((prev) => ({ ...prev, notes: e.target.value }))}
                  className="text-xs"
                />
              </div>

              {approvalError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 font-medium">
                  {approvalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button
                  type="button"
                  variant="outline"
                  disabled={approving}
                  onClick={() => setApprovalTarget(null)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={approving}
                  className={`text-xs text-white ${
                    approvalMode === "partial"
                      ? "bg-sky-600 hover:bg-sky-500"
                      : "bg-emerald-600 hover:bg-emerald-500"
                  }`}
                >
                  {approving
                    ? "Guardando..."
                    : approvalMode === "partial"
                    ? "Confirmar Pago Parcial"
                    : "Confirmar y Mover a Finanzas"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Cobro de Saldo Restante por WhatsApp (Pagos Parciales) */}
      {whatsappCobroTarget && (() => {
        const waDetails = buildPartialWhatsAppDetails(whatsappCobroTarget);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
                      Solicitar Pago Completo por WhatsApp
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                      {whatsappCobroTarget.athlete} •{" "}
                      {waDetails.cleanPhone ? `+${waDetails.cleanPhone}` : "Sin celular registrado"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWhatsappCobroTarget(null)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-800/60 p-2.5">
                  <span className="text-[10px] uppercase font-semibold text-slate-500 dark:text-zinc-400 block">Valor Plan</span>
                  <strong className="text-slate-900 dark:text-zinc-100">{formatCurrency(waDetails.totalPlan)}</strong>
                </div>
                <div className="rounded-lg border border-emerald-200/70 dark:border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-500/10 p-2.5">
                  <span className="text-[10px] uppercase font-semibold text-emerald-700 dark:text-emerald-400 block">Abonado</span>
                  <strong className="text-emerald-700 dark:text-emerald-400">{formatCurrency(waDetails.abonado)}</strong>
                </div>
                <div className="rounded-lg border border-amber-200/80 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/10 p-2.5">
                  <span className="text-[10px] uppercase font-semibold text-amber-700 dark:text-amber-400 block">Saldo Restante</span>
                  <strong className="text-amber-700 dark:text-amber-400">{formatCurrency(waDetails.saldoPendiente)}</strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Vista previa del mensaje de cobro
                </p>
                <pre className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-xs text-slate-800 dark:text-zinc-200 whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto">
                  {waDetails.previewMessage}
                </pre>
              </div>

              {whatsappCobroFeedback && (
                <div
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    whatsappCobroFeedback.type === "success"
                      ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300"
                      : "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-300"
                  }`}
                >
                  {whatsappCobroFeedback.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setWhatsappCobroTarget(null)}
                  className="text-xs"
                >
                  Cerrar
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={waDetails.waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-xs font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir WhatsApp Directo</span>
                  </a>
                  <Button
                    type="button"
                    size="sm"
                    disabled={sendingBotCobro}
                    onClick={() => handleSendWhatsAppBotCobro(whatsappCobroTarget)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingBotCobro ? "Enviando..." : "Enviar por Bot WhatsApp"}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
