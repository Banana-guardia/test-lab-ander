import type { CSSProperties } from "react";
import type { SeasonalDecorationEffect } from "@/types/theme";

interface SnowCrystal {
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  blur?: string;
  kind: "crystal" | "bokeh";
}

const SNOW_PARTICLES: SnowCrystal[] = [
  { left: "4%", size: 22, duration: "13s", delay: "-1.5s", opacity: 0.78, kind: "crystal" },
  { left: "10%", size: 9, duration: "16s", delay: "-6s", opacity: 0.55, blur: "blur-[1px]", kind: "bokeh" },
  { left: "16%", size: 17, duration: "11.5s", delay: "-3.2s", opacity: 0.72, kind: "crystal" },
  { left: "23%", size: 12, duration: "15s", delay: "-9.5s", opacity: 0.45, blur: "blur-[1.5px]", kind: "bokeh" },
  { left: "31%", size: 24, duration: "12.5s", delay: "-4.8s", opacity: 0.82, kind: "crystal" },
  { left: "39%", size: 8, duration: "17s", delay: "-11s", opacity: 0.5, blur: "blur-[1px]", kind: "bokeh" },
  { left: "48%", size: 19, duration: "12s", delay: "-2.1s", opacity: 0.74, kind: "crystal" },
  { left: "56%", size: 14, duration: "15.5s", delay: "-7.4s", opacity: 0.42, blur: "blur-[2px]", kind: "bokeh" },
  { left: "64%", size: 23, duration: "11s", delay: "-5.3s", opacity: 0.8, kind: "crystal" },
  { left: "73%", size: 10, duration: "14.5s", delay: "-10.2s", opacity: 0.55, blur: "blur-[1px]", kind: "bokeh" },
  { left: "81%", size: 18, duration: "12.8s", delay: "-1.8s", opacity: 0.74, kind: "crystal" },
  { left: "89%", size: 15, duration: "16s", delay: "-8.1s", opacity: 0.48, blur: "blur-[1.5px]", kind: "bokeh" },
  { left: "95%", size: 20, duration: "13.2s", delay: "-4.2s", opacity: 0.76, kind: "crystal" }
];

const GARLAND_GLINTS = [
  { left: "12%", top: "48%", delay: "0s", size: 14 },
  { left: "24%", top: "62%", delay: "0.7s", size: 12 },
  { left: "38%", top: "46%", delay: "1.3s", size: 15 },
  { left: "50%", top: "66%", delay: "0.4s", size: 13 },
  { left: "63%", top: "48%", delay: "1.1s", size: 14 },
  { left: "77%", top: "64%", delay: "0.9s", size: 12 },
  { left: "89%", top: "44%", delay: "1.6s", size: 15 }
];

const HALLOWEEN_EMBERS = [
  { left: "6%", duration: "5.2s", delay: "0s", size: 6 },
  { left: "14%", duration: "6.8s", delay: "-2.1s", size: 4 },
  { left: "24%", duration: "5.9s", delay: "-3.8s", size: 5 },
  { left: "37%", duration: "7.4s", delay: "-1.1s", size: 6 },
  { left: "51%", duration: "6.3s", delay: "-4.2s", size: 4 },
  { left: "65%", duration: "5.6s", delay: "-2.9s", size: 6 },
  { left: "76%", duration: "7.1s", delay: "-0.8s", size: 5 },
  { left: "86%", duration: "6.1s", delay: "-3.4s", size: 5 },
  { left: "94%", duration: "5.5s", delay: "-1.9s", size: 7 }
];

const HALLOWEEN_BATS: {
  top: string;
  left?: string;
  right?: string;
  size: number;
  delay: string;
  opacity: number;
}[] = [
  { top: "17%", left: "8%", size: 62, delay: "0s", opacity: 0.62 },
  { top: "24%", right: "11%", size: 74, delay: "-2.4s", opacity: 0.68 },
  { top: "44%", left: "4%", size: 44, delay: "-4.1s", opacity: 0.48 },
  { top: "59%", right: "6%", size: 52, delay: "-1.6s", opacity: 0.54 }
];

