'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconEdit, IconFileText, IconLoader2, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';

const CV_ACCENT = 'rgb(255, 225, 108)';

interface ProyectoCV {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface BorradorFicha {
  id: string;
  proyectoId: string;
  estado: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  ultimaObservacion: string | null;
  codigoCadena: string | null;
  nombreMonitorista: string | null;
}

// Nombre del agente en la BD -> slug de ruta de Cerro Verde. La Vibración se
// guarda como dos agentes separados (Mano Brazo / Cuerpo Completo) que
// comparten la misma pantalla.
const AGENTE_NOMBRE_A_RUTA_CV: Record<string, string> = {
  'Dosimetría': 'dosimetria',
  'Vibración Mano Brazo': 'vibracion',
  'Vibración Cuerpo Completo': 'vibracion',
  'Polvo': 'polvo',
  'Arsénico': 'arsenico',
  'Humos Metálicos': 'humos-metalicos',
  'Plomo': 'plomo',
  'Neblina Ácida': 'neblina-acida',
  'Metales Pesados': 'metales-pesados',
  // Nombre canónico en `agentes_monitoreo` + legado previo a la fusión.
  'COV': 'gases-voc',
  'COVs': 'gases-voc',
  // VOC con equipo de lectura directa Blackline: agente y ficha propios (ver 0063).
  'Gases VOC Blackline': 'gases-voc-blackline',
};

function fmtFecha(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function BorradoresTabContent() {
  const router = useRouter();
  const [items, setItems] = useState<BorradorFicha[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  // No reinicia `cargando`/`error` al entrar: el estado inicial ya es "cargando",
  // y ponerlos aquí obligaría a un setState síncrono dentro del efecto.
  const cargar = () => {
    Promise.all([
      apiFetch<ProyectoCV[]>('/monitoreo/proyectos?programa=CV'),
      apiFetch<BorradorFicha[]>('/monitoreo/fichas/borradores'),
    ])
      .then(([proyectosCV, borradores]) => {
        const nombresCV = new Set(proyectosCV.map((p) => p.nombre));
        setItems(
          borradores.filter(
            (b) => nombresCV.has(b.proyectoNombre) && b.agenteNombre in AGENTE_NOMBRE_A_RUTA_CV,
          ),
        );
        setError(null);
      })
      .catch((e) => {
        setError(getErrorMessage(e, 'No se pudo cargar el listado de borradores.'));
      })
      .finally(() => setCargando(false));
  };

  useEffect(() => {
    cargar();
  }, []);

  const editar = (b: BorradorFicha) => {
    const slug = AGENTE_NOMBRE_A_RUTA_CV[b.agenteNombre];
    if (!slug) return;
    const params = new URLSearchParams();
    params.set('proyectoId', b.proyectoId);
    params.set('ficha_id', b.id);
    router.push(`/inicioCV/${slug}?${params}`);
  };

  const eliminar = async (b: BorradorFicha) => {
    if (!window.confirm('¿Eliminar este borrador? Esta acción no se puede deshacer.')) return;
    setEliminandoId(b.id);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${b.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((x) => x.id !== b.id));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar el borrador.'));
    } finally {
      setEliminandoId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: '1px solid rgba(255, 225, 108, 0.45)',
            color: CV_ACCENT,
            boxShadow: '0 0 24px rgba(255, 225, 108, 0.25)',
            background: 'rgba(255, 225, 108, 0.06)',
          }}
        >
          <IconFileText size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Borradores
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Fichas de Cerro Verde guardadas como borrador (o devueltas con una observación) para continuar luego.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      <section className="glass-card rounded-2xl p-6">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
          Fichas pendientes de completar
        </label>

        {cargando ? (
          <div className="flex flex-col gap-2">
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            No tienes borradores guardados. Al hacer clic en «Guardar borrador» en cualquier ficha, aparecerá aquí.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                  <th className="pb-3 pr-3">Código de cadena</th>
                  <th className="pb-3 pr-3">Agente</th>
                  <th className="pb-3 pr-3">Evaluado</th>
                  <th className="pb-3 pr-3">Fecha</th>
                  <th className="pb-3 pr-3">Guardado por</th>
                  <th className="pb-3 pr-3">Estado</th>
                  <th className="pb-3" />
                </tr>
              </thead>
              <tbody>
                {items.map((b) => (
                  <tr key={b.id} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-mono text-[12px]">
                      {b.codigoCadena || '—'}
                    </td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{b.agenteNombre}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                      {b.nombreEvaluado || 'Sin colaborador asignado'}
                      {b.dniEvaluado ? ` (${b.dniEvaluado})` : ''}
                    </td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{fmtFecha(b.fechaCampo)}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                      {b.nombreMonitorista || '—'}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(b.estado).className}`}
                        title={b.estado === 'observado' ? (b.ultimaObservacion ?? undefined) : undefined}
                      >
                        {getEstadoFichaBadge(b.estado).label}
                      </span>
                      {b.estado === 'observado' && b.ultimaObservacion && (
                        <p className="text-amber-500 dark:text-amber-400 text-[11px] mt-1 max-w-xs">
                          ✎ {b.ultimaObservacion}
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => editar(b)}
                          className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-9 h-9 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:border-[rgba(255,225,108,0.4)] transition-colors"
                          aria-label="Continuar ficha"
                          title="Continuar"
                        >
                          <IconEdit size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void eliminar(b)}
                          disabled={eliminandoId === b.id}
                          className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-9 h-9 text-[var(--lg-on-surface-variant)] hover:text-red-400 hover:border-red-400/40 transition-colors disabled:opacity-50"
                          aria-label="Eliminar borrador"
                          title="Eliminar"
                        >
                          {eliminandoId === b.id ? <IconLoader2 size={14} className="animate-spin" /> : <IconTrash size={14} />}
                        </button>
                      </div>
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
