/**
 * Íconos de línea (SVG) y color de badge por agente de higiene — uno
 * específico por cada agente del catálogo, inspirados en ilustraciones
 * planas de cuadrado de color + ícono blanco. Puramente visual.
 */
import type { ReactElement } from 'react';

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'white',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function Microbio() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.5 5.5l2 2M16.5 16.5l2 2M18.5 5.5l-2 2M7.5 16.5l-2 2" />
      <circle cx="10.3" cy="10.8" r="0.6" fill="white" stroke="none" />
      <circle cx="13.6" cy="13.2" r="0.6" fill="white" stroke="none" />
    </svg>
  );
}

function FraskoVapor() {
  return (
    <svg {...iconProps}>
      <path d="M9 2h6M9 2v5.2L4.8 17a2 2 0 0 0 1.8 3h10.8a2 2 0 0 0 1.8-3L15 7.2V2" />
      <circle cx="10.5" cy="15.5" r="0.6" fill="white" stroke="none" />
      <circle cx="13" cy="17.5" r="0.5" fill="white" stroke="none" />
      <circle cx="12" cy="13.5" r="0.5" fill="white" stroke="none" />
    </svg>
  );
}

function Dosimetro() {
  return (
    <svg {...iconProps}>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <rect x="9" y="4.7" width="6" height="4" rx="0.5" />
      <circle cx="12" cy="15" r="1" fill="white" stroke="none" />
      <path d="M12 15v-2.6M12 15l2.2 1.3M12 15l-2.2 1.3" />
    </svg>
  );
}

function PersonaEscritorio() {
  return (
    <svg {...iconProps}>
      <circle cx="9.5" cy="5" r="2" />
      <path d="M9.5 7v4.5M9.5 11.5l-2 6M9.5 11.5l3 1.5" />
      <path d="M3 18h18" />
      <path d="M14 9.5h6v5h-6z" />
    </svg>
  );
}

function PersonasChat() {
  return (
    <svg {...iconProps}>
      <path d="M7 4h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2l-3 3v-3H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
      <circle cx="5" cy="19" r="1.6" />
      <circle cx="10" cy="19" r="1.6" />
      <circle cx="15" cy="19" r="1.6" />
    </svg>
  );
}

function SprayGas() {
  return (
    <svg {...iconProps}>
      <path d="M9 3h3v2.2l1.5 1.3v13a1.5 1.5 0 0 1-1.5 1.5H8a1.5 1.5 0 0 1-1.5-1.5v-13L8 5.2z" />
      <path d="M6 8h-2" />
      <path d="M16 9c1.5 0.8 2.2 2 2.2 3.4M16 12.2c1 0.6 1.5 1.4 1.5 2.4" />
    </svg>
  );
}

function MascaraSoldar() {
  return (
    <svg {...iconProps}>
      <path d="M5 9c0-3 3-5.5 7-5.5S19 6 19 9v3H5z" />
      <rect x="8.5" y="9.5" width="7" height="3.2" />
      <path d="M5 12v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" />
      <path d="M17 16l2 2M19 14l2.5 1M18.5 18.5l1.8 1.8" />
    </svg>
  );
}

function Bombilla() {
  return (
    <svg {...iconProps}>
      <path d="M9 17h6M10 20h4" />
      <path d="M12 2a6 6 0 0 0-3.2 11.1c.4.3.7.8.7 1.4v.5h5v-.5c0-.6.3-1.1.7-1.4A6 6 0 0 0 12 2z" />
      <path d="M12 2v0" />
      <path d="M4 4l1.4 1.4M20 4l-1.4 1.4" />
    </svg>
  );
}

function CabezaParticulasInhalables() {
  return (
    <svg {...iconProps}>
      <path d="M9 21v-3.2c-2.4-1-4-3.2-4-6.3C5 7.5 8 4 12 4s7 3.5 7 7.5c0 2.7-1.3 4.7-3 6" />
      <path d="M9 21h6" />
      <circle cx="16" cy="6" r="0.6" fill="white" stroke="none" />
      <circle cx="18" cy="9" r="0.5" fill="white" stroke="none" />
      <circle cx="19.5" cy="6.5" r="0.4" fill="white" stroke="none" />
    </svg>
  );
}

function Pulmones() {
  return (
    <svg {...iconProps}>
      <path d="M12 3v6" />
      <path d="M12 9c-1-2.5-3-3-4.5-2S5 9.5 5 13c0 3 1 6.5 3 6.5 1.5 0 1.5-2 1.5-4V9" />
      <path d="M12 9c1-2.5 3-3 4.5-2S19 9.5 19 13c0 3-1 6.5-3 6.5-1.5 0-1.5-2-1.5-4V9" />
      <circle cx="9" cy="6" r="0.5" fill="white" stroke="none" />
      <circle cx="15" cy="5" r="0.5" fill="white" stroke="none" />
    </svg>
  );
}

function SolUV() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" />
      <text x="12" y="13.6" fontSize="5.5" textAnchor="middle" fill="white" stroke="none" fontWeight="700">
        UV
      </text>
    </svg>
  );
}

