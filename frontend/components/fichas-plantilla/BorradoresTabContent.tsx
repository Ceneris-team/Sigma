'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconCircleCheck, IconEdit, IconFileText, IconLoader2, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';
import { PARAM_BORRADOR_NUEVO } from './FichasCampoTabs';
import { useEstadoConexion } from './EstadoConexionBadge';
import {
  contarPendientesPlantilla,
  eliminarPendientePlantilla,
  listarPendientesPlantilla,
  sincronizarPendientesPlantilla,
  type FichaPendientePlantilla,
} from '@/modules/fichas-plantilla/plantilla-offline';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { programaParam } from '@/lib/programa-activo';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

interface ProyectoExcel {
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
  /** Solo en las fichas que aún viven en el dispositivo (modo offline). */
  esLocal?: boolean;
  /** Slug de la pantalla del agente, ya conocido en las fichas locales. */
  rutaAgente?: string;
}

/** Ficha de la cola local con la forma que espera la tabla. */
function pendienteComoBorrador(p: FichaPendientePlantilla): BorradorFicha {
  return {
    id: p.idLocal,
    proyectoId: p.proyectoId,
    estado: 'borrador',
    fechaCampo: p.fechaCampo,
    dniEvaluado: p.dniEvaluado,
    nombreEvaluado: p.nombreEvaluado,
    proyectoCodigo: null,
    proyectoNombre: p.proyectoNombre,
    agenteNombre: p.agenteNombre,
    ultimaObservacion: null,
    codigoCadena: null,
    nombreMonitorista: p.nombreMonitorista,
    esLocal: true,
    rutaAgente: p.rutaAgente,
  };
}

// Nombre del agente en la BD -> slug de ruta de Cerro Verde. La Vibración se
// guarda como dos agentes separados (Mano Brazo / Cuerpo Completo) que
// comparten la misma pantalla.
const AGENTE_NOMBRE_A_RUTA_PLANTILLA: Record<string, string> = {
  'Dosimetría': 'dosimetria',
  'Vibración Mano Brazo': 'vibracion',
  'Vibración Cuerpo Completo': 'vibracion',
  // `Polvo Respirable y Sílice` y `Ácido Sulfúrico (Neblinas Ácidas)` son los
  // nombres REALES en `agentes_monitoreo` — las claves anteriores ('Polvo',
  // 'Neblina Ácida') nunca calzaban con ninguna ficha real.
  'Polvo Respirable y Sílice': 'polvo',
  'Arsénico': 'arsenico',
  'Humos Metálicos': 'humos-metalicos',
  'Plomo': 'plomo',
  'Ácido Sulfúrico (Neblinas Ácidas)': 'neblina-acida',
  'Metales Pesados': 'metales-pesados',
  'Iluminación': 'iluminacion',
  'Sonometría': 'sonometria',
  // Nombre canónico en `agentes_monitoreo` + legado previo a la fusión.
  'COV': 'gases-voc',
  'COVs': 'gases-voc',
  // VOC con equipo de lectura directa Blackline: agente y ficha propios (ver 0063).
  'Gases VOC Blackline': 'gases-voc-blackline',
  'Gases SO2 y H2S': 'gases-so2-h2s',
  'Ácido Inorgánico Volátil': 'acido-inorganico-volatil',
};

