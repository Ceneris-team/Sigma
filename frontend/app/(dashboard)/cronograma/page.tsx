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

// ── Tipos ─────────────────────────────────────────────────────────────────────
interface Proyecto {
  id: string;
  nombre: string;
  clienteRazonSocial: string;
  sedeNombre: string;
  sedeMineraId?: string;
  sede_minera_id?: string;
  sede: { id?: string; diasTraslado: number; diasInduccion: number };
  fechaInicio: string;
  fechaFin: string;
  estado: string;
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
    dot:      'bg-orange-500',
    barColor: '#f97316',
  },
  induccion: {
    label:    'Inducción',
    icon:     IconSchool,
    bg:       'bg-blue-500',
    bgLight:  'bg-blue-50 dark:bg-blue-950/40',
    border:   'border-blue-200 dark:border-blue-800',
    text:     'text-blue-700 dark:text-blue-300',
    dot:      'bg-blue-500',
    barColor: '#3b82f6',
  },
  campo: {
    label:    'Campo',
    icon:     IconPick,
    bg:       'bg-amber-400',
    bgLight:  'bg-amber-50 dark:bg-amber-950/40',
    border:   'border-amber-200 dark:border-amber-800',
    text:     'text-amber-700 dark:text-amber-300',
    dot:      'bg-amber-400',
    barColor: '#fbbf24',
  },
} as const;

