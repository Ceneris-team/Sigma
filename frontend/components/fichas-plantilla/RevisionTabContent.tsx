'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconClipboardCheck } from '@tabler/icons-react';
import { apiFetch, ApiError, getErrorMessage } from '@/lib/api';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { programaParam } from '@/lib/programa-activo';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

interface FichaPendienteRevision {
  fichaId: string;
  estado: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  /** Monitorista de campo que creó la cadena. */
  creadoPorNombre: string | null;
  /** Monitorista de oficina que la completó y generó el reporte (si pasó por
   *  el flujo campo→oficina; si el mismo monitorista la hizo de un tirón,
   *  suele coincidir con `creadoPorNombre`). */
  completadoPorNombre: string | null;
}

/** "Quién hizo esta cadena": si campo y oficina son personas distintas se ven
 *  ambas; si es la misma (o solo hay una etapa), un solo nombre. */
function realizadaPor(f: Pick<FichaPendienteRevision, 'creadoPorNombre' | 'completadoPorNombre'>): string {
  const campo = f.creadoPorNombre;
  const oficina = f.completadoPorNombre;
  if (campo && oficina && campo !== oficina) return `Campo: ${campo} · Oficina: ${oficina}`;
  return oficina || campo || '—';
}

/** Ruta de la pantalla del agente en modo revisión (solo los agentes que ya la tienen). */
function rutaFichaCompleta(f: { agenteNombre: string; proyectoId: string; fichaId: string }): string | null {
  const nombre = f.agenteNombre.toLowerCase();
  // `arsénico` lleva tilde en `agentes_monitoreo.nombre`, así que hay que
  // quitar diacríticos antes de comparar.
  const sinTildes = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const slug = nombre.startsWith('dosimetr')
    ? 'dosimetria'
    : nombre.includes('polvo respirable')
      ? 'polvo'
      : sinTildes.startsWith('arsenico')
        ? 'arsenico'
        : sinTildes.startsWith('humos metalicos')
          ? 'humos-metalicos'
          : nombre.startsWith('plomo')
            ? 'plomo'
            : sinTildes.startsWith('acido sulfurico')
              ? 'neblina-acida'
              : nombre.startsWith('metales pesados')
                ? 'metales-pesados'
                : sinTildes.startsWith('vibracion')
                  ? 'vibracion'
                  // "Gases VOC Blackline" antes que el genérico COV/VOC: es un
                  // agente propio (equipo de lectura directa), no un alias.
                  : nombre.startsWith('gases voc blackline')
                    ? 'gases-voc-blackline'
                    : nombre === 'cov' || nombre === 'covs' || nombre.includes('voc')
                      ? 'gases-voc'
                      : sinTildes.startsWith('gases so2')
                        ? 'gases-so2-h2s'
                        : sinTildes.startsWith('acido inorganico volatil')
                          ? 'acido-inorganico-volatil'
                          : sinTildes.startsWith('iluminacion')
                            ? 'iluminacion'
                            : null;
  if (!slug) return null;
  return enEspacio(`/campo/${slug}?proyectoId=${f.proyectoId}&ficha_id=${f.fichaId}&modo=revision`);
}

export function RevisionTabContent() {
  const [items, setItems] = useState<FichaPendienteRevision[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);

  // No reinicia `cargando`/`error` al entrar: el estado inicial ya es "cargando",
  // y ponerlos aquí obligaría a un setState síncrono dentro del efecto.
  const cargar = () => {
    apiFetch<FichaPendienteRevision[]>(`/monitoreo/fichas/pendientes-revision?programa=${programaParam()}`)
      .then((data) => {
        setItems(data);
        setError(null);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 403) {
          setSinPermiso(true);
        } else {
          setError(getErrorMessage(e, 'No se pudo cargar la bandeja de revisión.'));
        }
      })
      .finally(() => setCargando(false));
  };

  useEffect(() => {
    cargar();
  }, []);

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: `1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)`,
            color: PLANTILLA_ACCENT,
            boxShadow: `0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)`,
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconClipboardCheck size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Revisión
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Fichas del espacio enviadas a revisión: apruébalas u obsérvalas con un motivo.
          </p>
        </div>
      </div>

      {sinPermiso ? (
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          No tienes permiso para revisar fichas. Solo el rol Analista de Gabinete (u otro revisor asignado) puede acceder a esta bandeja.
        </div>
      ) : (
        <section className="glass-card rounded-2xl p-6">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
            Pendientes de aprobar u observar
          </label>

          {error && (
            <div className="mb-4 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {cargando ? (
            <div className="flex flex-col gap-2">
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              No hay fichas pendientes de revisión por ahora.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-3 pr-3">Proyecto</th>
                    <th className="pb-3 pr-3">Agente</th>
                    <th className="pb-3 pr-3">Ficha</th>
                    <th className="pb-3 pr-3">Realizada por</th>
                    <th className="pb-3 pr-3">Estado</th>
                    <th className="pb-3" />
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
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {realizadaPor(f)}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(f.estado).className}`}
                        >
                          {getEstadoFichaBadge(f.estado).label}
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {rutaFichaCompleta(f) && (
                          <Link
                            href={rutaFichaCompleta(f) as string}
                            className="text-xs font-semibold px-3 py-1.5 rounded-full"
                            style={{ color: PLANTILLA_ACCENT, background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)' }}
                          >
                            Revisar
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
