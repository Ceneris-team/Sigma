'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Elementos visuales de "100% completado" para el Tablero de Avance de
 * Evaluaciones Ocupacionales. Componentes puramente de presentación: reciben
 * el porcentaje ya calculado por DashboardAvance y no leen ni recalculan
 * ninguna fuente de datos. Todas las clases usan el prefijo `completado-`
 * para no colisionar con estilos existentes.
 */

function fechaCierreHoy(): string {
  return new Date().toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function CompletadoEstilos() {
  return (
    <style>{`
      .completado-banner {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        border-radius: 0.75rem;
        padding: 0.75rem 1rem;
        border: 1px solid rgba(16, 185, 129, 0.35);
        background: linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(16, 185, 129, 0.04));
      }
      .completado-banner__check-path {
        stroke-dasharray: 28;
        stroke-dashoffset: 28;
        animation: completado-dibujar-check 0.7s ease-out forwards;
      }
      @keyframes completado-dibujar-check {
        to { stroke-dashoffset: 0; }
      }
      .completado-banner__titulo {
        font-size: 12.5px;
        font-weight: 700;
        color: #047857;
        margin: 0;
      }
      .completado-banner__fecha {
        font-size: 11px;
        color: #059669;
        margin: 1px 0 0;
      }
      .completado-banner__subtexto {
        font-size: 10.5px;
        color: #5a8c79;
        margin: 1px 0 0;
      }
      .completado-badge {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        padding: 0.2rem 0.6rem;
        border-radius: 9999px;
        background: linear-gradient(135deg, #10b981, #34d399);
        color: #fff;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.04em;
        line-height: 1.4;
      }
      .completado-badge--pulso {
        animation: completado-pulso 1.1s ease-out 2;
      }
      @keyframes completado-pulso {
        0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.55); }
        70% { box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
        100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
      }
      .completado-barra--especial {
        background: linear-gradient(90deg, #10b981, #fbbf24) !important;
      }
    `}</style>
  );
}

export function CompletadoBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="completado-banner">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" className="shrink-0">
        <circle cx="12" cy="12" r="10" stroke="#10b981" strokeWidth="1.5" />
        <path
          className="completado-banner__check-path"
          d="M7 12.5l3 3 7-7"
          stroke="#10b981"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
      <div>
        <p className="completado-banner__titulo">Evaluación Ocupacional Completada</p>
        <p className="completado-banner__fecha">Fecha de cierre: {fechaCierreHoy()}</p>
        <p className="completado-banner__subtexto">Todos los agentes han sido evaluados</p>
      </div>
    </div>
  );
}

/** Badge "COMPLETADO" que reemplaza al texto de porcentaje cuando show=true. */
export function CompletadoBadge({ show }: { show: boolean }) {
  const yaPulsoEnSesion = useRef(false);
  const [pulsando, setPulsando] = useState(false);

  useEffect(() => {
    if (show && !yaPulsoEnSesion.current) {
      yaPulsoEnSesion.current = true;
      setPulsando(true);
      const t = setTimeout(() => setPulsando(false), 2300);
      return () => clearTimeout(t);
    }
  }, [show]);

  if (!show) return null;
  return (
    <span className={`completado-badge ${pulsando ? 'completado-badge--pulso' : ''}`}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
        <path d="M5 13l4 4L19 7" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      COMPLETADO
    </span>
  );
}
