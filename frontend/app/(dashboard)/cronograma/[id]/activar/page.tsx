'use client';

import { useEffect, useState, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconCalendar,
  IconUpload,
  IconFileTypePdf,
  IconX,
  IconLoader2,
  IconAlertTriangle,
  IconCheck,
  IconTruck,
  IconSchool,
  IconPick,
  IconChevronRight,
} from '@tabler/icons-react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos alineados con GET /proyectos/:id ────────────────────────────────────
interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
  sedeMineraId: string;
  cliente: { id: string; razonSocial: string };
  sede: { id: string; nombre: string; diasTraslado: number; diasInduccion: number };
  tipoServicio: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  alertaFacturacion: boolean;
  sustentoDocUrl: string | null;
  sustentoDocNombre?: string | null;
}

interface SustentoHistorialItem {
  id: string;
  url: string;
  nombre: string;
  created_at: string;
  es_vigente: boolean;
}

interface SustentosResponse {
  vigente: { url: string; nombre: string } | null;
  historial: SustentoHistorialItem[];
}

interface BloqueProyectado {
  tipo_bloque: 'traslado' | 'induccion' | 'campo';
  fecha_inicio: string;
  fecha_fin: string;
  orden: number;
  duracion_dias: number;
}

interface PreviewResponse {
  sede: { id: string; nombre: string; dias_traslado: number; dias_induccion: number };
  bloques: BloqueProyectado[];
  fecha_fin_calculada: string;
  alerta_facturacion: boolean;
  alerta_facturacion_mensaje: string | null;
}

// ── Config visual de bloques ──────────────────────────────────────────────────
const BLOQUE_CONFIG = {
  traslado: {
    label:    'Traslado',
    icon:     IconTruck,
    bg:       'bg-orange-500',
    bgLight:  'bg-orange-50 dark:bg-orange-950/40',
    border:   'border-orange-200 dark:border-orange-800',
    text:     'text-orange-700 dark:text-orange-300',
  },
  induccion: {
    label:    'Inducción',
    icon:     IconSchool,
    bg:       'bg-blue-500',
    bgLight:  'bg-blue-50 dark:bg-blue-950/40',
    border:   'border-blue-200 dark:border-blue-800',
    text:     'text-blue-700 dark:text-blue-300',
  },
  campo: {
    label:    'Campo',
    icon:     IconPick,
    bg:       'bg-amber-400',
    bgLight:  'bg-amber-50 dark:bg-amber-950/40',
    border:   'border-amber-200 dark:border-amber-800',
    text:     'text-amber-700 dark:text-amber-300',
  },
} as const;

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function calcularAlerta(fechaFin: string): boolean {
  if (!fechaFin) return false;
  const [, month, day] = fechaFin.split('-').map(Number);
  if (month < 12) return false;
  return day > 7;
}

