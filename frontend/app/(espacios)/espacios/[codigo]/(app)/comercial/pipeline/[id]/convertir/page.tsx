'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconLoader2,
  IconRefresh,
  IconX,
} from '@tabler/icons-react';
import { comercialService } from '@/modules/comercial/comercial.service';
import type { PreconversionData } from '@/modules/comercial/pipeline.types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface Cliente {
  id: string;
  razonSocial: string;
}
interface Sede {
  id: string;
  nombre: string;
}

const inputCls =
  'w-full rounded-lg border border-black/[0.08] dark:border-white/10 px-3 py-2 text-[13px] bg-white dark:bg-[#0e1c2f] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30';

function fmtFecha(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function fmtDatetime(ts: string) {
  return new Date(ts).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ConversionCotizacionPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<PreconversionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [clienteId, setClienteId] = useState('');
  const [sedeMineraId, setSedeMineraId] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [nombreProyecto, setNombreProyecto] = useState('');
  const [convirtiendo, setConvirtiendo] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelado = false;

    const load = async () => {
      try {
        const [d, c, s] = await Promise.all([
          comercialService.obtenerPreconversion(params.id),
          fetch(`${API}/clientes`, { credentials: 'include' }).then((r) => r.json()),
          fetch(`${API}/sedes-mineras`, { credentials: 'include' }).then((r) => r.json()),
        ]);
        if (cancelado) return;
        setData(d);
        if (d.clienteId) setClienteId(d.clienteId);
        if (d.sedeMineraId) setSedeMineraId(d.sedeMineraId);
        setNombreProyecto(`${d.tipoServicio} — ${d.nombreCliente}`);
        setClientes(Array.isArray(c) ? c : []);
        setSedes(Array.isArray(s) ? s : []);
      } catch {
        if (!cancelado) setError('No se pudo cargar la cotización.');
      } finally {
        if (!cancelado) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelado = true;
    };
  }, [params.id]);

  const handleConvertir = async () => {
    if (!clienteId || !sedeMineraId || !fechaFin) {
      setError('Debe seleccionar cliente, sede y fecha de fin del proyecto.');
      return;
    }
    setConvirtiendo(true);
    setError('');
    try {
      const res = await comercialService.convertirOportunidad(params.id, {
        clienteId,
        sedeMineraId,
        fechaFin,
        nombreProyecto: nombreProyecto.trim() || undefined,
      });
      router.push(enEspacio(`/cronograma/${res.proyecto.id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo convertir la cotización.');
    } finally {
      setConvirtiendo(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-gray-500">
        <IconLoader2 size={22} className="animate-spin mr-2" />
        Cargando cotización…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center">
        <p className="text-red-600 mb-4">{error || 'Cotización no encontrada.'}</p>
        <Link href={enEspacio("/comercial/pipeline")} className="text-[#185FA5] text-sm hover:underline">
          ← Volver al pipeline
        </Link>
      </div>
    );
  }

  const esRechazado = data.estado === 'rechazado';
  const yaConvertido = !!data.proyectoId;

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-5">
        <Link
          href={enEspacio("/comercial/pipeline")}
          className="text-[12px] text-gray-500 hover:text-[#185FA5] flex items-center gap-1"
        >
          <IconArrowLeft size={14} /> Pipeline
        </Link>
        <span className="text-gray-300">/</span>
        <span className="text-[12px] text-gray-400 truncate">{data.codigoCotizacion ?? data.id.slice(0, 8)}</span>
      </div>

      <div className="flex items-center gap-3 mb-1">
        <div className="w-8 h-8 rounded-full bg-[#185FA5]/10 flex items-center justify-center text-[#185FA5]">
          <IconRefresh size={16} />
        </div>
        <h1 className="text-[20px] font-bold text-[#0B2341] dark:text-white">
          Conversión de Cotización
        </h1>
      </div>
      <p className="text-[12px] text-gray-400 mb-6 ml-11">
        Transfiera datos comerciales a la planificación operativa automáticamente.
        <span className="ml-2 text-[#185FA5] font-medium">Rol: Área Comercial</span>
      </p>

      {/* ── Bloqueado: rechazado ── */}
      {esRechazado && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/10 p-6 flex gap-4">
          <IconX size={22} className="shrink-0 text-red-600 mt-0.5" />
          <div>
            <p className="font-semibold text-red-700 dark:text-red-400 mb-1">
              No se puede convertir esta cotización
            </p>
            <p className="text-[13px] text-red-600 dark:text-red-400">
              Este proyecto fue rechazado y no puede convertirse a activo.
            </p>
            <Link
              href={enEspacio("/comercial/pipeline")}
              className="mt-4 inline-block text-[12px] text-[#185FA5] hover:underline"
            >
              ← Volver al pipeline
            </Link>
          </div>
        </div>
      )}

      {/* ── Ya convertido ── */}
      {!esRechazado && yaConvertido && (
        <div className="rounded-2xl border border-green-200 dark:border-green-900/40 bg-green-50 dark:bg-green-900/10 p-6 flex gap-4">
          <IconCheck size={22} className="shrink-0 text-green-600 mt-0.5" />
          <div>
            <p className="font-semibold text-green-700 dark:text-green-400 mb-1">
              Cotización convertida a proyecto activo
            </p>
            {data.convertidoEn && (
              <p className="text-[12px] text-green-600 dark:text-green-500">
                Fecha de conversión: {fmtDatetime(data.convertidoEn)}
              </p>
            )}
            <div className="flex flex-wrap gap-2 mt-4">
              <Link
                href={enEspacio(`/cronograma/${data.proyectoId}`)}
                className="text-[12px] px-3 py-1.5 rounded-lg bg-[#185FA5] text-white hover:bg-[#145089]"
              >
                Ver en Cronograma →
              </Link>
              <Link
                href={enEspacio("/comercial/pipeline")}
                className="text-[12px] px-3 py-1.5 rounded-lg border text-gray-600 dark:text-gray-400"
              >
                Volver al pipeline
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ── Pendiente de aprobación ── */}
      {!esRechazado && !yaConvertido && data.estado === 'en_cotizacion' && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/10 p-5 flex gap-3 mb-4">
          <IconAlertTriangle size={18} className="shrink-0 text-amber-600 mt-0.5" />
          <p className="text-[13px] text-amber-700 dark:text-amber-300">
            Esta cotización aún está <strong>en cotización</strong>. Para convertirla en proyecto activo
            primero debe ser <strong>aprobada</strong> desde el pipeline.
          </p>
        </div>
      )}

      {/* ── Tarjeta resumen (siempre visible) ── */}
      {!esRechazado && (
        <div className="rounded-2xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] shadow-sm overflow-hidden mb-4">
          <div className="p-5 border-b border-black/[0.06] dark:border-white/[0.06]">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-4">
              Confirmar Activación de Proyecto
            </p>
            <p className="text-[12px] text-gray-500 mb-4">
              Por favor, valide los datos de la cotización antes de crear el proyecto activo en el cronograma.
            </p>

            <div className="grid grid-cols-2 gap-x-6 gap-y-4 text-[12px]">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">
                  CLIENTE
                </p>
                <p className="font-semibold text-[#0B2341] dark:text-white">
                  {data.clienteRazonSocial ?? data.nombreCliente}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">
                  SEDE / UNIDAD
                </p>
                <p className="font-semibold text-[#0B2341] dark:text-white">
                  {data.sedeNombre ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">
                  TIPO DE SERVICIO
                </p>
                <p className="font-semibold text-[#0B2341] dark:text-white">{data.tipoServicio}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">
                  ALCANCE PRELIMINAR
                </p>
                <p className="font-semibold text-[#0B2341] dark:text-white">
                  {data.alcancePreliminar
                    ? `${data.alcancePreliminar}${data.puntosEstimados ? ` (${data.puntosEstimados} pts)` : ''}`
                    : data.puntosEstimados
                      ? `${data.puntosEstimados} Puntos de Monitoreo`
                      : '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">
                  FECHA ESTIMADA
                </p>
                <p className="font-semibold text-[#0B2341] dark:text-white">
                  {fmtFecha(data.fechaEjecucionEstimada)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">
                  ID COTIZACIÓN
                </p>
                <p className="font-mono font-semibold text-[#185FA5]">
                  {data.codigoCotizacion ?? '—'}
                </p>
              </div>
            </div>
          </div>

          <div className="px-5 py-3 bg-green-50 dark:bg-green-900/10 border-b border-green-100 dark:border-green-900/30">
            <span className="text-[11px] font-bold text-green-700 dark:text-green-400 flex items-center gap-1.5">
              <IconCheck size={14} />
              ESTADO COMERCIAL:{' '}
              {data.estado === 'aprobado'
                ? 'COTIZACIÓN APROBADA'
                : data.estado === 'en_cotizacion'
                  ? 'EN COTIZACIÓN'
                  : 'RECHAZADO'}
            </span>
          </div>

          {!yaConvertido && data.estado === 'aprobado' && (
            <div className="p-5 space-y-3">
              <p className="text-[12px] text-gray-500 mb-2">
                Complete los datos restantes para crear el proyecto en el cronograma:
              </p>

              {error && <p className="text-sm text-red-600">{error}</p>}

              <label className="block text-[11px] text-gray-500">
                Nombre del proyecto
                <input
                  value={nombreProyecto}
                  onChange={(e) => setNombreProyecto(e.target.value)}
                  className={`${inputCls} mt-1`}
                />
              </label>

              {!data.clienteId && (
                <label className="block text-[11px] text-gray-500">
                  Cliente *
                  <select
                    value={clienteId}
                    onChange={(e) => setClienteId(e.target.value)}
                    className={`${inputCls} mt-1`}
                  >
                    <option value="">Seleccionar cliente…</option>
                    {clientes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.razonSocial}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block text-[11px] text-gray-500">
                Sede minera *
                <select
                  value={sedeMineraId}
                  onChange={(e) => setSedeMineraId(e.target.value)}
                  className={`${inputCls} mt-1`}
                >
                  <option value="">Seleccionar sede…</option>
                  {sedes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-[11px] text-gray-500">
                Fecha fin del proyecto *
                <input
                  type="date"
                  value={fechaFin}
                  min={data.fechaEjecucionEstimada}
                  onChange={(e) => setFechaFin(e.target.value)}
                  className={`${inputCls} mt-1`}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* ── Acciones ── */}
      {!esRechazado && !yaConvertido && data.estado === 'aprobado' && (
        <div className="flex justify-center gap-3 mb-6">
          <Link
            href={enEspacio("/comercial/pipeline")}
            className="px-6 py-2.5 text-[13px] rounded-xl border border-black/10 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5"
          >
            Cancelar
          </Link>
          <button
            type="button"
            disabled={convirtiendo}
            onClick={() => void handleConvertir()}
            className="flex items-center gap-2 px-6 py-2.5 text-[13px] font-semibold rounded-xl bg-[#185FA5] text-white hover:bg-[#145089] disabled:opacity-60"
          >
            {convirtiendo ? (
              <>
                <IconLoader2 size={16} className="animate-spin" /> Convirtiendo…
              </>
            ) : (
              <>
                <IconArrowRight size={16} /> Convertir a Proyecto Activo
              </>
            )}
          </button>
        </div>
      )}

      {/* ── Nota de trazabilidad ── */}
      {!esRechazado && (
        <div className="rounded-xl bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 px-4 py-3 flex gap-2 text-[11px] text-blue-700 dark:text-blue-300">
          <span className="shrink-0 mt-0.5">ℹ</span>
          <span>
            <strong>Nota de Trazabilidad:</strong> Esta acción quedará registrada con la fecha de hoy.
            La cotización original se mantendrá en el historial comercial para auditoría.
          </span>
        </div>
      )}
    </div>
  );
}
