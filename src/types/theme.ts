export type FontSizeScale = "small" | "normal" | "large";

export type SeasonalDecorationEffect = "none" | "christmas" | "halloween" | "tournament" | "newyear";

export const SEASONAL_DECORATION_OPTIONS: {
  value: SeasonalDecorationEffect;
  label: string;
  shortTag: string;
  description: string;
}[] = [
  {
    value: "none",
    label: "Sin decoración estacional (Limpio)",
    shortTag: "Estándar",
    description: "Solo paleta de colores, tipografía y atmósfera base."
  },
  {
    value: "christmas",
    label: "Navidad (Nieve, luces festivas y gorro navideño)",
    shortTag: "Navidad",
    description: "Copos de nieve cayendo, guirnalda de luces, muérdago y gorro sobre el escudo."
  },
  {
    value: "halloween",
    label: "Halloween (Telarañas, murciélagos, luna y neblina)",
    shortTag: "Halloween",
    description: "Telarañas en esquinas, murciélagos en vuelo, luna llena, calabazas y brasas."
  },
  {
    value: "tournament",
    label: "Torneo (Reflectores de estadio y energía)",
    shortTag: "Torneo",
    description: "Haces de reflectores de coliseo y dinamismo competitivo."
  },
  {
    value: "newyear",
    label: "Año Nuevo (Destellos y confeti dorado)",
    shortTag: "Año Nuevo",
    description: "Brillos dorados festivos y confeti flotante de celebración."
  }
];

export interface ThemeSchedule {
  startDate?: string; // Formato YYYY-MM-DD
  endDate?: string;   // Formato YYYY-MM-DD
}

export interface ThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
}

export interface ThemeTypography {
  headingFont: string;
  bodyFont: string;
  fontSizeScale: FontSizeScale;
}

export interface ThemeAssets {
  logoUrl: string;
  heroBannerUrl: string;
  backgroundPatternUrl: string;
  badgeOrDecorationUrl: string;
}

export interface ThemeConfig {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  isDefault?: boolean;
  decorationEffect?: SeasonalDecorationEffect;
  schedule?: ThemeSchedule;
  colors: ThemeColors;
  typography: ThemeTypography;
  assets: ThemeAssets;
  updatedAt?: string;
  updatedBy?: string;
}

export interface FontOption {
  id: string;
  label: string;
  cssFamily: string;
  googleSpec: string;
  sample: string;
}

export const CURATED_HEADING_FONTS: FontOption[] = [
  {
    id: "Barlow Condensed",
    label: "Barlow Condensed (Deportiva Impacto)",
    cssFamily: "'Barlow Condensed', 'Oswald', sans-serif",
    googleSpec: "Barlow+Condensed:ital,wght@0,700;0,800;1,700;1,900",
    sample: "CLUB DE VOLEIBOL SOUL"
  },
  {
    id: "Bebas Neue",
    label: "Bebas Neue (Estadio / Torneo)",
    cssFamily: "'Bebas Neue', 'Oswald', sans-serif",
    googleSpec: "Bebas+Neue",
    sample: "TEMPORADA DE CAMPEONES"
  },
  {
    id: "Oswald",
    label: "Oswald (Atlética Condensada)",
    cssFamily: "'Oswald', sans-serif",
    googleSpec: "Oswald:wght@500;600;700",
    sample: "ENTRENA SIN LÍMITES"
  },
  {
    id: "Montserrat",
    label: "Montserrat (Moderna Geométrica)",
    cssFamily: "'Montserrat', sans-serif",
    googleSpec: "Montserrat:ital,wght@0,700;0,800;1,800",
    sample: "ENERGÍA EN CANCHA"
  },
  {
    id: "Playfair Display",
    label: "Playfair Display (Editorial / Festiva)",
    cssFamily: "'Playfair Display', Georgia, serif",
    googleSpec: "Playfair+Display:ital,wght@0,700;0,800;1,700",
    sample: "Celebración Especial SOUL"
  },
  {
    id: "Cinzel",
    label: "Cinzel (Gala / Aniversario)",
    cssFamily: "'Cinzel', Georgia, serif",
    googleSpec: "Cinzel:wght@700;900",
    sample: "ANIVERSARIO OFICIAL"
  },
  {
    id: "Outfit",
    label: "Outfit (Limpia Contemporánea)",
    cssFamily: "'Outfit', sans-serif",
    googleSpec: "Outfit:wght@700;800;900",
    sample: "VOLEIBOL DE ALTO NIVEL"
  },
  {
    id: "Anton",
    label: "Anton (Póster Ultra Fuerte)",
    cssFamily: "'Anton', Impact, sans-serif",
    googleSpec: "Anton",
    sample: "DOMINA LA RED"
  }
];