function Cristal() {
  return (
    <svg {...iconProps}>
      <path d="M9 4l3-1.5L15 4l1.5 6L12 21 7.5 10z" />
      <path d="M9 4l-3 5 1.5 1M15 4l3 5-1.5 1" />
      <circle cx="6" cy="7" r="0.5" fill="white" stroke="none" />
      <circle cx="18" cy="8" r="0.5" fill="white" stroke="none" />
    </svg>
  );
}

function MedidorSonido() {
  return (
    <svg {...iconProps}>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M9.5 15v2M12 13v4M14.5 11v6" />
      <path d="M9.5 7h5" />
    </svg>
  );
}

function PersonaSillaVibracion() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="5" r="2" />
      <path d="M9 20v-5l1.5-2h3L15 15v5" />
      <path d="M9 16h6" />
      <path d="M5 13c1-.6 1-1.4 0-2M5 17c1-.6 1-1.4 0-2M19 13c-1-.6-1-1.4 0-2M19 17c-1-.6-1-1.4 0-2" />
    </svg>
  );
}

function ManoTaladro() {
  return (
    <svg {...iconProps}>
      <path d="M3 12l5-2 6 1.2 4-1V13a2 2 0 0 1-2 2h-3l-2.5 4H7l1.5-4-3-1z" />
      <path d="M18 10.2l3-.8" />
      <path d="M1 9c1 .8 1 1.6 0 2.4M1 13c1-.8 1-1.6 0-2.4" />
    </svg>
  );
}

function CopoNieve() {
  return (
    <svg {...iconProps}>
      <path d="M12 2v20M4 7l16 10M20 7L4 17" />
      <path d="M12 5.5l-1.5 1.5M12 5.5l1.5 1.5M12 18.5l-1.5-1.5M12 18.5l1.5-1.5" />
      <path d="M5.8 8.5l1.6-.4.4-1.6M18.2 8.5l-1.6-.4-.4-1.6M5.8 15.5l1.6.4.4 1.6M18.2 15.5l-1.6.4-.4 1.6" />
    </svg>
  );
}

function SolCalor() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="13" r="4.2" />
      <path d="M12 4v2M5 13H3M21 13h-2M6.5 7l1.4 1.4M17.5 7l-1.4 1.4" />
      <path d="M9 21c0-1.2.8-1.6.8-2.6S9 17 9 17M12 21c0-1.2.8-1.6.8-2.6S12 17 12 17M15 21c0-1.2.8-1.6.8-2.6S15 17 15 17" />
    </svg>
  );
}

function SillaErgonomica() {
  return (
    <svg {...iconProps}>
      <path d="M7 3v9" />
      <path d="M7 12h9l-2 8" />
      <path d="M7 8h6" />
      <path d="M9 12l2 8" />
      <path d="M16 3l1 9" />
    </svg>
  );
}

function Engranaje() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.5v2.6M12 18.9v2.6M3.5 12H6M18 12h2.5M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M18.6 5.4l-1.8 1.8M7.2 16.8l-1.8 1.8" />
    </svg>
  );
}

function MonitorPantalla() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="4" width="18" height="13" rx="1.5" />
      <path d="M8 21h8M12 17v4" />
      <circle cx="12" cy="10.5" r="2.4" />
    </svg>
  );
}

interface AgentVisual {
  Icon: () => ReactElement;
  color: string;
}

const AGENT_VISUALS: Record<string, AgentVisual> = {
  Biológicos: { Icon: Microbio, color: '#16A34A' },
  COV: { Icon: FraskoVapor, color: '#2563EB' },
  Dosimetría: { Icon: Dosimetro, color: '#7C3AED' },
  'F. Disergonómicos': { Icon: PersonaEscritorio, color: '#0D9488' },
  'F. Psicosociales': { Icon: PersonasChat, color: '#EA580C' },
  Gases: { Icon: SprayGas, color: '#0E7490' },
  'Humos Metálicos': { Icon: MascaraSoldar, color: '#D97706' },
  Iluminación: { Icon: Bombilla, color: '#EAB308' },
  'Partículas Inhalables': { Icon: CabezaParticulasInhalables, color: '#334155' },
  'Partículas Respirables': { Icon: Pulmones, color: '#1D4ED8' },
  'Radiación UV': { Icon: SolUV, color: '#7E22CE' },
  Sílice: { Icon: Cristal, color: '#475569' },
  Sonometría: { Icon: MedidorSonido, color: '#059669' },
  'Vibración Cuerpo Completo': { Icon: PersonaSillaVibracion, color: '#EA580C' },
  'Vibración Mano Brazo': { Icon: ManoTaladro, color: '#DC2626' },
  'Estrés Térmico por Frío': { Icon: CopoNieve, color: '#0EA5E9' },
  'Estrés Térmico por Calor': { Icon: SolCalor, color: '#DC2626' },
  Ergonomía: { Icon: SillaErgonomica, color: '#14B8A6' },
  'Compuestos Mecánicos Volátiles': { Icon: Engranaje, color: '#64748B' },
  'Uso de Pantallas de Visualización': { Icon: MonitorPantalla, color: '#4338CA' },
};

const FALLBACK_COLORS = ['#2563EB', '#16A34A', '#7C3AED', '#D97706'];

export function getAgentVisual(nombre: string, index: number): AgentVisual {
  return (
    AGENT_VISUALS[nombre] ?? {
      Icon: Engranaje,
      color: FALLBACK_COLORS[index % FALLBACK_COLORS.length],
    }
  );
}