/** Copo de nieve cristalino dendrítico de 6 brazos detallados (con ramificaciones botánicas reales) */
function DetailedSnowCrystal({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      style={style}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <g key={angle} transform={`rotate(${angle} 32 32)`}>
          <line x1="32" y1="32" x2="32" y2="5" strokeWidth="1.9" />
          <path d="M32 13 L26.5 8.5 M32 13 L37.5 8.5" strokeWidth="1.5" />
          <path d="M32 21 L24 15.5 M32 21 L40 15.5" strokeWidth="1.6" />
          <path d="M32 27 L27.5 23.5 M32 27 L36.5 23.5" strokeWidth="1.3" />
          <circle cx="32" cy="5.5" r="1.4" fill="currentColor" stroke="none" />
        </g>
      ))}
      <polygon
        points="32,27 36.3,29.5 36.3,34.5 32,37 27.7,34.5 27.7,29.5"
        strokeWidth="1.4"
        fill="rgba(255,255,255,0.22)"
      />
    </svg>
  );
}

/** Silueta anatómica detallada de murciélago gótico en vuelo */
function DetailedGothicBat({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 160 72" className={className} style={style} fill="currentColor" aria-hidden="true">
      <path d="M80 28 C83 22, 84 18, 86 15 C87 19, 89 22, 91 25 C103 15, 118 9, 136 10 C145 10.5, 152 13, 158 17 C148 21, 142 27, 139 36 C133 32, 126 32, 120 38 C115 33, 108 34, 103 42 C97 38, 91 39, 86 45 C84 50, 82 54, 80 57 C78 54, 76 50, 74 45 C69 39, 63 38, 57 42 C52 34, 45 33, 40 38 C34 32, 27 32, 21 36 C18 27, 12 21, 2 17 C8 13, 15 10.5, 24 10 C42 9, 57 15, 69 25 C71 22, 73 19, 74 15 C76 18, 77 22, 80 28 Z" />
    </svg>
  );
}

/**
 * Marco superior temático de alta definición (se renderiza justo debajo de la barra superior).
 * - Navidad: guirnalda realista en PNG transparente de pino escarchado, moños de terciopelo rojo, piñas, esferas y destellos cálidos.
 * - Halloween: telarañas góticas detalladas en PNG transparente con gotas de rocío y araña metálica en ambas esquinas superiores.
 */
