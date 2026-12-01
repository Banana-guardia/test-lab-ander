import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { db, sendPortalPaymentNotification } from "@/lib/firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { PAYMENT_PLANS, ENROLLMENT_LABEL, getPlanDetails } from "@/lib/plans";
import {
  DEFAULT_ENROLLMENT_WHATSAPP_PHONE,
  loadEnrollmentAlertConfig,
  formatEnrollmentPhoneDisplay,
  toWhatsAppE164
} from "@/lib/enrollmentSettings";
import { formatCurrency } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  User,
  MapPin,
  HeartPulse,
  Trophy,
  FileUp,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ShieldAlert,
  UploadCloud,
  FileCheck2,
  Sparkles,
  Activity,
  Camera,
  ClipboardCheck,
  Pencil,
  ShieldCheck,
  ArrowLeft,
  MessageCircle
} from "lucide-react";

/** Clases estandarizadas para diferenciar claramente los espacios de respuesta (inputs) de las preguntas (labels) */
const FIELD_LABEL_CLASS =
  "block text-sm font-bold text-slate-900 dark:text-slate-900 tracking-tight mb-1.5 leading-snug";
const FIELD_HELPER_CLASS = "text-xs text-slate-500 dark:text-slate-500 mb-2 leading-relaxed";
const FIELD_INPUT_BASE =
  "w-full rounded-xl bg-slate-50 dark:bg-slate-50 border-2 border-slate-300 dark:border-slate-300 text-slate-900 dark:text-slate-900 font-medium placeholder:text-slate-400 dark:placeholder:text-slate-400 placeholder:font-normal px-3.5 text-base sm:text-sm min-h-[46px] transition-all focus:bg-white dark:focus:bg-white focus:outline-none focus:border-indigo-600 dark:focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/15 hover:border-slate-400 dark:hover:border-slate-400 [color-scheme:light]";
const FIELD_INPUT_ERROR =
  "border-rose-500 dark:border-rose-500 bg-rose-50/60 dark:bg-rose-50/60 focus:border-rose-600 dark:focus:border-rose-600 focus:ring-rose-500/15";

/** Contenedor claro para cada pregunta del formulario */
function QuestionBlock({
  label,
  required = true,
  helper,
  error,
  action,
  children
}: {
  label: string;
  required?: boolean;
  helper?: string;
  error?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label className={FIELD_LABEL_CLASS}>
          <span>{label}</span>
          {required && <span className="text-rose-600 ml-1" aria-hidden="true">*</span>}
        </label>
        {action}
      </div>
      {helper && <p className={FIELD_HELPER_CLASS}>{helper}</p>}
      {children}
      {error && (
        <p className="text-xs font-semibold text-rose-600 pt-0.5">
          Este campo es obligatorio o requiere un valor válido.
        </p>
      )}
    </div>
  );
}

