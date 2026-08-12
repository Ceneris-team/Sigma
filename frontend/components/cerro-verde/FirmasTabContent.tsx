'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconSignature } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';

const CV_ACCENT = 'rgb(255, 225, 108)';

// Agentes de higiene propios de Cerro Verde (ver cerro-verde-agentes.ts). La
// Vibración se guarda en el backend como dos agentes separados (Mano Brazo /
// Cuerpo Completo), por eso se listan ambos nombres aquí.
const AGENTES_NOMBRE_CV = [
  'Dosimetría',
  'Vibración Mano Brazo',
  'Vibración Cuerpo Completo',
  'Sonometría',
  'Iluminación',
  'Humos Metálicos',
  'Polvo',
  'Arsénico',
  'Plomo',
  'Neblina Ácida',
  'Metales Pesados',
  // En `agentes_monitoreo` los COV se llaman "COV" (canónico) / "COVs" (legado);
  // "Gases VOC" es solo la etiqueta del selector de fichas.
  'COV',
  'COVs',
  'Gases VOC',
  'Gases VOC Blackline',
  'Gases SO2 y H2S',
  'Ácido Inorgánico Volátil',
];

interface ProyectoCV {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface FichaFirmaItem {
  fichaId: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  estadoFicha: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  estadoCaptura: 'pendiente' | 'parcial' | 'capturada';
}

interface FirmasPendientesResponse {
  pendientes: FichaFirmaItem[];
  capturadas: FichaFirmaItem[];
}

const ESTADO_ETIQUETA: Record<FichaFirmaItem['estadoCaptura'], string> = {
  pendiente: 'Pendiente de firma',
  parcial: 'Firma parcial',
  capturada: 'Firmada',
};

function EstadoBadge({ estado }: { estado: FichaFirmaItem['estadoCaptura'] }) {
  const colores: Record<FichaFirmaItem['estadoCaptura'], { color: string; bg: string; border: string }> = {
    pendiente: { color: 'rgb(234,88,12)', bg: 'rgba(234,88,12,0.10)', border: 'rgba(234,88,12,0.25)' },
    parcial: { color: CV_ACCENT, bg: 'rgba(255,225,108,0.10)', border: 'rgba(255,225,108,0.30)' },
    capturada: { color: 'rgb(34,197,94)', bg: 'rgba(34,197,94,0.10)', border: 'rgba(34,197,94,0.25)' },
  };
  const c = colores[estado];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
      style={{ color: c.color, background: c.bg, border: `1px solid ${c.border}` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />
      {ESTADO_ETIQUETA[estado]}
    </span>
  );
}

export function FirmasTabContent() {
  const [items, setItems] = useState<FichaFirmaItem[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    void (async () => {
      try {
        const [proyectosCV, firmas] = await Promise.all([
          apiFetch<ProyectoCV[]>('/monitoreo/proyectos?programa=CV'),
          apiFetch<FirmasPendientesResponse>('/monitoreo/fichas/firmas-pendientes'),
        ]);
        if (!activo) return;
        const nombresCV = new Set(proyectosCV.map((p) => p.nombre));
        const todas = [...firmas.pendientes, ...firmas.capturadas];
        const filtradas = todas.filter(
          (f) =>
            f.estadoFicha === 'completa' &&
            nombresCV.has(f.proyectoNombre) &&
            AGENTES_NOMBRE_CV.includes(f.agenteNombre),
        );
        setItems(filtradas);
      } catch (e) {
        if (activo) setError(getErrorMessage(e, 'No se pudo cargar el listado de firmas.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  const pendientesCount = useMemo(() => items.filter((i) => i.estadoCaptura !== 'capturada').length, [items]);

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      {/* Hero */}
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: `1px solid rgba(255, 225, 108, 0.45)`,
            color: CV_ACCENT,
            boxShadow: `0 0 24px rgba(255, 225, 108, 0.25)`,
            background: 'rgba(255, 225, 108, 0.06)',
          }}
        >
          <IconSignature size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Firmas
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Fichas de campo completadas de Cerro Verde, a la espera o con firma registrada.
            {pendientesCount > 0 && ` ${pendientesCount} pendiente${pendientesCount === 1 ? '' : 's'}.`}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      <section className="glass-card rounded-2xl p-6">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
          Fichas listas para firma
        </label>

        {cargando ? (
          <div className="flex flex-col gap-2">
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            Aún no hay fichas de Cerro Verde completadas. Al guardar y generar el reporte de una ficha, aparecerá aquí automáticamente.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                  <th className="pb-3 pr-3">Proyecto</th>
                  <th className="pb-3 pr-3">Agente</th>
                  <th className="pb-3 pr-3">Ficha</th>
                  <th className="pb-3">Estado</th>
                </tr>
              </thead>
              <tbody>
                {items.map((f) => (
                  <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)]">
                      {f.proyectoCodigo ? `${f.proyectoCodigo} — ${f.proyectoNombre}` : f.proyectoNombre}
                    </td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.agenteNombre}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                      {f.fechaCampo} — {f.nombreEvaluado || 'Sin colaborador asignado'}
                    </td>
                    <td className="py-3">
                      <EstadoBadge estado={f.estadoCaptura} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
