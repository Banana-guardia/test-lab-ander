import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  db,
  mergeFinancesData,
  saveFinanceTransaction,
  deleteFinanceTransaction,
  mergeAthletesData,
  saveAthleteToDatabase
} from "@/lib/firebase";
import { 
  collection, 
  onSnapshot
} from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { 
  DollarSign, 
  Download, 
  Plus, 
  Trash2, 
  RefreshCw, 
  X, 
  CheckCircle2,
  Clock,
  AlertTriangle,
  Users,
  CreditCard,
  Search,
  Send,
  MessageSquare,
  Eye,
  Activity,
  Pencil,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Calendar
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { PAYMENT_PLANS, getPlanDetails } from "@/lib/plans";
import { DEFAULT_OFFICIAL_GROUP } from "@/lib/clubCategories";
import {
  sanitizeColombianPhone,
  resolveAthleteDueDate,
  calculateAthleteDaysOverdue,
  buildOverdueMessagePreview,
  sendCobroMoraIndividual,
  sendCobroMoraMasivo,
  pingWhatsAppBot,
  type MassiveCobroSummary
} from "@/lib/whatsappMoraService";

export type FinancialStatus = "Al día" | "Pago parcial" | "En mora";

export interface AthleteFinancialItem {
  id: string;
  name: string;
  documento?: string;
  plan?: string;
  category?: string;
  group?: string;
  phone?: string;
  email?: string;
  status: "Activo" | "Inactivo";
  financialStatus: FinancialStatus;
  estado_pago?: "al_dia" | "pago_parcial" | "en_mora" | "pendiente";
  fechaVencimiento?: string;
  valorPendiente?: number;
  valorAbonado?: number;
  ultimoRecordatorioEnviado?: string | null;
  lastPaymentDate?: string;
  lastPaymentReference?: string;
}

export interface Transaction {
  id: string;
  txCode: string;
  sortIso?: string;
  date: string;
  athlete: string;
  athleteId?: string;
  athleteDocument?: string;
  type: "income" | "expense";
  paymentCategory?: "suscripcion" | "torneo" | "otro";
  amount: number;
  status: "completed" | "partial" | "pending" | "declined";
  approvalType?: "full" | "partial";
  totalExpectedAmount?: number;
  remainingBalance?: number;
  approvalNotes?: string;
  wompiReference?: string;
  concept: string;
  paymentMethod?: string;
  planName?: string;
  period?: string;
  payerName?: string;
  payerPhone?: string;
  receiptUrl?: string;
  receiptUrls?: string[];
}

export default function Finances() {
  const [searchParams] = useSearchParams();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [athletes, setAthletes] = useState<AthleteFinancialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingAthletes, setLoadingAthletes] = useState(true);
  const [activeTab, setActiveTab] = useState<"cartera" | "transacciones">(() =>
    searchParams.get("tab") === "transacciones" ? "transacciones" : "cartera"
  );
  const [statusFilter, setStatusFilter] = useState<"all" | FinancialStatus>("all");
  const [txTypeFilter, setTxTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [txMonthFilter, setTxMonthFilter] = useState<string>("all");
  const [txSubscriptionFilter, setTxSubscriptionFilter] = useState<string>("all");
  const [isTxFiltersOpen, setIsTxFiltersOpen] = useState<boolean>(false);
  const txFilterPopoverRef = useRef<HTMLDivElement | null>(null);
  const [carteraPage, setCarteraPage] = useState<number>(1);
  const [carteraPageSize, setCarteraPageSize] = useState<number>(20);
  const [txPage, setTxPage] = useState<number>(1);
  const [txPageSize, setTxPageSize] = useState<number>(20);
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") || "");

  useEffect(() => {
    setCarteraPage(1);
  }, [statusFilter, searchQuery, carteraPageSize, activeTab]);

  useEffect(() => {
    setTxPage(1);
  }, [txTypeFilter, txMonthFilter, txSubscriptionFilter, searchQuery, txPageSize, activeTab]);

  // Cerrar el menú de filtros de Movimientos al hacer clic afuera o presionar Escape
  useEffect(() => {
    if (!isTxFiltersOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (txFilterPopoverRef.current && !txFilterPopoverRef.current.contains(event.target as Node)) {
        setIsTxFiltersOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsTxFiltersOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isTxFiltersOpen]);

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "transacciones" || tabParam === "cartera") {
      setActiveTab(tabParam);
    }
    const qParam = searchParams.get("q");
    if (qParam !== null) {
      setSearchQuery(qParam);
    }
  }, [searchParams]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Estados para Bot de Cobranza por WhatsApp (Baileys)
  const [sendingIndividualId, setSendingIndividualId] = useState<string | null>(null);
  const [sendingMassive, setSendingMassive] = useState(false);
  const [pingingBot, setPingingBot] = useState(false);
  const [massiveSummary, setMassiveSummary] = useState<MassiveCobroSummary | null>(null);
  const [botFeedback, setBotFeedback] = useState<{
    type: "success" | "error";
    text: string;
    details?: string[];
  } | null>(null);
  const [toastAlert, setToastAlert] = useState<{
    type: "success" | "error";
    title: string;
    message: string;
  } | null>(null);
  const [previewAthleteModal, setPreviewAthleteModal] = useState<AthleteFinancialItem | null>(null);

  // Modal interactivo cuando se selecciona "Pago parcial" para definir cuánto abonó y cuánto falta
  const [partialPaymentTarget, setPartialPaymentTarget] = useState<AthleteFinancialItem | null>(null);
  const [partialPaymentForm, setPartialPaymentForm] = useState({
    planTotal: 150000,
    valorAbonado: "",
    valorPendiente: ""
  });

  const showToast = (type: "success" | "error", title: string, message: string) => {
    setToastAlert({ type, title, message });
    setTimeout(() => {
      setToastAlert((prev) => (prev?.message === message ? null : prev));
    }, 9000);
  };

  // Modal para Registro Rápido de Pago a Deportista
  const [selectedAthleteForPayment, setSelectedAthleteForPayment] = useState<AthleteFinancialItem | null>(null);
  const [athletePaymentData, setAthletePaymentData] = useState({
    amount: "",
    concept: "Mensualidad",
    outcomeStatus: "Al día" as FinancialStatus,
    paymentMethod: "Efectivo / Transferencia"
  });

  // Modal para Edición Rápida de Datos del Deportista desde Cartera
  const [editingAthleteInCartera, setEditingAthleteInCartera] = useState<AthleteFinancialItem | null>(null);
  const [editAthleteForm, setEditAthleteForm] = useState({
    name: "",
    documento: "",
    phone: "",
    email: "",
    plan: "Plan Básico",
    group: DEFAULT_OFFICIAL_GROUP,
    fechaVencimiento: "",
    valorPendiente: "",
    financialStatus: "Al día" as FinancialStatus
  });

  // Modal de aprobación (Pago Completo vs Pago Parcial) para transacciones pendientes en el Libro Diario
  const [txApprovalTarget, setTxApprovalTarget] = useState<Transaction | null>(null);
  const [txApprovalMode, setTxApprovalMode] = useState<"full" | "partial">("full");
  const [txApprovalForm, setTxApprovalForm] = useState({
    totalExpected: "",
    receivedAmount: "",
    remainingBalance: "",
    previousAbonado: 0
  });

  // Estado para Diálogo de Eliminación de Transacción
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; txCode?: string; concept: string; amount: number } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form State para Transacción General
  const [formData, setFormData] = useState({
    athlete: "",
    type: "income" as "income" | "expense",
    amount: "",
    concept: "Mensualidad",
    status: "completed" as "completed" | "pending"
  });

  // 1. Listener en tiempo real de transacciones unificado con base de datos y almacenamiento local
  useEffect(() => {
    let rawFirestoreFinances: any[] = [];

    const syncFinances = () => {
      const merged = mergeFinancesData(rawFirestoreFinances);
      setTransactions(merged as Transaction[]);
      setLoading(false);
    };

    syncFinances();

    const unsubscribe = onSnapshot(
      collection(db, "finances"),
      (snapshot) => {
        rawFirestoreFinances = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        syncFinances();
      },
      () => {
        syncFinances();
      }
    );

    const handleLocalUpdate = () => syncFinances();
    window.addEventListener("soul-finances-updated", handleLocalUpdate);
    window.addEventListener("storage", handleLocalUpdate);

    return () => {
      unsubscribe();
      window.removeEventListener("soul-finances-updated", handleLocalUpdate);
      window.removeEventListener("storage", handleLocalUpdate);
    };
  }, []);

  // 2. Listener en tiempo real de deportistas y su estado de cartera unificado
  useEffect(() => {
    let rawFirestoreAthletes: any[] = [];

    const syncAthletes = () => {
      const unified = mergeAthletesData(rawFirestoreAthletes);
      const list: AthleteFinancialItem[] = unified.map((d: any) => {
        const rawStatus = d.financialStatus as FinancialStatus;
        const estadoPago = d.estado_pago;

        let resolvedStatus: FinancialStatus = "Al día";
        if (rawStatus === "Pago parcial" || estadoPago === "pago_parcial") {
          resolvedStatus = "Pago parcial";
        } else if (rawStatus === "En mora" || estadoPago === "en_mora" || estadoPago === "pendiente") {
          resolvedStatus = "En mora";
        } else if (rawStatus === "Al día" || estadoPago === "al_dia") {
          resolvedStatus = "Al día";
        } else if (d.status === "Inactivo") {
          resolvedStatus = "En mora";
        }

        const rawPhone = d.telefono || d.celular || d.whatsapp || d.phone || "";

        return {
          id: d.id,
          name: d.name || d.nombres || "Sin Nombre",
          documento: d.documento || d.numeroIdentidad || d.cedula || d.identificacion || d.idNumber || "",
          plan: d.plan || "Plan Alfa",
          category: d.category || "General",
          group: d.group || "Club",
          phone: rawPhone,
          email: d.email || "",
          status: d.status || "Activo",
          financialStatus: resolvedStatus,
          estado_pago: estadoPago,
          fechaVencimiento: d.fechaVencimiento || d.dueDate || "",
          valorPendiente: d.valorPendiente !== undefined && d.valorPendiente !== null ? Number(d.valorPendiente) : undefined,
          valorAbonado: d.valorAbonado !== undefined && d.valorAbonado !== null ? Number(d.valorAbonado) : undefined,
          ultimoRecordatorioEnviado: d.ultimoRecordatorioEnviado || null,
          lastPaymentDate: d.lastPaymentDate || "",
          lastPaymentReference: d.lastPaymentReference || ""
        };
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      setAthletes(list);
      setLoadingAthletes(false);
    };

    syncAthletes();

    const unsubscribe = onSnapshot(
      collection(db, "athletes"),
      (snapshot) => {
        rawFirestoreAthletes = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        syncAthletes();
      },
      () => {
        syncAthletes();
      }
    );

    const handleLocalUpdate = () => syncAthletes();
    window.addEventListener("soul-athletes-updated", handleLocalUpdate);
    window.addEventListener("storage", handleLocalUpdate);

    return () => {
      unsubscribe();
      window.removeEventListener("soul-athletes-updated", handleLocalUpdate);
      window.removeEventListener("storage", handleLocalUpdate);
    };
  }, []);

  // Métricas financieras globales (incluye pagos completos y abonos parciales confirmados)
  const totalIncome = useMemo(() => {
    return transactions
      .filter((t) => t.type === "income" && (t.status === "completed" || t.status === "partial"))
      .reduce((sum, t) => sum + (t.amount || 0), 0);
  }, [transactions]);

  // Desglose de deportistas por estado de pago
  const paidAthletes = useMemo(() => {
    return athletes.filter((a) => a.financialStatus === "Al día");
  }, [athletes]);

  const partialAthletes = useMemo(() => {
    return athletes.filter((a) => a.financialStatus === "Pago parcial");
  }, [athletes]);

  const moraAthletes = useMemo(() => {
    return athletes.filter((a) => a.financialStatus === "En mora" || a.financialStatus === "Pago parcial");
  }, [athletes]);

  // Lista filtrada de deportistas para la tabla
  const filteredAthletes = useMemo(() => {
    return athletes.filter((a) => {
      if (statusFilter !== "all" && a.financialStatus !== statusFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = a.name.toLowerCase().includes(q);
        const docMatch = a.documento ? a.documento.toLowerCase().includes(q) : false;
        const planMatch = a.plan ? a.plan.toLowerCase().includes(q) : false;
        const categoryMatch = a.category ? a.category.toLowerCase().includes(q) : false;
        return nameMatch || docMatch || planMatch || categoryMatch;
      }
      return true;
    });
  }, [athletes, statusFilter, searchQuery]);

  // Extrae "Mes YYYY" (ej. "Dic 2026", "Nov 2026") de cada registro del Libro Diario
  const extractTxMonthLabel = (dateStr?: string): string => {
    const raw = String(dateStr || "").trim();
    const match = raw.match(/([A-Za-zÁÉÍÓÚáéíóúñÑ]{3,}\s+\d{4})/);
    return match ? match[1] : "";
  };

  const isSubscriptionTx = (tx: Transaction): boolean => {
    if (tx.type !== "income") return false;
    if (tx.paymentCategory === "suscripcion") return true;
    return /suscripci[oó]n|mensualidad|matr[ií]cula/i.test(tx.concept || "");
  };

  const resolveTxSubscriptionGroup = (tx: Transaction): string => {
    if (tx.type === "expense") return "Salidas / Gastos";
    const source = `${tx.planName || ""} ${tx.concept || ""}`.trim();
    const planOnly = (tx.planName || "").trim();
    if (/plan\s*b[aá]sico|\bb[aá]sico\b/i.test(planOnly || source)) return "Plan Básico";
    if (/plan\s*alfa|\balfa\b/i.test(planOnly || source)) return "Plan Alfa";
    if (/plan\s*family|\bfamily\b|hermanos/i.test(planOnly || source)) return "Plan Family";
    if (/plan\s*beta|\bbeta\b/i.test(planOnly || source)) return "Plan Beta";
    if (/plan\s*plus|\bplus\b/i.test(planOnly || source)) return "Plan Plus";
    if (/vacacional/i.test(planOnly || source)) return "Vacacional";
    if (/torneo|competencia/i.test(planOnly || source)) return "Torneos / Competencias";
    if (/uniform|unifom|camiseta|buzo|indumentaria/i.test(planOnly || source)) return "Indumentaria / Uniformes";
    if (/matr[ií]cula|inscripci[oó]n/i.test(planOnly || source)) return "Matrícula / Inscripción";
    if (/descuento|beca|acuerdo|saldo|clases|pendiente|minimo/i.test(planOnly || source)) {
      return "Acuerdos / Descuentos / Saldos";
    }
    if (planOnly) return planOnly;
    return isSubscriptionTx(tx) ? "Otras suscripciones" : "Otros ingresos";
  };

  const monthLabelToSortScore = (label: string): number => {
    const monthRank: Record<string, number> = {
      ene: 1,
      feb: 2,
      mar: 3,
      abr: 4,
      may: 5,
      jun: 6,
      jul: 7,
      ago: 8,
      sep: 9,
      oct: 10,
      nov: 11,
      dic: 12
    };
    const m = label.match(/^([A-Za-zÁÉÍÓÚáéíóúñÑ]{3})[a-zñáéíóú]*\.?\s+(\d{4})$/i);
    if (!m) return 0;
    const key = m[1].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return Number(m[2]) * 100 + (monthRank[key] || 0);
  };

  const availableTxMonths = useMemo(() => {
    const counts = new Map<string, number>();
    transactions.forEach((tx) => {
      const m = extractTxMonthLabel(tx.date);
      if (m) counts.set(m, (counts.get(m) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => monthLabelToSortScore(b[0]) - monthLabelToSortScore(a[0]))
      .map(([label, count]) => ({ label, count }));
  }, [transactions]);

  const totalSubscriptionCount = useMemo(() => {
    return transactions.filter((tx) => isSubscriptionTx(tx)).length;
  }, [transactions]);

  const availableSubscriptionPlans = useMemo(() => {
    const counts = new Map<string, number>();
    transactions.forEach((tx) => {
      if (tx.type !== "income") return;
      const group = resolveTxSubscriptionGroup(tx);
      counts.set(group, (counts.get(group) || 0) + 1);
    });
    const priorityOrder = [
      "Plan Básico",
      "Plan Alfa",
      "Plan Family",
      "Plan Beta",
      "Plan Plus",
      "Vacacional",
      "Matrícula / Inscripción",
      "Acuerdos / Descuentos / Saldos",
      "Torneos / Competencias",
      "Indumentaria / Uniformes"
    ];
    return Array.from(counts.entries())
      .sort((a, b) => {
        const ia = priorityOrder.indexOf(a[0]);
        const ib = priorityOrder.indexOf(b[0]);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return b[1] - a[1];
      })
      .map(([label, count]) => ({ label, count }));
  }, [transactions]);

  const activeTxFiltersCount = useMemo(() => {
    let n = 0;
    if (txMonthFilter !== "all") n++;
    if (txSubscriptionFilter !== "all") n++;
    if (txTypeFilter !== "all") n++;
    return n;
  }, [txMonthFilter, txSubscriptionFilter, txTypeFilter]);

  const resetTxFilters = () => {
    setTxMonthFilter("all");
    setTxSubscriptionFilter("all");
    setTxTypeFilter("all");
  };

  // Cuenta cuántas fechas / pagos tiene cada deportista para resaltar historial multi-fecha
  const athleteTxCounts = useMemo(() => {
    const map = new Map<string, number>();
    transactions.forEach((tx) => {
      if (tx.type !== "income" || !tx.athlete) return;
      const key = tx.athlete.trim().toLowerCase();
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [transactions]);

  // Transacciones filtradas por mes, suscripción/plan, tipo y búsqueda libre
  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (txTypeFilter !== "all" && tx.type !== txTypeFilter) return false;
      if (txMonthFilter !== "all") {
        if (extractTxMonthLabel(tx.date) !== txMonthFilter) return false;
      }
      if (txSubscriptionFilter === "solo_suscripcion") {
        if (!isSubscriptionTx(tx)) return false;
      } else if (txSubscriptionFilter !== "all") {
        if (resolveTxSubscriptionGroup(tx) !== txSubscriptionFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          tx.athlete?.toLowerCase().includes(q) ||
          tx.athleteDocument?.toLowerCase().includes(q) ||
          tx.concept?.toLowerCase().includes(q) ||
          tx.paymentMethod?.toLowerCase().includes(q) ||
          tx.date?.toLowerCase().includes(q) ||
          tx.txCode?.toLowerCase().includes(q) ||
          tx.planName?.toLowerCase().includes(q) ||
          tx.period?.toLowerCase().includes(q) ||
          tx.payerName?.toLowerCase().includes(q) ||
          tx.payerPhone?.toLowerCase().includes(q) ||
          tx.approvalNotes?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transactions, txTypeFilter, txMonthFilter, txSubscriptionFilter, searchQuery]);

  const carteraTotalPages = Math.max(1, Math.ceil(filteredAthletes.length / carteraPageSize));
  const safeCarteraPage = Math.min(carteraPage, carteraTotalPages);
  const paginatedAthletes = useMemo(() => {
    const start = (safeCarteraPage - 1) * carteraPageSize;
    return filteredAthletes.slice(start, start + carteraPageSize);
  }, [filteredAthletes, safeCarteraPage, carteraPageSize]);

  const txTotalPages = Math.max(1, Math.ceil(filteredTransactions.length / txPageSize));
  const safeTxPage = Math.min(txPage, txTotalPages);
  const visibleTransactions = useMemo(() => {
    const start = (safeTxPage - 1) * txPageSize;
    return filteredTransactions.slice(start, start + txPageSize);
  }, [filteredTransactions, safeTxPage, txPageSize]);

  // Balance en vivo de entradas y salidas sobre la vista actual del Libro Diario
  const filteredLedgerSummary = useMemo(() => {
    let entradas = 0;
    let salidas = 0;
    filteredTransactions.forEach((tx) => {
      if (tx.type === "income" && (tx.status === "completed" || tx.status === "partial")) {
        entradas += Number(tx.amount) || 0;
      } else if (tx.type === "expense" && tx.status === "completed") {
        salidas += Number(tx.amount) || 0;
      }
    });
    return { entradas, salidas, balance: entradas - salidas };
  }, [filteredTransactions]);

  // Abrir modal para configurar el abono y el saldo restante de un Pago Parcial
  const openPartialPaymentConfigModal = (athlete: AthleteFinancialItem) => {
    const planInfo = getPlanDetails(athlete.plan || "Plan Alfa");
    const planTotal = planInfo?.normalPrice || 150000;
    const currentAbono =
      athlete.valorAbonado && athlete.valorAbonado > 0
        ? athlete.valorAbonado
        : athlete.valorPendiente && athlete.valorPendiente < planTotal
        ? planTotal - athlete.valorPendiente
        : Math.round(planTotal / 2);
    const currentPendiente = Math.max(0, planTotal - currentAbono);

    setPartialPaymentTarget(athlete);
    setPartialPaymentForm({
      planTotal,
      valorAbonado: String(currentAbono),
      valorPendiente: String(currentPendiente)
    });
  };

  // Guardar configuración de Pago Parcial (Abono + Saldo que falta por hacer)
  const handleSavePartialPaymentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partialPaymentTarget) return;

    const abonadoNum = Math.max(0, Number(partialPaymentForm.valorAbonado) || 0);
    const pendienteNum = Math.max(0, Number(partialPaymentForm.valorPendiente) || 0);

    if (pendienteNum <= 0) {
      showToast("error", "Saldo inválido", "Ingresa el valor que falta por pagar (mayor a $0).");
      return;
    }

    try {
      setSubmitting(true);
      await saveAthleteToDatabase(
        {
          ...partialPaymentTarget,
          financialStatus: "Pago parcial",
          estado_pago: "pago_parcial",
          valorAbonado: abonadoNum,
          valorPendiente: pendienteNum
        },
        partialPaymentTarget
      );

      showToast(
        "success",
        "Pago parcial registrado",
        `${partialPaymentTarget.name}: Abonó ${formatCurrency(abonadoNum)} — Falta por pagar ${formatCurrency(pendienteNum)}.`
      );
      setPartialPaymentTarget(null);
    } catch (err: any) {
      console.error("Error al guardar pago parcial:", err);
      showToast("error", "Error al guardar", err?.message || "No se pudo guardar el pago parcial.");
    } finally {
      setSubmitting(false);
    }
  };

  // Actualizar estado financiero de un deportista directamente en la base de datos
  const handleUpdateAthleteStatus = async (athlete: AthleteFinancialItem, newStatus: FinancialStatus) => {
    // Si selecciona "Pago parcial", abrimos el modal para indicar cuánto abonó y cuánto le falta por pagar
    if (newStatus === "Pago parcial") {
      openPartialPaymentConfigModal(athlete);
      return;
    }

    try {
      const planInfo = getPlanDetails(athlete.plan || "Plan Alfa");
      const planTotal = planInfo?.normalPrice || 150000;

      await saveAthleteToDatabase(
        {
          ...athlete,
          financialStatus: newStatus,
          estado_pago: newStatus === "Al día" ? "al_dia" : "en_mora",
          status: newStatus === "En mora" ? "Inactivo" : "Activo",
          valorAbonado: 0,
          valorPendiente: newStatus === "Al día" ? 0 : planTotal
        },
        athlete
      );
    } catch (err) {
      console.error("Error al actualizar estado financiero:", err);
    }
  };

  // Diagnóstico rápido al servidor de Oracle (GET /api/whatsapp/ping)
  const handlePingOracleBot = async () => {
    try {
      setPingingBot(true);
      setBotFeedback(null);
      const ping = await pingWhatsAppBot();
      const target = ping.targetUrl || ping.endpoint || "http://193.122.218.65:3000/send-message";
      if (ping.reachable || ping.ok) {
        const msg = ping.diagnosis || `Conexión exitosa con Oracle (${target}) en ${ping.latencyMs}ms — HTTP ${ping.httpStatus}`;
        setBotFeedback({ type: "success", text: msg });
        showToast("success", "Puerto 3000 de Oracle responde", msg);
      } else {
        const msg = ping.diagnosis || ping.error || `Fallo al conectar con ${target} (${ping.latencyMs}ms)`;
        setBotFeedback({
          type: "error",
          text: msg,
          details: ping.errorCode ? [`Código de diagnóstico: ${ping.errorCode}`] : undefined
        });
        showToast("error", "Fallo en Ping a Oracle (Puerto 3000)", msg);
      }
    } catch (err: any) {
      const msg = err?.message || "No se pudo ejecutar el ping de diagnóstico";
      setBotFeedback({ type: "error", text: `Error en ping: ${msg}` });
      showToast("error", "Error de Diagnóstico", msg);
    } finally {
      setPingingBot(false);
    }
  };

  // Enviar recordatorio individual de mora vía Bot Baileys (POST /api/whatsapp/cobro-mora-individual)
  const handleSendIndividualCobro = async (athlete: AthleteFinancialItem) => {
    const cleanPhone = sanitizeColombianPhone(athlete.phone);
    if (!cleanPhone || cleanPhone.length < 10) {
      const msg = `${athlete.name} no tiene un número de teléfono válido registrado (${athlete.phone || "vacío"}).`;
      setBotFeedback({
        type: "error",
        text: msg
      });
      showToast("error", "Teléfono inválido", msg);
      return;
    }

    try {
      setSendingIndividualId(athlete.id);
      setBotFeedback(null);
      const res = await sendCobroMoraIndividual(athlete.id, athlete);
      if (res.ultimoRecordatorioEnviado) {
        await saveAthleteToDatabase(
          {
            ...athlete,
            ultimoRecordatorioEnviado: res.ultimoRecordatorioEnviado
          },
          athlete
        );
      }
      const successMsg = `Recordatorio enviado por WhatsApp a ${res.nombres} (${res.telefono}).`;
      setBotFeedback({
        type: "success",
        text: successMsg
      });
      showToast("success", "Cobro individual enviado", successMsg);
    } catch (err: any) {
      const errorMsg = err?.message || "Verifica la conexión con el bot Baileys";
      setBotFeedback({
        type: "error",
        text: `Error al enviar a ${athlete.name} (${cleanPhone}): ${errorMsg}`
      });
      showToast("error", `Fallo al enviar a ${athlete.name}`, errorMsg);
    } finally {
      setSendingIndividualId(null);
    }
  };

  // Enviar recordatorio masivo con regla anti-baneo (7 a 12 segundos entre mensajes)
  const handleSendMassiveCobro = async () => {
    if (moraAthletes.length === 0) return;
    const confirmMsg = `Se enviarán recordatorios de cobro por WhatsApp a ${moraAthletes.length} deportista(s) en mora con una pausa anti-baneo de 7 a 12 segundos entre cada mensaje.\n\n¿Deseas iniciar el envío masivo?`;
    if (!confirm(confirmMsg)) return;

    try {
      setSendingMassive(true);
      setMassiveSummary(null);
      setBotFeedback(null);
      const summary = await sendCobroMoraMasivo(moraAthletes);
      setMassiveSummary(summary);

      // Persistir la marca de tiempo de último recordatorio enviado para los exitosos
      for (const det of summary.detalles || []) {
        if (det.estado === "ENVIADO" && det.ultimoRecordatorioEnviado) {
          const targetAth = athletes.find((a) => a.id === det.deportistaId);
          if (targetAth) {
            await saveAthleteToDatabase(
              {
                ...targetAth,
                ultimoRecordatorioEnviado: det.ultimoRecordatorioEnviado
              },
              targetAth
            );
          }
        }
      }

      const failedDetails =
        summary.erroresResumen && summary.erroresResumen.length > 0
          ? summary.erroresResumen
          : (summary.detalles || [])
              .filter((d) => d.estado === "FALLIDO")
              .map((d) => `${d.nombres} (${d.telefono || "sin tel"}): ${d.error || "Error desconocido"}`);

      if (summary.fallidos > 0) {
        const firstError = summary.ultimoError || failedDetails[0] || "El servidor de Oracle rechazó o no respondió la petición.";
        setBotFeedback({
          type: "error",
          text: `Envío masivo finalizado: ${summary.exitosos} exitosos, ${summary.fallidos} fallidos de ${summary.total} en mora. Causa: ${firstError}`,
          details: failedDetails
        });
        showToast(
          "error",
          `Envío con ${summary.fallidos} fallo(s)`,
          firstError
        );
      } else {
        const okMsg = `Envío masivo finalizado con éxito: ${summary.exitosos} de ${summary.total} recordatorios entregados.`;
        setBotFeedback({
          type: "success",
          text: okMsg
        });
        showToast("success", "Envío masivo completado", okMsg);
      }
    } catch (err: any) {
      const errorReason = err?.message || "No se pudo completar el despacho";
      setBotFeedback({
        type: "error",
        text: `Error crítico en envío masivo: ${errorReason}`
      });
      showToast("error", "Error en envío masivo", errorReason);
    } finally {
      setSendingMassive(false);
    }
  };

  // Abrir modal de edición de datos del deportista desde Cartera
  const handleOpenEditAthleteFromCartera = (athlete: AthleteFinancialItem) => {
    setEditingAthleteInCartera(athlete);
    setEditAthleteForm({
      name: athlete.name || "",
      documento: athlete.documento || "",
      phone: athlete.phone || "",
      email: athlete.email || "",
      plan: athlete.plan || "Plan Básico",
      group: athlete.group || DEFAULT_OFFICIAL_GROUP,
      fechaVencimiento: athlete.fechaVencimiento || "",
      valorPendiente:
        athlete.valorPendiente !== undefined && athlete.valorPendiente !== null
          ? String(athlete.valorPendiente)
          : "",
      financialStatus: athlete.financialStatus || "Al día"
    });
  };

  // Guardar datos editados del deportista desde Cartera
  const handleSaveEditedAthleteFromCartera = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAthleteInCartera || !editAthleteForm.name.trim()) return;

    try {
      setSubmitting(true);
      const cleanPhone = editAthleteForm.phone.trim();
      const planInfo = getPlanDetails(editAthleteForm.plan || "Plan Alfa");
      const planTotal = planInfo?.normalPrice || 150000;
      const customPending = editAthleteForm.valorPendiente.trim()
        ? Number(editAthleteForm.valorPendiente)
        : null;

      const estadoPagoCode =
        editAthleteForm.financialStatus === "Al día"
          ? "al_dia"
          : editAthleteForm.financialStatus === "Pago parcial"
          ? "pago_parcial"
          : "en_mora";

      const resolvedPending =
        editAthleteForm.financialStatus === "Al día"
          ? 0
          : customPending !== null
          ? customPending
          : editAthleteForm.financialStatus === "Pago parcial"
          ? Math.round(planTotal / 2)
          : planTotal;

      const resolvedAbono =
        editAthleteForm.financialStatus === "Pago parcial"
          ? Math.max(0, planTotal - resolvedPending)
          : 0;

      await saveAthleteToDatabase(
        {
          ...editingAthleteInCartera,
          name: editAthleteForm.name.trim(),
          nombres: editAthleteForm.name.trim(),
          documento: editAthleteForm.documento.trim(),
          phone: cleanPhone,
          telefono: cleanPhone,
          email: editAthleteForm.email.trim(),
          plan: editAthleteForm.plan,
          group: editAthleteForm.group,
          fechaVencimiento: editAthleteForm.fechaVencimiento.trim() || null,
          valorPendiente: resolvedPending,
          valorAbonado: resolvedAbono,
          financialStatus: editAthleteForm.financialStatus,
          estado_pago: estadoPagoCode,
          status:
            editAthleteForm.financialStatus === "En mora"
              ? "Inactivo"
              : editAthleteForm.financialStatus === "Al día"
              ? "Activo"
              : editingAthleteInCartera.status || "Activo"
        },
        editingAthleteInCartera
      );

      showToast(
        "success",
        "Datos actualizados",
        `Se guardaron los datos de ${editAthleteForm.name.trim()} correctamente.`
      );
      setEditingAthleteInCartera(null);
    } catch (err: any) {
      console.error("Error al editar deportista desde Cartera:", err);
      showToast("error", "Error al guardar", err?.message || "No se pudo actualizar el deportista.");
    } finally {
      setSubmitting(false);
    }
  };

  // Abrir modal de pago rápido para un deportista
  const handleOpenAthletePayment = (athlete: AthleteFinancialItem) => {
    const planInfo = getPlanDetails(athlete.plan || "Plan Alfa");
    const isProntoPago = new Date().getDate() <= 5;
    const currentFee = isProntoPago ? (planInfo?.prontoPagoPrice || 135000) : (planInfo?.normalPrice || 150000);

    setSelectedAthleteForPayment(athlete);
    setAthletePaymentData({
      amount: String(currentFee),
      concept: `Mensualidad - ${planInfo?.name || athlete.plan || "Plan Alfa"}`,
      outcomeStatus: "Al día",
      paymentMethod: "Efectivo / Transferencia"
    });
  };

  // Guardar pago rápido de deportista
  const handleSaveAthletePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAthleteForPayment) return;

    try {
      setSubmitting(true);
      const parsedAmount = parseInt(athletePaymentData.amount.replace(/\D/g, ""), 10) || 0;
      const todayFormatted = new Intl.DateTimeFormat("es-CO", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      }).format(new Date());

      const nextCode = `SOUL-PAY-${Date.now().toString().slice(-6)}`;
      const planInfo = getPlanDetails(selectedAthleteForPayment.plan || "Plan Alfa");
      const planTotal = planInfo?.normalPrice || 150000;
      const isPartialOutcome = athletePaymentData.outcomeStatus === "Pago parcial";
      const estadoPagoCode =
        athletePaymentData.outcomeStatus === "Al día"
          ? "al_dia"
          : isPartialOutcome
          ? "pago_parcial"
          : "en_mora";

      const prevAbonado = Number(selectedAthleteForPayment.valorAbonado || 0);
      const totalAbonado = isPartialOutcome ? prevAbonado + parsedAmount : 0;
      const remainingPending =
        athletePaymentData.outcomeStatus === "Al día"
          ? 0
          : isPartialOutcome
          ? Math.max(0, planTotal - totalAbonado)
          : planTotal;

      await saveFinanceTransaction({
        txCode: nextCode,
        sortIso: new Date().toISOString().replace("T", " ").slice(0, 19),
        date: todayFormatted,
        athlete: selectedAthleteForPayment.name,
        athleteId: selectedAthleteForPayment.id,
        athleteDocument: selectedAthleteForPayment.documento,
        type: "income",
        paymentCategory: "suscripcion",
        planName: selectedAthleteForPayment.plan || undefined,
        amount: parsedAmount,
        status: isPartialOutcome ? "partial" : "completed",
        approvalType: isPartialOutcome ? "partial" : "full",
        totalExpectedAmount: planTotal,
        remainingBalance: remainingPending,
        concept: isPartialOutcome
          ? `Suscripción • ${athletePaymentData.concept.trim()} (Pago Parcial — Saldo: ${formatCurrency(remainingPending)})`
          : `Suscripción • ${athletePaymentData.concept.trim()}`,
        paymentMethod: athletePaymentData.paymentMethod
      });

      await saveAthleteToDatabase(
        {
          ...selectedAthleteForPayment,
          financialStatus: athletePaymentData.outcomeStatus,
          estado_pago: estadoPagoCode,
          status:
            athletePaymentData.outcomeStatus === "En mora"
              ? "Inactivo"
              : athletePaymentData.outcomeStatus === "Al día"
              ? "Activo"
              : selectedAthleteForPayment.status || "Activo",
          valorAbonado: totalAbonado,
          valorPendiente: remainingPending,
          lastPaymentDate: todayFormatted,
          lastPaymentReference: nextCode
        },
        selectedAthleteForPayment
      );

      showToast(
        "success",
        "Pago registrado",
        `Se registró el pago de ${formatCurrency(parsedAmount)} para ${selectedAthleteForPayment.name}.`
      );
      setSelectedAthleteForPayment(null);
    } catch (err) {
      console.error("Error al registrar pago del deportista:", err);
      showToast("error", "Error al guardar", "No se pudo registrar el pago.");
    } finally {
      setSubmitting(false);
    }
  };

  // Registrar Transacción General
  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.athlete.trim() || !formData.amount) return;

    try {
      setSubmitting(true);
      const parsedAmount = parseInt(formData.amount.replace(/\D/g, ""), 10) || 0;
      const todayFormatted = new Intl.DateTimeFormat("es-CO", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      }).format(new Date());

      const nextCode = `TX-${String(transactions.length + 1).padStart(3, "0")}`;

      await saveFinanceTransaction({
        txCode: nextCode,
        sortIso: new Date().toISOString().replace("T", " ").slice(0, 19),
        date: todayFormatted,
        athlete: formData.athlete.trim(),
        type: formData.type,
        paymentCategory:
          formData.type === "income" && /suscripci[oó]n|mensualidad|matr[ií]cula/i.test(formData.concept)
            ? "suscripcion"
            : "otro",
        amount: parsedAmount,
        status: formData.status,
        concept: formData.concept.trim()
      });

      setFormData({
        athlete: "",
        type: "income",
        amount: "",
        concept: "Mensualidad",
        status: "completed"
      });
      setIsModalOpen(false);
      showToast("success", "Movimiento registrado", `Se registró el movimiento ${nextCode} correctamente.`);
    } catch (err) {
      console.error("Error al registrar transacción:", err);
      showToast("error", "Error al guardar", "No se pudo guardar el movimiento.");
    } finally {
      setSubmitting(false);
    }
  };

  const openPendingTxApproval = (tx: Transaction, mode: "full" | "partial") => {
    const matched =
      (tx.athleteId ? athletes.find((a) => a.id === tx.athleteId) : null) ||
      athletes.find((a) => a.name.trim().toLowerCase() === (tx.athlete || "").trim().toLowerCase()) ||
      null;
    const planInfo = getPlanDetails(matched?.plan || "Plan Básico");
    const planTotal = planInfo?.normalPrice || 110000;
    const prevAbonado =
      matched?.financialStatus === "Pago parcial" ? Math.max(0, Number(matched.valorAbonado || 0)) : 0;
    const totalExpected = Math.max(planTotal, Number(tx.amount) || 0);
    const received =
      mode === "full"
        ? Number(tx.amount) || totalExpected
        : Number(tx.amount) > 0 && Number(tx.amount) < totalExpected - prevAbonado
        ? Number(tx.amount)
        : Math.max(10000, Math.round((totalExpected - prevAbonado) / 2));
    const remaining = mode === "full" ? 0 : Math.max(0, totalExpected - prevAbonado - received);

    setTxApprovalTarget(tx);
    setTxApprovalMode(mode);
    setTxApprovalForm({
      totalExpected: String(totalExpected),
      receivedAmount: String(received),
      remainingBalance: String(remaining),
      previousAbonado: prevAbonado
    });
  };

  const handleConfirmPendingTxApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txApprovalTarget) return;

    const receivedNum = Math.max(0, Math.round(Number(txApprovalForm.receivedAmount) || 0));
    const totalExpectedNum = Math.max(receivedNum, Math.round(Number(txApprovalForm.totalExpected) || 0));
    const remainingNum =
      txApprovalMode === "full" ? 0 : Math.max(0, Math.round(Number(txApprovalForm.remainingBalance) || 0));

    if (receivedNum <= 0) {
      showToast("error", "Monto inválido", "Ingresa el valor recibido mayor a $0.");
      return;
    }
    if (txApprovalMode === "partial" && remainingNum <= 0) {
      showToast("error", "Saldo inválido", "Para Pago Parcial el saldo pendiente debe ser mayor a $0.");
      return;
    }

    const isPartial = txApprovalMode === "partial";
    const baseConcept = (txApprovalTarget.concept || "Mensualidad").replace(/\s*\(Pago Parcial.*?\)$/i, "").trim();
    const resolvedConcept = isPartial
      ? `${baseConcept} (Pago Parcial — Saldo: ${formatCurrency(remainingNum)})`
      : baseConcept;

    try {
      setSubmitting(true);
      await saveFinanceTransaction(
        {
          ...txApprovalTarget,
          amount: receivedNum,
          status: isPartial ? "partial" : "completed",
          approvalType: isPartial ? "partial" : "full",
          totalExpectedAmount: totalExpectedNum,
          remainingBalance: remainingNum,
          concept: resolvedConcept,
          revisado: true
        },
        txApprovalTarget.id
      );

      // Sincronizar también el espejo en notificaciones locales
      try {
        const storedNotifs: any[] = JSON.parse(localStorage.getItem("soul_local_payment_notifications") || "[]");
        const updatedNotifs = storedNotifs.map((n) =>
          n.txCode === txApprovalTarget.txCode ||
          (txApprovalTarget.wompiReference && n.wompiReference === txApprovalTarget.wompiReference)
            ? {
                ...n,
                amount: receivedNum,
                status: isPartial ? "partial" : "completed",
                approvalType: isPartial ? "partial" : "full",
                totalExpectedAmount: totalExpectedNum,
                remainingBalance: remainingNum,
                concept: resolvedConcept,
                revisado: true
              }
            : n
        );
        localStorage.setItem("soul_local_payment_notifications", JSON.stringify(updatedNotifs));
        window.dispatchEvent(new Event("soul-payment-notifications-updated"));
      } catch {}

      const matched =
        (txApprovalTarget.athleteId ? athletes.find((a) => a.id === txApprovalTarget.athleteId) : null) ||
        athletes.find((a) => a.name.trim().toLowerCase() === (txApprovalTarget.athlete || "").trim().toLowerCase()) ||
        null;

      if (matched) {
        await saveAthleteToDatabase(
          {
            ...matched,
            financialStatus: isPartial ? "Pago parcial" : "Al día",
            estado_pago: isPartial ? "pago_parcial" : "al_dia",
            status: "Activo",
            valorAbonado: isPartial ? txApprovalForm.previousAbonado + receivedNum : 0,
            valorPendiente: isPartial ? remainingNum : 0,
            lastPaymentDate: txApprovalTarget.date,
            lastPaymentReference: txApprovalTarget.txCode
          },
          matched
        );
      }

      showToast(
        "success",
        isPartial ? "Pago parcial aprobado" : "Pago completo aprobado",
        isPartial
          ? `${txApprovalTarget.athlete}: Abono ${formatCurrency(receivedNum)} aprobado (Saldo: ${formatCurrency(remainingNum)}).`
          : `${txApprovalTarget.athlete}: Pago completo de ${formatCurrency(receivedNum)} aprobado.`
      );
      setTxApprovalTarget(null);
    } catch (err) {
      console.error("Error aprobando transacción pendiente:", err);
      showToast("error", "Error", "No se pudo aprobar la transacción.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (tx: Transaction) => {
    if (tx.type === "income" && tx.status === "pending") {
      openPendingTxApproval(tx, "full");
      return;
    }
    try {
      const newStatus = tx.status === "completed" || tx.status === "partial" ? "pending" : "completed";
      await saveFinanceTransaction(
        {
          ...tx,
          status: newStatus
        },
        tx.id
      );
    } catch (err) {
      console.error("Error al actualizar estado:", err);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      await deleteFinanceTransaction({ id: deleteTarget.id, txCode: deleteTarget.txCode });
      setDeleteTarget(null);
      showToast("success", "Registro eliminado", "El movimiento financiero fue eliminado.");
    } catch (err) {
      console.error("Error al eliminar:", err);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCSV = () => {
    if (activeTab === "cartera") {
      if (athletes.length === 0) return;
      const headers = "Nombre,Documento,Telefono,Categoría,Grupo,Plan,Estado Financiero,Ultimo Recordatorio,Último Pago\n";
      const rows = athletes.map((a) => 
        `"${a.name}","${a.documento || ''}","${sanitizeColombianPhone(a.phone)}","${a.category}","${a.group}","${a.plan}","${a.financialStatus}","${a.ultimoRecordatorioEnviado || ''}","${a.lastPaymentDate || 'Sin registro'}"`
      ).join("\n");

      const blob = new Blob([headers + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Cartera_Deportistas_SOUL_${new Date().toISOString().split("T")[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const listToExport = filteredTransactions.length > 0 ? filteredTransactions : transactions;
      if (listToExport.length === 0) return;
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const headers =
        "Código,Fecha,Deportista/Entidad,Documento,Categoría,Plan,Periodo,Concepto,Método de Pago,Tipo,Monto,Estado,Responsable,Soporte,Observaciones\n";
      const rows = listToExport
        .map((t) =>
          [
            t.txCode,
            t.date,
            t.athlete,
            t.athleteDocument || "",
            isSubscriptionTx(t) ? "Suscripción" : t.type === "expense" ? "Gasto" : "Otro ingreso",
            t.planName || "",
            t.period || "",
            t.concept,
            t.paymentMethod || "",
            t.type === "income" ? "Ingreso" : "Gasto",
            t.amount,
            t.status === "completed"
              ? "Completado"
              : t.status === "partial"
              ? "Parcial"
              : t.status === "declined"
              ? "Rechazado"
              : "Pendiente",
            t.payerName || "",
            (t.receiptUrls && t.receiptUrls.length > 0 ? t.receiptUrls.join(" | ") : t.receiptUrl) || "",
            t.approvalNotes || ""
          ]
            .map((cell, i) => (i === 10 ? String(cell) : esc(cell)))
            .join(",")
        )
        .join("\n");

      const blob = new Blob(["\uFEFF" + headers + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Transacciones_SOUL_${new Date().toISOString().split("T")[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const formatReminderTimestamp = (iso?: string | null) => {
    if (!iso) return null;
    try {
      return new Intl.DateTimeFormat("es-CO", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300 pb-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
            Finanzas y Cartera Deportiva
          </h1>
          <p className="text-slate-500 dark:text-zinc-400 mt-0.5 text-xs sm:text-sm">
            Control en vivo de pagos, detección de mora y cobro automatizado por Bot de WhatsApp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <Link to="/coaches?tab=hours" className="flex-1 sm:flex-none">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-9 text-xs gap-1.5 whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Horas Profes</span>
            </Button>
          </Link>

          <Button 
            variant="outline" 
            size="sm"
            onClick={handleExportCSV}
            className="flex-1 sm:flex-none h-9 text-xs whitespace-nowrap"
          >
            Exportar CSV
            <Download className="w-3.5 h-3.5 ml-1.5 shrink-0" />
          </Button>

          <Button 
            size="sm"
            onClick={() => setIsModalOpen(true)}
            className="flex-1 sm:flex-none h-9 text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 mr-1 shrink-0" />
            Nuevo Movimiento
          </Button>
        </div>
      </div>

      {/* Tarjetas KPI de Estado de Cartera (2x2 en celular, 4 en escritorio) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div 
          onClick={() => {
            setActiveTab("cartera");
            setStatusFilter("Al día");
          }}
          className={`agy-card agy-card-interactive p-3.5 sm:p-4 cursor-pointer ${
            activeTab === "cartera" && statusFilter === "Al día"
              ? "ring-2 ring-emerald-500/60"
              : ""
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Al Día</span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">{paidAthletes.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 truncate tabular-nums">
            {athletes.length > 0 ? `${Math.round((paidAthletes.length / athletes.length) * 100)}% al día` : "Sin registros"}
          </p>
        </div>

        <div 
          onClick={() => {
            setActiveTab("cartera");
            setStatusFilter("Pago parcial");
          }}
          className={`agy-card agy-card-interactive p-3.5 sm:p-4 cursor-pointer ${
            activeTab === "cartera" && statusFilter === "Pago parcial"
              ? "ring-2 ring-amber-500/60"
              : ""
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Pago Parcial</span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-amber-600 dark:text-amber-400">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">{partialAthletes.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 truncate">Abonos con saldo</p>
        </div>

        <div 
          onClick={() => {
            setActiveTab("cartera");
            setStatusFilter("En mora");
          }}
          className={`agy-card agy-card-interactive p-3.5 sm:p-4 cursor-pointer ${
            activeTab === "cartera" && statusFilter === "En mora"
              ? "ring-2 ring-rose-500/60"
              : ""
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">En Mora</span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">
            {athletes.filter((a) => a.financialStatus === "En mora").length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 truncate">Pendientes de cobro</p>
        </div>

        <div 
          onClick={() => setActiveTab("transacciones")}
          className={`agy-card agy-card-interactive p-3.5 sm:p-4 cursor-pointer ${
            activeTab === "transacciones"
              ? "ring-2 ring-indigo-500/60"
              : ""
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Recaudado</span>
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-base sm:text-lg xl:text-xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100 whitespace-nowrap">{formatCurrency(totalIncome)}</p>
          <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium mt-1 truncate tabular-nums">{totalSubscriptionCount} suscripciones • {transactions.length} mov.</p>
        </div>
      </div>

      {/* TOAST TEMPORAL DE RETROALIMENTACIÓN DE ERRORES / ÉXITO DEL BOT */}
      {toastAlert && (
        <div
          className={`fixed top-4 right-4 z-50 max-w-md w-full p-4 rounded-xl shadow-lg border backdrop-blur-md transition-all animate-in fade-in slide-in-from-top-3 ${
            toastAlert.type === "success"
              ? "bg-white dark:bg-zinc-900 border-emerald-200 dark:border-emerald-500/30 text-slate-900 dark:text-zinc-100"
              : "bg-white dark:bg-zinc-900 border-rose-200 dark:border-rose-500/30 text-slate-900 dark:text-zinc-100"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {toastAlert.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider">
                  {toastAlert.title}
                </p>
                <p className="text-xs leading-relaxed break-words text-slate-600 dark:text-zinc-400">
                  {toastAlert.message}
                </p>
              </div>
            </div>
            <button
              onClick={() => setToastAlert(null)}
              className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 px-1.5 py-0.5 rounded-lg"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* PANEL DE COBRANZA AUTOMATIZADA POR BOT DE WHATSAPP (BAILEYS) */}
      <div className="agy-card px-4 py-3 space-y-2.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                  Bot de Cobro en Mora por WhatsApp (Baileys)
                </h2>
                <Badge variant="success" className="text-[10px] tabular-nums">
                  {moraAthletes.length} en mora detectados
                </Badge>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Sanitización estricta (573XXXXXXXXX), cálculo de días de retraso y envío con pausa anti-baneo (7 a 12s).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pingingBot}
              onClick={handlePingOracleBot}
              className="text-xs h-9 gap-1.5"
              title="Probar si el puerto 3000 del servidor Oracle responde"
            >
              <Activity className={`w-3.5 h-3.5 ${pingingBot ? "animate-pulse text-amber-500" : "text-emerald-600 dark:text-emerald-400"}`} />
              <span>{pingingBot ? "Probando..." : "Ping Bot Oracle"}</span>
            </Button>

            {moraAthletes.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPreviewAthleteModal(moraAthletes[0])}
                className="text-xs h-9 gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Ver Plantilla</span>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              disabled={sendingMassive || moraAthletes.length === 0}
              onClick={handleSendMassiveCobro}
              className="bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs h-9 px-4 gap-1.5 shadow-xs tabular-nums"
            >
              {sendingMassive ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Enviando lote (pausa 7-12s)...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Cobro Masivo ({moraAthletes.length})</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Feedback detallado de envío individual, masivo o ping */}
        {botFeedback && (
          <div
            className={`px-3.5 py-2.5 rounded-lg text-xs font-medium space-y-1.5 border ${
              botFeedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400"
                : "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-400"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="break-words">{botFeedback.text}</span>
              <button onClick={() => setBotFeedback(null)} className="text-xs opacity-70 hover:opacity-100 shrink-0">
                ✕
              </button>
            </div>
            {botFeedback.details && botFeedback.details.length > 0 && (
              <ul className="list-disc list-inside text-[11px] font-mono opacity-90 space-y-0.5 pt-1 border-t border-rose-500/20">
                {botFeedback.details.map((detail, idx) => (
                  <li key={idx} className="break-words">{detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {massiveSummary && (
          <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs tabular-nums">
            <div className="agy-surface-subtle p-2">
              <span className="text-slate-500 dark:text-zinc-400 block text-[10px]">TOTAL PROCESADOS</span>
              <strong className="text-slate-900 dark:text-zinc-100 text-sm">{massiveSummary.total}</strong>
            </div>
            <div className="agy-surface-subtle p-2">
              <span className="text-emerald-600 dark:text-emerald-400 block text-[10px]">EXITOSOS</span>
              <strong className="text-emerald-600 dark:text-emerald-400 text-sm">{massiveSummary.exitosos}</strong>
            </div>
            <div className="agy-surface-subtle p-2">
              <span className="text-rose-600 dark:text-rose-400 block text-[10px]">FALLIDOS</span>
              <strong className="text-rose-600 dark:text-rose-400 text-sm">{massiveSummary.fallidos}</strong>
            </div>
          </div>
        )}
      </div>

      {/* Pestañas de Vista: Cartera vs Movimientos */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-900 p-1 rounded-lg border border-slate-200 dark:border-zinc-800">
          <button
            onClick={() => setActiveTab("cartera")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center justify-center gap-1.5 tabular-nums ${
              activeTab === "cartera"
                ? "bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-xs"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">Cartera ({athletes.length})</span>
          </button>
          <button
            onClick={() => setActiveTab("transacciones")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center justify-center gap-1.5 tabular-nums ${
              activeTab === "transacciones"
                ? "bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-xs"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span className="truncate">Movimientos ({transactions.length})</span>
          </button>
        </div>

        {/* Buscador Contextual */}
        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-3" />
          <Input 
            placeholder={activeTab === "cartera" ? "Buscar deportista o documento..." : "Filtrar transacciones..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 text-xs"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-3 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 text-xs"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* =========================================================================
          VISTA 1: ESTADO DE CARTERA (PAGADOS, PAGO PARCIAL, EN MORA)
          ========================================================================= */}
      {activeTab === "cartera" && (
        <div className="space-y-4">
          
          {/* Botones de Filtro Rápido por Estado */}
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <button
              onClick={() => setStatusFilter("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === "all"
                  ? "bg-indigo-600 dark:bg-indigo-500 text-white shadow-xs"
                  : "bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
              }`}
            >
              Todos ({athletes.length})
            </button>

            <button
              onClick={() => setStatusFilter("Al día")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 border ${
                statusFilter === "Al día"
                  ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Al Día ({paidAthletes.length})
            </button>

            <button
              onClick={() => setStatusFilter("Pago parcial")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 border ${
                statusFilter === "Pago parcial"
                  ? "bg-amber-500 border-amber-500 text-white shadow-xs"
                  : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Parcial ({partialAthletes.length})
            </button>

            <button
              onClick={() => setStatusFilter("En mora")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 border ${
                statusFilter === "En mora"
                  ? "bg-rose-600 border-rose-600 text-white shadow-xs"
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              En Mora ({athletes.filter((a) => a.financialStatus === "En mora").length})
            </button>
          </div>

          {/* Tabla de Cartera de Deportistas (Compacta, 0 scroll horizontal, encabezado fijo y paginación) */}
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden bg-white dark:bg-zinc-900 shadow-sm">
            <div className="hidden lg:block">
              <Table
                wrapperClassName="relative w-full max-w-full max-h-[520px] overflow-y-auto overflow-x-hidden"
                className="w-full table-fixed"
              >
                <colgroup>
                  <col className="w-[28%]" />
                  <col className="w-[17%]" />
                  <col className="w-[19%]" />
                  <col className="w-[16%]" />
                  <col className="w-[20%]" />
                </colgroup>
                <TableHeader className="sticky top-0 z-10 bg-slate-50 dark:bg-zinc-900 shadow-[0_1px_0_rgba(148,163,184,0.2)]">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-9 px-2.5 xl:px-3">Deportista / Teléfono</TableHead>
                    <TableHead className="h-9 px-2 xl:px-3">Plan & Valor</TableHead>
                    <TableHead className="h-9 px-2 xl:px-3">Vencimiento / Aviso</TableHead>
                    <TableHead className="h-9 px-2 xl:px-3">Estado Cartera</TableHead>
                    <TableHead className="h-9 px-2.5 xl:px-3 text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingAthletes ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-10 text-slate-500 dark:text-zinc-400">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-600 dark:text-indigo-400" />
                        Cargando cartera de deportistas...
                      </TableCell>
                    </TableRow>
                  ) : filteredAthletes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-10 text-slate-500 dark:text-zinc-400">
                        No se encontraron deportistas con el filtro seleccionado.
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedAthletes.map((athlete) => {
                      const planInfo = getPlanDetails(athlete.plan || "Plan Alfa");
                      const planTotal = planInfo?.normalPrice || 150000;
                      const isPartial = athlete.financialStatus === "Pago parcial";
                      const fee =
                        athlete.valorPendiente && athlete.valorPendiente > 0
                          ? athlete.valorPendiente
                          : isPartial && athlete.valorAbonado && athlete.valorAbonado > 0
                          ? Math.max(0, planTotal - athlete.valorAbonado)
                          : planTotal;
                      const abonado =
                        isPartial
                          ? athlete.valorAbonado && athlete.valorAbonado > 0
                            ? athlete.valorAbonado
                            : Math.max(0, planTotal - fee)
                          : 0;
                      const isOverdue = athlete.financialStatus === "En mora" || athlete.financialStatus === "Pago parcial";
                      const dueDate = resolveAthleteDueDate(athlete.fechaVencimiento);
                      const diasMora = isOverdue ? calculateAthleteDaysOverdue(dueDate) : 0;
                      const cleanPhone = sanitizeColombianPhone(athlete.phone);
                      const lastSentFormatted = formatReminderTimestamp(athlete.ultimoRecordatorioEnviado);

                      return (
                        <TableRow key={athlete.id}>
                          {/* Deportista y Teléfono Sanitizado */}
                          <TableCell className="py-2 px-2.5 xl:px-3">
                            <p className="font-semibold text-slate-900 dark:text-zinc-100 text-xs xl:text-sm leading-tight truncate" title={athlete.name}>
                              {athlete.name}
                            </p>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] tabular-nums min-w-0">
                              {cleanPhone ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium shrink-0">+{cleanPhone}</span>
                              ) : (
                                <span className="text-rose-500 italic shrink-0">Sin teléfono</span>
                              )}
                              {athlete.group && (
                                <span className="text-slate-400 dark:text-zinc-500 truncate" title={athlete.group}>• {athlete.group}</span>
                              )}
                            </div>
                          </TableCell>

                          {/* Plan & Tarifa / Saldo de Pago Parcial */}
                          <TableCell className="py-2 px-2 xl:px-3 tabular-nums">
                            <Badge variant="default" className="text-[10px] px-1.5 py-0 whitespace-nowrap">
                              {planInfo?.name || athlete.plan || "Plan Alfa"}
                            </Badge>
                            {isPartial ? (
                              <div className="mt-0.5 leading-tight">
                                <span className="block text-[10px] text-emerald-600 dark:text-emerald-400 font-medium truncate">
                                  Abonó: {formatCurrency(abonado)}
                                </span>
                                <span className="block font-bold text-[11px] text-amber-600 dark:text-amber-400 truncate">
                                  Falta: {formatCurrency(fee)}
                                </span>
                              </div>
                            ) : (
                              <span className="block font-semibold text-xs text-slate-900 dark:text-zinc-100 mt-0.5 truncate">
                                {formatCurrency(fee)}
                              </span>
                            )}
                          </TableCell>

                          {/* Vencimiento, Mora y Último Recordatorio */}
                          <TableCell className="py-2 px-2 xl:px-3 text-[11px] tabular-nums leading-tight">
                            <span className="text-slate-700 dark:text-zinc-300 block truncate">
                              Vence: {dueDate}
                            </span>
                            <div className="flex items-center gap-1 mt-0.5 truncate">
                              {isPartial ? (
                                <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 truncate">
                                  Saldo pendiente
                                </span>
                              ) : isOverdue ? (
                                <span className="text-[10px] font-medium text-rose-600 dark:text-rose-400 truncate">
                                  {diasMora} {diasMora === 1 ? "día" : "días"} mora
                                </span>
                              ) : (
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0">Sin mora</span>
                              )}
                              <span className="text-[10px] text-slate-400 dark:text-zinc-500 truncate">
                                • {lastSentFormatted ? `✓ ${lastSentFormatted}` : "Sin aviso"}
                              </span>
                            </div>
                          </TableCell>

                          {/* Selector Interactivo de Estado Financiero */}
                          <TableCell className="py-2 px-2 xl:px-3">
                            <div className="flex flex-col items-start gap-0.5">
                              <select
                                value={athlete.financialStatus}
                                onChange={(e) => handleUpdateAthleteStatus(athlete, e.target.value as FinancialStatus)}
                                className={`w-full max-w-[122px] text-[11px] font-medium rounded-lg px-1.5 py-1 border outline-none cursor-pointer transition-colors ${
                                  athlete.financialStatus === "Al día"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                                    : athlete.financialStatus === "Pago parcial"
                                    ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
                                    : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
                                }`}
                              >
                                <option value="Al día" className="bg-white dark:bg-zinc-900 text-emerald-600 dark:text-emerald-400">● Al día</option>
                                <option value="Pago parcial" className="bg-white dark:bg-zinc-900 text-amber-600 dark:text-amber-400">● Parcial</option>
                                <option value="En mora" className="bg-white dark:bg-zinc-900 text-rose-600 dark:text-rose-400">● En mora</option>
                              </select>
                              {isPartial && (
                                <button
                                  type="button"
                                  onClick={() => openPartialPaymentConfigModal(athlete)}
                                  className="text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline"
                                >
                                  ✎ Ajustar saldo
                                </button>
                              )}
                            </div>
                          </TableCell>

                          {/* Acciones: Bot Cobrar Mora + Registrar Pago */}
                          <TableCell className="py-2 px-2.5 xl:px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {isOverdue && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={sendingIndividualId === athlete.id || !cleanPhone}
                                    onClick={() => handleSendIndividualCobro(athlete)}
                                    className="border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-400 text-[11px] h-7 px-1.5 xl:px-2 rounded-lg gap-1"
                                    title="Enviar recordatorio de mora por Bot de WhatsApp"
                                  >
                                    {sendingIndividualId === athlete.id ? (
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                                    ) : (
                                      <Send className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span className="hidden xl:inline">Cobrar</span>
                                  </Button>

                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    onClick={() => setPreviewAthleteModal(athlete)}
                                    className="h-7 w-7 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                                    title="Ver mensaje de cobro"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </Button>
                                </>
                              )}

                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => handleOpenEditAthleteFromCartera(athlete)}
                                className="h-7 w-7 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                                title="Editar datos del deportista (teléfono, documento, plan, vencimiento)"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>

                              <Button
                                size="sm"
                                onClick={() => handleOpenAthletePayment(athlete)}
                                className="text-[11px] h-7 px-2 xl:px-2.5 rounded-lg gap-0.5"
                                title="Registrar pago o abono"
                              >
                                <DollarSign className="w-3.5 h-3.5 shrink-0" />
                                <span>Pago</span>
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

            {/* Vista Móvil / Tablet Cartera */}
            <div className="lg:hidden divide-y divide-slate-200 dark:divide-zinc-800 max-h-[560px] overflow-y-auto">
              {loadingAthletes ? (
                <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600 dark:text-indigo-400" />
                  Cargando cartera de deportistas...
                </div>
              ) : filteredAthletes.length === 0 ? (
                <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">
                  No se encontraron deportistas con el filtro seleccionado.
                </div>
              ) : (
                paginatedAthletes.map((athlete) => {
                  const planInfo = getPlanDetails(athlete.plan || "Plan Alfa");
                  const planTotal = planInfo?.normalPrice || 150000;
                  const isPartial = athlete.financialStatus === "Pago parcial";
                  const fee =
                    athlete.valorPendiente && athlete.valorPendiente > 0
                      ? athlete.valorPendiente
                      : isPartial && athlete.valorAbonado && athlete.valorAbonado > 0
                      ? Math.max(0, planTotal - athlete.valorAbonado)
                      : planTotal;
                  const isOverdue = athlete.financialStatus === "En mora" || athlete.financialStatus === "Pago parcial";
                  const dueDate = resolveAthleteDueDate(athlete.fechaVencimiento);
                  const cleanPhone = sanitizeColombianPhone(athlete.phone);

                  return (
                    <div key={athlete.id} className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-zinc-100 truncate">{athlete.name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums truncate">
                            {cleanPhone ? `+${cleanPhone}` : "Sin teléfono"}{athlete.group ? ` • ${athlete.group}` : ""}
                          </p>
                        </div>
                        <span className="font-bold text-xs sm:text-sm font-mono tabular-nums text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                          {formatCurrency(fee)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default" className="text-[10px] px-1.5 py-0">
                            {planInfo?.name || athlete.plan || "Plan Alfa"}
                          </Badge>
                          <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">Vence: {dueDate}</span>
                        </div>
                        <select
                          value={athlete.financialStatus}
                          onChange={(e) => handleUpdateAthleteStatus(athlete, e.target.value as FinancialStatus)}
                          className={`text-[11px] font-medium rounded-lg px-2 py-1 border outline-none cursor-pointer ${
                            athlete.financialStatus === "Al día"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                              : athlete.financialStatus === "Pago parcial"
                              ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
                              : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
                          }`}
                        >
                          <option value="Al día">● Al día</option>
                          <option value="Pago parcial">● Pago parcial</option>
                          <option value="En mora">● En mora</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1.5 border-t border-slate-100 dark:border-zinc-800/80">
                        {isOverdue && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={sendingIndividualId === athlete.id || !cleanPhone}
                            onClick={() => handleSendIndividualCobro(athlete)}
                            className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400 text-xs h-7 px-2 rounded-lg gap-1"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Cobrar</span>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleOpenEditAthleteFromCartera(athlete)}
                          className="h-7 px-2 text-xs text-slate-600 dark:text-zinc-300"
                        >
                          <Pencil className="w-3.5 h-3.5 mr-1" />
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleOpenAthletePayment(athlete)}
                          className="text-xs h-7 px-2.5 rounded-lg"
                        >
                          <DollarSign className="w-3.5 h-3.5 mr-0.5" />
                          Pago
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Barra de paginación de Cartera */}
            {!loadingAthletes && filteredAthletes.length > 0 && (
              <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-zinc-400 tabular-nums">
                  Mostrando{" "}
                  <strong className="text-slate-900 dark:text-zinc-100">
                    {(safeCarteraPage - 1) * carteraPageSize + 1}–{Math.min(safeCarteraPage * carteraPageSize, filteredAthletes.length)}
                  </strong>{" "}
                  de <strong className="text-slate-900 dark:text-zinc-100">{filteredAthletes.length}</strong> deportistas
                </span>
                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                    <span>Por pág.:</span>
                    <select
                      value={carteraPageSize}
                      onChange={(e) => setCarteraPageSize(Number(e.target.value))}
                      className="h-7 rounded-md border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 outline-none"
                    >
                      <option value={15}>15</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </label>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={safeCarteraPage <= 1}
                      onClick={() => setCarteraPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Anterior</span>
                    </Button>
                    <span className="px-2 text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                      {safeCarteraPage} / {carteraTotalPages}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={safeCarteraPage >= carteraTotalPages}
                      onClick={() => setCarteraPage((p) => Math.min(carteraTotalPages, p + 1))}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      <span className="hidden sm:inline">Siguiente</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          VISTA 2: HISTORIAL DE TRANSACCIONES (MOVIMIENTOS FINANCIEROS)
          ========================================================================= */}
      {activeTab === "transacciones" && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
          <div className="p-3.5 border-b border-slate-200 dark:border-zinc-800 space-y-2.5">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm sm:text-base">Libro Diario de Transacciones</h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Historial de pagos de suscripción 2026 (Ene–Dic), entradas en múltiples fechas y salidas de dinero del club.
                </p>
              </div>

              {/* Barra simplificada: Botón único de Filtros (Mes + Suscripción + Tipo) + chips activos */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative" ref={txFilterPopoverRef}>
                  <button
                    type="button"
                    onClick={() => setIsTxFiltersOpen((open) => !open)}
                    aria-expanded={isTxFiltersOpen}
                    aria-haspopup="dialog"
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      isTxFiltersOpen || activeTxFiltersCount > 0
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs hover:bg-indigo-700"
                        : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Filtros</span>
                    {activeTxFiltersCount > 0 && (
                      <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none bg-white/25 text-white tabular-nums">
                        {activeTxFiltersCount}
                      </span>
                    )}
                  </button>

                  {isTxFiltersOpen && (
                    <div
                      role="dialog"
                      aria-label="Filtros de movimientos"
                      className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-[300px] sm:w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl p-4 z-30 space-y-3.5 animate-in fade-in zoom-in-95 duration-150"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          Filtrar movimientos
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsTxFiltersOpen(false)}
                          aria-label="Cerrar filtros"
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-0.5 rounded"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Filtro por Mes */}
                      <div className="space-y-1">
                        <label
                          htmlFor="tx-filter-month"
                          className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5"
                        >
                          <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Mes</span>
                        </label>
                        <select
                          id="tx-filter-month"
                          value={txMonthFilter}
                          onChange={(e) => setTxMonthFilter(e.target.value)}
                          className="w-full h-9 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-950 px-2.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                        >
                          <option value="all">Todos los meses ({transactions.length})</option>
                          {availableTxMonths.map((m) => (
                            <option key={m.label} value={m.label}>
                              {m.label} ({m.count})
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Filtro por Suscripción / Plan */}
                      <div className="space-y-1">
                        <label
                          htmlFor="tx-filter-subscription"
                          className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5"
                        >
                          <CreditCard className="w-3.5 h-3.5 text-violet-500" />
                          <span>Suscripción / Plan</span>
                        </label>
                        <select
                          id="tx-filter-subscription"
                          value={txSubscriptionFilter}
                          onChange={(e) => setTxSubscriptionFilter(e.target.value)}
                          className="w-full h-9 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-950 px-2.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                        >
                          <option value="all">Todas las suscripciones y conceptos</option>
                          <option value="solo_suscripcion">
                            Solo Suscripciones ({totalSubscriptionCount})
                          </option>
                          {availableSubscriptionPlans.map((plan) => (
                            <option key={plan.label} value={plan.label}>
                              {plan.label} ({plan.count})
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Filtro rápido de Tipo */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 block">
                          Tipo de movimiento
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { key: "all", label: "Todos" },
                              { key: "income", label: "Entradas" },
                              { key: "expense", label: "Salidas" }
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => setTxTypeFilter(opt.key)}
                              className={`h-8 rounded-lg text-[11px] font-semibold border transition-colors ${
                                txTypeFilter === opt.key
                                  ? "bg-indigo-600 text-white border-indigo-600"
                                  : "bg-slate-50 dark:bg-zinc-800/70 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:border-indigo-300"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Pie del popover */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={resetTxFilters}
                          disabled={activeTxFiltersCount === 0}
                          className="text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 disabled:opacity-40"
                        >
                          Limpiar filtros
                        </button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setIsTxFiltersOpen(false)}
                          className="h-8 px-3.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                        >
                          Ver {filteredTransactions.length} resultado{filteredTransactions.length === 1 ? "" : "s"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400 tabular-nums">
                  {filteredTransactions.length} {filteredTransactions.length === 1 ? "registro" : "registros"}
                </span>
              </div>
            </div>

            {/* Chips compactos de filtros activos (solo visibles cuando hay algún filtro seleccionado) */}
            {activeTxFiltersCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {txMonthFilter !== "all" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 font-semibold">
                    <span>Mes: {txMonthFilter}</span>
                    <button
                      type="button"
                      onClick={() => setTxMonthFilter("all")}
                      aria-label="Quitar filtro de mes"
                      className="hover:text-indigo-950 dark:hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {txSubscriptionFilter !== "all" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-500/30 font-semibold">
                    <span>
                      Suscripción:{" "}
                      {txSubscriptionFilter === "solo_suscripcion"
                        ? "Solo Suscripciones"
                        : txSubscriptionFilter}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTxSubscriptionFilter("all")}
                      aria-label="Quitar filtro de suscripción"
                      className="hover:text-violet-950 dark:hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {txTypeFilter !== "all" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 font-semibold">
                    <span>Tipo: {txTypeFilter === "income" ? "Entradas" : "Salidas"}</span>
                    <button
                      type="button"
                      onClick={() => setTxTypeFilter("all")}
                      aria-label="Quitar filtro de tipo"
                      className="hover:text-slate-950 dark:hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={resetTxFilters}
                  className="text-[11px] font-semibold text-slate-500 hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400 ml-1 underline-offset-2 hover:underline"
                >
                  Limpiar todo
                </button>
              </div>
            )}

            {/* Mini Balance de Entradas, Salidas y Neto según filtros activos */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 tabular-nums">
              <div className="rounded-lg border border-emerald-200/70 dark:border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-500/5 px-3 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide truncate">Entradas confirmadas</span>
                <span className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">+{formatCurrency(filteredLedgerSummary.entradas)}</span>
              </div>
              <div className="rounded-lg border border-rose-200/70 dark:border-rose-500/20 bg-rose-50/50 dark:bg-rose-500/5 px-3 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wide truncate">Salidas / Gastos</span>
                <span className="text-xs sm:text-sm font-bold text-rose-700 dark:text-rose-400 whitespace-nowrap">-{formatCurrency(filteredLedgerSummary.salidas)}</span>
              </div>
              <div className="rounded-lg border border-indigo-200/70 dark:border-indigo-500/20 bg-indigo-50/50 dark:bg-indigo-500/5 px-3 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-400 uppercase tracking-wide truncate">Balance Neto</span>
                <span className={`text-xs sm:text-sm font-bold whitespace-nowrap ${filteredLedgerSummary.balance >= 0 ? "text-indigo-700 dark:text-indigo-300" : "text-rose-600 dark:text-rose-400"}`}>
                  {formatCurrency(filteredLedgerSummary.balance)}
                </span>
              </div>
            </div>
          </div>
          
          <div className="hidden lg:block">
            <Table
              wrapperClassName="relative w-full max-w-full max-h-[520px] overflow-y-auto overflow-x-hidden"
              className="w-full table-fixed"
            >
              <colgroup>
                <col className="w-[15%]" />
                <col className="w-[23%]" />
                <col className="w-[28%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[8%]" />
              </colgroup>
              <TableHeader className="sticky top-0 z-10 bg-slate-50 dark:bg-zinc-900 shadow-[0_1px_0_rgba(148,163,184,0.2)]">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-9 px-2 xl:px-3">ID / Fecha</TableHead>
                  <TableHead className="h-9 px-2 xl:px-3">Deportista / Entidad</TableHead>
                  <TableHead className="h-9 px-2 xl:px-3">Concepto / Soporte</TableHead>
                  <TableHead className="h-9 px-2 xl:px-3">Estado</TableHead>
                  <TableHead className="h-9 px-2 xl:px-3 text-right">Monto</TableHead>
                  <TableHead className="h-9 px-2 xl:px-3 text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-slate-500 dark:text-zinc-400">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-600 dark:text-indigo-400" />
                      Cargando finanzas...
                    </TableCell>
                  </TableRow>
                ) : filteredTransactions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-slate-500 dark:text-zinc-400">
                      No hay transacciones que coincidan con el filtro seleccionado.
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleTransactions.map((tx) => {
                    const athCount =
                      tx.type === "income" && tx.athlete
                        ? athleteTxCounts.get(tx.athlete.trim().toLowerCase()) || 1
                        : 0;
                    const receipts =
                      tx.receiptUrls && tx.receiptUrls.length > 0
                        ? tx.receiptUrls
                        : tx.receiptUrl
                        ? [tx.receiptUrl]
                        : [];
                    const isSub = isSubscriptionTx(tx);
                    return (
                      <TableRow key={tx.id}>
                        <TableCell className="py-2 px-2 xl:px-3 tabular-nums leading-tight">
                          <p className="font-semibold text-slate-900 dark:text-zinc-100 text-[11px] truncate" title={tx.txCode}>{tx.txCode || "TX"}</p>
                          <p className="text-[10px] text-slate-500 dark:text-zinc-400 truncate mt-0.5">{tx.date}</p>
                        </TableCell>
                        <TableCell className="py-2 px-2 xl:px-3 text-slate-900 dark:text-zinc-100 leading-tight">
                          <div className="min-w-0">
                            {tx.type === "income" ? (
                              <button
                                type="button"
                                onClick={() => setSearchQuery(tx.athlete)}
                                title={`${tx.athlete} — clic para filtrar todas sus fechas`}
                                className="block w-full text-left hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline transition-colors font-semibold text-xs truncate"
                              >
                                {tx.athlete}
                              </button>
                            ) : (
                              <span className="block font-semibold text-xs truncate" title={tx.athlete}>{tx.athlete}</span>
                            )}
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              {isSub && (
                                <span className="text-[9px] font-semibold px-1 py-0 rounded bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-500/20">
                                  Suscripción
                                </span>
                              )}
                              {tx.type === "expense" && (
                                <span className="text-[9px] font-semibold px-1 py-0 rounded bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200/70 dark:border-rose-500/20">
                                  Salida
                                </span>
                              )}
                              {athCount > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setSearchQuery(tx.athlete)}
                                  className="text-[9px] font-semibold px-1 py-0 rounded bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 tabular-nums"
                                >
                                  {athCount} fechas
                                </button>
                              )}
                              {tx.athleteDocument && (
                                <span className="text-[10px] text-slate-400 dark:text-zinc-500 tabular-nums truncate">
                                  {tx.athleteDocument}
                                </span>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-2 px-2 xl:px-3 text-slate-500 dark:text-zinc-400 leading-tight">
                          <p className="text-slate-700 dark:text-zinc-300 text-xs truncate" title={tx.concept}>
                            {isSub ? tx.concept.replace(/^Suscripción\s*•\s*/i, "") : tx.concept}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[10px]">
                            {tx.paymentMethod && (
                              <span className="text-slate-400 dark:text-zinc-500 shrink-0">{tx.paymentMethod}</span>
                            )}
                            {receipts.map((url, rIdx) => (
                              <a
                                key={`${tx.id}-rec-${rIdx}`}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                              >
                                <ExternalLink className="w-2.5 h-2.5" />
                                <span>{receipts.length > 1 ? `Soporte ${rIdx + 1}` : "Ver soporte"}</span>
                              </a>
                            ))}
                            {tx.payerName && (
                              <span className="text-slate-400 dark:text-zinc-500 truncate max-w-[140px]" title={`${tx.payerName}${tx.payerPhone ? ` (${tx.payerPhone})` : ""}`}>
                                • {tx.payerName}
                              </span>
                            )}
                          </div>
                          {tx.approvalNotes && (
                            <p className="text-[10px] text-amber-700 dark:text-amber-400/90 mt-0.5 truncate" title={tx.approvalNotes}>
                              Obs: {tx.approvalNotes}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="py-2 px-2 xl:px-3">
                          <div className="flex flex-col items-start gap-0.5">
                            <button onClick={() => handleToggleStatus(tx)} className="cursor-pointer max-w-full">
                              <Badge 
                                variant={
                                  tx.status === "completed"
                                    ? "success"
                                    : tx.status === "declined"
                                    ? "destructive"
                                    : "warning"
                                }
                                className={`text-[10px] px-1.5 py-0.5 whitespace-nowrap ${
                                  tx.status === "partial"
                                    ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20"
                                    : ""
                                }`}
                              >
                                {tx.type === "expense"
                                  ? tx.status === "completed"
                                    ? "Egreso Pagado"
                                    : "Pendiente"
                                  : tx.status === "completed"
                                  ? "Pago Completo"
                                  : tx.status === "partial"
                                  ? "Pago Parcial"
                                  : tx.status === "declined"
                                  ? "Rechazado"
                                  : "Pendiente"}
                              </Badge>
                            </button>
                            {tx.status === "partial" && Number(tx.remainingBalance || 0) > 0 && (
                              <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400 tabular-nums truncate">
                                Saldo: {formatCurrency(Number(tx.remainingBalance))}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className={`py-2 px-2 xl:px-3 text-right font-bold tabular-nums text-[11px] xl:text-xs whitespace-nowrap ${tx.type === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                          {tx.type === "income" ? "+" : "-"}{formatCurrency(tx.amount || 0)}
                        </TableCell>
                        <TableCell className="py-2 px-2 xl:px-3 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            {tx.type === "income" && tx.status === "pending" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openPendingTxApproval(tx, "full")}
                                  title="Aprobar pago completo"
                                  className="text-[10px] h-6 px-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 font-semibold"
                                >
                                  OK
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openPendingTxApproval(tx, "partial")}
                                  title="Aprobar abono parcial"
                                  className="text-[10px] h-6 px-1.5 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-500/10 font-semibold"
                                >
                                  Parc.
                                </Button>
                              </>
                            )}
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => setDeleteTarget({ id: tx.id, txCode: tx.txCode, concept: tx.concept, amount: tx.amount })}
                              className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 h-7 w-7 shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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

          {/* Vista Móvil / Tablet Libro Diario */}
          <div className="lg:hidden divide-y divide-slate-200 dark:divide-zinc-800 max-h-[560px] overflow-y-auto">
            {loading ? (
              <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">Cargando finanzas...</div>
            ) : filteredTransactions.length === 0 ? (
              <div className="p-8 text-center text-slate-500 dark:text-zinc-400 text-sm">No hay transacciones que coincidan con el filtro.</div>
            ) : (
              visibleTransactions.map((tx) => {
                const athCount =
                  tx.type === "income" && tx.athlete
                    ? athleteTxCounts.get(tx.athlete.trim().toLowerCase()) || 1
                    : 0;
                const receipts =
                  tx.receiptUrls && tx.receiptUrls.length > 0
                    ? tx.receiptUrls
                    : tx.receiptUrl
                    ? [tx.receiptUrl]
                    : [];
                const isSub = isSubscriptionTx(tx);
                return (
                  <div key={tx.id} className="p-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <p className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-zinc-100 break-words">{tx.athlete}</p>
                          {isSub && (
                            <span className="text-[9px] font-semibold px-1 py-0 rounded bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-500/20">
                              Suscripción
                            </span>
                          )}
                          {athCount > 1 && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery(tx.athlete)}
                              className="text-[9px] font-semibold px-1 py-0 rounded bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70"
                            >
                              {athCount} fechas
                            </button>
                          )}
                          {tx.type === "expense" && (
                            <span className="text-[9px] font-semibold px-1 py-0 rounded bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400">
                              Salida
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                          {tx.txCode || "TX"} • {tx.date}{tx.athleteDocument ? ` • ${tx.athleteDocument}` : ""}
                        </p>
                      </div>
                      <span className={`font-bold text-xs sm:text-sm font-mono tabular-nums whitespace-nowrap ${tx.type === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                        {tx.type === "income" ? "+" : "-"}{formatCurrency(tx.amount || 0)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-zinc-300 truncate" title={tx.concept}>
                      {tx.concept}
                      {tx.paymentMethod ? ` • ${tx.paymentMethod}` : ""}
                    </p>
                    {(receipts.length > 0 || tx.payerName || tx.approvalNotes) && (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
                        {receipts.map((url, rIdx) => (
                          <a
                            key={`${tx.id}-mrec-${rIdx}`}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{receipts.length > 1 ? `Soporte ${rIdx + 1}` : "Ver soporte"}</span>
                          </a>
                        ))}
                        {tx.payerName && (
                          <span className="text-slate-400 dark:text-zinc-500 truncate max-w-[200px]">
                            Pagador: {tx.payerName}
                          </span>
                        )}
                        {tx.approvalNotes && (
                          <span className="text-amber-700 dark:text-amber-400 break-words">
                            Obs: {tx.approvalNotes}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleToggleStatus(tx)} className="cursor-pointer">
                          <Badge
                            variant={
                              tx.status === "completed"
                                ? "success"
                                : tx.status === "declined"
                                ? "destructive"
                                : "warning"
                            }
                            className={`text-[10px] px-1.5 py-0.5 ${
                              tx.status === "partial"
                                ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20"
                                : ""
                            }`}
                          >
                            {tx.type === "expense"
                              ? tx.status === "completed"
                                ? "Egreso Pagado"
                                : "Pendiente"
                              : tx.status === "completed"
                              ? "Pago Completo"
                              : tx.status === "partial"
                              ? "Pago Parcial"
                              : tx.status === "declined"
                              ? "Rechazado"
                              : "Pendiente"}
                          </Badge>
                        </button>
                        {tx.status === "partial" && Number(tx.remainingBalance || 0) > 0 && (
                          <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            Saldo: {formatCurrency(Number(tx.remainingBalance))}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {tx.type === "income" && tx.status === "pending" && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openPendingTxApproval(tx, "full")}
                              className="text-[11px] h-7 px-2 text-emerald-600 font-semibold"
                            >
                              Completo
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openPendingTxApproval(tx, "partial")}
                              className="text-[11px] h-7 px-2 text-sky-600 font-semibold"
                            >
                              Parcial
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget({ id: tx.id, txCode: tx.txCode, concept: tx.concept, amount: tx.amount })}
                          className="text-slate-400 hover:text-rose-600 h-7 w-7"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Barra de paginación del Libro Diario */}
          {!loading && filteredTransactions.length > 0 && (
            <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-zinc-400 tabular-nums">
                Mostrando{" "}
                <strong className="text-slate-900 dark:text-zinc-100">
                  {(safeTxPage - 1) * txPageSize + 1}–{Math.min(safeTxPage * txPageSize, filteredTransactions.length)}
                </strong>{" "}
                de <strong className="text-slate-900 dark:text-zinc-100">{filteredTransactions.length}</strong> movimientos
              </span>
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  <span>Por pág.:</span>
                  <select
                    value={txPageSize}
                    onChange={(e) => setTxPageSize(Number(e.target.value))}
                    className="h-7 rounded-md border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 outline-none"
                  >
                    <option value={15}>15</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safeTxPage <= 1}
                    onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                    className="h-7 px-2 text-xs gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Anterior</span>
                  </Button>
                  <span className="px-2 text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                    {safeTxPage} / {txTotalPages}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safeTxPage >= txTotalPages}
                    onClick={() => setTxPage((p) => Math.min(txTotalPages, p + 1))}
                    className="h-7 px-2 text-xs gap-1"
                  >
                    <span className="hidden sm:inline">Siguiente</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Vista Previa de Mensaje de Cobro en Mora o Saldo Parcial (WhatsApp) */}
      {previewAthleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
                      {previewAthleteModal.financialStatus === "Pago parcial"
                        ? "Plantilla A: Saldo de Pago Parcial"
                        : "Plantilla B: Cobro de Mora Total"}
                    </h3>
                    <Badge variant={previewAthleteModal.financialStatus === "Pago parcial" ? "warning" : "destructive"} className="text-[10px]">
                      {previewAthleteModal.financialStatus === "Pago parcial"
                        ? "Cobro de Saldo Restante"
                        : "Cobro de Mensualidad en Mora"}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                    Destinatario: +{sanitizeColombianPhone(previewAthleteModal.phone) || "Sin número"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPreviewAthleteModal(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <pre className="agy-surface-subtle p-4 text-xs text-slate-800 dark:text-zinc-200 whitespace-pre-wrap font-sans leading-relaxed max-h-80 overflow-y-auto">
              {buildOverdueMessagePreview({
                nombres: previewAthleteModal.name,
                plan: previewAthleteModal.plan,
                valorPendiente: previewAthleteModal.valorPendiente,
                valorAbonado: previewAthleteModal.valorAbonado,
                esPagoParcial: previewAthleteModal.financialStatus === "Pago parcial",
                fechaVencimiento: previewAthleteModal.fechaVencimiento
              })}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
              {previewAthleteModal.financialStatus === "Pago parcial" ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = previewAthleteModal;
                    setPreviewAthleteModal(null);
                    openPartialPaymentConfigModal(target);
                  }}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  ✎ Modificar valor que falta por pagar
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Cambia a &ldquo;Pago parcial&rdquo; en la tabla si ya hizo un abono.
                </span>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewAthleteModal(null)}
                  className="text-xs"
                >
                  Cerrar
                </Button>
                <Button
                  size="sm"
                  disabled={sendingIndividualId === previewAthleteModal.id}
                  onClick={async () => {
                    const target = previewAthleteModal;
                    setPreviewAthleteModal(null);
                    await handleSendIndividualCobro(target);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar Ahora por Bot</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Configurar Pago Parcial (Cuánto abonó y cuánto falta por pagar) */}
      {partialPaymentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-xl w-full max-w-md p-6 relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  Configurar Pago Parcial
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium mt-0.5 tabular-nums">
                  {partialPaymentTarget.name} • {partialPaymentTarget.plan || "Plan Alfa"} (Total: {formatCurrency(partialPaymentForm.planTotal)})
                </p>
              </div>
              <button
                onClick={() => setPartialPaymentTarget(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePartialPaymentConfig} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 block mb-1">
                    Abono Realizado ($ COP)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    step="1000"
                    value={partialPaymentForm.valorAbonado}
                    onChange={(e) => {
                      const abonoVal = e.target.value;
                      const abonoNum = Math.max(0, Number(abonoVal) || 0);
                      const restante = Math.max(0, partialPaymentForm.planTotal - abonoNum);
                      setPartialPaymentForm({
                        ...partialPaymentForm,
                        valorAbonado: abonoVal,
                        valorPendiente: String(restante)
                      });
                    }}
                    className="font-bold text-sm tabular-nums"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-zinc-400">Lo que ya pagó el deportista</span>
                </div>

                <div>
                  <label className="text-xs font-semibold text-amber-600 dark:text-amber-400 block mb-1">
                    Falta por Pagar ($ COP) *
                  </label>
                  <Input
                    type="number"
                    required
                    min="1000"
                    step="1000"
                    value={partialPaymentForm.valorPendiente}
                    onChange={(e) => {
                      const faltaVal = e.target.value;
                      const faltaNum = Math.max(0, Number(faltaVal) || 0);
                      const abonoCalc = Math.max(0, partialPaymentForm.planTotal - faltaNum);
                      setPartialPaymentForm({
                        ...partialPaymentForm,
                        valorPendiente: faltaVal,
                        valorAbonado: String(abonoCalc)
                      });
                    }}
                    className="font-bold text-sm tabular-nums"
                  />
                  <span className="text-[10px] text-amber-600 dark:text-amber-400">Valor que cobrará el Bot de WhatsApp</span>
                </div>
              </div>

              <div className="rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/20 p-3 text-xs space-y-1">
                <p className="font-semibold text-amber-800 dark:text-amber-300">
                  El mensaje de WhatsApp se ajustará automáticamente:
                </p>
                <p className="text-slate-600 dark:text-zinc-300 tabular-nums">
                  Confirmará el abono de <strong>{formatCurrency(Number(partialPaymentForm.valorAbonado) || 0)}</strong> y cobrará únicamente el saldo restante de{" "}
                  <strong className="text-amber-700 dark:text-amber-400">{formatCurrency(Number(partialPaymentForm.valorPendiente) || 0)}</strong>.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPartialPaymentTarget(null)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="text-xs"
                >
                  {submitting ? "Guardando..." : "Guardar Pago Parcial"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Registrar Pago Rápido para un Deportista */}
      {selectedAthleteForPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-xl w-full max-w-md p-6 relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  Registrar Pago
                </h3>
                <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">{selectedAthleteForPayment.name}</p>
              </div>
              <button 
                onClick={() => setSelectedAthleteForPayment(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAthletePayment} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Monto Recibido ($ COP) *</label>
                <Input 
                  type="number"
                  required
                  value={athletePaymentData.amount}
                  onChange={(e) => setAthletePaymentData({ ...athletePaymentData, amount: e.target.value })}
                  className="font-bold text-base tabular-nums"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Concepto de Pago</label>
                <Input 
                  required
                  value={athletePaymentData.concept}
                  onChange={(e) => setAthletePaymentData({ ...athletePaymentData, concept: e.target.value })}
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Nuevo Estado</label>
                <select 
                  value={athletePaymentData.outcomeStatus}
                  onChange={(e) => setAthletePaymentData({ ...athletePaymentData, outcomeStatus: e.target.value as FinancialStatus })}
                  className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  <option value="Al día">Al día (Pago Total)</option>
                  <option value="Pago parcial">Pago parcial (Abono)</option>
                  <option value="En mora">En mora</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button type="button" variant="outline" onClick={() => setSelectedAthleteForPayment(null)} className="text-xs">
                  Cancelar
                </Button>
                <Button type="submit" disabled={submitting} className="text-xs">
                  {submitting ? "Guardando..." : "Confirmar Pago"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Eliminación de Transacción */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">¿Eliminar Transacción?</h3>
            <p className="text-sm text-slate-600 dark:text-zinc-300 tabular-nums">
              ¿Eliminar permanentemente <strong className="text-slate-900 dark:text-zinc-100">{deleteTarget.concept}</strong> ({formatCurrency(deleteTarget.amount)})?
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
              <Button variant="outline" onClick={() => setDeleteTarget(null)} className="text-xs">
                Cancelar
              </Button>
              <Button variant="destructive" disabled={isDeleting} onClick={handleConfirmDelete} className="text-xs">
                {isDeleting ? "Eliminando..." : "Eliminar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Registrar Movimiento General */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">Registrar Movimiento</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTransaction} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Tipo</label>
                  <select 
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="income">Ingreso (Cobro)</option>
                    <option value="expense">Gasto (Egreso)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Estado</label>
                  <select 
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="completed">Completado</option>
                    <option value="pending">Pendiente (Mora)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Deportista o Proveedor *</label>
                <Input 
                  required
                  placeholder="Ej: Carlos Ramírez" 
                  value={formData.athlete}
                  onChange={(e) => setFormData({ ...formData, athlete: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Monto ($ COP) *</label>
                  <Input 
                    type="number"
                    required
                    placeholder="150000" 
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Concepto</label>
                  <Input 
                    placeholder="Mensualidad" 
                    value={formData.concept}
                    onChange={(e) => setFormData({ ...formData, concept: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="text-xs">
                  Cancelar
                </Button>
                <Button type="submit" disabled={submitting} className="text-xs">
                  {submitting ? "Guardando..." : "Guardar"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edición Rápida de Deportista desde Cartera */}
      {editingAthleteInCartera && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                  Modificar Datos del Deportista
                </h3>
              </div>
              <button
                onClick={() => setEditingAthleteInCartera(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedAthleteFromCartera} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Nombre Completo *</label>
                  <Input
                    required
                    value={editAthleteForm.name}
                    onChange={(e) => setEditAthleteForm({ ...editAthleteForm, name: e.target.value })}
                    placeholder="Nombre del deportista"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Documento (TI / CC)</label>
                  <Input
                    value={editAthleteForm.documento}
                    onChange={(e) => setEditAthleteForm({ ...editAthleteForm, documento: e.target.value })}
                    placeholder="1093496820"
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Teléfono / WhatsApp</label>
                  <Input
                    value={editAthleteForm.phone}
                    onChange={(e) => setEditAthleteForm({ ...editAthleteForm, phone: e.target.value })}
                    placeholder="3001234567"
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Correo Electrónico</label>
                  <Input
                    type="email"
                    value={editAthleteForm.email}
                    onChange={(e) => setEditAthleteForm({ ...editAthleteForm, email: e.target.value })}
                    placeholder="correo@ejemplo.com"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Plan de Pago</label>
                  <select
                    value={editAthleteForm.plan}
                    onChange={(e) => setEditAthleteForm({ ...editAthleteForm, plan: e.target.value })}
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {PAYMENT_PLANS.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} (${p.prontoPagoPrice / 1000}k pronto pago)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Grupo</label>
                  <Input
                    value={editAthleteForm.group}
                    onChange={(e) => setEditAthleteForm({ ...editAthleteForm, group: e.target.value })}
                    placeholder="Iniciación Mixta / Tecnificación..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Estado Cartera</label>
                  <select
                    value={editAthleteForm.financialStatus}
                    onChange={(e) =>
                      setEditAthleteForm({
                        ...editAthleteForm,
                        financialStatus: e.target.value as FinancialStatus
                      })
                    }
                    className="w-full h-10 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="Al día">Al día</option>
                    <option value="Pago parcial">Pago parcial</option>
                    <option value="En mora">En mora</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Fecha Vencimiento</label>
                  <Input
                    type="date"
                    value={editAthleteForm.fechaVencimiento}
                    onChange={(e) =>
                      setEditAthleteForm({ ...editAthleteForm, fechaVencimiento: e.target.value })
                    }
                    className="tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block mb-1">Valor Pendiente ($)</label>
                  <Input
                    type="number"
                    min="0"
                    step="1000"
                    placeholder="Auto según plan"
                    value={editAthleteForm.valorPendiente}
                    onChange={(e) =>
                      setEditAthleteForm({ ...editAthleteForm, valorPendiente: e.target.value })
                    }
                    className="tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingAthleteInCartera(null)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="text-xs"
                >
                  {submitting ? "Guardando..." : "Guardar Cambios"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Aprobar Transacción Pendiente (Pago Completo vs Pago Parcial) */}
      {txApprovalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
                  Aprobar Pago Entrante
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {txApprovalTarget.athlete} • {txApprovalTarget.txCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTxApprovalTarget(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPendingTxApproval} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTxApprovalMode("full");
                    setTxApprovalForm((p) => ({
                      ...p,
                      receivedAmount: String(txApprovalTarget.amount || p.totalExpected),
                      remainingBalance: "0"
                    }));
                  }}
                  className={`p-3 rounded-xl border text-left text-xs transition-all ${
                    txApprovalMode === "full"
                      ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 font-bold text-emerald-800 dark:text-emerald-200"
                      : "border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400"
                  }`}
                >
                  Pago Completo
                  <span className="block text-[10px] font-normal mt-0.5 opacity-80">Queda Al día ($0)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTxApprovalMode("partial");
                    const total = Number(txApprovalForm.totalExpected) || 110000;
                    const half = Math.max(10000, Math.round((total - txApprovalForm.previousAbonado) / 2));
                    setTxApprovalForm((p) => ({
                      ...p,
                      receivedAmount: String(half),
                      remainingBalance: String(Math.max(0, total - p.previousAbonado - half))
                    }));
                  }}
                  className={`p-3 rounded-xl border text-left text-xs transition-all ${
                    txApprovalMode === "partial"
                      ? "border-sky-500 bg-sky-50 dark:bg-sky-500/15 font-bold text-sky-800 dark:text-sky-200"
                      : "border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400"
                  }`}
                >
                  Pago Parcial
                  <span className="block text-[10px] font-normal mt-0.5 opacity-80">Deja saldo restante</span>
                </button>
              </div>

              {txApprovalMode === "full" ? (
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                    Monto Recibido Completo (COP) *
                  </label>
                  <Input
                    type="number"
                    min="1"
                    required
                    value={txApprovalForm.receivedAmount}
                    onChange={(e) => setTxApprovalForm((p) => ({ ...p, receivedAmount: e.target.value, remainingBalance: "0" }))}
                    className="font-mono tabular-nums font-bold"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 block mb-1">Total</label>
                    <Input
                      type="number"
                      min="1"
                      value={txApprovalForm.totalExpected}
                      onChange={(e) => {
                        const t = Number(e.target.value) || 0;
                        const r = Number(txApprovalForm.receivedAmount) || 0;
                        setTxApprovalForm((p) => ({
                          ...p,
                          totalExpected: e.target.value,
                          remainingBalance: String(Math.max(0, t - p.previousAbonado - r))
                        }));
                      }}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 block mb-1">Abono *</label>
                    <Input
                      type="number"
                      min="1"
                      required
                      value={txApprovalForm.receivedAmount}
                      onChange={(e) => {
                        const r = Number(e.target.value) || 0;
                        const t = Number(txApprovalForm.totalExpected) || 0;
                        setTxApprovalForm((p) => ({
                          ...p,
                          receivedAmount: e.target.value,
                          remainingBalance: String(Math.max(0, t - p.previousAbonado - r))
                        }));
                      }}
                      className="font-mono text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 block mb-1">Saldo *</label>
                    <Input
                      type="number"
                      min="1"
                      required
                      value={txApprovalForm.remainingBalance}
                      onChange={(e) => setTxApprovalForm((p) => ({ ...p, remainingBalance: e.target.value }))}
                      className="font-mono text-xs font-bold"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-zinc-800">
                <Button type="button" variant="outline" onClick={() => setTxApprovalTarget(null)} className="text-xs">
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className={`text-xs text-white ${
                    txApprovalMode === "partial" ? "bg-sky-600 hover:bg-sky-500" : "bg-emerald-600 hover:bg-emerald-500"
                  }`}
                >
                  {submitting
                    ? "Guardando..."
                    : txApprovalMode === "partial"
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
