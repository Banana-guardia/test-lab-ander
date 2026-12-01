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
import { getPlanDetails } from "@/lib/plans";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
  TrendingUp,
  Users,
  PieChart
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
  const [filterStatus, setFilterStatus] = useState<"todos" | "completed" | "partial" | "pending" | "wompi">("todos");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentNotification | null>(null);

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
  const [toast, setToast] = useState<{ type: "success" | "partial" | "error"; title: string; message: string } | null>(null);
  const showToast = (type: "success" | "partial" | "error", title: string, message: string) => {
    setToast({ type, title, message });
    setTimeout(() => setToast(null), 4500);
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

  // Abrir modal interactivo para aprobar como Pago Completo o Pago Parcial (Abono)
  const openApprovalModal = (notif: PaymentNotification, initialMode: "full" | "partial") => {
    const matched = findMatchedAthlete(notif);
    const planInfo = getPlanDetails(matched?.plan || "Plan Básico");
    const planTotal = planInfo?.normalPrice || 110000;
    const prevAbonado =
      matched?.financialStatus === "Pago parcial" ? Math.max(0, Number(matched.valorAbonado || 0)) : 0;
    const prevPending = matched?.valorPendiente && matched.valorPendiente > 0 ? Number(matched.valorPendiente) : 0;

    const totalExpected = Math.max(
      planTotal,
      prevPending > 0 ? prevAbonado + prevPending : 0,
      Number(notif.amount) || 0
    );

    const incomingAmount = Number(notif.amount) || totalExpected;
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
      notes: ""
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
        isPartial ? "Pago parcial aprobado" : "Pago completo aprobado",
        isPartial
          ? `${approvalTarget.athlete}: Abono de ${formatCurrency(receivedNum)} confirmado. Queda saldo pendiente de ${formatCurrency(remainingNum)}.`
          : `${approvalTarget.athlete}: Pago de ${formatCurrency(receivedNum)} verificado. Deportista actualizado a Al día.`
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

  // Filtrado
  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      const matchSearch =
        item.athlete.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.txCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.concept.toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchSearch) return false;

      if (filterStatus === "completed") return item.status === "completed";
      if (filterStatus === "partial") return item.status === "partial";
      if (filterStatus === "pending") return item.status === "pending";
      if (filterStatus === "wompi") return item.paymentMethod?.toLowerCase().includes("wompi");
      return true;
    });
  }, [notifications, searchTerm, filterStatus]);

  // Métricas rápidas (cuenta tanto pagos completos como abonos parciales realmente confirmados)
  const totalRecaudado = useMemo(() => {
    return notifications
      .filter((n) => n.status === "completed" || n.status === "partial")
      .reduce((acc, curr) => acc + curr.amount, 0);
  }, [notifications]);

  const totalParciales = useMemo(() => {
    return notifications.filter((n) => n.status === "partial").length;
  }, [notifications]);

  const totalWompi = useMemo(() => {
    return notifications.filter((n) => n.paymentMethod?.toLowerCase().includes("wompi")).length;
  }, [notifications]);

  const nuevasSinRevisar = useMemo(() => {
    return notifications.filter((n) => !n.revisado).length;
  }, [notifications]);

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
                Feed en tiempo real de pagos completados y transacciones de los deportistas.
              </p>
            </div>
          </div>
        </div>

        {/* Acceso a la App Externa del Portal de Pagos */}
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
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
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
          <span>
            <strong className="text-slate-900 dark:text-zinc-100">Portal de Pagos sincronizado:</strong> Los deportistas realizan sus pagos en el portal público y las alertas ingresan automáticamente a este módulo.
          </span>
        </div>
        <span className="text-indigo-600 dark:text-indigo-400 font-mono text-[11px] bg-indigo-50 dark:bg-indigo-500/10 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-500/20">
          Gateway: Wompi Bancolombia
        </span>
      </div>

      {/* Métricas del Módulo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total Notificaciones</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100 mt-1">{notifications.length}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Eventos financieros</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400">
              <FileText className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total Recaudado</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">{formatCurrency(totalRecaudado)}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Pagos confirmados</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400">
              <DollarSign className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Vía Wompi (Online)</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100 mt-1">{totalWompi}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Pagos con tarjeta/PSE</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400">
              <Zap className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white dark:bg-zinc-900 border-slate-200/80 dark:border-zinc-800 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Sin Revisar</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-amber-600 dark:text-amber-400 mt-1">{nuevasSinRevisar}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">Requieren visto bueno</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-amber-600 dark:text-amber-400">
              <TrendingUp className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Guía de Validación de Pagos del Portal */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-indigo-950 dark:text-indigo-100">
        <div className="flex items-start gap-2.5">
          <Zap className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Validación segura (Completo o Parcial):</strong> cuando un deportista reporta un pago desde <code>/pagos</code>, llega como <strong>Pendiente</strong>. Al verificar el dinero recibido en Nequi/Wompi, puedes aprobarlo como <strong>Pago Completo</strong> (queda «Al día» con saldo $0), como <strong>Pago Parcial / Abono</strong> (registra lo recibido y el saldo restante) o <strong>Rechazar</strong> si no hubo transferencia.
          </p>
        </div>
      </div>

      {/* Contenedor Principal: Filtros y Tabla de Notificaciones */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden">
        {/* Barra de Filtros */}
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-zinc-500" />
            <Input 
              placeholder="Buscar por deportista, referencia o concepto..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            <Button
              size="sm"
              variant={filterStatus === "todos" ? "default" : "ghost"}
              onClick={() => setFilterStatus("todos")}
              className={filterStatus === "todos" 
                ? "bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 tabular-nums" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8 tabular-nums"}
            >
              Todos ({notifications.length})
            </Button>
            <Button
              size="sm"
              variant={filterStatus === "completed" ? "default" : "ghost"}
              onClick={() => setFilterStatus("completed")}
              className={filterStatus === "completed" 
                ? "bg-emerald-600 hover:bg-emerald-500 text-white text-xs h-8" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8"}
            >
              Completos
            </Button>
            <Button
              size="sm"
              variant={filterStatus === "partial" ? "default" : "ghost"}
              onClick={() => setFilterStatus("partial")}
              className={filterStatus === "partial" 
                ? "bg-sky-600 hover:bg-sky-500 text-white text-xs h-8 tabular-nums" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8 tabular-nums"}
            >
              Parciales{totalParciales > 0 ? ` (${totalParciales})` : ""}
            </Button>
            <Button
              size="sm"
              variant={filterStatus === "pending" ? "default" : "ghost"}
              onClick={() => setFilterStatus("pending")}
              className={filterStatus === "pending" 
                ? "bg-amber-600 hover:bg-amber-500 text-white text-xs h-8" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8"}
            >
              Pendientes
            </Button>
            <Button
              size="sm"
              variant={filterStatus === "wompi" ? "default" : "ghost"}
              onClick={() => setFilterStatus("wompi")}
              className={filterStatus === "wompi" 
                ? "bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8" 
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs h-8"}
            >
              Wompi
            </Button>
          </div>
        </div>

        {/* Tabla Desktop (ajustada sin desbordes ni columnas cortadas) */}
        <div className="hidden xl:block">
          <Table>
            <TableHeader className="bg-slate-50/80 dark:bg-zinc-800/50">
              <TableRow className="border-slate-200 dark:border-zinc-800 hover:bg-transparent">
                <TableHead className="w-[116px]">Estado</TableHead>
                <TableHead>Deportista</TableHead>
                <TableHead>Concepto / Referencia</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead>Método / Fecha</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-slate-500 dark:text-zinc-400">
                    <Clock className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                    Cargando notificaciones en tiempo real desde Firestore...
                  </TableCell>
                </TableRow>
              ) : filteredNotifications.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-slate-500 dark:text-zinc-400">
                    <Bell className="w-8 h-8 mx-auto mb-2 text-slate-400 dark:text-zinc-600" />
                    No hay notificaciones de pago registradas con estos filtros.
                  </TableCell>
                </TableRow>
              ) : (
                filteredNotifications.map((notif) => {
                  const isCompleted = notif.status === "completed";
                  const isPartial = notif.status === "partial";
                  const isDeclined = notif.status === "declined";
                  const athleteDoc = notif.athleteDocument;
                  return (
                    <TableRow 
                      key={notif.id} 
                      className={`border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition-colors ${
                        !notif.revisado ? "bg-indigo-50/40 dark:bg-indigo-500/5" : ""
                      }`}
                    >
                      {/* Estado */}
                      <TableCell className="whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <Badge 
                            variant="outline" 
                            className={`whitespace-nowrap inline-flex items-center gap-1 text-[11px] font-semibold ${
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
                                ? "Completo"
                                : isPartial
                                ? "Parcial"
                                : isDeclined
                                ? "Rechazado"
                                : "Pendiente"}
                            </span>
                          </Badge>
                          {isPartial && Number(notif.remainingBalance || 0) > 0 && (
                            <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                              Saldo: {formatCurrency(Number(notif.remainingBalance))}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Deportista */}
                      <TableCell className="min-w-[130px] max-w-[190px]">
                        <div className="font-semibold text-slate-900 dark:text-zinc-100 text-xs sm:text-sm flex items-center gap-1.5 leading-snug">
                          <span className="break-words">{notif.athlete}</span>
                          {!notif.revisado && (
                            <span className="w-2 h-2 shrink-0 rounded-full bg-indigo-600 dark:bg-indigo-400" title="Nuevo sin revisar" />
                          )}
                        </div>
                        {athleteDoc && (
                          <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                            Doc: {athleteDoc}
                          </p>
                        )}
                      </TableCell>

                      {/* Concepto y Referencia */}
                      <TableCell className="min-w-[170px] max-w-[270px]">
                        <p className="text-xs text-slate-700 dark:text-zinc-200 leading-snug line-clamp-2" title={notif.concept}>
                          {notif.concept}
                        </p>
                        <div className="flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400 mt-1">
                          <span className="truncate max-w-[160px]">{notif.txCode}</span>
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
                      </TableCell>

                      {/* Monto */}
                      <TableCell className="text-right whitespace-nowrap">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums text-xs sm:text-sm whitespace-nowrap">
                          {formatCurrency(notif.amount)}
                        </span>
                      </TableCell>

                      {/* Método de Pago y Fecha */}
                      <TableCell className="whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="inline-block whitespace-nowrap text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 px-2 py-0.5 rounded-full max-w-[155px] truncate" title={notif.paymentMethod || "Wompi"}>
                            {notif.paymentMethod || "Wompi"}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                            {notif.date}
                          </span>
                        </div>
                      </TableCell>

                      {/* Acciones */}
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {notif.status === "pending" && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openApprovalModal(notif, "full")}
                                className="text-xs text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 h-7 px-2 font-semibold gap-1"
                                title="Aprobar como pago completo (deportista Al día)"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden xl:inline">Completo</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openApprovalModal(notif, "partial")}
                                className="text-xs text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-500/10 h-7 px-2 font-semibold gap-1"
                                title="Aprobar como pago parcial / abono y registrar saldo pendiente"
                              >
                                <PieChart className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden xl:inline">Parcial</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleRejectPending(notif)}
                                className="text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 h-7 px-2 font-semibold gap-1"
                                title="Rechazar aviso sin soporte (mantener en mora)"
                              >
                                <X className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden 2xl:inline">Rechazar</span>
                              </Button>
                            </>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedReceipt(notif)}
                            className="text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 h-7 px-2 gap-1"
                            title="Ver detalles"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span>Detalles</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleMarkAsReviewed(notif.id, notif.revisado || false)}
                            className={`text-xs h-7 px-2 gap-1 ${
                              notif.revisado 
                                ? "text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300" 
                                : "text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 font-semibold"
                            }`}
                            title={notif.revisado ? "Marcar como no leído" : "Marcar como revisado"}
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span className="hidden 2xl:inline">{notif.revisado ? "Revisado" : "Visto"}</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Vista Móvil y Tablet (Tarjetas de Notificación) */}
        <div className="xl:hidden divide-y divide-slate-200 dark:divide-zinc-800">
          {loading ? (
            <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">
              <Clock className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
              Cargando notificaciones...
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">
              No hay notificaciones con los filtros actuales.
            </div>
          ) : (
            filteredNotifications.map((notif) => (
              <div key={notif.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge 
                      variant="outline" 
                      className={notif.status === "completed" 
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 text-[10px]" 
                        : notif.status === "partial"
                        ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20 text-[10px]"
                        : notif.status === "declined"
                        ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20 text-[10px]"
                        : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20 text-[10px]"}
                    >
                      {notif.status === "completed"
                        ? "Pago Completo"
                        : notif.status === "partial"
                        ? "Pago Parcial"
                        : notif.status === "declined"
                        ? "Rechazado"
                        : "Pendiente"}
                    </Badge>
                    {notif.status === "partial" && Number(notif.remainingBalance || 0) > 0 && (
                      <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                        Saldo: {formatCurrency(Number(notif.remainingBalance))}
                      </span>
                    )}
                    <span className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">{notif.date}</span>
                  </div>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums text-sm">
                    {formatCurrency(notif.amount)}
                  </span>
                </div>

                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{notif.athlete}</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{notif.concept}</p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-zinc-500 mt-0.5 truncate">
                    Ref: {notif.txCode}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-zinc-800 text-xs">
                  <span className="text-indigo-600 dark:text-indigo-400 font-medium">{notif.paymentMethod || "Wompi"}</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {notif.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openApprovalModal(notif, "full")}
                          className="text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 h-7 text-xs px-2 font-semibold"
                        >
                          Completo
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openApprovalModal(notif, "partial")}
                          className="text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-500/10 h-7 text-xs px-2 font-semibold"
                        >
                          Parcial
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRejectPending(notif)}
                          className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 h-7 text-xs px-2 font-semibold"
                        >
                          Rechazar
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedReceipt(notif)}
                      className="text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 h-7 text-xs px-2"
                    >
                      Ver Comprobante
                    </Button>
                  </div>
                </div>
              </div>
            ))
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
                    : "Confirmar Pago Completo"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
