import { db } from "@/lib/firebase";
import { collection, doc, getDocs, addDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { clubAthletesData } from "@/lib/clubAthletesData";
import { OFFICIAL_CLUB_GROUPS } from "@/lib/clubCategories";

export const initialAthletes = clubAthletesData;

export const initialGroups = OFFICIAL_CLUB_GROUPS;

export const initialCoaches = [
  {
    name: "Juan Pérez",
    role: "Entrenador Principal",
    username: "juan.perez",
    email: "juan.perez@soul.com",
    phone: "+57 300 123 4567",
    groups: ["Tecnificación Femenina", "Menores y Juvenil Femenino U17", "Sub-21 y Mayores Femenino"]
  },
  {
    name: "María González",
    role: "Entrenadora Asistente",
    username: "maria.g",
    email: "maria.g@soul.com",
    phone: "+57 310 987 6543",
    groups: ["Fundamentación U15", "Fundamentación Sub-18", "Fundamentación 2 Mixta", "Infantil Femenino U15"]
  },
  {
    name: "Carlos Díaz",
    role: "Entrenador",
    username: "carlos.diaz",
    email: "carlos.diaz@soul.com",
    phone: "+57 320 555 1234",
    groups: ["Tecnificación Masculina", "Mayores Masculinos", "Especialización"]
  },
  {
    name: "Ana López",
    role: "Preparadora Física",
    username: "ana.lopez",
    email: "ana.lopez@soul.com",
    phone: "+57 315 777 8888",
    groups: ["Iniciación Mixta", "Iniciación 2"]
  },
];

export const initialFinances = [
  { id: "fin-001", txCode: "TX-SOUL-001", date: "28 Oct 2026", athlete: "Andi Rojas", athleteId: "DVnGOXAzGKw6b9dZSdO9", type: "income", amount: 95000, status: "completed", concept: "Mensualidad - Plan Básico", paymentMethod: "Nequi / Wompi" },
  { id: "fin-002", txCode: "TX-001", date: "05 Oct 2026", athlete: "Carlos Ramírez", type: "income", amount: 130000, status: "completed", concept: "Mensualidad - Plan Alfa (Pronto Pago)", paymentMethod: "Nequi / Wompi" },
  { id: "fin-003", txCode: "TX-002", date: "04 Oct 2026", athlete: "Valentina Torres", type: "income", amount: 60000, status: "completed", concept: "Abono Mensualidad - Plan Family", paymentMethod: "Transferencia" },
  { id: "fin-004", txCode: "TX-003", date: "01 Oct 2026", athlete: "Club SOUL", type: "expense", amount: 450000, status: "completed", concept: "Alquiler Canchas Sede Norte", paymentMethod: "Transferencia Bancaria" },
  { id: "fin-005", txCode: "TX-004", date: "28 Sep 2026", athlete: "Sofía Martínez", type: "income", amount: 110000, status: "pending", concept: "Mensualidad Septiembre - Plan Básico", paymentMethod: "Pendiente" },
  { id: "fin-006", txCode: "TX-005", date: "10 Oct 2026", athlete: "Diego Gómez", type: "income", amount: 180000, status: "completed", concept: "Mensualidad - Plan Beta", paymentMethod: "Nequi / Wompi" },
  { id: "fin-007", txCode: "TX-006", date: "03 Oct 2026", athlete: "Mariana Restrepo", type: "income", amount: 95000, status: "completed", concept: "Mensualidad - Plan Básico (Pronto Pago)", paymentMethod: "Nequi / Wompi" },
  { id: "fin-008", txCode: "TX-007", date: "05 Oct 2026", athlete: "Juan Pablo Castaño", type: "income", amount: 130000, status: "completed", concept: "Mensualidad - Plan Alfa (Pronto Pago)", paymentMethod: "Efectivo / Transferencia" },
  { id: "fin-009", txCode: "TX-008", date: "08 Oct 2026", athlete: "Santiago Mendoza", type: "income", amount: 180000, status: "completed", concept: "Mensualidad - Plan Beta", paymentMethod: "Nequi / Wompi" },
  { id: "fin-010", txCode: "TX-009", date: "02 Oct 2026", athlete: "Isabella Morales", type: "income", amount: 170000, status: "completed", concept: "Mensualidad - Plan Plus (Pronto Pago)", paymentMethod: "Nequi / Wompi" },
  { id: "fin-011", txCode: "TX-010", date: "05 Oct 2026", athlete: "Mateo Hernández", type: "income", amount: 95000, status: "completed", concept: "Mensualidad - Plan Básico (Pronto Pago)", paymentMethod: "Efectivo" },
  { id: "fin-012", txCode: "TX-011", date: "04 Oct 2026", athlete: "Gabriela Rincón", type: "income", amount: 80000, status: "completed", concept: "Mensualidad - Plan Family (Pronto Pago)", paymentMethod: "Nequi / Wompi" },
  { id: "fin-013", txCode: "TX-012", date: "01 Oct 2026", athlete: "Sebastián Quintero", type: "income", amount: 75000, status: "completed", concept: "Abono Parcial - Plan Alfa", paymentMethod: "Nequi / Wompi" },
  { id: "fin-014", txCode: "TX-013", date: "06 Oct 2026", athlete: "Samuel David Ospina", type: "income", amount: 180000, status: "completed", concept: "Mensualidad - Plan Beta", paymentMethod: "Transferencia" },
  { id: "fin-015", txCode: "TX-014", date: "05 Oct 2026", athlete: "Valeria Duarte", type: "income", amount: 95000, status: "completed", concept: "Mensualidad - Plan Básico (Pronto Pago)", paymentMethod: "Nequi / Wompi" },
  { id: "fin-016", txCode: "TX-015", date: "05 Oct 2026", athlete: "Nicolás Bermúdez", type: "income", amount: 130000, status: "completed", concept: "Mensualidad - Plan Alfa (Pronto Pago)", paymentMethod: "Nequi / Wompi" },
  { id: "fin-017", txCode: "TX-EXP-02", date: "12 Oct 2026", athlete: "Cuerpo Técnico SOUL", type: "expense", amount: 320000, status: "completed", concept: "Dotación de Balones e Implementos", paymentMethod: "Transferencia Bancaria" }
];

export const initialInventory = [
  { name: "Balones Molten V5M5000 (Oficial Liga)", category: "Balones", quantity: 18, minQuantity: 6, condition: "Excelente", location: "Parque del Country Sur", unitValue: 320000, notes: "Balones profesionales para competencias oficiales y categorías competitivas." },
  { name: "Balones Mikasa V200W (FIVB)", category: "Balones", quantity: 12, minQuantity: 5, condition: "Bueno", location: "Sede Norte", unitValue: 350000, notes: "Balones para entrenamiento táctico y saques con flotabilidad." },
  { name: "Balones de Iniciación Molten Soft", category: "Balones", quantity: 24, minQuantity: 8, condition: "Excelente", location: "Sede Norte", unitValue: 140000, notes: "Uso exclusivo en escuelas formativas de 0 a 6 meses." },
  { name: "Red Profesional con Varillas y Tensores", category: "Equipamiento de Cancha", quantity: 3, minQuantity: 2, condition: "Bueno", location: "Bodega Coliseo", unitValue: 550000, notes: "Red oficial con banda superior de 7cm y varillas de delimitación." },
  { name: "Juego de Petos de Entrenamiento (Set x40)", category: "Indumentaria & Uniformes", quantity: 40, minQuantity: 15, condition: "Excelente", location: "Sede Norte", unitValue: 25000, notes: "20 petos color azul rey y 20 naranja flúor numerados." },
  { name: "Uniformes Oficiales de Competencia 2026", category: "Indumentaria & Uniformes", quantity: 28, minQuantity: 10, condition: "Excelente", location: "Bodega Central", unitValue: 110000, notes: "Juegos titulares de juego para torneos distritales y departamentales." },
  { name: "Carros Portabalones Plegables con Ruedas", category: "Equipamiento de Cancha", quantity: 3, minQuantity: 2, condition: "Bueno", location: "Sede Central", unitValue: 280000, notes: "Capacidad para 24 balones c/u con estructura de aluminio." },
  { name: "Escaleras de Coordinación y Agilidad 6m", category: "Entrenamiento Físico", quantity: 6, minQuantity: 2, condition: "Bueno", location: "Sede Norte", unitValue: 65000, notes: "Peldaños ajustables para ejercicios de juego de pies y velocidad." },
  { name: "Bandas de Resistencia Elásticas (Set x5)", category: "Entrenamiento Físico", quantity: 15, minQuantity: 5, condition: "Excelente", location: "Sede Norte", unitValue: 45000, notes: "Diferentes tensiones para fortalecimiento de hombros y tren inferior." },
  { name: "Botiquín de Primeros Auxilios con Cold Packs", category: "Médico & Arbitraje", quantity: 2, minQuantity: 2, condition: "Excelente", location: "Enfermería Sede Central", unitValue: 180000, notes: "Equipado con vendas elásticas, compresas frías, antisépticos y férulas." },
  { name: "Pizarras Tácticas Magnéticas para Entrenador", category: "Médico & Arbitraje", quantity: 4, minQuantity: 2, condition: "Excelente", location: "Sede Central", unitValue: 85000, notes: "Con fichas magnéticas numeradas y marcador borrable." },
  { name: "Conos de Delimitación y Tráfico 30cm", category: "Entrenamiento Físico", quantity: 30, minQuantity: 10, condition: "Bueno", location: "Sede Norte", unitValue: 12000, notes: "Conos plásticos flexibles de alta visibilidad." }
];

export async function seedInitialDataIfEmpty(force = false) {
  try {
    // Si ya se realizó la siembra inicial y no es forzada, no volver a sembrar para respetar borrados
    if (!force && localStorage.getItem("soul_seed_completed") === "true") {
      return;
    }

    // 1. Check Athletes (escritura idempotente por ID determinístico, sin duplicados y sin notificaciones externas)
    const athletesSnap = await getDocs(collection(db, "athletes"));
    if (athletesSnap.empty || force) {
      const CHUNK_SIZE = 20;
      for (let i = 0; i < initialAthletes.length; i += CHUNK_SIZE) {
        const chunk = initialAthletes.slice(i, i + CHUNK_SIZE);
        const results = await Promise.allSettled(
          chunk.map((item) => {
            const targetId = item.id || `ath_${String(item.documento || "").trim()}`;
            return setDoc(
              doc(db, "athletes", targetId),
              {
                ...item,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          })
        );
        if (i === 0 && results.every((r) => r.status === "rejected")) {
          break;
        }
      }
    }

    // 2. Check Groups (escritura idempotente por ID determinístico de categorías oficiales)
    const groupsSnap = await getDocs(collection(db, "groups"));
    if (groupsSnap.empty || force) {
      for (const item of initialGroups) {
        const targetId = item.id || `grp_${item.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
        await setDoc(
          doc(db, "groups", targetId),
          {
            ...item,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    // 3. Check Coaches
    const coachesSnap = await getDocs(collection(db, "coaches"));
    if (coachesSnap.empty || force) {
      for (const item of initialCoaches) {
        await addDoc(collection(db, "coaches"), {
          ...item,
          createdAt: serverTimestamp(),
        });
      }
    }

    // 4. Check Finances
    const financesSnap = await getDocs(collection(db, "finances"));
    if (financesSnap.empty || force) {
      for (const item of initialFinances) {
        await addDoc(collection(db, "finances"), {
          ...item,
          createdAt: serverTimestamp(),
        });
      }
    }

    // 5. Check Inventory
    const inventorySnap = await getDocs(collection(db, "inventory"));
    if (inventorySnap.empty || force) {
      for (const item of initialInventory) {
        await addDoc(collection(db, "inventory"), {
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    localStorage.setItem("soul_seed_completed", "true");
  } catch (error) {
    console.error("Error sembrando datos iniciales en Firestore:", error);
  }
}

let seedingAthletesInFlight: Promise<number> | null = null;

/**
 * Agrega deportistas adicionales a Firestore de forma idempotente (ID determinístico),
 * sin duplicar los existentes y sin disparar notificaciones de WhatsApp.
 */
export async function seedAdditionalAthletes(): Promise<number> {
  if (seedingAthletesInFlight) return seedingAthletesInFlight;

  seedingAthletesInFlight = (async () => {
    try {
      const athletesSnap = await getDocs(collection(db, "athletes"));
      const existingIds = new Set<string>();
      const existingNames = new Set<string>();

      athletesSnap.forEach((docSnap) => {
        existingIds.add(docSnap.id);
        const data = docSnap.data();
        if (data.name) existingNames.add(String(data.name).trim().toLowerCase());
        if (data.nombres) existingNames.add(String(data.nombres).trim().toLowerCase());
      });

      const missing = initialAthletes.filter((item) => {
        const targetId = item.id || `ath_${String(item.documento || "").trim()}`;
        const nameKey = item.name.trim().toLowerCase();
        return !existingIds.has(targetId) && !existingNames.has(nameKey);
      });

      let addedCount = 0;
      const CHUNK_SIZE = 20;
      for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
        const chunk = missing.slice(i, i + CHUNK_SIZE);
        const results = await Promise.allSettled(
          chunk.map((item) => {
            const targetId = item.id || `ath_${String(item.documento || "").trim()}`;
            return setDoc(
              doc(db, "athletes", targetId),
              {
                ...item,
                estado_pago: item.financialStatus === "En mora" ? "en_mora" : "al_dia",
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              },
              { merge: true }
            );
          })
        );
        const chunkSuccess = results.filter((r) => r.status === "fulfilled").length;
        addedCount += chunkSuccess;
        if (i === 0 && chunkSuccess === 0) break;
      }

      console.log(`[seedAdditionalAthletes] Se sincronizaron ${addedCount} nuevos deportistas en Firestore.`);
      return addedCount;
    } catch (error) {
      console.error("Error al sincronizar deportistas adicionales en Firestore:", error);
      return 0;
    } finally {
      seedingAthletesInFlight = null;
    }
  })();

  return seedingAthletesInFlight;
}