function fmtFecha(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function BorradoresTabContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Ficha que el monitorista acaba de guardar y que lo trajo hasta aquí (ver
  // `urlBorradoresPlantilla`): se resalta en la tabla para que la reconozca de una.
  const fichaRecien = searchParams.get(PARAM_BORRADOR_NUEVO);
  const [items, setItems] = useState<BorradorFicha[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const { online } = useEstadoConexion();
  const [sincronizando, setSincronizando] = useState(false);

  // No reinicia `cargando`/`error` al entrar: el estado inicial ya es "cargando",
  // y ponerlos aquí obligaría a un setState síncrono dentro del efecto.
  const cargar = async () => {
    let locales: BorradorFicha[] = [];
    try {
      locales = (await listarPendientesPlantilla()).map(pendienteComoBorrador);
    } catch {
      /* sin almacén local: se muestran solo los del servidor */
    }
    Promise.all([
      apiFetch<ProyectoExcel[]>(`/monitoreo/proyectos?programa=${programaParam()}`),
      apiFetch<BorradorFicha[]>('/monitoreo/fichas/borradores'),
    ])
      .then(([proyectosExcel, borradores]) => {
        const nombresExcel = new Set(proyectosExcel.map((p) => p.nombre));
        const delServidor = borradores.filter(
          (b) => nombresExcel.has(b.proyectoNombre) && b.agenteNombre in AGENTE_NOMBRE_A_RUTA_PLANTILLA,
        );
        // Las locales van primero: son las que el monitorista acaba de llenar
        // y las únicas sobre las que todavía tiene que hacer algo.
        setItems([...locales, ...delServidor]);
        setError(null);
      })
      .catch((e) => {
        // Sin API seguimos mostrando lo que hay en el dispositivo: es
        // justamente el caso para el que existe el modo offline.
        setItems(locales);
        setError(
          locales.length > 0
            ? null
            : getErrorMessage(e, 'No se pudo cargar el listado de borradores.'),
        );
      })
      .finally(() => setCargando(false));
  };

  useEffect(() => {
    void cargar();
  }, []);

  // Al recuperar la conexión, sube lo que quedó en la cola y refresca. (La
  // subida también corre en segundo plano en cualquier pantalla, ver
  // `SincronizadorOffline`; el candado entre pestañas evita subir dos veces.)
  useEffect(() => {
    if (!online) return;
    let activo = true;
    const subir = async () => {
      if ((await contarPendientesPlantilla()) === 0) return;
      setSincronizando(true);
      try {
        await sincronizarPendientesPlantilla({ automatica: true });
        if (activo) void cargar();
      } finally {
        if (activo) setSincronizando(false);
      }
    };
    void subir();
    return () => {
      activo = false;
    };
  }, [online]);

  const editar = (b: BorradorFicha) => {
    const slug = b.rutaAgente ?? AGENTE_NOMBRE_A_RUTA_PLANTILLA[b.agenteNombre];
    if (!slug) return;
    const params = new URLSearchParams();
    params.set('proyectoId', b.proyectoId);
    params.set('ficha_id', b.id);
    router.push(enEspacio(`/campo/${slug}?${params}`));
  };

  const eliminar = async (b: BorradorFicha) => {
    if (!window.confirm('¿Eliminar este borrador? Esta acción no se puede deshacer.')) return;
    if (b.esLocal) {
      await eliminarPendientePlantilla(b.id);
      setItems((prev) => prev.filter((x) => x.id !== b.id));
      return;
    }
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
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            color: PLANTILLA_ACCENT,
            boxShadow: '0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconFileText size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Borradores
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Fichas del espacio guardadas como borrador (o devueltas con una observación) para continuar luego.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      {!online && (
        <div className="rounded-xl border border-orange-400/40 bg-orange-400/10 px-4 py-3 text-sm text-orange-300">
          Sin conexión. Se muestran las fichas guardadas en este dispositivo; se subirán solas
          en cuanto vuelva la red.
        </div>
      )}

      {sincronizando && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          <IconLoader2 size={16} className="animate-spin" />
          Subiendo las fichas que se llenaron sin conexión…
        </div>
      )}

      {/* Confirmación del guardado. Solo se muestra si la ficha realmente está
        * en la lista: si el listado aún no cargó, o la ficha quedó fuera del
        * filtro, no se afirma algo que la tabla no respalda. */}
      {fichaRecien && items.some((b) => b.id === fichaRecien) && (
        <div
          className="flex items-start gap-3 rounded-xl px-4 py-3 text-sm"
          style={{
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 8%, transparent)',
          }}
        >
          <IconCircleCheck size={18} className="mt-0.5 shrink-0" style={{ color: PLANTILLA_ACCENT }} />
          <p className="text-[var(--lg-on-surface)]">
            Tu ficha se guardó como borrador y queda resaltada abajo. Puedes continuarla cuando
            quieras con el botón de editar.
          </p>
        </div>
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
                {items.map((b) => {
                  const recien = b.id === fichaRecien;
                  return (
                  <tr
                    key={b.id}
                    className="border-t border-[var(--lg-overlay-border)]"
                    style={
                      recien
                        ? {
                            background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)',
                            boxShadow: `inset 3px 0 0 ${PLANTILLA_ACCENT}`,
                          }
                        : undefined
                    }
                  >
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-mono text-[12px]">
                      {b.codigoCadena || '—'}
                      {recien && (
                        <span
                          className="ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-black"
                          style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
                        >
                          Recién guardada
                        </span>
                      )}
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
                      {b.esLocal ? (
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] border border-orange-400/40 bg-orange-400/10 text-orange-400"
                          title="Se llenó sin conexión y todavía no llega al servidor. Subirá sola al recuperar internet."
                        >
                          Sin sincronizar
                        </span>
                      ) : (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(b.estado).className}`}
                        title={b.estado === 'observado' ? (b.ultimaObservacion ?? undefined) : undefined}
                      >
                        {getEstadoFichaBadge(b.estado).label}
                      </span>
                      )}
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
                          className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-9 h-9 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:border-project/40 transition-colors"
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