// ── Página principal ──────────────────────────────────────────────────────────
export default function ActivarCronogramaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: proyectoId } = use(params);
  const router = useRouter();

  const [proyecto, setProyecto]         = useState<Proyecto | null>(null);
  const [preview, setPreview]           = useState<PreviewResponse | null>(null);
  const [loadingProyecto, setLoadingP]  = useState(true);
  const [loadingPreview, setLoadingPv]  = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Form state
  const [fechaInicio, setFechaInicio]   = useState('');
  const [fechaFin, setFechaFin]         = useState('');
  const [diasTraslado, setDiasTraslado] = useState(0);
  const [diasInduccion, setDiasInduccion] = useState(0);
  const [pdfFile, setPdfFile]           = useState<File | null>(null);
  const [pdfUrl, setPdfUrl]             = useState('');
  const [pdfNombre, setPdfNombre]       = useState('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [sustentos, setSustentos]       = useState<SustentosResponse | null>(null);
  const [loadingSustentos, setLoadingSustentos] = useState(false);
  const [cronogramaActivado, setCronogramaActivado] = useState(false);
  const [errors, setErrors]             = useState<Record<string, string>>({});
  const [saving, setSaving]             = useState(false);
  const [apiError, setApiError]         = useState('');

  // Cookie HttpOnly maneja el auth — solo usamos `credentials: 'include'`.

  // ── Cargar proyecto ─────────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      try {
        const [rProy, rBloques] = await Promise.all([
          fetch(`${API}/proyectos/${proyectoId}`, { credentials: 'include' }),
          fetch(`${API}/cronograma/proyectos/${proyectoId}/bloques`, { credentials: 'include' }),
        ]);
        if (!rProy.ok) throw new Error('Error al cargar el proyecto');
        const data: Proyecto = await rProy.json();
        const bloques = await rBloques.json();
        const activado = Array.isArray(bloques) && bloques.length > 0;

        setProyecto(data);
        setFechaInicio(data.fechaInicio?.substring(0, 10) ?? '');
        setFechaFin(data.fechaFin?.substring(0, 10) ?? '');

        if (activado && Array.isArray(bloques) && bloques.length > 0) {
          const bt = (bloques as BloqueProyectado[]).find(b => b.tipo_bloque === 'traslado');
          const bi = (bloques as BloqueProyectado[]).find(b => b.tipo_bloque === 'induccion');
          setDiasTraslado(bt?.duracion_dias ?? data.sede?.diasTraslado ?? 0);
          setDiasInduccion(bi?.duracion_dias ?? data.sede?.diasInduccion ?? 0);
        } else {
          setDiasTraslado(data.sede?.diasTraslado ?? 0);
          setDiasInduccion(data.sede?.diasInduccion ?? 0);
        }
        setCronogramaActivado(activado);

        if (activado || data.sustentoDocUrl) {
          setLoadingSustentos(true);
          const rSust = await fetch(`${API}/cronograma/proyectos/${proyectoId}/sustentos`, {
            credentials: 'include',
          });
          if (rSust.ok) {
            setSustentos(await rSust.json());
          }
          setLoadingSustentos(false);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingP(false);
      }
    };
    void load();
  }, [proyectoId]);

  // ── Preview en tiempo real (debounce 400ms) ─────────────────────────────────
  const fetchPreview = useCallback(async (
    sedeId: string,
    inicio: string,
    fin: string,
    traslado: number,
    induccion: number,
  ) => {
    if (!sedeId || !inicio || !fin || fin < inicio) return;
    setLoadingPv(true);
    setPreviewError('');
    try {
      const qs = new URLSearchParams({
        sede_id: sedeId,
        fecha_inicio: inicio,
        fecha_fin: fin,
        dias_traslado: String(traslado),
        dias_induccion: String(induccion),
      });
      const url = `${API}/cronograma/preview-bloques?${qs}`;
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        const err = await res.json();
        setPreviewError(err.message ?? 'Error al calcular bloques.');
        setPreview(null);
        return;
      }
      const data: PreviewResponse = await res.json();
      setPreview(data);
    } catch {
      setPreviewError('No se pudo calcular la proyección.');
    } finally {
      setLoadingPv(false);
    }
  }, []);

  useEffect(() => {
    if (!proyecto || !fechaInicio || !fechaFin) return;
    const timeout = setTimeout(() => {
      fetchPreview(proyecto.sedeMineraId, fechaInicio, fechaFin, diasTraslado, diasInduccion);
    }, 400);
    return () => clearTimeout(timeout);
  }, [fechaInicio, fechaFin, diasTraslado, diasInduccion, proyecto, fetchPreview]);

  // ── Subir PDF ───────────────────────────────────────────────────────────────
  const handlePdfChange = async (file: File) => {
    if (file.type !== 'application/pdf') {
      setErrors(e => ({ ...e, pdf: 'Solo se aceptan archivos PDF.' }));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrors(e => ({ ...e, pdf: 'El archivo no debe superar 10 MB.' }));
      return;
    }
    setErrors(e => ({ ...e, pdf: '' }));
    setPdfFile(file);
    setUploadingPdf(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API}/uploads/sustento`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setPdfUrl(data.url);
      setPdfNombre(file.name);
    } catch {
      setErrors(e => ({ ...e, pdf: 'Error al subir el archivo. Intenta de nuevo.' }));
      setPdfFile(null);
    } finally {
      setUploadingPdf(false);
    }
  };

  // ── Validar y guardar ───────────────────────────────────────────────────────
  const handleGuardar = async () => {
    const e: Record<string, string> = {};

    if (cronogramaActivado) {
      // Si está subiendo el PDF en este momento, no proceder aún
      if (uploadingPdf) return;

      setErrors(e);
      if (Object.keys(e).length > 0) return;

      setSaving(true);
      setApiError('');
      try {
        // Actualizar sustento solo si el usuario seleccionó un PDF nuevo
        if (pdfUrl) {
          const resSustento = await fetch(`${API}/cronograma/proyectos/${proyectoId}/sustento`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              sustento_doc_url:    pdfUrl,
              sustento_doc_nombre: pdfNombre || pdfFile?.name || 'sustento.pdf',
            }),
          });
          if (!resSustento.ok) {
            const err = await resSustento.json();
            setApiError(
              Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al actualizar el sustento.',
            );
            return;
          }
          const dataS: SustentosResponse = await resSustento.json();
          setSustentos(dataS);
        }

        // Siempre actualizar bloques (fechas + días)
        if (proyecto && fechaInicio && fechaFin) {
          const resBloques = await fetch(`${API}/cronograma/proyectos/${proyectoId}/bloques`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              fecha_inicio:   fechaInicio,
              fecha_fin:      fechaFin,
              dias_traslado:  diasTraslado,
              dias_induccion: diasInduccion,
            }),
          });
          if (!resBloques.ok) {
            const err = await resBloques.json().catch(() => ({}));
            const msg = (err as { message?: string | string[] }).message;
            setApiError(
              Array.isArray(msg) ? msg.join(' · ') : msg ?? 'No se pudieron actualizar los bloques.',
            );
            return;
          }
        }

        setPdfFile(null);
        setPdfUrl('');
        setPdfNombre('');
        router.push(`/cronograma/${proyectoId}`);
      } catch {
        setApiError('No se pudo conectar con el servidor.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!fechaInicio)          e.fechaInicio = 'La fecha de inicio es obligatoria.';
    if (!fechaFin)             e.fechaFin    = 'La fecha de fin es obligatoria.';
    if (fechaFin < fechaInicio) e.fechaFin   = 'La fecha de fin no puede ser anterior al inicio.';
    if (!pdfUrl)               e.pdf         = 'El sustento documental (PDF) es obligatorio.';
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setSaving(true);
    setApiError('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/activar`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fecha_inicio:        fechaInicio,
          fecha_fin:           fechaFin,
          sustento_doc_url:    pdfUrl,
          sustento_doc_nombre: pdfNombre || pdfFile?.name || 'sustento.pdf',
          dias_traslado:       diasTraslado,
          dias_induccion:      diasInduccion,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        setApiError(
          Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al activar el cronograma.',
        );
        return;
      }
      router.push('/cronograma');
    } catch {
      setApiError('No se pudo conectar con el servidor.');
    } finally {
      setSaving(false);
    }
  };

  // ── Estados de carga ────────────────────────────────────────────────────────
  if (loadingProyecto) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400 dark:text-[#3d5a72]">
        <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando proyecto...
      </div>
    );
  }

  if (!proyecto) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-2 text-gray-400">
        <p className="text-[13px]">Proyecto no encontrado.</p>
        <button onClick={() => router.push('/cronograma')} className="text-[#185FA5] text-[12px]">
          Volver al cronograma
        </button>
      </div>
    );
  }

  // Si ya tiene cronograma activado
  const yaActivado = cronogramaActivado;
  const sustentoVigente = sustentos?.vigente ?? (
    proyecto.sustentoDocUrl
      ? { url: proyecto.sustentoDocUrl, nombre: proyecto.sustentoDocNombre ?? 'Sustento documental' }
      : null
  );
  const alerta = calcularAlerta(fechaFin);

  return (
    <div className="max-w-3xl mx-auto">

      {/* ── Breadcrumb ────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 mb-6 text-[12px] text-gray-400 dark:text-[#3d5a72]">
        <button
          onClick={() => router.push('/cronograma')}
          className="flex items-center gap-1.5 hover:text-gray-600 dark:hover:text-[#5a7a95] transition-colors"
        >
          <IconArrowLeft size={13} />
          Cronograma
        </button>
        <IconChevronRight size={11} className="opacity-40" />
        <span className="truncate text-gray-500 dark:text-[#5a7a95]">{proyecto.nombre}</span>
        <IconChevronRight size={11} className="opacity-40" />
        <span className="text-gray-700 dark:text-[#8ab4cc]">Activar cronograma</span>
      </div>

      {/* ── Header del proyecto ───────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 mb-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mb-1 uppercase tracking-wide font-medium">
              Paso 2 de 2 · Configuración de cronograma base
            </p>
            <h1 className="text-[17px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              {proyecto.nombre}
            </h1>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
              {proyecto.cliente.razonSocial} · {proyecto.sede.nombre}
            </p>
          </div>
          {/* Indicador de pasos */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <div className="w-6 h-6 rounded-full bg-green-100 dark:bg-green-950 flex items-center justify-center">
              <IconCheck size={12} className="text-green-600 dark:text-green-400" />
            </div>
            <div className="w-8 h-[2px] bg-[#185FA5]/30 dark:bg-[#185FA5]/40" />
            <div className={`w-6 h-6 rounded-full flex items-center justify-center ${
              yaActivado
                ? 'bg-green-100 dark:bg-green-950'
                : 'bg-[#185FA5]'
            }`}>
              {yaActivado
                ? <IconCheck size={12} className="text-green-600 dark:text-green-400" />
                : <span className="text-[10px] font-bold text-white">2</span>
              }
            </div>
          </div>
        </div>
      </div>

      {/* ── Aviso si ya fue activado ──────────────────────────────────────── */}
      {yaActivado && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 mb-5">
          <IconAlertTriangle size={14} className="text-blue-500 mt-0.5 flex-shrink-0" />
          <p className="text-[11.5px] text-blue-700 dark:text-blue-400">
            Este proyecto ya tiene cronograma activado. Puedes ajustar las fechas y los días de traslado
            e inducción sin necesidad de subir un nuevo PDF. Si adjuntas un nuevo sustento, el anterior quedará en el historial.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-5">

        {/* ── Fechas ────────────────────────────────────────────────────────── */}
        <Section title="Rango de fechas tentativo" icon={IconCalendar}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha de inicio" required error={errors.fechaInicio}>
              <input
                type="date"
                value={fechaInicio}
                onChange={e => { setFechaInicio(e.target.value); setErrors(v => ({ ...v, fechaInicio: '' })); }}
                className={inputCls(!!errors.fechaInicio)}
              />
            </Field>
            <Field label="Fecha de fin" required error={errors.fechaFin}>
              <input
                type="date"
                value={fechaFin}
                onChange={e => { setFechaFin(e.target.value); setErrors(v => ({ ...v, fechaFin: '' })); }}
                className={inputCls(!!errors.fechaFin)}
              />
            </Field>
          </div>

          {alerta && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 mt-3">
              <IconAlertTriangle size={14} className="text-amber-500 mt-0.5 flex-shrink-0" />
              <p className="text-[11.5px] text-amber-700 dark:text-amber-400 leading-relaxed">
                <span className="font-semibold">Advertencia:</span> el cierre del proyecto supera
                la primera semana de diciembre. Riesgo para la facturación anual.
              </p>
            </div>
          )}
        </Section>

        {/* ── Días de traslado e inducción ───────────────────────────────────── */}
        <Section title="Días de traslado e inducción" icon={IconTruck}>
          <p className="text-[11.5px] text-gray-400 dark:text-[#3d5a72] mb-3">
            Define los días de traslado e inducción para este proyecto en{' '}
            <span className="font-medium text-gray-500 dark:text-[#5a7a95]">{proyecto.sede.nombre}</span>.
            Los valores por defecto provienen de la configuración de la sede.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Días de traslado">
              <input
                type="number"
                min={0}
                value={diasTraslado}
                onChange={e => setDiasTraslado(Math.max(0, Number(e.target.value) || 0))}
                className={inputCls(false)}
              />
            </Field>
            <Field label="Días de inducción">
              <input
                type="number"
                min={0}
                value={diasInduccion}
                onChange={e => setDiasInduccion(Math.max(0, Number(e.target.value) || 0))}
                className={inputCls(false)}
              />
            </Field>
          </div>
        </Section>

        {/* ── Calendario visual de bloques ──────────────────────────────────── */}
        <Section title="Proyección automática de bloques" icon={IconCalendar}>
          {loadingPreview ? (
            <div className="flex items-center gap-2 py-6 justify-center text-gray-400 dark:text-[#3d5a72] text-[12px]">
              <IconLoader2 size={14} className="animate-spin" /> Calculando bloques...
            </div>
          ) : previewError ? (
            <div className="py-4 text-center text-[12px] text-red-500 dark:text-red-400">
              {previewError}
            </div>
          ) : preview ? (
            <>
              <CalendarioBloques bloques={preview.bloques} />
              <div className="mt-3 flex items-center gap-4 text-[11px] text-gray-400 dark:text-[#3d5a72]">
                <span>
                  <span className="font-medium text-gray-500 dark:text-[#5a7a95]">Traslado:</span>{' '}
                  {preview.sede.dias_traslado} día{preview.sede.dias_traslado !== 1 ? 's' : ''}
                </span>
                <span className="w-[1px] h-3 bg-gray-200 dark:bg-white/10" />
                <span>
                  <span className="font-medium text-gray-500 dark:text-[#5a7a95]">Inducción:</span>{' '}
                  {preview.sede.dias_induccion} día{preview.sede.dias_induccion !== 1 ? 's' : ''}
                </span>
                <span className="w-[1px] h-3 bg-gray-200 dark:bg-white/10" />
                <span className="text-gray-400 dark:text-[#3d5a72]">
                  Sede: <span className="font-medium text-gray-500 dark:text-[#5a7a95]">{preview.sede.nombre}</span>
                </span>
              </div>
            </>
          ) : (
            <div className="py-6 text-center text-[12px] text-gray-400 dark:text-[#3d5a72]">
              Completa las fechas para ver la proyección automática.
            </div>
          )}
        </Section>

        {/* ── Sustento documental ───────────────────────────────────────────── */}
        <Section title="Sustento documental" icon={IconUpload}>
          <p className="text-[11.5px] text-gray-400 dark:text-[#3d5a72] mb-3">
            {yaActivado
              ? 'Opcional: adjunta un nuevo acta o requerimiento del cliente. El documento vigente se conserva en el historial.'
              : 'Adjunta el acta o requerimiento del cliente en formato PDF (máx. 10 MB).'}
          </p>

          {sustentoVigente && (
            <div className="mb-3 p-3 rounded-xl bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-green-700 dark:text-green-400 mb-1.5">
                Sustento vigente
              </p>
              <a
                href={`${API}${sustentoVigente.url}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-[12px] text-green-700 dark:text-green-400 hover:underline"
              >
                <IconFileTypePdf size={14} />
                <span className="truncate">{sustentoVigente.nombre}</span>
              </a>
            </div>
          )}

          {!pdfFile ? (
            <label className={`
              flex flex-col items-center justify-center gap-2 p-6 rounded-xl cursor-pointer
              border-2 border-dashed transition-colors
              ${errors.pdf
                ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/20'
                : 'border-black/[0.1] dark:border-white/[0.08] hover:border-[#185FA5]/50 dark:hover:border-[#5ba3d9]/40 hover:bg-blue-50/30 dark:hover:bg-blue-950/10'
              }
            `}>
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={e => e.target.files?.[0] && handlePdfChange(e.target.files[0])}
              />
              <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-white/[0.05] flex items-center justify-center">
                <IconUpload size={18} className="text-gray-400 dark:text-[#3d5a72]" />
              </div>
              <div className="text-center">
                <p className="text-[12px] font-medium text-gray-600 dark:text-[#5a7a95]">
                  {yaActivado ? 'Haz clic para adjuntar un nuevo PDF (opcional)' : 'Haz clic para seleccionar un PDF'}
                </p>
                <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                  Solo PDF · Máximo 10 MB
                </p>
              </div>
            </label>
          ) : (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-black/[0.07] dark:border-white/[0.07]">
              <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-900/50 flex items-center justify-center flex-shrink-0">
                {uploadingPdf
                  ? <IconLoader2 size={16} className="text-red-400 animate-spin" />
                  : <IconFileTypePdf size={16} className="text-red-500" />
                }
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-medium text-gray-700 dark:text-[#7a9ab5] truncate">
                  {pdfFile.name}
                </p>
                <p className="text-[11px] mt-0.5">
                  {uploadingPdf
                    ? <span className="text-gray-400 dark:text-[#3d5a72]">Subiendo archivo...</span>
                    : pdfUrl
                      ? <span className="flex items-center gap-1 text-green-600 dark:text-green-400"><IconCheck size={10} /> Listo</span>
                      : <span className="text-gray-400">Pendiente</span>
                  }
                </p>
              </div>
              <button
                onClick={() => { setPdfFile(null); setPdfUrl(''); setPdfNombre(''); setErrors(e => ({ ...e, pdf: '' })); }}
                className="w-6 h-6 rounded-md flex items-center justify-center text-gray-400 hover:bg-gray-200 dark:hover:bg-white/[0.08] transition-colors"
              >
                <IconX size={13} />
              </button>
            </div>
          )}

          {errors.pdf && (
            <p className="text-[11px] text-red-500 dark:text-red-400 mt-1.5">{errors.pdf}</p>
          )}

          {loadingSustentos ? (
            <div className="mt-4 flex items-center gap-2 text-[11px] text-gray-400 dark:text-[#3d5a72]">
              <IconLoader2 size={12} className="animate-spin" /> Cargando historial...
            </div>
          ) : sustentos && sustentos.historial.length > 0 && (
            <div className="mt-4 pt-4 border-t border-black/[0.06] dark:border-white/[0.06]">
              <p className="text-[11px] font-semibold text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-2">
                Historial de sustentos
              </p>
              <div className="flex flex-col gap-2">
                {sustentos.historial.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-gray-50 dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.05]"
                  >
                    <a
                      href={`${API}${item.url}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 min-w-0 text-[11.5px] text-gray-700 dark:text-[#8ab4cc] hover:underline"
                    >
                      <IconFileTypePdf size={13} className="text-red-500 flex-shrink-0" />
                      <span className="truncate">{item.nombre}</span>
                    </a>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {item.es_vigente && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400">
                          Vigente
                        </span>
                      )}
                      <span className="text-[10px] text-gray-400 dark:text-[#3d5a72]">
                        {new Date(item.created_at).toLocaleDateString('es-PE')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Section>

        {/* ── Error global ──────────────────────────────────────────────────── */}
        {apiError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400">
            {apiError}
          </div>
        )}

        {/* ── Footer ───────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between pb-8">
          <button
            onClick={() => router.push(yaActivado ? `/cronograma/${proyectoId}` : '/cronograma')}
            className="text-[13px] text-gray-400 dark:text-[#3d5a72] hover:text-gray-600 dark:hover:text-[#5a7a95] transition-colors flex items-center gap-1.5"
          >
            <IconArrowLeft size={13} />
            {yaActivado ? 'Volver al proyecto' : 'Volver sin activar'}
          </button>
          <button
            onClick={handleGuardar}
            disabled={saving || uploadingPdf}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#145089] transition-colors disabled:opacity-60"
          >
            {saving && <IconLoader2 size={13} className="animate-spin" />}
            {saving
              ? (yaActivado ? 'Guardando...' : 'Activando...')
              : (yaActivado ? 'Guardar sustento y días' : 'Guardar y activar cronograma')}
          </button>
        </div>

      </div>
    </div>
  );
}

// ── Calendario visual de bloques ──────────────────────────────────────────────
function CalendarioBloques({ bloques }: { bloques: BloqueProyectado[] }) {
  const total = bloques.reduce((sum, b) => sum + b.duracion_dias, 0);

  return (
    <div className="flex flex-col gap-3">
      {/* Barra Gantt */}
      <div className="flex rounded-lg overflow-hidden h-7 gap-[2px]">
        {bloques.map((b) => {
          const cfg = BLOQUE_CONFIG[b.tipo_bloque];
          const pct = (b.duracion_dias / total) * 100;
          return (
            <div
              key={b.orden}
              className={`${cfg.bg} flex items-center justify-center transition-all duration-500`}
              style={{ width: `${pct}%`, minWidth: pct < 5 ? '8px' : undefined }}
              title={`${cfg.label}: ${b.duracion_dias} días`}
            >
              {pct > 8 && (
                <span className="text-white text-[10px] font-semibold px-1">
                  {b.duracion_dias}d
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Detalle de cada bloque */}
      <div className="flex flex-col gap-2">
        {bloques.map((b) => {
          const cfg = BLOQUE_CONFIG[b.tipo_bloque];
          const Icon = cfg.icon;
          return (
            <div
              key={b.orden}
              className={`flex items-center gap-3 p-3 rounded-lg border ${cfg.bgLight} ${cfg.border}`}
            >
              <div className={`w-7 h-7 rounded-md ${cfg.bg} flex items-center justify-center flex-shrink-0`}>
                <Icon size={13} className="text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-[12px] font-semibold ${cfg.text}`}>{cfg.label}</p>
                <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                  {fmt(b.fecha_inicio)}
                  {b.fecha_inicio !== b.fecha_fin && (
                    <> <span className="opacity-40">→</span> {fmt(b.fecha_fin)}</>
                  )}
                </p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className={`text-[13px] font-bold ${cfg.text}`}>{b.duracion_dias}</p>
                <p className="text-[10px] text-gray-400 dark:text-[#3d5a72]">días</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Total */}
      <div className="flex items-center justify-between pt-1 border-t border-black/[0.06] dark:border-white/[0.06]">
        <span className="text-[11px] text-gray-400 dark:text-[#3d5a72]">Total del proyecto</span>
        <span className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
          {total} días
        </span>
      </div>
    </div>
  );
}

// ── Componentes auxiliares ────────────────────────────────────────────────────
function Section({ title, icon: Icon, children }: {
  title: string; icon: React.ElementType; children: React.ReactNode;
}) {
  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.05]">
        <Icon size={14} className="text-gray-400 dark:text-[#3d5a72]" />
        <h2 className="text-[12.5px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
          {title}
        </h2>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function Field({ label, required, error, children }: {
  label: string; required?: boolean; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[11.5px] font-medium text-gray-600 dark:text-[#5a7a95]">
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      {children}
      {error && <span className="text-[11px] text-red-500 dark:text-red-400">{error}</span>}
    </div>
  );
}

function inputCls(hasError: boolean) {
  return `
    w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors
    text-gray-700 dark:text-[#7a9ab5]
    placeholder:text-gray-300 dark:placeholder:text-[#2a4a62]
    ${hasError
      ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 focus:border-red-400'
      : 'border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] focus:border-[#185FA5] dark:focus:border-[#5ba3d9]'
    }
  `;
}