export const CURATED_BODY_FONTS: FontOption[] = [
  {
    id: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans (Base del Club)",
    cssFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    googleSpec: "Plus+Jakarta+Sans:wght@400;500;600;700;800",
    sample: "Formación profesional y horarios por categoría."
  },
  {
    id: "Inter",
    label: "Inter (Ultra Legible)",
    cssFamily: "'Inter', system-ui, sans-serif",
    googleSpec: "Inter:wght@400;500;600;700;800",
    sample: "Lectura limpia en celular, tablet y escritorio."
  },
  {
    id: "Poppins",
    label: "Poppins (Amigable / Festiva)",
    cssFamily: "'Poppins', system-ui, sans-serif",
    googleSpec: "Poppins:wght@400;500;600;700;800",
    sample: "Vive la experiencia del voleibol con tu familia."
  },
  {
    id: "DM Sans",
    label: "DM Sans (Editorial Moderna)",
    cssFamily: "'DM Sans', system-ui, sans-serif",
    googleSpec: "DM+Sans:wght@400;500;700",
    sample: "Entrenamientos en Parque del Country Sur, Bogotá."
  },
  {
    id: "Lato",
    label: "Lato (Clásica Equilibrada)",
    cssFamily: "'Lato', system-ui, sans-serif",
    googleSpec: "Lato:wght@400;700;900",
    sample: "Inscripciones abiertas y clase de cortesía gratuita."
  },
  {
    id: "Montserrat",
    label: "Montserrat (Corporativa Deportiva)",
    cssFamily: "'Montserrat', system-ui, sans-serif",
    googleSpec: "Montserrat:wght@400;500;600;700",
    sample: "Disciplina, técnica y trabajo en equipo."
  }
];

export const FONT_SIZE_SCALE_OPTIONS: {
  value: FontSizeScale;
  label: string;
  multiplier: number;
  description: string;
}[] = [
  { value: "small", label: "Pequeño", multiplier: 0.92, description: "Más compacto para pantallas densas" },
  { value: "normal", label: "Normal", multiplier: 1, description: "Equilibrio recomendado (estándar)" },
  { value: "large", label: "Grande", multiplier: 1.09, description: "Lectura más amplia y destacada" }
];

export const DEFAULT_THEME_ASSETS: ThemeAssets = {
  logoUrl: "/logo.png",
  heroBannerUrl: "",
  backgroundPatternUrl: "/bg-soul-marble-beige.jpg",
  badgeOrDecorationUrl: ""
};

export const CLUB_ASSET_PRESETS: { label: string; url: string; slotHint: keyof ThemeAssets }[] = [
  { label: "Escudo Oficial SOUL", url: "/logo.png", slotHint: "logoUrl" },
  { label: "Banner Navidad Voleibol", url: "/themes/navidad-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Banner Halloween Voleibol", url: "/themes/halloween-hero.jpg", slotHint: "heroBannerUrl" },
  { label: "Remate en Cancha (Hero)", url: "/catalogo/spike.jpg", slotHint: "heroBannerUrl" },
  { label: "Defensa de Piso", url: "/catalogo/defense.jpg", slotHint: "heroBannerUrl" },
  { label: "Bloqueo en Red", url: "/catalogo/block.jpg", slotHint: "heroBannerUrl" },
  { label: "Saque Profesional", url: "/catalogo/serve.jpg", slotHint: "heroBannerUrl" },
  { label: "Mármol Beige Oficial (Por Defecto)", url: "/bg-soul-marble-beige.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Mármol Vino Oficial", url: "/bg-soul-official.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Editorial Navidad (Pino y Luces)", url: "/themes/navidad-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Fondo Editorial Halloween (Bosque y Luna)", url: "/themes/halloween-backdrop.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Textura Combate Oscura", url: "/catalogo/bg-combate.jpg", slotHint: "backgroundPatternUrl" },
  { label: "Medallón 3D Navidad", url: "/themes/navidad-badge.jpg", slotHint: "badgeOrDecorationUrl" },
  { label: "Medallón 3D Halloween", url: "/themes/halloween-badge.jpg", slotHint: "badgeOrDecorationUrl" }
];