export function SeasonalTopFrame({ effect = "none" }: { effect?: SeasonalDecorationEffect }) {
  if (effect === "christmas") {
    return (
      <div
        className="pointer-events-none relative z-30 w-full overflow-hidden -mb-14 sm:-mb-20 lg:-mb-24 select-none"
        aria-hidden="true"
      >
        <div className="relative max-w-[1680px] mx-auto">
          <img
            src="/themes/navidad-garland.png"
            alt=""
            className="w-full h-24 sm:h-32 lg:h-40 object-cover object-top drop-shadow-[0_14px_22px_rgba(0,0,0,0.72)]"
          />
          {/* Destellos cálidos sutiles sobre las luces de la guirnalda */}
          {GARLAND_GLINTS.map((g, i) => (
            <span
              key={i}
              className="absolute rounded-full animate-soul-twinkle"
              style={{
                left: g.left,
                top: g.top,
                width: `${g.size}px`,
                height: `${g.size}px`,
                animationDelay: g.delay,
                background:
                  "radial-gradient(circle, rgba(255,248,210,0.95) 0%, rgba(244,208,111,0.55) 45%, transparent 72%)",
                boxShadow: "0 0 18px rgba(244,208,111,0.85)"
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (effect === "halloween") {
    return (
      <div className="pointer-events-none relative z-30 w-full h-0 select-none" aria-hidden="true">
        {/* Telaraña gótica detallada en esquina superior izquierda */}
        <img
          src="/themes/halloween-web-corner.png"
          alt=""
          className="w-40 h-40 sm:w-64 sm:h-64 lg:w-80 lg:h-80 object-contain absolute -top-1 -left-1 opacity-90 drop-shadow-[0_0_24px_rgba(168,85,247,0.35)]"
        />
        {/* Telaraña gótica detallada espejada en esquina superior derecha */}
        <img
          src="/themes/halloween-web-corner.png"
          alt=""
          className="w-40 h-40 sm:w-64 sm:h-64 lg:w-80 lg:h-80 object-contain absolute -top-1 -right-1 -scale-x-100 opacity-90 drop-shadow-[0_0_24px_rgba(249,115,22,0.3)]"
        />
      </div>
    );
  }

  return null;
}

/**
 * Capa ambiental animada detrás del contenido (`pointer-events-none`).
 * Complementa los fondos editoriales de alta resolución con partículas, luces y atmósfera en movimiento.
 */
export function SeasonalBackdrop({ effect = "none" }: { effect?: SeasonalDecorationEffect }) {
  if (effect === "none") return null;

  if (effect === "christmas") {
    return (
      <div className="fixed inset-0 pointer-events-none z-[5] overflow-hidden select-none" aria-hidden="true">
        {/* Nieve cristalina dendrítica y partículas bokeh con profundidad de campo */}
        {SNOW_PARTICLES.map((p, idx) =>
          p.kind === "crystal" ? (
            <DetailedSnowCrystal
              key={idx}
              className="absolute -top-10 animate-soul-snow text-amber-50/90 drop-shadow-[0_0_8px_rgba(255,255,255,0.65)]"
              style={{
                left: p.left,
                width: `${p.size}px`,
                height: `${p.size}px`,
                animationDuration: p.duration,
                animationDelay: p.delay,
                opacity: p.opacity
              }}
            />
          ) : (
            <span
              key={idx}
              className={`absolute -top-8 rounded-full animate-soul-snow ${p.blur || ""}`}
              style={{
                left: p.left,
                width: `${p.size}px`,
                height: `${p.size}px`,
                animationDuration: p.duration,
                animationDelay: p.delay,
                opacity: p.opacity,
                background:
                  idx % 2 === 0
                    ? "radial-gradient(circle, rgba(255,247,204,0.95) 0%, rgba(244,208,111,0.35) 55%, transparent 100%)"
                    : "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(226,232,240,0.28) 55%, transparent 100%)"
              }}
            />
          )
        )}

        {/* Resplandor navideño cálido dorado/rubí en los bordes inferiores */}
        <div
          className="absolute inset-x-0 bottom-0 h-32 opacity-40"
          style={{
            background:
              "linear-gradient(0deg, rgba(143,20,38,0.36) 0%, rgba(20,83,45,0.18) 55%, transparent 100%)"
          }}
        />
      </div>
    );
  }

  if (effect === "halloween") {
    return (
      <div className="fixed inset-0 pointer-events-none z-[5] overflow-hidden select-none" aria-hidden="true">
        {/* Murciélagos góticos detallados planeando suavemente */}
        {HALLOWEEN_BATS.map((bat, idx) => (
          <DetailedGothicBat
            key={idx}
            className="hidden sm:block absolute animate-soul-bat text-[#180726] drop-shadow-[0_0_12px_rgba(192,132,252,0.55)]"
            style={{
              top: bat.top,
              left: bat.left,
              right: bat.right,
              width: `${bat.size}px`,
              animationDelay: bat.delay,
              opacity: bat.opacity
            }}
          />
        ))}

        {/* Neblina volumétrica morada + resplandor de calabaza y brasas ascendentes */}
        <div
          className="absolute inset-x-0 bottom-0 h-44 animate-soul-mist"
          style={{
            background:
              "radial-gradient(ellipse at 18% 100%, rgba(249,115,22,0.34) 0%, transparent 50%), radial-gradient(ellipse at 82% 100%, rgba(249,115,22,0.28) 0%, transparent 48%), linear-gradient(0deg, rgba(107,33,168,0.38) 0%, rgba(46,16,101,0.14) 55%, transparent 100%)"
          }}
        />
        {HALLOWEEN_EMBERS.map((e, i) => (
          <span
            key={i}
            className="absolute bottom-2 rounded-full animate-soul-ember"
            style={{
              left: e.left,
              width: `${e.size}px`,
              height: `${e.size}px`,
              animationDuration: e.duration,
              animationDelay: e.delay,
              background:
                "radial-gradient(circle, #FEF08A 0%, #FB923C 50%, rgba(234,88,12,0.1) 100%)",
              boxShadow: "0 0 14px rgba(249,115,22,0.95), 0 0 28px rgba(234,88,12,0.55)"
            }}
          />
        ))}
      </div>
    );
  }

  if (effect === "tournament") {
    return (
      <div className="fixed inset-0 pointer-events-none z-[5] overflow-hidden select-none" aria-hidden="true">
        {/* Reflectores volumétricos diagonales de coliseo */}
        <div
          className="absolute -top-28 -left-16 w-[460px] h-[680px] opacity-20 rotate-[26deg] blur-xl"
          style={{
            background: "linear-gradient(180deg, var(--color-accent) 0%, transparent 78%)"
          }}
        />
        <div
          className="absolute -top-28 -right-16 w-[460px] h-[680px] opacity-20 -rotate-[26deg] blur-xl"
          style={{
            background: "linear-gradient(180deg, var(--color-primary) 0%, transparent 78%)"
          }}
        />
      </div>
    );
  }

  if (effect === "newyear") {
    return (
      <div className="fixed inset-0 pointer-events-none z-[5] overflow-hidden select-none" aria-hidden="true">
        {SNOW_PARTICLES.slice(0, 10).map((spark, idx) => (
          <span
            key={idx}
            className="absolute -top-8 rounded-full animate-soul-snow"
            style={{
              left: spark.left,
              width: `${Math.max(8, spark.size - 4)}px`,
              height: `${Math.max(8, spark.size - 4)}px`,
              animationDuration: spark.duration,
              animationDelay: spark.delay,
              opacity: 0.78,
              background:
                idx % 2 === 0
                  ? "radial-gradient(circle, #FFFBEB 0%, #F4D06F 45%, transparent 75%)"
                  : "radial-gradient(circle, #FFFFFF 0%, #E5C158 50%, transparent 75%)",
              boxShadow: "0 0 14px rgba(244,208,111,0.75)"
            }}
          />
        ))}
      </div>
    );
  }

  return null;
}

/**
 * Corona 3D realista sobre el escudo circular del Club en el Hero y el simulador.
 * - Navidad: gorro de Santa Claus en terciopelo carmesí y pelaje blanco con transparencia real PNG.
 * - Halloween: sombrero de bruja gótico en terciopelo morado/obsidiana con hebilla dorada en PNG transparente.
 */
export function SeasonalLogoCrown({
  effect = "none",
  size = "hero"
}: {
  effect?: SeasonalDecorationEffect;
  size?: "hero" | "mini";
}) {
  if (effect === "christmas") {
    return (
      <img
        src="/themes/navidad-santa-hat.png"
        alt=""
        aria-hidden="true"
        className={`pointer-events-none select-none absolute z-20 object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.78)] ${
          size === "mini"
            ? "-top-6 -right-3 w-16 h-14 rotate-[6deg]"
            : "-top-12 sm:-top-14 -right-5 sm:-right-6 w-32 sm:w-40 h-auto rotate-[6deg]"
        }`}
      />
    );
  }

  if (effect === "halloween") {
    return (
      <img
        src="/themes/halloween-witch-hat.png"
        alt=""
        aria-hidden="true"
        className={`pointer-events-none select-none absolute left-1/2 -translate-x-1/2 z-20 object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.85)] ${
          size === "mini"
            ? "-top-8 w-20 h-16 -rotate-[4deg]"
            : "-top-16 sm:-top-[76px] w-40 sm:w-48 h-auto -rotate-[4deg]"
        }`}
      />
    );
  }

  return null;
}

/** Etiqueta festiva opcional para la cinta del Hero */
export function getSeasonalHeroTagline(effect?: SeasonalDecorationEffect, themeName?: string): string {
  switch (effect) {
    case "christmas":
      return "Feliz Navidad • Edición Especial de Temporada • Parque del Country Sur";
    case "halloween":
      return "Edición Halloween • Noche de Voleibol • Parque del Country Sur";
    case "tournament":
      return "Modo Torneo Oficial • Alto Rendimiento • Parque del Country Sur";
    case "newyear":
      return "Feliz Año Nuevo • Nueva Temporada • Parque del Country Sur";
    default:
      return `Voleibol de Piso • Parque del Country Sur • Bogotá${
        themeName && themeName !== "Base del Club" ? ` • ${themeName}` : ""
      }`;
  }
}