// ── Helpers de fecha ──────────────────────────────────────────────────────────
function fmt(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function calcularAlerta(fechaFin?: string): boolean {
  if (!fechaFin) return false;
  const [, month, day] = fechaFin.split('-').map(Number);
  if (month < 12) return false;
  return day > 7;
}

// ── Componente principal ──────────────────────────────────────────────────────
export default function ActivarCronogramaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: proyectoId } = use(params);
  const router = useRouter();

  const [proyecto, setProyecto]       = useState<Proyecto | null>(null);
  const [preview, setPreview]         = useState<PreviewResponse | null>(null);
  const [loadingProyecto, setLoadingP] = useState(true);
  const [loadingPreview, setLoadingPv] = useState(false);

  // Form state
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin]       = useState('');
  const [pdfFile, setPdfFile]         = useState<File | null>(null);
  const [pdfUrl, setPdfUrl]           = useState('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [errors, setErrors]           = useState<Record<string, string>>({});
  const [saving, setSaving]           = useState(false);
  const [apiError, setApiError]       = useState('');

  // ── Cargar proyecto ─────────────────────────────────────────────────────────
  useEffect(() => {
    fetch(`${API}/proyectos/${proyectoId}`)
      .then(r => r.json())
      .then((data: Proyecto) => {
        setProyecto(data);
        // Pre-poblar fechas con las del proyecto (vienen de HU-12)
        setFechaInicio(data.fechaInicio);
        setFechaFin(data.fechaFin);
      })
      .catch(console.error)
      .finally(() => setLoadingP(false));
  }, [proyectoId]);

  // ── Preview en tiempo real ──────────────────────────────────────────────────
  const fetchPreview = useCallback(async (inicio: string, fin: string) => {
    if (!proyecto || !inicio || !fin || fin < inicio) return;
    setLoadingPv(true);
    try {
      const sedeId = proyecto.sedeMineraId ?? proyecto.sede_minera_id ?? proyecto.sede?.id ?? '';
      const url = `${API}/cronograma/preview-bloques?sede_id=${sedeId}&fecha_inicio=${inicio}&fecha_fin=${fin}`;
      const res = await fetch(url);
      const data: PreviewResponse = await res.json();
      setPreview(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingPv(false);
    }
  }, [proyecto]);

  // Re-calcular preview cuando cambian fechas
  useEffect(() => {
    if (fechaInicio && fechaFin) {
      const timeout = setTimeout(() => fetchPreview(fechaInicio, fechaFin), 400);
      return () => clearTimeout(timeout);
    }
  }, [fechaInicio, fechaFin, fetchPreview]);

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
      const res = await fetch(`${API}/uploads/sustento`, { method: 'POST', body: fd });
      const data = await res.json();
      setPdfUrl(data.url);
    } catch {
      setErrors(e => ({ ...e, pdf: 'Error al subir el archivo. Intenta de nuevo.' }));
    } finally {
      setUploadingPdf(false);
    }
  };

  // ── Validar y guardar ───────────────────────────────────────────────────────
  const handleGuardar = async () => {
    const e: Record<string, string> = {};
    if (!fechaInicio)        e.fechaInicio = 'La fecha de inicio es obligatoria.';
    if (!fechaFin)           e.fechaFin    = 'La fecha de fin es obligatoria.';
    if (fechaFin < fechaInicio) e.fechaFin = 'La fecha de fin no puede ser anterior al inicio.';
    if (!pdfUrl)             e.pdf         = 'El sustento documental (PDF) es obligatorio.';
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setSaving(true);
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/activar`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha_inicio:        fechaInicio,
          fecha_fin:           fechaFin,
          sustento_doc_url:    pdfUrl,
          sustento_doc_nombre: pdfFile?.name ?? 'sustento.pdf',
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        setApiError(err.message ?? 'Error al activar el cronograma.');
        return;
      }
      router.push('/cronograma');
    } catch {
      setApiError('No se pudo conectar con el servidor.');
    } finally {
      setSaving(false);
    }
  };

  // ── Loading state ───────────────────────────────────────────────────────────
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

  const alerta = calcularAlerta(fechaFin);

  return (
    <div className="max-w-3xl mx-auto">

      {/* ── Breadcrumb / Back ─────────────────────────────────────────────── */}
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
              {proyecto.clienteRazonSocial} · {proyecto.sedeNombre}
            </p>
          </div>
          {/* Indicador de paso */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <div className="w-6 h-6 rounded-full bg-green-100 dark:bg-green-950 flex items-center justify-center">
              <IconCheck size={12} className="text-green-600 dark:text-green-400" />
            </div>
            <div className="w-8 h-[2px] bg-[#185FA5]/30 dark:bg-[#185FA5]/40" />
            <div className="w-6 h-6 rounded-full bg-[#185FA5] flex items-center justify-center">
              <span className="text-[10px] font-bold text-white">2</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5">

        {/* ── Sección fechas ────────────────────────────────────────────────── */}
        <Section title="Rango de fechas tentativo" icon={IconCalendar}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha de inicio" required error={errors.fechaInicio}>
              <input
                type="date"
                value={fechaInicio}
                onChange={e => setFechaInicio(e.target.value)}
                className={inputCls(!!errors.fechaInicio)}
              />
            </Field>
            <Field label="Fecha de fin" required error={errors.fechaFin}>
              <input
                type="date"
                value={fechaFin}
                onChange={e => setFechaFin(e.target.value)}
                className={inputCls(!!errors.fechaFin)}
              />
            </Field>
          </div>

          {/* Alerta de facturación */}
          {alerta && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 mt-1">
              <IconAlertTriangle size={14} className="text-amber-500 mt-0.5 flex-shrink-0" />
              <p className="text-[11.5px] text-amber-700 dark:text-amber-400 leading-relaxed">
                <span className="font-semibold">Advertencia:</span> el cierre del proyecto supera
                la primera semana de diciembre. Riesgo para la facturación anual.
              </p>
            </div>
          )}
        </Section>

        {/* ── Calendario visual de bloques ─────────────────────────────────── */}
        <Section title="Proyección automática de bloques" icon={IconCalendar}>
          {loadingPreview ? (
            <div className="flex items-center gap-2 py-6 justify-center text-gray-400 dark:text-[#3d5a72] text-[12px]">
              <IconLoader2 size={14} className="animate-spin" />
              Calculando bloques...
            </div>
          ) : preview ? (
            <CalendarioBloques bloques={preview.bloques} />
          ) : (
            <div className="py-6 text-center text-[12px] text-gray-400 dark:text-[#3d5a72]">
              Completa las fechas para ver la proyección automática.
            </div>
          )}

          {/* Info de la sede */}
          {preview && (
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
                Configurado para <span className="font-medium text-gray-500 dark:text-[#5a7a95]">{preview.sede.nombre}</span>
              </span>
            </div>
          )}
        </Section>

        {/* ── Sustento documental ───────────────────────────────────────────── */}
        <Section title="Sustento documental" icon={IconUpload}>
          <p className="text-[11.5px] text-gray-400 dark:text-[#3d5a72] mb-3">
            Adjunta el acta o requerimiento del cliente en formato PDF (máx. 10 MB).
          </p>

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
                  Haz clic para seleccionar un PDF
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
                <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                  {uploadingPdf
                    ? 'Subiendo archivo...'
                    : pdfUrl
                      ? <span className="flex items-center gap-1 text-green-600 dark:text-green-400"><IconCheck size={10} /> Listo</span>
                      : 'Pendiente'
                  }
                </p>
              </div>
              <button
                onClick={() => { setPdfFile(null); setPdfUrl(''); }}
                className="w-6 h-6 rounded-md flex items-center justify-center text-gray-400 hover:bg-gray-200 dark:hover:bg-white/[0.08] transition-colors"
              >
                <IconX size={13} />
              </button>
            </div>
          )}

          {errors.pdf && (
            <p className="text-[11px] text-red-500 dark:text-red-400 mt-1.5">{errors.pdf}</p>
          )}
        </Section>

        {/* ── Error global ──────────────────────────────────────────────────── */}
        {apiError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400">
            {apiError}
          </div>
        )}

        {/* ── Footer acciones ───────────────────────────────────────────────── */}
        <div className="flex items-center justify-between pt-1 pb-6">
          <button
            onClick={() => router.push('/cronograma')}
            className="text-[13px] text-gray-400 dark:text-[#3d5a72] hover:text-gray-600 dark:hover:text-[#5a7a95] transition-colors flex items-center gap-1.5"
          >
            <IconArrowLeft size={13} />
            Volver sin activar
          </button>
          <button
            onClick={handleGuardar}
            disabled={saving || uploadingPdf}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#145089] transition-colors disabled:opacity-60"
          >
            {saving && <IconLoader2 size={13} className="animate-spin" />}
            {saving ? 'Activando...' : 'Guardar y activar cronograma'}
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
      {/* Barra de Gantt simplificada */}
      <div className="flex rounded-lg overflow-hidden h-8 gap-[2px]">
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
                <span className="text-white text-[10px] font-semibold opacity-90 truncate px-1">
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
                <p className={`text-[12px] font-semibold ${cfg.text}`}>
                  {cfg.label}
                </p>
                <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                  {fmt(b.fecha_inicio)}
                  {b.fecha_inicio !== b.fecha_fin && (
                    <> <span className="opacity-50">→</span> {fmt(b.fecha_fin)}</>
                  )}
                </p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className={`text-[13px] font-bold ${cfg.text}`}>
                  {b.duracion_dias}
                </p>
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
function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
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

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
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