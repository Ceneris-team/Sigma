'use client';

import { useEffect, useState } from 'react';
import { IconReportAnalytics, IconFileSpreadsheet, IconLock } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';

const CV_ACCENT = 'rgb(255, 225, 108)';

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
  'Gases VOC',
  'Gases VOC Blackline',
];

interface ProyectoCV {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface FichaFirmaItem {
  fichaId: string;
  fechaCampo: string;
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

function PasoFlujo({ activo, completado, label }: { activo: boolean; completado: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
        style={{
          background: completado ? 'rgba(34,197,94,0.15)' : activo ? 'rgba(255,225,108,0.15)' : 'var(--lg-overlay-medium)',
          color: completado ? 'rgb(34,197,94)' : activo ? CV_ACCENT : 'var(--lg-on-surface-variant)',
          border: `1px solid ${completado ? 'rgba(34,197,94,0.35)' : activo ? 'rgba(255,225,108,0.35)' : 'var(--lg-overlay-border)'}`,
        }}
      >
        {completado ? '✓' : ''}
      </span>
      <span
        className={`text-[12.5px] ${completado || activo ? 'text-[var(--lg-on-surface)] font-medium' : 'text-[var(--lg-on-surface-variant)]'}`}
      >
        {label}
      </span>
    </div>
  );
}

export default function InformesCerroVerdePage() {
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
        if (activo) setError(getErrorMessage(e, 'No se pudo cargar el listado de informes.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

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
          <IconReportAnalytics size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Informes
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Flujo: ficha completada → firmas registradas → informe disponible. La generación de Excel llega en una próxima iteración.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      <section className="glass-card rounded-2xl p-6">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
          Fichas en el flujo de informe
        </label>

        {cargando ? (
          <div className="flex flex-col gap-2">
            <div className="h-20 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            <div className="h-20 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            Aún no hay fichas de Cerro Verde completadas. Cuando una ficha se guarde con &quot;Guardar y generar reporte&quot;
            y sus firmas queden registradas, el informe estará disponible aquí.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((f) => {
              const firmasListas = f.estadoCaptura === 'capturada';
              return (
                <div
                  key={f.fichaId}
                  className="rounded-xl border border-[var(--lg-overlay-border)] p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--lg-on-surface)] truncate">
                      {f.proyectoCodigo ? `${f.proyectoCodigo} — ${f.proyectoNombre}` : f.proyectoNombre}
                    </p>
                    <p className="text-[12px] text-[var(--lg-on-surface-variant)] mt-0.5">
                      {f.agenteNombre} · {f.fechaCampo} · {f.nombreEvaluado || 'Sin colaborador asignado'}
                    </p>
                  </div>
                  <div className="flex items-center gap-5">
                    <PasoFlujo activo={false} completado label="Ficha completada" />
                    <PasoFlujo activo={!firmasListas} completado={firmasListas} label="Firmas registradas" />
                  </div>
                  <button
                    type="button"
                    disabled
                    title="Disponible próximamente"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-4 h-10 text-[13px] font-medium text-[var(--lg-on-surface-variant)] opacity-60 cursor-not-allowed"
                  >
                    {firmasListas ? <IconFileSpreadsheet size={16} /> : <IconLock size={16} />}
                    Generar Excel (próximamente)
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
