'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, ApiError } from '@/lib/api';

interface FichaDetalle {
  id: string;
  fechaCampo: string;
  codigoCadena: string | null;
  estado: string;
  agenteNombre: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  /** Cuándo se creó la ficha = cuándo la inició el monitorista de campo. */
  createdAt: string;
  creadoPorNombre: string | null;
  /** Solo si pasó por el flujo campo→oficina y alguien la completó. */
  completadoPor: string | null;
  completadoPorNombre: string | null;
  fechaCompletado: string | null;
  /** Snapshots congelados — ver §3.3/§8 de HANDOFF_2026-08-10: "lo que dejó
   *  campo" y "lo que generó oficina", cada uno con forma propia por agente. */
  datosAgenteCampo: unknown;
  datosAgenteOficina: unknown;
}

interface HistorialItem {
  id: string;
  accion: 'aprobada' | 'observada' | 'anulada' | 'enviada' | 'editada';
  usuarioId: string | null;
  usuarioNombre: string | null;
  comentario: string | null;
  fecha: string;
}

interface DetalleResponse {
  ficha: FichaDetalle;
  historial: HistorialItem[];
}

function fmtFecha(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Convierte `puntoReferencial` / `valor_min` en "Punto Referencial" / "Valor Min". */
function humanizarClave(clave: string): string {
  const conEspacios = clave
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return conEspacios.charAt(0).toUpperCase() + conEspacios.slice(1);
}

/** Vacío en cualquiera de sus formas (null/undefined/''/[]/{}). */
function esVacio(v: unknown): boolean {
  if (v === null || v === undefined || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false;
}

/**
 * Renderizador genérico de `datosAgenteCampo`/`datosAgenteOficina`: cada
 * agente CV guarda una forma de JSON distinta (tablas de resultados,
 * condiciones ambientales, listas de puntos…), así que en vez de un
 * formulario propio por agente se muestra como una lista de campo: valor,
 * recursiva para objetos/arreglos anidados.
 */
function ValorVersion({ valor }: { valor: unknown }): ReactNode {
  if (esVacio(valor)) return <span className="text-gray-400">—</span>;

  if (Array.isArray(valor)) {
    return (
      <div className="flex flex-col gap-2">
        {(valor as unknown[]).map((item, i) => (
          <div key={i} className="rounded-lg border border-gray-200 dark:border-white/10 p-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1.5">
              #{i + 1}
            </div>
            <ValorVersion valor={item} />
          </div>
        ))}
      </div>
    );
  }

  if (typeof valor === 'object') {
    const entradas = Object.entries(valor as Record<string, unknown>).filter(([, v]) => !esVacio(v));
    if (entradas.length === 0) return <span className="text-gray-400">—</span>;
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
        {entradas.map(([clave, v]) => (
          <div key={clave} className={typeof v === 'object' ? 'sm:col-span-2' : undefined}>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              {humanizarClave(clave)}
            </div>
            <div className="text-sm text-gray-800 dark:text-white mt-0.5 whitespace-pre-wrap">
              {typeof v === 'object' ? <ValorVersion valor={v} /> : String(v)}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return <span className="text-sm text-gray-800 dark:text-white">{String(valor)}</span>;
}

/** Ventana superpuesta (sobre el modal principal) con el snapshot de una etapa. */
function VersionOverlay({
  titulo,
  datos,
  onClose,
}: {
  titulo: string;
  datos: unknown;
  onClose: () => void;
}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <h3 className="text-base font-bold text-[#0B2341] dark:text-white">{titulo}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xl leading-none"
          >
            ×
          </button>
        </div>
        <ValorVersion valor={datos} />
      </div>
    </div>,
    document.body,
  );
}

/** Una etapa del historial (Campo / Oficina / Gabinete): fecha, quién, y
 *  opcionalmente un botón para ver el snapshot completo de esa etapa. */
function EtapaHistorial({
  titulo,
  fecha,
  nombre,
  pendienteTexto,
  onVerVersion,
}: {
  titulo: string;
  fecha: string | null;
  nombre: string | null;
  pendienteTexto: string;
  onVerVersion?: () => void;
}) {
  return (
    <div className="rounded-lg border border-gray-100 dark:border-white/10 px-3 py-2.5 flex items-center justify-between gap-3">
      <div>
        <div className="text-xs font-bold text-gray-700 dark:text-gray-300">{titulo}</div>
        {fecha ? (
          <>
            <p className="text-sm text-gray-800 dark:text-white mt-0.5">{nombre || 'Sin nombre registrado'}</p>
            <p className="text-xs text-gray-400 mt-0.5">{fmtFecha(fecha)}</p>
          </>
        ) : (
          <p className="text-xs text-gray-400 mt-0.5">{pendienteTexto}</p>
        )}
      </div>
      {fecha && onVerVersion && (
        <button
          type="button"
          onClick={onVerVersion}
          className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors"
        >
          Ver versión
        </button>
      )}
    </div>
  );
}

/**
 * Vista de solo lectura de una cadena de Cerro Verde — usada desde la pestaña
 * "Aprobadas" para ver el detalle sin abrir el formulario completo del
 * agente. La edición y aprobación se hacen en la ficha completa (`?modo=revision`
 * en la pantalla del agente, ver `RevisionTabContent.tsx`); este modal es
 * puramente informativo: quién inició la cadena (campo), quién la completó
 * (oficina) y quién la aprobó (gabinete), cada uno con su fecha y, para
 * campo/oficina, un botón para ver el snapshot completo que dejaron.
 */
export function CvRevisionFichaModal({
  fichaId,
  onClose,
}: {
  fichaId: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<DetalleResponse | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versionAbierta, setVersionAbierta] = useState<'campo' | 'oficina' | null>(null);

  useEffect(() => {
    if (!fichaId) return;
    let cancelled = false;
    setVersionAbierta(null);

    (async () => {
      setCargando(true);
      setError(null);
      try {
        const res = await apiFetch<DetalleResponse>(`/monitoreo/fichas/${fichaId}/revision`);
        if (!cancelled) setData(res);
      } catch (e) {
        if (!cancelled) setError(e instanceof ApiError ? e.message : 'Error al cargar la ficha');
      } finally {
        if (!cancelled) setCargando(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fichaId]);

  if (!fichaId || typeof document === 'undefined') return null;

  // Última aprobación registrada en el historial (normalmente hay una sola;
  // si se re-aprobó tras una edición, la más reciente es la que vale).
  const aprobacion = data?.historial.find((h) => h.accion === 'aprobada') ?? null;

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">
              {data ? `${data.ficha.agenteNombre} — ${data.ficha.proyectoNombre}` : 'Cargando ficha…'}
            </h2>
            {data && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {data.ficha.proyectoCodigo ? `${data.ficha.proyectoCodigo} · ` : ''}
                {data.ficha.codigoCadena ? `${data.ficha.codigoCadena} · ` : ''}
                Estado: <span className="font-semibold">{data.ficha.estado}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xl leading-none"
          >
            ×
          </button>
        </div>

        {cargando && <p className="text-sm text-gray-500 py-8 text-center">Cargando…</p>}
        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
            {error}
          </div>
        )}

        {data && !cargando && (
          <section className="flex flex-col gap-2.5">
            <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-0.5">Historial</h3>

            <EtapaHistorial
              titulo="Campo — inició la cadena"
              fecha={data.ficha.createdAt}
              nombre={data.ficha.creadoPorNombre}
              pendienteTexto="—"
              onVerVersion={
                !esVacio(data.ficha.datosAgenteCampo) ? () => setVersionAbierta('campo') : undefined
              }
            />
            <EtapaHistorial
              titulo="Oficina — completó y generó el reporte"
              fecha={data.ficha.fechaCompletado}
              nombre={data.ficha.completadoPorNombre}
              pendienteTexto="Aún no pasó por oficina (o la generó el mismo monitorista de campo)."
              onVerVersion={
                !esVacio(data.ficha.datosAgenteOficina) ? () => setVersionAbierta('oficina') : undefined
              }
            />
            <EtapaHistorial
              titulo="Gabinete — aprobó la cadena"
              fecha={aprobacion?.fecha ?? null}
              nombre={aprobacion?.usuarioNombre ?? null}
              pendienteTexto="Todavía no aprobada."
            />
          </section>
        )}

        {data && versionAbierta === 'campo' && (
          <VersionOverlay
            titulo="Versión de campo"
            datos={data.ficha.datosAgenteCampo}
            onClose={() => setVersionAbierta(null)}
          />
        )}
        {data && versionAbierta === 'oficina' && (
          <VersionOverlay
            titulo="Versión de oficina"
            datos={data.ficha.datosAgenteOficina}
            onClose={() => setVersionAbierta(null)}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}