/** Tarjeta táctil y responsiva para adjuntar fotos o PDFs en móvil y escritorio */
function DocumentUploadCard({
  label,
  hint,
  file,
  accept,
  capture,
  accent = "purple",
  loadedLabel = "Archivo cargado",
  hasError = false,
  onFileChange,
  extraWarning
}: {
  label: string;
  hint?: string;
  file: File | null;
  accept: string;
  capture?: "environment" | "user";
  accent?: "purple" | "amber";
  loadedLabel?: string;
  hasError?: boolean;
  onFileChange: (nextFile: File | null) => void;
  extraWarning?: React.ReactNode;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const isAmber = accent === "amber";
  const borderClass = hasError
    ? "border-2 border-rose-400 bg-rose-50/40"
    : isAmber
    ? "border-2 border-amber-300 bg-amber-50/70"
    : "border-2 border-slate-200 bg-slate-50/85";
  const titleClass = isAmber ? "text-amber-950" : "text-slate-900";
  const btnClass = isAmber
    ? "bg-white text-amber-950 hover:bg-amber-100/70 border-2 border-amber-300 shadow-xs"
    : "bg-white text-slate-800 hover:border-indigo-500 hover:bg-indigo-50/40 border-2 border-slate-300 shadow-xs";

  return (
    <div className={`p-4 rounded-2xl space-y-2.5 transition-colors ${borderClass}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <label className={`text-sm font-bold flex items-start gap-2 leading-snug ${titleClass}`}>
          {accept === "image/*" ? (
            <Camera className={`w-4 h-4 shrink-0 mt-0.5 ${isAmber ? "text-amber-600" : "text-indigo-600"}`} />
          ) : (
            <UploadCloud className={`w-4 h-4 shrink-0 mt-0.5 ${isAmber ? "text-amber-600" : "text-indigo-600"}`} />
          )}
          <span>{label}</span>
        </label>
        {file && (
          <span className="text-[11px] text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full flex items-center gap-1 font-bold shrink-0">
            <FileCheck2 className="w-3.5 h-3.5" /> {loadedLabel}
          </span>
        )}
      </div>

      {hint && <p className="text-xs text-slate-600 leading-relaxed">{hint}</p>}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        {previewUrl && (
          <img
            src={previewUrl}
            alt={label}
            className="w-20 h-16 sm:w-16 sm:h-16 object-cover rounded-lg border-2 border-slate-200 shadow-xs shrink-0"
          />
        )}

        <label
          className={`flex-1 min-h-[46px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center sm:justify-start gap-2 cursor-pointer transition-colors active:scale-[0.99] ${btnClass}`}
        >
          <UploadCloud className="w-4 h-4 shrink-0 text-indigo-600" />
          <span className="truncate">
            {file ? `Cambiar archivo (${file.name})` : "Seleccionar foto / archivo o usar cámara"}
          </span>
          <input
            type="file"
            accept={accept}
            {...(capture ? { capture } : {})}
            onChange={(e) => onFileChange(e.target.files?.[0] || null)}
            className="sr-only"
          />
        </label>
      </div>

      {extraWarning}
    </div>
  );
}

export interface EnrollmentFormState {
  // 1. Datos Personales del Estudiante y Biométricos
  nombresCompletos: string;
  fechaNacimiento: string;
  edad: string;
  alturaCm: string;
  pesoKg: string;
  tipoDocumento: string;
  numeroDocumento: string;
  genero: string;

  // 2. Ubicación y Contacto
  localidad: string;
  barrio: string;
  direccion: string;
  telefonoContacto: string;
  nombresPadresAcudientes: string;

  // 3. Información Médica (¡CRÍTICO!)
  epsEstudiante: string;
  archivoCertificadoEps: File | null;
  alergias: string;

  // 4. Perfil Deportivo
  tallaIndumentaria: string;
  tallaSudadera: string;
  tiempoEntrenando: string;
  haPertenecidoAOtroClub: "Sí" | "No" | "";

  // 5. Documentación y Archivos
  archivoDocumentoFrente: File | null;
  archivoDocumentoReverso: File | null;
  archivoFotoTipoDocumento: File | null;
  archivoCartaLibertad: File | null;

  // 6. Selección de Plan (obligatorio, inicia vacío para evitar saltos)
  planAPagar: string;
}

const STEPS = [
  { id: 1, title: "Datos Personales", subtitle: "Identificación y datos biométricos", icon: User },
  { id: 2, title: "Ubicación y Contacto", subtitle: "Residencia y acudientes", icon: MapPin },
  { id: 3, title: "Información Médica", subtitle: "EPS obligatoria y alergias", icon: HeartPulse },
  { id: 4, title: "Perfil Deportivo", subtitle: "Talla, nivel y trayectoria", icon: Trophy },
  { id: 5, title: "Documentación", subtitle: "Soportes y archivos", icon: FileUp },
  { id: 6, title: "Selección de Plan", subtitle: "Elige tu mensualidad oficial (obligatorio)", icon: CreditCard },
  { id: 7, title: "Revisión y Envío", subtitle: "Verifica tus datos y confirma", icon: ClipboardCheck }
];

const LOCALIDADES_BOGOTA = [
  "Suba",
  "Usaquén",
  "Engativá",
  "Chapinero",
  "Barrios Unidos",
  "Teusaquillo",
  "Kennedy",
  "Fontibón",
  "Bosa",
  "Puente Aranda",
  "San Cristóbal",
  "Santa Fe",
  "Tunjuelito",
  "Antonio Nariño",
  "Los Mártires",
  "La Candelaria",
  "Rafael Uribe Uribe",
  "Ciudad Bolívar",
  "Usme",
  "Sumapaz",
  "Cundinamarca (Chía, Cota, Cajicá, Soacha, otro)"
];

const TALLAS_UNIFORME = [
  { value: "8", label: "Talla 8 (Infantil)" },
  { value: "10", label: "Talla 10 (Infantil)" },
  { value: "12", label: "Talla 12 (Infantil)" },
  { value: "14", label: "Talla 14 (Juvenil)" },
  { value: "16", label: "Talla 16 (Juvenil)" },
  { value: "XS", label: "XS (Adulto)" },
  { value: "S", label: "S (Adulto)" },
  { value: "M", label: "M (Adulto)" },
  { value: "L", label: "L (Adulto)" },
  { value: "XL", label: "XL (Adulto)" },
  { value: "XXL", label: "XXL (Adulto)" }
];

const TALLAS_SUDADERA = [
  { value: "8", label: "Talla 8 (Infantil)" },
  { value: "10", label: "Talla 10 (Infantil)" },
  { value: "12", label: "Talla 12 (Infantil)" },
  { value: "14", label: "Talla 14 (Juvenil)" },
  { value: "16", label: "Talla 16 (Juvenil)" },
  { value: "XS", label: "XS (Adulto)" },
  { value: "S", label: "S (Adulto)" },
  { value: "M", label: "M (Adulto)" },
  { value: "L", label: "L (Adulto)" },
  { value: "XL", label: "XL (Adulto)" },
  { value: "XXL", label: "XXL (Adulto)" }
];

const TIEMPO_ENTRENANDO_OPTIONS = [
  "0 a 6 meses (Iniciación)",
  "6 meses a 1.5 años (Fundamentación)",
  "1.5 a 2 años (Tecnificación)",
  "2.5 años o más (Selección)"
];

export default function EnrollmentWizard() {
  // Asegurar modo claro limpio y aislado en el formulario público, incluso si el navegador o el panel admin activó `html.dark`
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const hadDark = root.classList.contains("dark");
    if (hadDark) {
      root.classList.remove("dark");
    }
    return () => {
      if (hadDark) {
        root.classList.add("dark");
      }
    };
  }, []);

  const [currentStep, setCurrentStep] = useState<number>(1);
  const [returnToReviewAfterEdit, setReturnToReviewAfterEdit] = useState<boolean>(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [attemptedStep, setAttemptedStep] = useState<number | null>(null);
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submittedSuccess, setSubmittedSuccess] = useState<boolean>(false);
  const [enrollmentAlertPhone, setEnrollmentAlertPhone] = useState<string>(DEFAULT_ENROLLMENT_WHATSAPP_PHONE);
  const [enrollmentAlertUpdatedAt, setEnrollmentAlertUpdatedAt] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const refreshAlertPhone = () => {
      loadEnrollmentAlertConfig().then((cfg) => {
        if (!active) return;
        setEnrollmentAlertPhone(cfg.phone);
        setEnrollmentAlertUpdatedAt(cfg.updatedAt);
      });
    };
    refreshAlertPhone();
    window.addEventListener("soul-enrollment-config-updated", refreshAlertPhone);
    return () => {
      active = false;
      window.removeEventListener("soul-enrollment-config-updated", refreshAlertPhone);
    };
  }, []);

  const [form, setForm] = useState<EnrollmentFormState>({
    nombresCompletos: "",
    fechaNacimiento: "",
    edad: "",
    alturaCm: "",
    pesoKg: "",
    tipoDocumento: "TI",
    numeroDocumento: "",
    genero: "",
    localidad: "",
    barrio: "",
    direccion: "",
    telefonoContacto: "",
    nombresPadresAcudientes: "",
    epsEstudiante: "",
    archivoCertificadoEps: null,
    alergias: "",
    tallaIndumentaria: "",
    tallaSudadera: "",
    tiempoEntrenando: "",
    haPertenecidoAOtroClub: "",
    archivoDocumentoFrente: null,
    archivoDocumentoReverso: null,
    archivoFotoTipoDocumento: null,
    archivoCartaLibertad: null,
    // IMPORTANTE: inicia vacío para obligar al usuario a elegir su plan en el Paso 6
    planAPagar: ""
  });

  const calculateAgeFromBirthdate = (dateStr: string): string => {
    if (!dateStr) return "";
    const parts = dateStr.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return "";
    const [year, month, day] = parts;
    const today = new Date();
    let age = today.getFullYear() - year;
    const mDiff = today.getMonth() + 1 - month;
    if (mDiff < 0 || (mDiff === 0 && today.getDate() < day)) {
      age--;
    }
    return age >= 0 && age <= 110 ? String(age) : "";
  };

  const calculateBmi = (alturaCmStr: string, pesoKgStr: string): string | null => {
    const h = Number(alturaCmStr);
    const w = Number(pesoKgStr);
    if (!h || !w || h < 80 || h > 240 || w < 15 || w > 200) return null;
    const meters = h / 100;
    return (w / (meters * meters)).toFixed(1);
  };

  const computedBmi = calculateBmi(form.alturaCm, form.pesoKg);

  // Validación estricta de EPS: rechaza vacío o palabras que indiquen no afiliación
  const isEpsInvalid = (rawEps: string): boolean => {
    const clean = rawEps.trim().toLowerCase();
    if (!clean || clean.length < 2) return true;
    const forbiddenValues = ["ninguna", "no tiene", "no tengo", "sin eps", "no", "na", "n/a", "ninguno"];
    return forbiddenValues.includes(clean);
  };

  // Validar paso actual antes de avanzar
  const validateStep = (step: number): string | null => {
    if (step === 1) {
      if (!form.nombresCompletos.trim()) return "Ingresa los nombres y apellidos completos del estudiante.";
      if (!form.fechaNacimiento) return "Selecciona la fecha de nacimiento del estudiante.";
      if (!form.tipoDocumento) return "Selecciona el tipo de documento.";
      if (!form.numeroDocumento.trim()) return "Ingresa el número de documento de identidad.";
      if (!form.genero) return "Selecciona el género del estudiante.";
      const ageNum = Number(form.edad);
      if (!form.edad || isNaN(ageNum) || ageNum < 4 || ageNum > 99) {
        return "Ingresa una edad válida (entre 4 y 99 años).";
      }
      const heightNum = Number(form.alturaCm);
      if (!form.alturaCm || isNaN(heightNum) || heightNum < 80 || heightNum > 240) {
        return "Ingresa una altura válida en centímetros (entre 80 y 240 cm).";
      }
      const weightNum = Number(form.pesoKg);
      if (!form.pesoKg || isNaN(weightNum) || weightNum < 15 || weightNum > 200) {
        return "Ingresa un peso válido en kilogramos (entre 15 y 200 kg).";
      }
    }

    if (step === 2) {
      if (!form.localidad) return "Selecciona la localidad de residencia.";
      if (!form.barrio.trim()) return "Ingresa el barrio de residencia.";
      if (!form.direccion.trim()) return "Ingresa la dirección de residencia.";
      if (!form.telefonoContacto.trim() || form.telefonoContacto.replace(/\D/g, "").length < 10) {
        return "Ingresa un número de teléfono de contacto válido (mínimo 10 dígitos).";
      }
      if (!form.nombresPadresAcudientes.trim()) {
        return "Ingresa los nombres completos de los padres o acudientes.";
      }
    }

    if (step === 3) {
      if (isEpsInvalid(form.epsEstudiante)) {
        return "BLOQUEO DE SEGURIDAD MÉDICA: No se puede realizar la inscripción sin estar afiliado activamente a una EPS.";
      }
      if (!form.archivoCertificadoEps) {
        return "Debes adjuntar el certificado o soporte verificable de afiliación a tu EPS (PDF o imagen).";
      }
      if (!form.alergias.trim()) {
        return 'El campo de alergias es obligatorio. Si no tiene alergias, escribe "Ninguna".';
      }
    }

    if (step === 4) {
      if (!form.tallaIndumentaria) return "Selecciona la talla del uniforme (camiseta y pantaloneta).";
      if (!form.tallaSudadera) return "Selecciona la talla de la sudadera / buzo.";
      if (!form.tiempoEntrenando) return "Selecciona el tiempo entrenando voleibol.";
      if (!form.haPertenecidoAOtroClub) {
        return "Indica si el estudiante ha pertenecido a otro club anteriormente (Sí / No).";
      }
    }

    if (step === 5) {
      if (!form.archivoDocumentoFrente) {
        return "Debes adjuntar la foto de frente del documento de identidad.";
      }
      if (!form.archivoDocumentoReverso) {
        return "Debes adjuntar la foto de reverso del documento de identidad.";
      }
      if (!form.archivoFotoTipoDocumento) {
        return "Debes adjuntar la foto tipo documento actual.";
      }
      if (form.haPertenecidoAOtroClub === "Sí" && !form.archivoCartaLibertad) {
        return "Como perteneció a otro club, es obligatorio adjuntar la Carta de Libertad del club anterior.";
      }
    }

    if (step === 6) {
      if (!form.planAPagar || !getPlanDetails(form.planAPagar)) {
        return "Debes seleccionar obligatoriamente uno de los planes oficiales del club antes de continuar.";
      }
    }

    if (step === 7) {
      if (!form.planAPagar || !getPlanDetails(form.planAPagar)) {
        return "Falta seleccionar un plan oficial en el Paso 6.";
      }
      if (isEpsInvalid(form.epsEstudiante) || !form.archivoCertificadoEps) {
        return "Falta verificar la EPS y su certificado en el Paso 3.";
      }
      if (!consentAccepted) {
        return "Debes marcar la casilla de confirmación de veracidad y tratamiento de datos antes de enviar.";
      }
    }

    return null;
  };

  const scrollToTop = () => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleNextStep = () => {
    setAttemptedStep(currentStep);
    const errorMsg = validateStep(currentStep);
    if (errorMsg) {
      setStepError(errorMsg);
      return;
    }
    setStepError(null);
    setAttemptedStep(null);

    if (returnToReviewAfterEdit && currentStep < 7) {
      // Si venía editando desde el Paso 7 y ya tiene plan elegido, puede volver directo al resumen
      const allValidBefore7 = [1, 2, 3, 4, 5, 6].every((s) => !validateStep(s));
      if (allValidBefore7) {
        setReturnToReviewAfterEdit(false);
        setCurrentStep(7);
        scrollToTop();
        return;
      }
    }

    setCurrentStep((prev) => Math.min(STEPS.length, prev + 1));
    scrollToTop();
  };

  const handlePrevStep = () => {
    setStepError(null);
    setAttemptedStep(null);
    setReturnToReviewAfterEdit(false);
    setCurrentStep((prev) => Math.max(1, prev - 1));
    scrollToTop();
  };

  const handleEditSectionFromReview = (targetStep: number) => {
    setStepError(null);
    setAttemptedStep(null);
    setReturnToReviewAfterEdit(true);
    setCurrentStep(targetStep);
    scrollToTop();
  };

  const getNextButtonLabel = (step: number): string => {
    if (returnToReviewAfterEdit) {
      return "Guardar cambio y volver a Revisión";
    }
    switch (step) {
      case 1:
        return "Siguiente: Ubicación y Contacto";
      case 2:
        return "Siguiente: Información Médica";
      case 3:
        return "Siguiente: Perfil Deportivo";
      case 4:
        return "Siguiente: Documentación";
      case 5:
        return "Siguiente: Selección de Plan";
      case 6:
        return "Siguiente: Revisar y Confirmar";
      default:
        return "Siguiente";
    }
  };

  // Convierte un archivo de imagen o PDF ligero a DataURL comprimido para visualización en el panel
  const fileToSafeDataUrl = (file: File | null): Promise<string | null> => {
    return new Promise((resolve) => {
      if (!file) {
        resolve(null);
        return;
      }

      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            const maxDim = 650;
            let width = img.width;
            let height = img.height;
            if (width > height && width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, 0, 0, width, height);
              resolve(canvas.toDataURL("image/jpeg", 0.72));
            } else {
              resolve(null);
            }
          };
          img.onerror = () => resolve(null);
          img.src = String(ev.target?.result || "");
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
        return;
      }

      if (file.size <= 350 * 1024) {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(String(ev.target?.result || ""));
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      } else {
        resolve(null);
      }
    });
  };

  const handleSubmitEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();

    // Protección crítica: impedir envío si no está en el Paso 7 (evita saltarse Selección de Plan o Revisión)
    if (currentStep !== 7) {
      handleNextStep();
      return;
    }

    for (let s = 1; s <= 7; s++) {
      const err = validateStep(s);
      if (err) {
        setCurrentStep(s);
        setAttemptedStep(s);
        setStepError(err);
        scrollToTop();
        return;
      }
    }

    try {
      setSubmitting(true);
      setStepError(null);

      const [
        epsCertPreviewUrl,
        docFrentePreviewUrl,
        docReversoPreviewUrl,
        fotoPreviewUrl,
        cartaPreviewUrl
      ] = await Promise.all([
        fileToSafeDataUrl(form.archivoCertificadoEps),
        fileToSafeDataUrl(form.archivoDocumentoFrente),
        fileToSafeDataUrl(form.archivoDocumentoReverso),
        fileToSafeDataUrl(form.archivoFotoTipoDocumento),
        form.haPertenecidoAOtroClub === "Sí"
          ? fileToSafeDataUrl(form.archivoCartaLibertad)
          : Promise.resolve(null)
      ]);

      const solicitudId = `sol-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const solicitudPayload = {
        // 1. Datos Personales y Biométricos
        nombre: form.nombresCompletos.trim(),
        fecha_nacimiento: form.fechaNacimiento,
        edad: Number(form.edad),
        altura_cm: Number(form.alturaCm),
        peso_kg: Number(form.pesoKg),
        datos_biometricos: {
          edad: Number(form.edad),
          alturaCm: Number(form.alturaCm),
          pesoKg: Number(form.pesoKg),
          imc: computedBmi ? Number(computedBmi) : null
        },
        tipo_documento: form.tipoDocumento,
        documento: form.numeroDocumento.trim(),
        genero: form.genero,
        // 2. Ubicación y Contacto
        localidad: form.localidad,
        barrio: form.barrio.trim(),
        direccion: form.direccion.trim(),
        telefono: form.telefonoContacto.trim(),
        acudientes: form.nombresPadresAcudientes.trim(),
        // 3. Información Médica
        eps: form.epsEstudiante.trim(),
        alergias: form.alergias.trim(),
        // 4. Perfil Deportivo
        talla: form.tallaIndumentaria,
        tallaUniforme: form.tallaIndumentaria,
        tallaSudadera: form.tallaSudadera,
        experiencia: form.tiempoEntrenando,
        pertenecio_otro_club: form.haPertenecidoAOtroClub,
        // 5. Metadatos y Vistas Previas de Archivos Cargados
        archivos: {
          certificadoEpsNombre: form.archivoCertificadoEps?.name || null,
          certificadoEpsDataUrl: epsCertPreviewUrl,
          documentoIdentidadFrenteNombre: form.archivoDocumentoFrente?.name || null,
          documentoIdentidadFrenteDataUrl: docFrentePreviewUrl,
          documentoIdentidadReversoNombre: form.archivoDocumentoReverso?.name || null,
          documentoIdentidadReversoDataUrl: docReversoPreviewUrl,
          fotoTipoDocumentoNombre: form.archivoFotoTipoDocumento?.name || null,
          fotoTipoDocumentoDataUrl: fotoPreviewUrl,
          cartaLibertadNombre:
            form.haPertenecidoAOtroClub === "Sí"
              ? form.archivoCartaLibertad?.name || null
              : "No aplica",
          cartaLibertadDataUrl: cartaPreviewUrl
        },
        // 6 y 7. Plan y Consentimiento
        plan: form.planAPagar,
        consentimiento_datos_aceptado: true,
        consentimiento_fecha_iso: new Date().toISOString(),
        objetivo: `Inscripción Oficial - ${form.planAPagar}`,
        estado: "Nueva Solicitud",
        origen: "Formulario de Inscripción Paso a Paso",
        fecha_creacion_iso: new Date().toISOString()
      };

      let savedAnywhere = false;

      const solicitudRecord = {
        id: solicitudId,
        ...solicitudPayload,
        notify_whatsapp_phone: enrollmentAlertPhone,
        notify_whatsapp_updated_at: enrollmentAlertUpdatedAt
      };
      try {
        const stored: any[] = JSON.parse(localStorage.getItem("soul_local_solicitudes") || "[]");
        stored.unshift(solicitudRecord);
        localStorage.setItem("soul_local_solicitudes", JSON.stringify(stored));
        window.dispatchEvent(new Event("soul-solicitudes-updated"));
        try {
          const bc = new BroadcastChannel("soul-solicitudes");
          bc.postMessage({ type: "new-solicitud", solicitud: solicitudRecord });
          bc.close();
        } catch {}
        savedAnywhere = true;
      } catch {}

      void (async () => {
        try {
          const apiRes = await fetch("/api/solicitudes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(solicitudRecord)
          });
          if (!apiRes.ok) {
            throw new Error(`HTTP ${apiRes.status}`);
          }
        } catch {
          try {
            const lightweightRecord = {
              ...solicitudRecord,
              archivos: {
                ...solicitudRecord.archivos,
                certificadoEpsDataUrl: null,
                documentoIdentidadFrenteDataUrl: null,
                documentoIdentidadReversoDataUrl: null,
                fotoTipoDocumentoDataUrl: null,
                cartaLibertadDataUrl: null
              }
            };
            await fetch("/api/solicitudes", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(lightweightRecord)
            });
          } catch {}
        }
      })();
      savedAnywhere = true;

      void (async () => {
        try {
          await addDoc(collection(db, "solicitudes"), {
            ...solicitudPayload,
            fecha_creacion: serverTimestamp()
          });
        } catch (fsErr) {
          console.warn("Aviso Firestore al enviar inscripción (usando respaldo local/API):", fsErr);
        }
      })();

      if (!savedAnywhere) {
        throw new Error("No se pudo registrar la inscripción.");
      }

      await copyPlainAmountToClipboard(totalAmount);
      setSubmittedSuccess(true);
    } catch (err: any) {
      console.error("Error enviando inscripción:", err);
      setStepError(err?.message || "No se pudo registrar la inscripción en la base de datos.");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedPlanDetails = form.planAPagar ? getPlanDetails(form.planAPagar) : null;
  const totalAmount = selectedPlanDetails?.prontoPagoPrice || 95000;
  const [copiedAgain, setCopiedAgain] = useState<boolean>(false);
  const progressPercentage = Math.round((currentStep / STEPS.length) * 100);
  const showErrors = attemptedStep === currentStep;

  const copyPlainAmountToClipboard = async (rawAmount: number): Promise<boolean> => {
    const plainDigits = String(Math.round(Number(rawAmount) || 0)).replace(/[^0-9]/g, "");
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(plainDigits);
        return true;
      }
    } catch {}
    try {
      const textArea = document.createElement("textarea");
      textArea.value = plainDigits;
      textArea.setAttribute("readonly", "");
      textArea.style.position = "fixed";
      textArea.style.top = "-9999px";
      textArea.style.left = "-9999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      textArea.setSelectionRange(0, plainDigits.length);
      document.execCommand("copy");
      document.body.removeChild(textArea);
      return true;
    } catch {
      return false;
    }
  };

  if (submittedSuccess) {
    const whatsappNotifyMessage = [
      "🏐 *NUEVA INSCRIPCIÓN - SOUL VOLEY*",
      `👤 *Estudiante:* ${form.nombresCompletos} (${form.tipoDocumento} ${form.numeroDocumento})`,
      `📱 *Teléfono:* ${form.telefonoContacto}`,
      `📏 *Biometría:* ${form.edad} años | ${form.alturaCm} cm | ${form.pesoKg} kg${computedBmi ? ` | IMC ${computedBmi}` : ""}`,
      `👨‍👩‍👧 *Acudiente(s):* ${form.nombresPadresAcudientes}`,
      `🏥 *EPS:* ${form.epsEstudiante} | *Alergias:* ${form.alergias}`,
      `👕 *Tallas:* Uniforme ${form.tallaIndumentaria} | Sudadera/Buzo ${form.tallaSudadera}`,
      `📋 *Plan elegido:* ${form.planAPagar} (${formatCurrency(totalAmount)})`
    ].join("\n");
    const whatsappNotifyHref = `https://wa.me/${toWhatsAppE164(enrollmentAlertPhone)}?text=${encodeURIComponent(
      whatsappNotifyMessage
    )}`;

    return (
      <div className="max-w-2xl mx-auto py-4 sm:py-10 px-1 sm:px-4 [color-scheme:light]">
        <Card className="bg-white dark:bg-white border-2 border-slate-200 dark:border-slate-200 text-slate-900 dark:text-slate-900 shadow-lg shadow-slate-200/70 rounded-2xl sm:rounded-3xl">
          <CardContent className="p-5 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center mx-auto text-emerald-600">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <Badge className="bg-indigo-50 dark:bg-indigo-50 text-indigo-700 dark:text-indigo-700 border border-indigo-200 dark:border-indigo-200 font-bold text-xs">
                INSCRIPCIÓN REGISTRADA • CLUB DE VOLEIBOL SOUL
              </Badge>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                ¡Solicitud enviada! Valor copiado: {formatCurrency(totalAmount)}
              </h2>
              <p className="text-slate-600 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
                En la siguiente pantalla de <strong>Nequi / Wompi</strong>, solo mantén presionada la casilla del valor y selecciona{" "}
                <strong className="text-indigo-700 underline">Pegar</strong>.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs space-y-1.5 font-mono text-slate-700 break-words">
              <div>• Estudiante: {form.nombresCompletos} ({form.tipoDocumento} {form.numeroDocumento})</div>
              <div>• Datos Biométricos: {form.edad} años | Altura: {form.alturaCm} cm | Peso: {form.pesoKg} kg{computedBmi ? ` | IMC: ${computedBmi}` : ""}</div>
              <div>• Acudiente(s): {form.nombresPadresAcudientes}</div>
              <div>• EPS Verificada: {form.epsEstudiante} (Soporte: {form.archivoCertificadoEps?.name || "Adjunto"}) | Alergias: {form.alergias}</div>
              <div>• Documentos: Frente ({form.archivoDocumentoFrente?.name || "OK"}) · Reverso ({form.archivoDocumentoReverso?.name || "OK"}) · Foto ({form.archivoFotoTipoDocumento?.name || "OK"})</div>
              <div>• Plan Elegido: {form.planAPagar} — Valor en portapapeles: <strong className="text-emerald-700">{totalAmount}</strong></div>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-3 pt-2">
              <Button
                type="button"
                onClick={async () => {
                  const openedWindow = window.open("https://checkout.nequi.wompi.co/l/VPOS_1Bc0Ii", "_blank");
                  if (openedWindow) openedWindow.opener = null;
                  await copyPlainAmountToClipboard(totalAmount);
                  sendPortalPaymentNotification({
                    athleteName: form.nombresCompletos.trim() || "Nueva Inscripción",
                    amount: totalAmount,
                    concept: `Inscripción Oficial - ${form.planAPagar}`,
                    paymentMethod: "Nequi / Wompi (Inscripción por revisar)",
                    source: "enrollment_wizard"
                  }).catch(() => {});
                }}
                className="w-full sm:w-auto min-h-[46px] bg-indigo-600 dark:bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-700 text-white dark:text-white font-bold rounded-xl px-6 shadow-sm"
              >
                Continuar a Nequi / Wompi
              </Button>
              <a
                href={whatsappNotifyHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl px-5 shadow-sm transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Enviar aviso por WhatsApp ({formatEnrollmentPhoneDisplay(enrollmentAlertPhone)})</span>
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await copyPlainAmountToClipboard(totalAmount);
                  setCopiedAgain(true);
                }}
                className="w-full sm:w-auto min-h-[44px] bg-white dark:bg-white border-2 border-slate-300 dark:border-slate-300 text-slate-700 dark:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-100 hover:text-slate-900 dark:hover:text-slate-900 rounded-xl font-semibold"
              >
                {copiedAgain ? "¡Valor copiado de nuevo!" : "Copiar valor de nuevo"}
              </Button>
            </div>

            <div className="pt-2">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-700 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver a la página principal del club</span>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-3 sm:py-6 px-1 sm:px-4 space-y-5 sm:space-y-6 [color-scheme:light]">
      {/* Navegación puramente pública (aislada del panel administrativo) */}
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700 shadow-2xs transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver al sitio del club</span>
        </Link>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
          <ShieldCheck className="w-3.5 h-3.5" />
          Formulario público seguro
        </span>
      </div>

      {/* Encabezado Principal Corporativo */}
      <div className="text-center space-y-2 px-1">
        <div className="w-14 h-14 mx-auto rounded-full border-2 border-indigo-200 bg-white p-1 shadow-xs">
          <img src="/logo.png" alt="Club SOUL" className="w-full h-full object-contain rounded-full" />
        </div>
        <Badge className="bg-indigo-50 dark:bg-indigo-50 text-indigo-700 dark:text-indigo-700 border border-indigo-200 dark:border-indigo-200 text-[10px] sm:text-xs font-bold">
          <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 mr-1 inline" />
          REGISTRO OFICIAL DE DEPORTISTAS • SOUL VOLLEY CLUB
        </Badge>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
          Formulario de Inscripción de Deportistas
        </h1>
        <p className="text-slate-600 text-xs sm:text-sm max-w-xl mx-auto leading-relaxed">
          Completa los 7 pasos en orden. Puedes retroceder en cualquier momento sin perder tus datos y revisar todo antes de enviar.
        </p>
      </div>

      {/* Barra de Progreso y Stepper Interactivo (7 Pasos — Incluye Selección de Plan y Revisión Final) */}
      <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="font-extrabold text-indigo-700">
            Paso {currentStep} de {STEPS.length}: {STEPS[currentStep - 1].title}
          </span>
          <span className="font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full text-xs">
            {progressPercentage}% completado
          </span>
        </div>

        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-indigo-600 transition-all duration-300 rounded-full"
            style={{ width: `${progressPercentage}%` }}
          />
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 pt-0.5">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isActive = s.id === currentStep;
            const isDone = s.id < currentStep;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (s.id < currentStep) {
                    setStepError(null);
                    setAttemptedStep(null);
                    setReturnToReviewAfterEdit(false);
                    setCurrentStep(s.id);
                  }
                }}
                title={`${s.id}. ${s.title}`}
                className={`flex flex-col items-center justify-center min-h-[48px] p-1 sm:p-2 rounded-xl border-2 text-center transition-all ${
                  isActive
                    ? "bg-indigo-50 border-indigo-600 text-indigo-900 shadow-xs"
                    : isDone
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800 cursor-pointer hover:bg-emerald-100/80"
                    : "bg-slate-50 border-slate-200 text-slate-400 cursor-default"
                }`}
              >
                <div className="flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full text-xs font-bold mb-0.5">
                  {isDone ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Icon className="w-4 h-4" />}
                </div>
                <span className="text-[10px] font-bold leading-tight hidden md:block">{s.title}</span>
                <span className="text-[10px] font-bold md:hidden">{s.id}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Alerta de Error de Validación */}
      {stepError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border-2 border-rose-300 text-rose-950 flex items-start gap-3 animate-in fade-in slide-in-from-top-2 shadow-xs"
        >
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm font-semibold leading-relaxed">{stepError}</div>
        </div>
      )}

      {/* Contenedor Principal del Paso Actual */}
      <Card className="bg-white dark:bg-white border-2 border-slate-200 dark:border-slate-200 text-slate-900 dark:text-slate-900 shadow-md shadow-slate-200/60 rounded-2xl overflow-hidden">
        <CardHeader className="bg-slate-100/90 dark:bg-slate-100/90 border-b-2 border-slate-200 dark:border-slate-200 p-4 sm:p-6">
          <CardTitle className="text-lg sm:text-xl font-extrabold flex items-center gap-2.5 text-slate-900 dark:text-slate-900">
            {React.createElement(STEPS[currentStep - 1].icon, {
              className: "w-5 h-5 text-indigo-600 shrink-0"
            })}
            <span>
              Paso {currentStep}: {STEPS[currentStep - 1].title}
            </span>
          </CardTitle>
          <CardDescription className="text-slate-600 dark:text-slate-600 text-xs sm:text-sm font-medium mt-1">
            {STEPS[currentStep - 1].subtitle} — Los campos marcados con <span className="text-rose-600 font-bold">*</span> son obligatorios.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-5 sm:p-7">
          <form
            onSubmit={handleSubmitEnrollment}
            onKeyDown={(e) => {
              // Evitar que presionar Enter en pasos 1–6 salte la selección de plan o envíe antes de tiempo
              if (e.key === "Enter" && currentStep < 7) {
                const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
                if (targetTag !== "button" && targetTag !== "textarea") {
                  e.preventDefault();
                }
              }
            }}
            className="space-y-6"
          >
            {/* =========================================================
                PASO 1: DATOS PERSONALES DEL ESTUDIANTE
                ========================================================= */}
            {currentStep === 1 && (
              <div className="space-y-6 animate-in fade-in duration-200">
                <QuestionBlock
                  label="Nombres y Apellidos Completos del Estudiante"
                  helper="Tal como aparecen en el documento de identidad."
                  error={showErrors && !form.nombresCompletos.trim()}
                >
                  <Input
                    type="text"
                    placeholder="Ej. Valentina Torres Rodríguez"
                    value={form.nombresCompletos}
                    onChange={(e) => setForm({ ...form, nombresCompletos: e.target.value })}
                    className={`${FIELD_INPUT_BASE} ${
                      showErrors && !form.nombresCompletos.trim() ? FIELD_INPUT_ERROR : ""
                    }`}
                  />
                </QuestionBlock>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <QuestionBlock
                    label="Fecha de Nacimiento"
                    error={showErrors && !form.fechaNacimiento}
                  >
                    <Input
                      type="date"
                      value={form.fechaNacimiento}
                      onChange={(e) => {
                        const nextBirth = e.target.value;
                        const autoAge = calculateAgeFromBirthdate(nextBirth);
                        setForm({
                          ...form,
                          fechaNacimiento: nextBirth,
                          edad: autoAge || form.edad
                        });
                      }}
                      className={`${FIELD_INPUT_BASE} ${
                        showErrors && !form.fechaNacimiento ? FIELD_INPUT_ERROR : ""
                      }`}
                    />
                  </QuestionBlock>

                  <QuestionBlock
                    label="Género"
                    error={showErrors && !form.genero}
                  >
                    <select
                      value={form.genero}
                      onChange={(e) => setForm({ ...form, genero: e.target.value })}
                      className={`${FIELD_INPUT_BASE} ${
                        showErrors && !form.genero ? FIELD_INPUT_ERROR : ""
                      }`}
                    >
                      <option value="" disabled>
                        Selecciona una opción...
                      </option>
                      <option value="Femenino">Femenino</option>
                      <option value="Masculino">Masculino</option>
                      <option value="Otro / Prefiero no decir">Otro / Prefiero no decir</option>
                    </select>
                  </QuestionBlock>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <QuestionBlock label="Tipo de Documento">
                    <select
                      value={form.tipoDocumento}
                      onChange={(e) => setForm({ ...form, tipoDocumento: e.target.value })}
                      className={FIELD_INPUT_BASE}
                    >
                      <option value="TI">Tarjeta de Identidad (T.I.)</option>
                      <option value="CC">Cédula de Ciudadanía (C.C.)</option>
                      <option value="RC">Registro Civil (R.C.)</option>
                      <option value="CE">Cédula de Extranjería (C.E.)</option>
                      <option value="PA">Pasaporte (P.A.)</option>
                    </select>
                  </QuestionBlock>

                  <QuestionBlock
                    label="Número de Documento"
                    helper="Solo números, sin puntos ni espacios."
                    error={showErrors && !form.numeroDocumento.trim()}
                  >
                    <Input
                      type="text"
                      inputMode="numeric"
                      placeholder="Ej. 1023456789"
                      value={form.numeroDocumento}
                      onChange={(e) => setForm({ ...form, numeroDocumento: e.target.value })}
                      className={`${FIELD_INPUT_BASE} font-mono ${
                        showErrors && !form.numeroDocumento.trim() ? FIELD_INPUT_ERROR : ""
                      }`}
                    />
                  </QuestionBlock>
                </div>

                {/* Sección de Datos Biométricos */}
                <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/40 border-2 border-indigo-100 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-indigo-600" />
                      <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                        Datos Biométricos del Deportista
                      </span>
                    </div>
                    {computedBmi && (
                      <Badge className="bg-emerald-50 dark:bg-emerald-50 text-emerald-800 dark:text-emerald-800 border border-emerald-300 dark:border-emerald-300 text-xs font-mono font-bold">
                        IMC: {computedBmi} kg/m²
                      </Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <QuestionBlock
                      label="Edad (años)"
                      error={showErrors && (!form.edad || Number(form.edad) < 4 || Number(form.edad) > 99)}
                    >
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={4}
                        max={99}
                        placeholder="Ej. 15"
                        value={form.edad}
                        onChange={(e) => setForm({ ...form, edad: e.target.value })}
                        className={`${FIELD_INPUT_BASE} bg-white dark:bg-white font-mono ${
                          showErrors && (!form.edad || Number(form.edad) < 4 || Number(form.edad) > 99)
                            ? FIELD_INPUT_ERROR
                            : ""
                        }`}
                      />
                    </QuestionBlock>

                    <QuestionBlock
                      label="Altura (cm)"
                      error={showErrors && (!form.alturaCm || Number(form.alturaCm) < 80 || Number(form.alturaCm) > 240)}
                    >
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={80}
                        max={240}
                        placeholder="Ej. 168"
                        value={form.alturaCm}
                        onChange={(e) => setForm({ ...form, alturaCm: e.target.value })}
                        className={`${FIELD_INPUT_BASE} bg-white dark:bg-white font-mono ${
                          showErrors && (!form.alturaCm || Number(form.alturaCm) < 80 || Number(form.alturaCm) > 240)
                            ? FIELD_INPUT_ERROR
                            : ""
                        }`}
                      />
                    </QuestionBlock>

                    <QuestionBlock
                      label="Peso (kg)"
                      error={showErrors && (!form.pesoKg || Number(form.pesoKg) < 15 || Number(form.pesoKg) > 200)}
                    >
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min={15}
                        max={200}
                        placeholder="Ej. 60.5"
                        value={form.pesoKg}
                        onChange={(e) => setForm({ ...form, pesoKg: e.target.value })}
                        className={`${FIELD_INPUT_BASE} bg-white dark:bg-white font-mono ${
                          showErrors && (!form.pesoKg || Number(form.pesoKg) < 15 || Number(form.pesoKg) > 200)
                            ? FIELD_INPUT_ERROR
                            : ""
                        }`}
                      />
                    </QuestionBlock>
                  </div>
                </div>
              </div>
            )}

            {/* =========================================================
                PASO 2: UBICACIÓN Y CONTACTO
                ========================================================= */}
            {currentStep === 2 && (
              <div className="space-y-6 animate-in fade-in duration-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <QuestionBlock
                    label="Localidad de Residencia"
                    error={showErrors && !form.localidad}
                  >
                    <select
                      value={form.localidad}
                      onChange={(e) => setForm({ ...form, localidad: e.target.value })}
                      className={`${FIELD_INPUT_BASE} ${
                        showErrors && !form.localidad ? FIELD_INPUT_ERROR : ""
                      }`}
                    >
                      <option value="" disabled>
                        Selecciona tu localidad...
                      </option>
                      {LOCALIDADES_BOGOTA.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </QuestionBlock>

                  <QuestionBlock
                    label="Barrio"
                    error={showErrors && !form.barrio.trim()}
                  >
                    <Input
                      type="text"
                      placeholder="Ej. Country Sur, Restrepo, Ciudad Jardín..."
                      value={form.barrio}
                      onChange={(e) => setForm({ ...form, barrio: e.target.value })}
                      className={`${FIELD_INPUT_BASE} ${
                        showErrors && !form.barrio.trim() ? FIELD_INPUT_ERROR : ""
                      }`}
                    />
                  </QuestionBlock>
                </div>

                <QuestionBlock
                  label="Dirección de Residencia"
                  helper="Incluye número de casa, torre o apartamento si aplica."
                  error={showErrors && !form.direccion.trim()}
                >
                  <Input
                    type="text"
                    placeholder="Ej. Carrera 10C # 31-20 Sur, Apto 301"
                    value={form.direccion}
                    onChange={(e) => setForm({ ...form, direccion: e.target.value })}
                    className={`${FIELD_INPUT_BASE} ${
                      showErrors && !form.direccion.trim() ? FIELD_INPUT_ERROR : ""
                    }`}
                  />
                </QuestionBlock>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <QuestionBlock
                    label="Teléfono de Contacto / WhatsApp"
                    helper="Mínimo 10 dígitos para confirmaciones del club."
                    error={showErrors && form.telefonoContacto.replace(/\D/g, "").length < 10}
                  >
                    <Input
                      type="tel"
                      inputMode="tel"
                      placeholder="Ej. 300 123 4567"
                      value={form.telefonoContacto}
                      onChange={(e) => setForm({ ...form, telefonoContacto: e.target.value })}
                      className={`${FIELD_INPUT_BASE} font-mono ${
                        showErrors && form.telefonoContacto.replace(/\D/g, "").length < 10
                          ? FIELD_INPUT_ERROR
                          : ""
                      }`}
                    />
                  </QuestionBlock>

                  <QuestionBlock
                    label="Nombres Completos de los Padres o Acudientes"
                    helper="Si eres mayor de edad, indica tu contacto de emergencia."
                    error={showErrors && !form.nombresPadresAcudientes.trim()}
                  >
                    <Input
                      type="text"
                      placeholder="Ej. Carlos Torres y María Rodríguez"
                      value={form.nombresPadresAcudientes}
                      onChange={(e) =>
                        setForm({ ...form, nombresPadresAcudientes: e.target.value })
                      }
                      className={`${FIELD_INPUT_BASE} ${
                        showErrors && !form.nombresPadresAcudientes.trim() ? FIELD_INPUT_ERROR : ""
                      }`}
                    />
                  </QuestionBlock>
                </div>
              </div>
            )}

            {/* =========================================================
                PASO 3: INFORMACIÓN MÉDICA (¡CRÍTICO!)
                ========================================================= */}
            {currentStep === 3 && (
              <div className="space-y-6 animate-in fade-in duration-200">
                <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 flex items-start gap-3">
                  <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs sm:text-sm leading-relaxed">
                    <p className="font-extrabold text-amber-950 uppercase tracking-wide text-xs">
                      Requisito Médico Obligatorio — Afiliación a EPS
                    </p>
                    <p>
                      Por normativa deportiva y seguridad del deportista,{" "}
                      <strong className="underline">
                        NO se puede realizar la inscripción sin estar afiliado activamente a una EPS
                      </strong>
                      .
                    </p>
                  </div>
                </div>

                <QuestionBlock
                  label="EPS Activa del Estudiante"
                  helper="Escribe o selecciona la EPS donde se encuentra afiliado el estudiante."
                  error={showErrors && isEpsInvalid(form.epsEstudiante)}
                >
                  <Input
                    type="text"
                    list="colombia-eps-list"
                    placeholder="Ej. Sanitas, Sura, Compensar, Famisanar, Salud Total, Nueva EPS..."
                    value={form.epsEstudiante}
                    onChange={(e) => setForm({ ...form, epsEstudiante: e.target.value })}
                    className={`${FIELD_INPUT_BASE} ${
                      (form.epsEstudiante || showErrors) && isEpsInvalid(form.epsEstudiante)
                        ? FIELD_INPUT_ERROR
                        : ""
                    }`}
                  />
                  <datalist id="colombia-eps-list">
                    <option value="EPS Sanitas" />
                    <option value="EPS Sura" />
                    <option value="Compensar EPS" />
                    <option value="Famisanar" />
                    <option value="Salud Total EPS" />
                    <option value="Nueva EPS" />
                    <option value="Aliansalud EPS" />
                    <option value="Coosalud" />
                    <option value="Capital Salud" />
                  </datalist>
                </QuestionBlock>

                <DocumentUploadCard
                  label="Certificado o Soporte Verificable de Afiliación a EPS / ADRES (PDF, JPG o PNG) *"
                  hint="Adjunta el certificado vigente de tu EPS o captura de consulta ADRES."
                  file={form.archivoCertificadoEps}
                  accept=".pdf,image/*"
                  accent="amber"
                  loadedLabel="Soporte cargado"
                  hasError={showErrors && !form.archivoCertificadoEps}
                  onFileChange={(file) => setForm({ ...form, archivoCertificadoEps: file })}
                  extraWarning={
                    form.archivoCertificadoEps &&
                    form.archivoCertificadoEps.type === "application/pdf" &&
                    form.archivoCertificadoEps.size > 350 * 1024 ? (
                      <p className="text-xs text-amber-800 font-medium">
                        ⚠️ Este PDF supera 350 KB; el nombre quedará registrado, pero si deseas vista previa directa en el panel te recomendamos subir captura en JPG/PNG.
                      </p>
                    ) : null
                  }
                />

                <QuestionBlock
                  label="Alergias o Condiciones Médicas"
                  helper='Si el deportista no presenta alergias ni condiciones médicas, escribe "Ninguna".'
                  error={showErrors && !form.alergias.trim()}
                  action={
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, alergias: "Ninguna" })}
                      className="text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1 rounded-lg transition-colors"
                    >
                      Escribir &ldquo;Ninguna&rdquo;
                    </button>
                  }
                >
                  <Input
                    type="text"
                    placeholder='Ej. Ninguna (o especifica alergia a medicamentos / alimentos)'
                    value={form.alergias}
                    onChange={(e) => setForm({ ...form, alergias: e.target.value })}
                    className={`${FIELD_INPUT_BASE} ${
                      showErrors && !form.alergias.trim() ? FIELD_INPUT_ERROR : ""
                    }`}
                  />
                </QuestionBlock>
              </div>
            )}

            {/* =========================================================
                PASO 4: PERFIL DEPORTIVO
                ========================================================= */}
            {currentStep === 4 && (
              <div className="space-y-6 animate-in fade-in duration-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <QuestionBlock
                    label="Talla de Uniforme (Camiseta y Pantaloneta)"
                    helper="Tallas infantiles/juveniles (8 a 16) y adulto (XS a XXL)."
                    error={showErrors && !form.tallaIndumentaria}
                  >
                    <select
                      value={form.tallaIndumentaria}
                      onChange={(e) => setForm({ ...form, tallaIndumentaria: e.target.value })}
                      className={`${FIELD_INPUT_BASE} ${
                        showErrors && !form.tallaIndumentaria ? FIELD_INPUT_ERROR : ""
                      }`}
                    >
                      <option value="" disabled>
                        Selecciona la talla de uniforme...
                      </option>
                      {TALLAS_UNIFORME.map((talla) => (
                        <option key={talla.value} value={talla.value}>
                          {talla.label}
                        </option>
                      ))}
                    </select>
                  </QuestionBlock>

                  <QuestionBlock
                    label="Talla de Sudadera / Buzo"
                    helper="Selecciona la talla para sudadera, buzo o chaqueta oficial."
                    error={showErrors && !form.tallaSudadera}
                  >
                    <select
                      value={form.tallaSudadera}
                      onChange={(e) => setForm({ ...form, tallaSudadera: e.target.value })}
                      className={`${FIELD_INPUT_BASE} ${
                        showErrors && !form.tallaSudadera ? FIELD_INPUT_ERROR : ""
                      }`}
                    >
                      <option value="" disabled>
                        Selecciona la talla de sudadera / buzo...
                      </option>
                      {TALLAS_SUDADERA.map((talla) => (
                        <option key={talla.value} value={talla.value}>
                          {talla.label}
                        </option>
                      ))}
                    </select>
                  </QuestionBlock>
                </div>

                <QuestionBlock
                  label="Tiempo Entrenando Voleibol"
                  error={showErrors && !form.tiempoEntrenando}
                >
                  <select
                    value={form.tiempoEntrenando}
                    onChange={(e) => setForm({ ...form, tiempoEntrenando: e.target.value })}
                    className={`${FIELD_INPUT_BASE} ${
                      showErrors && !form.tiempoEntrenando ? FIELD_INPUT_ERROR : ""
                    }`}
                  >
                    <option value="" disabled>
                      Selecciona tu nivel de experiencia...
                    </option>
                    {TIEMPO_ENTRENANDO_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </QuestionBlock>

                <QuestionBlock
                  label="¿Ha pertenecido a otro club de voleibol anteriormente?"
                  error={showErrors && !form.haPertenecidoAOtroClub}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {(["Sí", "No"] as const).map((opcion) => {
                      const active = form.haPertenecidoAOtroClub === opcion;
                      return (
                        <button
                          key={opcion}
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              haPertenecidoAOtroClub: opcion,
                              archivoCartaLibertad:
                                opcion === "No" ? null : form.archivoCartaLibertad
                            })
                          }
                          className={`min-h-[52px] p-3.5 rounded-xl border-2 text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                            active
                              ? "bg-indigo-50 border-indigo-600 text-indigo-900 shadow-xs ring-2 ring-indigo-500/20"
                              : "bg-slate-50 border-slate-300 text-slate-700 hover:bg-white hover:border-indigo-400"
                          }`}
                        >
                          <span>{opcion === "Sí" ? "✅ Sí, pertenecí a otro club" : "❌ No, es mi primer club"}</span>
                        </button>
                      );
                    })}
                  </div>
                  {form.haPertenecidoAOtroClub === "Sí" && (
                    <p className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5 mt-2.5 font-medium">
                      ℹ️ En el siguiente paso te solicitaremos adjuntar la <strong>Carta de Libertad</strong> de tu club anterior.
                    </p>
                  )}
                </QuestionBlock>
              </div>
            )}

            {/* =========================================================
                PASO 5: DOCUMENTACIÓN Y ARCHIVOS
                ========================================================= */}
            {currentStep === 5 && (
              <div className="space-y-5 animate-in fade-in duration-200">
                <p className="text-xs sm:text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3.5 leading-relaxed">
                  Si estás en celular, puedes tomar la foto directamente con la cámara o elegirla de tu galería. Todos los soportes marcados con <strong className="text-rose-600">*</strong> son obligatorios.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <DocumentUploadCard
                    label="1. Foto de Frente del Documento de Identidad *"
                    hint="Parte frontal legible donde se vea foto, nombre y número."
                    file={form.archivoDocumentoFrente}
                    accept="image/*,.pdf"
                    loadedLabel="Frente cargado"
                    hasError={showErrors && !form.archivoDocumentoFrente}
                    onFileChange={(file) => setForm({ ...form, archivoDocumentoFrente: file })}
                  />

                  <DocumentUploadCard
                    label="2. Foto de Reverso del Documento de Identidad *"
                    hint="Parte trasera legible (código de barras y fechas)."
                    file={form.archivoDocumentoReverso}
                    accept="image/*,.pdf"
                    loadedLabel="Reverso cargado"
                    hasError={showErrors && !form.archivoDocumentoReverso}
                    onFileChange={(file) => setForm({ ...form, archivoDocumentoReverso: file })}
                  />
                </div>

                <DocumentUploadCard
                  label="3. Foto Tipo Documento Actual (JPG o PNG) *"
                  hint="Fotografía reciente del rostro de frente, fondo claro y buena iluminación."
                  file={form.archivoFotoTipoDocumento}
                  accept="image/*"
                  loadedLabel="Foto cargada"
                  hasError={showErrors && !form.archivoFotoTipoDocumento}
                  onFileChange={(file) => setForm({ ...form, archivoFotoTipoDocumento: file })}
                />

                {form.haPertenecidoAOtroClub === "Sí" && (
                  <div className="animate-in fade-in duration-200">
                    <DocumentUploadCard
                      label="4. Carta de Libertad del Club Anterior (Obligatorio por traslado) *"
                      hint="Adjunta el documento firmado de paz y salvo o carta de libertad de tu club previo."
                      file={form.archivoCartaLibertad}
                      accept=".pdf,image/*"
                      accent="amber"
                      loadedLabel="Carta cargada"
                      hasError={showErrors && !form.archivoCartaLibertad}
                      onFileChange={(file) => setForm({ ...form, archivoCartaLibertad: file })}
                    />
                  </div>
                )}
              </div>
            )}

            {/* =========================================================
                PASO 6: SELECCIÓN OBLIGATORIA DE PLAN (SIN PRESELECCIÓN)
                ========================================================= */}
            {currentStep === 6 && (
              <div className="space-y-5 animate-in fade-in duration-200">
                <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs sm:text-sm text-indigo-950 space-y-1">
                  <p className="font-bold">Selecciona tu plan mensual oficial para continuar:</p>
                  <p className="text-indigo-800/90 text-xs">
                    ✨ {ENROLLMENT_LABEL}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {PAYMENT_PLANS.map((plan) => {
                    const isSelected = form.planAPagar === plan.name;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => {
                          setForm({ ...form, planAPagar: plan.name });
                          setStepError(null);
                        }}
                        className={`text-left p-4 rounded-2xl border-2 transition-all space-y-2.5 relative ${
                          isSelected
                            ? "bg-indigo-50/90 border-indigo-600 ring-4 ring-indigo-500/15 shadow-sm"
                            : "bg-slate-50/80 border-slate-300 hover:bg-white hover:border-indigo-400"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-base font-extrabold text-slate-900">{plan.name}</p>
                            <p className="text-xs font-bold text-indigo-700">{plan.classesLabel}</p>
                          </div>
                          <div
                            className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected
                                ? "bg-indigo-600 border-indigo-600 text-white"
                                : "bg-white border-slate-300"
                            }`}
                          >
                            {isSelected && <CheckCircle2 className="w-4 h-4" />}
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 leading-relaxed">
                          {plan.tagline} • <span className="font-semibold text-slate-700">{plan.scope}</span>
                        </p>

                        <div className="pt-2 border-t border-slate-200/80 flex items-baseline justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                              Pronto Pago (hasta día 5)
                            </span>
                            <span className="text-lg font-extrabold font-mono text-emerald-700">
                              {formatCurrency(plan.prontoPagoPrice)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                              Tarifa normal
                            </span>
                            <span className="text-sm font-bold font-mono text-slate-700">
                              {formatCurrency(plan.normalPrice)}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {!form.planAPagar && (
                  <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                    ⚠️ Debes hacer clic sobre uno de los planes oficiales arriba para habilitar el paso final de revisión.
                  </p>
                )}
              </div>
            )}

            {/* =========================================================
                PASO 7: REVISIÓN FINAL, OPCIÓN DE EDITAR Y CONSENTIMIENTO
                ========================================================= */}
            {currentStep === 7 && (
              <div className="space-y-5 animate-in fade-in duration-200">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Revisa cuidadosamente todos los datos registrados. Si necesitas corregir algo, haz clic en <strong>Editar</strong> en cualquier bloque; tus demás datos se conservarán intactos.
                </p>

                <div className="space-y-3.5">
                  {/* Bloque 1: Datos Personales */}
                  <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5" /> 1. Datos Personales
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditSectionFromReview(1)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                      >
                        <Pencil className="w-3 h-3" /> Editar
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                      <div><strong>Estudiante:</strong> {form.nombresCompletos}</div>
                      <div><strong>Documento:</strong> {form.tipoDocumento} {form.numeroDocumento}</div>
                      <div><strong>Nacimiento / Edad:</strong> {form.fechaNacimiento} ({form.edad} años)</div>
                      <div><strong>Género:</strong> {form.genero}</div>
                      <div className="sm:col-span-2">
                        <strong>Biometría:</strong> Altura {form.alturaCm} cm • Peso {form.pesoKg} kg
                        {computedBmi ? ` • IMC ${computedBmi} kg/m²` : ""}
                      </div>
                    </div>
                  </div>

                  {/* Bloque 2: Ubicación y Contacto */}
                  <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" /> 2. Ubicación y Contacto
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditSectionFromReview(2)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                      >
                        <Pencil className="w-3 h-3" /> Editar
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                      <div><strong>Localidad / Barrio:</strong> {form.localidad} — {form.barrio}</div>
                      <div><strong>Dirección:</strong> {form.direccion}</div>
                      <div><strong>Teléfono / WhatsApp:</strong> {form.telefonoContacto}</div>
                      <div><strong>Acudientes:</strong> {form.nombresPadresAcudientes}</div>
                    </div>
                  </div>

                  {/* Bloque 3 y 4: Salud y Perfil Deportivo */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                          <HeartPulse className="w-3.5 h-3.5" /> 3. Salud / EPS
                        </span>
                        <button
                          type="button"
                          onClick={() => handleEditSectionFromReview(3)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                        >
                          <Pencil className="w-3 h-3" /> Editar
                        </button>
                      </div>
                      <div className="space-y-1 text-xs text-slate-700">
                        <div><strong>EPS Activa:</strong> <span className="text-emerald-700 font-bold">{form.epsEstudiante}</span></div>
                        <div><strong>Soporte EPS:</strong> {form.archivoCertificadoEps?.name || "Adjunto"}</div>
                        <div><strong>Alergias:</strong> {form.alergias}</div>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                          <Trophy className="w-3.5 h-3.5" /> 4. Perfil Deportivo
                        </span>
                        <button
                          type="button"
                          onClick={() => handleEditSectionFromReview(4)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                        >
                          <Pencil className="w-3 h-3" /> Editar
                        </button>
                      </div>
                      <div className="space-y-1 text-xs text-slate-700">
                        <div><strong>Talla uniforme:</strong> {form.tallaIndumentaria}</div>
                        <div><strong>Talla sudadera / buzo:</strong> {form.tallaSudadera}</div>
                        <div><strong>Experiencia:</strong> {form.tiempoEntrenando}</div>
                        <div><strong>Otro club anterior:</strong> {form.haPertenecidoAOtroClub}</div>
                      </div>
                    </div>
                  </div>

                  {/* Bloque 5: Documentación */}
                  <div className="p-4 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                        <FileUp className="w-3.5 h-3.5" /> 5. Documentación Adjunta
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditSectionFromReview(5)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                      >
                        <Pencil className="w-3 h-3" /> Editar
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                      <div><strong>Doc. Frente:</strong> {form.archivoDocumentoFrente?.name || "Cargado"}</div>
                      <div><strong>Doc. Reverso:</strong> {form.archivoDocumentoReverso?.name || "Cargado"}</div>
                      <div><strong>Foto documento:</strong> {form.archivoFotoTipoDocumento?.name || "Cargado"}</div>
                      {form.haPertenecidoAOtroClub === "Sí" && (
                        <div><strong>Carta Libertad:</strong> {form.archivoCartaLibertad?.name || "Cargado"}</div>
                      )}
                    </div>
                  </div>

                  {/* Bloque 6: Plan Seleccionado */}
                  <div className="p-4 rounded-2xl bg-indigo-50/80 border-2 border-indigo-300 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-indigo-200 pb-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5" /> 6. Plan Seleccionado
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditSectionFromReview(6)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-indigo-800 hover:underline"
                      >
                        <Pencil className="w-3 h-3" /> Cambiar Plan
                      </button>
                    </div>
                    {selectedPlanDetails ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                        <div>
                          <p className="font-extrabold text-slate-900">
                            {selectedPlanDetails.name} ({selectedPlanDetails.classesLabel})
                          </p>
                          <p className="text-xs text-slate-600">{selectedPlanDetails.tagline}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-extrabold text-emerald-700 text-base">
                            {formatCurrency(selectedPlanDetails.prontoPagoPrice)} COP
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Normal: {formatCurrency(selectedPlanDetails.normalPrice)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs font-bold text-rose-700">No has seleccionado ningún plan.</p>
                    )}
                  </div>
                </div>

                {/* Checkbox Obligatorio de Veracidad y Consentimiento de Tratamiento de Datos */}
                <label
                  className={`flex items-start gap-3 p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                    consentAccepted
                      ? "bg-emerald-50/80 border-emerald-500 text-emerald-950"
                      : "bg-amber-50/60 border-amber-300 text-slate-900 hover:border-indigo-400"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => {
                      setConsentAccepted(e.target.checked);
                      if (e.target.checked) setStepError(null);
                    }}
                    className="w-5 h-5 mt-0.5 rounded border-slate-400 accent-indigo-600 bg-white text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                  />
                  <div className="space-y-1 text-xs sm:text-sm leading-relaxed">
                    <span className="font-bold block">
                      Confirmo que los datos ingresados son verdaderos y acepto los términos y la política de tratamiento de datos personales del Club de Voleibol SOUL. *
                    </span>
                    <span className="text-xs text-slate-600 block">
                      Esta confirmación es obligatoria para registrar tu solicitud ante la coordinación deportiva.
                    </span>
                  </div>
                </label>
              </div>
            )}

            {/* Barra Inferior de Botones de Navegación ("Anterior / Volver", "Siguiente", "Enviar") */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-5 border-t-2 border-slate-200">
              {currentStep > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePrevStep}
                  className="w-full sm:w-auto min-h-[46px] bg-white dark:bg-white border-2 border-slate-300 dark:border-slate-300 text-slate-800 dark:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-100 hover:text-slate-900 dark:hover:text-slate-900 rounded-xl text-sm font-bold px-5 gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Anterior / Volver</span>
                </Button>
              ) : (
                <div className="hidden sm:block" />
              )}

              {currentStep < STEPS.length ? (
                <Button
                  type="button"
                  onClick={handleNextStep}
                  disabled={
                    (currentStep === 3 && isEpsInvalid(form.epsEstudiante)) ||
                    (currentStep === 6 && !form.planAPagar)
                  }
                  className="w-full sm:w-auto min-h-[48px] bg-indigo-600 dark:bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-700 disabled:opacity-50 text-white dark:text-white font-bold rounded-xl text-sm px-6 gap-1.5 sm:ml-auto shadow-sm"
                >
                  <span>{getNextButtonLabel(currentStep)}</span>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={submitting || !consentAccepted || !form.planAPagar || isEpsInvalid(form.epsEstudiante)}
                  className="w-full sm:w-auto min-h-[48px] bg-emerald-600 dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-700 disabled:opacity-50 text-white dark:text-white font-extrabold rounded-xl text-sm px-6 py-2.5 shadow-sm sm:ml-auto gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {submitting
                      ? "Enviando Inscripción..."
                      : `Confirmar y Enviar Inscripción (${form.planAPagar || "Sin plan"})`}
                  </span>
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
