'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconClipboardPlus } from '@tabler/icons-react';
import { AGENTES_CERRO_VERDE, type AgenteCerroVerde } from '../cerro-verde-agentes';
import { FichasCampoTabsNav, fichasCampoTabFromSearchParams } from '@/components/cerro-verde/FichasCampoTabs';
import { FirmasTabContent } from '@/components/cerro-verde/FirmasTabContent';
import { InformesTabContent } from '@/components/cerro-verde/InformesTabContent';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface ProyectoCV {
  id: string;
  codigo: string | null;
  nombre: string;
}

const CV_ACCENT = 'rgb(255, 225, 108)';

function FichasTabContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [proyectos, setProyectos] = useState<ProyectoCV[]>([]);
  const [cargandoProyectos, setCargandoProyectos] = useState(true);
  const [proyectoId, setProyectoId] = useState(() => searchParams.get('proyectoId') ?? '');
  const [agenteId, setAgenteId] = useState('');

  useEffect(() => {
    let activo = true;
    void (async () => {
      try {
        const res = await fetch(`${API}/monitoreo/proyectos?programa=CV`);
        if (!res.ok) throw new Error('bad status');
        const data = (await res.json()) as ProyectoCV[];
        if (activo) setProyectos(data);
      } catch {
        if (activo) setProyectos([]);
      } finally {
        if (activo) setCargandoProyectos(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  const agenteSeleccionado = useMemo<AgenteCerroVerde | undefined>(
    () => AGENTES_CERRO_VERDE.find((a) => a.id === agenteId),
    [agenteId],
  );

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
              <IconClipboardPlus size={26} />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
                Nueva ficha de campo
              </h1>
              <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
                Seleccione el proyecto y el agente de higiene a monitorear — Cerro Verde
              </p>
            </div>
          </div>

          {/* Proyecto */}
          <section className="glass-card rounded-2xl p-6">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-2">
              Proyecto
            </label>
            {cargandoProyectos ? (
              <div className="h-12 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            ) : proyectos.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
                Aún no hay proyectos asignados a Cerro Verde. Podrá seleccionarlos aquí
                cuando se registren en el sistema.
              </div>
            ) : (
              <div className="relative">
                <select
                  value={proyectoId}
                  onChange={(e) => setProyectoId(e.target.value)}
                  className="w-full appearance-none rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-12 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
                >
                  <option value="">— Seleccionar proyecto —</option>
                  {proyectos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.codigo ? `${p.codigo} — ${p.nombre}` : p.nombre}
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)]">
                  expand_more
                </span>
              </div>
            )}
          </section>

          {/* Agentes de higiene */}
          <section className="glass-card rounded-2xl p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Agente de higiene</h2>
                <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                  {agenteSeleccionado ? agenteSeleccionado.nombre : `${AGENTES_CERRO_VERDE.length} agentes disponibles`}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {AGENTES_CERRO_VERDE.map((agente) => {
                const activo = agente.id === agenteId;
                return (
                  <button
                    key={agente.id}
                    type="button"
                    onClick={() => setAgenteId(activo ? '' : agente.id)}
                    className={`group relative flex flex-col items-center justify-center gap-2.5 rounded-xl border p-4 min-h-[118px] text-center transition-all duration-150 ${
                      activo
                        ? 'border-[rgba(255,225,108,0.7)] bg-[rgba(255,225,108,0.08)] shadow-[0_8px_28px_rgba(255,225,108,0.18)]'
                        : 'border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] hover:-translate-y-1 hover:border-[rgba(255,225,108,0.4)] hover:bg-[var(--lg-overlay-medium)]'
                    }`}
                  >
                    {activo && (
                      <span
                        className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-black"
                        style={{ backgroundColor: CV_ACCENT }}
                      >
                        ✓
                      </span>
                    )}
                    <span
                      className="flex h-11 w-11 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: `${agente.color}22`,
                        color: agente.color,
                        border: `1px solid ${agente.color}55`,
                      }}
                    >
                      <span className="material-symbols-outlined">{agente.icono}</span>
                    </span>
                    <span
                      className={`text-[13px] leading-tight ${
                        activo
                          ? 'font-bold text-[var(--lg-on-surface)]'
                          : 'font-medium text-[var(--lg-on-surface-variant)] group-hover:text-[var(--lg-on-surface)]'
                      }`}
                    >
                      {agente.nombre}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Estado de selección — el formulario por agente llega luego */}
          {agenteSeleccionado && (
            <section className="glass-card rounded-2xl p-6 flex items-start justify-between gap-4 flex-wrap">
              <div className="flex items-start gap-4">
                <span
                  className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: `${agenteSeleccionado.color}22`,
                    color: agenteSeleccionado.color,
                    border: `1px solid ${agenteSeleccionado.color}55`,
                  }}
                >
                  <span className="material-symbols-outlined">{agenteSeleccionado.icono}</span>
                </span>
                <div>
                  <p className="text-sm font-medium text-[var(--lg-on-surface)]">
                    Ficha de {agenteSeleccionado.nombre}
                  </p>
                  <p className="text-[13px] text-[var(--lg-on-surface-variant)] mt-1">
                    {agenteSeleccionado.id === 'dosimetria' || agenteSeleccionado.id === 'vibracion' || agenteSeleccionado.id === 'polvo' || agenteSeleccionado.id === 'arsenico' || agenteSeleccionado.id === 'humos-metalicos' || agenteSeleccionado.id === 'plomo'
                      ? 'Complete el proyecto y continúe para abrir el formulario de campo.'
                      : 'El formulario de campo de este agente está en construcción. Se habilitará próximamente, iterando agente por agente.'}
                  </p>
                </div>
              </div>
              {(agenteSeleccionado.id === 'dosimetria' || agenteSeleccionado.id === 'vibracion' || agenteSeleccionado.id === 'polvo' || agenteSeleccionado.id === 'arsenico' || agenteSeleccionado.id === 'humos-metalicos' || agenteSeleccionado.id === 'plomo') && (
                <button
                  type="button"
                  disabled={!proyectoId}
                  onClick={() => router.push(`/inicioCV/${agenteSeleccionado.id}?proyectoId=${proyectoId}`)}
                  className="rounded-xl px-5 h-11 text-sm font-semibold text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ background: CV_ACCENT }}
                >
                  Continuar
                </button>
              )}
            </section>
          )}
    </div>
  );
}

function NuevaFichaCerroVerdeContent() {
  const searchParams = useSearchParams();
  const tab = fichasCampoTabFromSearchParams(searchParams.get('tab'));

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-6">
      <FichasCampoTabsNav active={tab} />
      {tab === 'firmas' ? (
        <FirmasTabContent />
      ) : tab === 'informes' ? (
        <InformesTabContent />
      ) : (
        <FichasTabContent />
      )}
    </div>
  );
}

export default function NuevaFichaCerroVerdePage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-4xl h-24 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />}>
      <NuevaFichaCerroVerdeContent />
    </Suspense>
  );
}
