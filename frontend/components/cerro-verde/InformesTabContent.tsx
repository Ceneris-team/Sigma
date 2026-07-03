'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconReportAnalytics,
  IconFileSpreadsheet,
  IconLock,
  IconEye,
  IconFileTypePdf,
  IconChevronLeft,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { AGENTES_CERRO_VERDE, type AgenteCerroVerde } from '@/app/(cerro-verde)/inicioCV/cerro-verde-agentes';

const CV_ACCENT = 'rgb(255, 225, 108)';

// Mapea cada agente del selector de fichas (cerro-verde-agentes.ts) a los
// nombres de agente tal como los guarda el backend en la ficha de campo. La
// Vibración se guarda como dos agentes separados (Mano Brazo / Cuerpo
// Completo), por eso apunta a ambos nombres.
const AGENTE_ID_A_NOMBRES: Record<string, string[]> = {
  dosimetria: ['Dosimetría'],
  vibracion: ['Vibración Mano Brazo', 'Vibración Cuerpo Completo'],
  polvo: ['Polvo'],
  arsenico: ['Arsénico'],
  'humos-metalicos': ['Humos Metálicos'],
  plomo: ['Plomo'],
  'neblina-acida': ['Neblina Ácida'],
  'metales-pesados': ['Metales Pesados'],
  'gases-voc': ['Gases VOC'],
  'gases-voc-blackline': ['Gases VOC Blackline'],
  iluminacion: ['Iluminación'],
  sonometria: ['Sonometría'],
};

const AGENTES_NOMBRE_CV = Object.values(AGENTE_ID_A_NOMBRES).flat();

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

function codigoFicha(fichaId: string): string {
  return `FC-${fichaId.slice(0, 8).toUpperCase()}`;
}

function EstadoInformeBadge({ estado }: { estado: FichaFirmaItem['estadoCaptura'] }) {
  const etiqueta: Record<FichaFirmaItem['estadoCaptura'], string> = {
    pendiente: 'Pendiente de firma',
    parcial: 'Firma parcial',
    capturada: 'Informe disponible',
  };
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
      {etiqueta[estado]}
    </span>
  );
}

export function InformesTabContent() {
  const [items, setItems] = useState<FichaFirmaItem[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [agenteId, setAgenteId] = useState<string | null>(null);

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

  const conteoPorAgente = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const agente of AGENTES_CERRO_VERDE) {
      const nombres = AGENTE_ID_A_NOMBRES[agente.id] ?? [];
      mapa.set(agente.id, items.filter((f) => nombres.includes(f.agenteNombre)).length);
    }
    return mapa;
  }, [items]);

  const agenteSeleccionado = useMemo<AgenteCerroVerde | undefined>(
    () => AGENTES_CERRO_VERDE.find((a) => a.id === agenteId),
    [agenteId],
  );

  const itemsDelAgente = useMemo(() => {
    if (!agenteSeleccionado) return [];
    const nombres = AGENTE_ID_A_NOMBRES[agenteSeleccionado.id] ?? [];
    return items.filter((f) => nombres.includes(f.agenteNombre));
  }, [items, agenteSeleccionado]);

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

      {!agenteSeleccionado ? (
        <section className="glass-card rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Agente de higiene</h2>
              <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                Seleccione un agente para ver sus informes disponibles
              </p>
            </div>
          </div>

          {cargando ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {AGENTES_CERRO_VERDE.map((agente) => (
                <div
                  key={agente.id}
                  className="h-[118px] rounded-xl animate-pulse"
                  style={{ background: 'var(--lg-skeleton)' }}
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {AGENTES_CERRO_VERDE.map((agente) => {
                const total = conteoPorAgente.get(agente.id) ?? 0;
                return (
                  <button
                    key={agente.id}
                    type="button"
                    onClick={() => setAgenteId(agente.id)}
                    className="group relative flex flex-col items-center justify-center gap-2.5 rounded-xl border p-4 min-h-[118px] text-center transition-all duration-150 border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] hover:-translate-y-1 hover:border-[rgba(255,225,108,0.4)] hover:bg-[var(--lg-overlay-medium)]"
                  >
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
                    <span className="text-[13px] font-medium leading-tight text-[var(--lg-on-surface-variant)] group-hover:text-[var(--lg-on-surface)]">
                      {agente.nombre}
                    </span>
                    <span
                      className="inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        color: total > 0 ? CV_ACCENT : 'var(--lg-on-surface-variant)',
                        background: total > 0 ? 'rgba(255,225,108,0.10)' : 'var(--lg-overlay-medium)',
                        border: `1px solid ${total > 0 ? 'rgba(255,225,108,0.30)' : 'var(--lg-overlay-border)'}`,
                      }}
                    >
                      {total} informe{total === 1 ? '' : 's'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="glass-card rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setAgenteId(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
                aria-label="Volver a agentes"
              >
                <IconChevronLeft size={16} />
              </button>
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: `${agenteSeleccionado.color}22`,
                  color: agenteSeleccionado.color,
                  border: `1px solid ${agenteSeleccionado.color}55`,
                }}
              >
                <span className="material-symbols-outlined">{agenteSeleccionado.icono}</span>
              </span>
              <div>
                <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">{agenteSeleccionado.nombre}</h2>
                <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                  {itemsDelAgente.length} informe{itemsDelAgente.length === 1 ? '' : 's'} disponible{itemsDelAgente.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>
          </div>

          {itemsDelAgente.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Aún no existen informes para {agenteSeleccionado.nombre}. Cuando una ficha de este agente se guarde con
              &quot;Guardar y generar reporte&quot; y sus firmas queden registradas, aparecerá aquí.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-3 pr-3">Código de ficha</th>
                    <th className="pb-3 pr-3">Estado</th>
                    <th className="pb-3 pr-3">Fecha</th>
                    <th className="pb-3">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {itemsDelAgente.map((f) => {
                    const firmasListas = f.estadoCaptura === 'capturada';
                    return (
                      <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                        <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-medium">{codigoFicha(f.fichaId)}</td>
                        <td className="py-3 pr-3">
                          <EstadoInformeBadge estado={f.estadoCaptura} />
                        </td>
                        <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.fechaCampo}</td>
                        <td className="py-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled
                              title="Disponible próximamente"
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-3 h-9 text-[12.5px] font-medium text-[var(--lg-on-surface-variant)] opacity-60 cursor-not-allowed"
                            >
                              <IconEye size={15} />
                              Ver ficha
                            </button>
                            <button
                              type="button"
                              disabled
                              title="Disponible próximamente"
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-3 h-9 text-[12.5px] font-medium text-[var(--lg-on-surface-variant)] opacity-60 cursor-not-allowed"
                            >
                              <IconFileTypePdf size={15} />
                              PDF
                            </button>
                            <button
                              type="button"
                              disabled
                              title="Disponible próximamente"
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-3 h-9 text-[12.5px] font-medium text-[var(--lg-on-surface-variant)] opacity-60 cursor-not-allowed"
                            >
                              {firmasListas ? <IconFileSpreadsheet size={15} /> : <IconLock size={15} />}
                              Excel
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
