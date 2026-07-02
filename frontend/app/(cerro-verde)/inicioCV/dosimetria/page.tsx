'use client';

import { useCallback, useEffect, useMemo, useState, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconFileTypePdf, IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { AGENTES_CERRO_VERDE } from '../cerro-verde-agentes';

const CV_ACCENT = 'rgb(255, 225, 108)';

const inputCls =
  'w-full rounded-lg bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-10 text-[13px] text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors placeholder:text-[var(--lg-on-surface-variant)] disabled:opacity-60';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full rounded-lg bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 py-2 text-[13px] text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors resize-y';
const fileCls =
  'w-full rounded-lg bg-[var(--lg-surface-container)] border border-dashed border-[var(--lg-overlay-border-strong)] px-3 py-2 text-[12px] text-[var(--lg-on-surface-variant)] file:mr-3 file:rounded-lg file:border-0 file:bg-[rgba(255,225,108,0.14)] file:px-3 file:py-1.5 file:text-[12px] file:font-medium file:text-[var(--lg-on-surface)]';
const labelCls = 'block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--lg-on-surface-variant)] mb-1.5';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-4 h-10 text-[13px] font-medium text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-xl px-4 h-10 text-[13px] font-semibold text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

// ── Catálogos fijos de la especificación ───────────────────────────────────

const JORNADA_OPTS = ['8 horas', '12 horas'];
const REGIMEN_OPTS = ['5x5', '5x2', '4x3', 'No aplica'];
const OBS_EPP_OPTS = [
  'El trabajador, solo utiliza protección auditiva cuando realiza actividad en campo.',
  'El trabajador, durante su jornada, no utiliza protección auditivia.',
];
const SUPERVISORES_RESPONSABLES = [
  'Christopher Begazo',
  'Jeysson Solís',
  'Victor Quiñones',
  'Marjorie Costa',
  'Daniel Otazú',
  'Andreina Cornejo',
  'Henry Cerpa',
  'Ronald Cornejo',
  'Paolo Linares',
];
const ESTADO_EQUIPO_OPTS = [
  'Estado del sello de puerta',
  'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación',
  'Estado de láminas',
  'Colectores de Polvo',
  'Aspersores de Agua en Fajas',
  'Chancadora con paneles acústicos (CR-013 y CR-...)',
  'Presurizador de aire',
  'Gomas en puertas y ventanas',
  'Doble puerta',
  'Aire acondicionado',
  'Aspersores de Agua en Dump Pocket',
  'Campanas como Sistema de extracción con colect...',
  'En el sector 5 - sistema de extracción para ácidos',
  'Mangas de extracción de polvo',
  'Caja acústica para equipos de rotapeo, chancado...',
  'Uso de reactivo tenso activo, FC-1100 que puede...',
  'Esfera de polipropileno sobre las celdas',
  'Mantas Nomad',
  'Uso de adaptador silenciador en pistola Snap On',
  'Uso de máscara Full Face con PAPR para sopleteo...',
  'Uso de pistola para sopleteo marca Silvent',
  'Uso de panel view',
  'Cámara de corte',
];
const ESTADO_EQUIPO_ETIQUETAS = [
  'Estado del sello de puerta',
  'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación',
  'Estado de láminas',
];

// ── Tipos ────────────────────────────────────────────────────────────────

interface ProyectoCV {
  id: string;
  codigo: string | null;
  nombre: string;
}
interface AgenteApi {
  id: string;
  nombre: string;
}
interface EstadoEquipoFila {
  campo: string;
  detalles: string;
}
interface TareaRow {
  hora: string;
  descripcion: string;
  ubicacion: string;
  fuente: string;
}
interface FotoDinamica {
  id: string;
  file: File | null;
  previewUrl: string | null;
  descripcion: string;
}
type CamposAutocompletables =
  | 'modeloDosimetro'
  | 'numeroSerieDosimetro'
  | 'modeloCalibrador'
  | 'numeroSerieCalibrador'
  | 'respuesta'
  | 'tasaCambio'
  | 'ponderacion'
  | 'periodoEvaluacion'
  | 'precalibracionDb'
  | 'postcalibracionDb'
  | 'estatusOperacion'
  | 'estrategiaMuestreo'
  | 'lmp'
  | 'horaInicio'
  | 'horaFin';

const TAREA_VACIA: TareaRow = { hora: '', descripcion: '', ubicacion: '', fuente: '' };
const ESTADO_EQUIPO_VACIO: EstadoEquipoFila[] = ESTADO_EQUIPO_ETIQUETAS.map(() => ({ campo: '', detalles: '' }));

function nuevaFotoDinamica(): FotoDinamica {
  return { id: crypto.randomUUID(), file: null, previewUrl: null, descripcion: '' };
}

/** Fecha local de hoy en formato YYYY-MM-DD (para precargar "Fecha de monitoreo"). */
function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

function parseHora24(hora: string): { h12: number; minuto: number; ampm: 'AM' | 'PM' } {
  if (!/^\d{2}:\d{2}$/.test(hora)) return { h12: 12, minuto: 0, ampm: 'AM' };
  const [h, m] = hora.split(':').map(Number);
  const ampm: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { h12, minuto: m, ampm };
}

function toHora24(h12: number, minuto: number, ampm: 'AM' | 'PM'): string {
  const h = ampm === 'PM' ? (h12 % 12) + 12 : h12 % 12;
  return `${String(h).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
}

const HORAS_12 = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTOS_60 = Array.from({ length: 60 }, (_, i) => i);

/** Selector de hora en formato 12h con AM/PM explícito (input type="time" nativo no muestra AM/PM en todos los locales). */
function TimeInput12h({ value, onChange }: { value: string; onChange: (hora24: string) => void }) {
  const { h12, minuto, ampm } = parseHora24(value);
  return (
    <div className="flex gap-1">
      <select
        className={selectCls}
        value={h12}
        onChange={(e) => onChange(toHora24(Number(e.target.value), minuto, ampm))}
      >
        {HORAS_12.map((h) => (
          <option key={h} value={h}>{String(h).padStart(2, '0')}</option>
        ))}
      </select>
      <select
        className={selectCls}
        value={minuto}
        onChange={(e) => onChange(toHora24(h12, Number(e.target.value), ampm))}
      >
        {MINUTOS_60.map((m) => (
          <option key={m} value={m}>{String(m).padStart(2, '0')}</option>
        ))}
      </select>
      <select
        className={selectCls}
        value={ampm}
        onChange={(e) => onChange(toHora24(h12, minuto, e.target.value as 'AM' | 'PM'))}
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}

/** Simula la extracción de datos de un PDF de calibración/dosímetro (§4 de la spec). */
function mockExtractPdfData() {
  return {
    modeloDosimetro: 'Spartan 730',
    numeroSerieDosimetro: 'SN-2026-001',
    modeloCalibrador: 'CAL 150',
    numeroSerieCalibrador: '6014',
    respuesta: 'SLOW' as const,
    tasaCambio: '3 dB',
    ponderacion: 'A',
    periodoEvaluacion: 'Tiempo Completo',
    horaInicio: '08:00',
    horaFin: '16:00',
    precalibracionDb: '94.0',
    postcalibracionDb: '94.1',
    estatusOperacion: 'Capacidad Total',
    estrategiaMuestreo: 'Típica',
    lmp: '85.0',
  };
}

function calcularTiempoTotalMin(horaInicio: string, horaFin: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(horaInicio) || !/^\d{2}:\d{2}$/.test(horaFin)) return null;
  const [hi, mi] = horaInicio.split(':').map(Number);
  const [hf, mf] = horaFin.split(':').map(Number);
  const total = hf * 60 + mf - (hi * 60 + mi);
  return total > 0 ? total : null;
}

function numOrUndef(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

function Field({ label, required, children }: { label: ReactNode; required?: boolean; children: ReactNode }) {
  return (
    <div>
      <label className={labelCls}>
        {label}
        {required && <span className="text-red-400"> *</span>}
      </label>
      {children}
    </div>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="glass-card rounded-2xl p-6 flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">{title}</h2>
        {subtitle && <p className="text-[12px] text-[var(--lg-on-surface-variant)] mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Autocompletado({ activo }: { activo: boolean }) {
  if (!activo) return null;
  return (
    <span className="ml-2 text-[10px] font-medium" style={{ color: CV_ACCENT }}>
      Autocompletado desde PDF ✅
    </span>
  );
}

function DosimetriaCerroVerdeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyectoId') ?? '';

  const agenteInfo = useMemo(() => AGENTES_CERRO_VERDE.find((a) => a.id === 'dosimetria'), []);

  const [proyecto, setProyecto] = useState<ProyectoCV | null>(null);
  const [agenteId, setAgenteId] = useState('');
  const [cargando, setCargando] = useState(() => !!proyectoIdParam);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<'borrador' | 'generar' | null>(null);

  // Datos del puesto y personal evaluado
  const [fechaCampo, setFechaCampo] = useState(() => fechaHoyLocal());
  const [dniEvaluado, setDniEvaluado] = useState('');
  const [nombreEvaluado, setNombreEvaluado] = useState('');
  const [puestoEvaluado, setPuestoEvaluado] = useState('');
  const [areaEvaluado, setAreaEvaluado] = useState('');
  const [jornadaLaboral, setJornadaLaboral] = useState('');
  const [regimen, setRegimen] = useState('');

  // Información técnica
  const [autocompletado, setAutocompletado] = useState<Partial<Record<CamposAutocompletables, boolean>>>({});
  const [modeloDosimetro, setModeloDosimetro] = useState('');
  const [numeroSerieDosimetro, setNumeroSerieDosimetro] = useState('');
  const [modeloCalibrador, setModeloCalibrador] = useState('');
  const [numeroSerieCalibrador, setNumeroSerieCalibrador] = useState('');
  const [respuesta, setRespuesta] = useState('');
  const [tasaCambio, setTasaCambio] = useState('');
  const [ponderacion, setPonderacion] = useState('');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [precalibracionDb, setPrecalibracionDb] = useState('');
  const [postcalibracionDb, setPostcalibracionDb] = useState('');
  const [estatusOperacion, setEstatusOperacion] = useState('');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('');
  const [lmp, setLmp] = useState('');

  const tiempoTotal = useMemo(() => calcularTiempoTotalMin(horaInicio, horaFin), [horaInicio, horaFin]);

  const marcarManual = useCallback((campo: CamposAutocompletables) => {
    setAutocompletado((prev) => (prev[campo] ? { ...prev, [campo]: false } : prev));
  }, []);

  const aplicarPdf = useCallback(() => {
    const d = mockExtractPdfData();
    setModeloDosimetro(d.modeloDosimetro);
    setNumeroSerieDosimetro(d.numeroSerieDosimetro);
    setModeloCalibrador(d.modeloCalibrador);
    setNumeroSerieCalibrador(d.numeroSerieCalibrador);
    setRespuesta(d.respuesta);
    setTasaCambio(d.tasaCambio);
    setPonderacion(d.ponderacion);
    setPeriodoEvaluacion(d.periodoEvaluacion);
    setHoraInicio(d.horaInicio);
    setHoraFin(d.horaFin);
    setPrecalibracionDb(d.precalibracionDb);
    setPostcalibracionDb(d.postcalibracionDb);
    setEstatusOperacion(d.estatusOperacion);
    setEstrategiaMuestreo(d.estrategiaMuestreo);
    setLmp(d.lmp);
    setAutocompletado({
      modeloDosimetro: true,
      numeroSerieDosimetro: true,
      modeloCalibrador: true,
      numeroSerieCalibrador: true,
      respuesta: true,
      tasaCambio: true,
      ponderacion: true,
      periodoEvaluacion: true,
      horaInicio: true,
      horaFin: true,
      precalibracionDb: true,
      postcalibracionDb: true,
      estatusOperacion: true,
      estrategiaMuestreo: true,
      lmp: true,
    });
  }, []);

  // Estado del equipo (línea amarilla o pesado)
  const [estadoEquipo, setEstadoEquipo] = useState<EstadoEquipoFila[]>(ESTADO_EQUIPO_VACIO);
  const setEstadoEquipoCampo = (idx: number, key: keyof EstadoEquipoFila, value: string) => {
    setEstadoEquipo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  };

  // Registro fotográfico (recuadros estáticos + gráfico histórico)
  const [fotoRegistro1, setFotoRegistro1] = useState<File | null>(null);
  const [fotoRegistro2, setFotoRegistro2] = useState<File | null>(null);
  const [fotoGraficoHistorico, setFotoGraficoHistorico] = useState<File | null>(null);

  // Registro fotográfico dinámico — Ambiente de trabajo
  const [photoFields, setPhotoFields] = useState<FotoDinamica[]>(() => [
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
  ]);
  const cantidadImagenes = useMemo(() => photoFields.filter((f) => f.file).length, [photoFields]);

  const addPhotoField = () => setPhotoFields((prev) => [...prev, nuevaFotoDinamica()]);
  const removePhotoField = (id: string) =>
    setPhotoFields((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  const setPhotoFieldFile = (id: string, file: File | null) =>
    setPhotoFields((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
        return { ...f, file, previewUrl: file ? URL.createObjectURL(file) : null };
      }),
    );
  const setPhotoFieldDescripcion = (id: string, descripcion: string) =>
    setPhotoFields((prev) => prev.map((f) => (f.id === id ? { ...f, descripcion } : f)));

  // EPP
  const [obsEpp, setObsEpp] = useState('');
  const [protOrejerasDescripcion, setProtOrejerasDescripcion] = useState('');
  const [protOrejerasMarca, setProtOrejerasMarca] = useState('');
  const [protOrejerasModelo, setProtOrejerasModelo] = useState('');
  const [protOrejerasNrr, setProtOrejerasNrr] = useState('');
  const [protOrejerasUsoConstante, setProtOrejerasUsoConstante] = useState(false);
  const [protTaponesDescripcion, setProtTaponesDescripcion] = useState('');
  const [protTaponesMarca, setProtTaponesMarca] = useState('');
  const [protTaponesModelo, setProtTaponesModelo] = useState('');
  const [protTaponesNrr, setProtTaponesNrr] = useState('');
  const [protTaponesUsoConstante, setProtTaponesUsoConstante] = useState(false);

  // Resultados de evaluación
  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [lpAeqT, setLpAeqT] = useState('');
  const [dosisPorcentaje, setDosisPorcentaje] = useState('');
  const [twa12DbA, setTwa12DbA] = useState('');

  // Descripción de actividades / fuentes de ruido durante la medición
  const [tareas, setTareas] = useState<TareaRow[]>([{ ...TAREA_VACIA }]);
  const setTareaCampo = (idx: number, key: keyof TareaRow, value: string) =>
    setTareas((prev) => prev.map((t, i) => (i === idx ? { ...t, [key]: value } : t)));
  const addTarea = () => setTareas((prev) => [...prev, { ...TAREA_VACIA }]);
  const removeTarea = (idx: number) =>
    setTareas((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  // Comentarios y otras secciones de texto
  const [notasCampo, setNotasCampo] = useState('');
  const [actividadMayorInfluencia, setActividadMayorInfluencia] = useState('');
  const [fuentesExposicionAsociadas, setFuentesExposicionAsociadas] = useState('');
  const [zonasTrabajo, setZonasTrabajo] = useState('');

  // Pie de formulario
  const [responsableEvaluacion, setResponsableEvaluacion] = useState('');
  const [supervisorResponsable, setSupervisorResponsable] = useState('');

  useEffect(() => {
    let activo = true;
    if (!proyectoIdParam) {
      return;
    }
    void (async () => {
      try {
        const [proyectos, agentes] = await Promise.all([
          apiFetch<ProyectoCV[]>('/monitoreo/proyectos?programa=CV'),
          apiFetch<AgenteApi[]>('/monitoreo/agentes'),
        ]);
        if (!activo) return;
        setProyecto(proyectos.find((p) => p.id === proyectoIdParam) ?? null);
        const dosimetriaAgente = agentes.find((a) => a.nombre === 'Dosimetría');
        if (dosimetriaAgente) setAgenteId(dosimetriaAgente.id);
      } catch (e) {
        if (activo) setError(getErrorMessage(e, 'No se pudo cargar el contexto del formulario.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, [proyectoIdParam]);

  const volver = () => {
    router.push(`/inicioCV/nueva-ficha${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`);
  };

  const subirFotos = async (fichaId: string) => {
    const pendientes: { file: File }[] = [];
    if (fotoRegistro1) pendientes.push({ file: fotoRegistro1 });
    if (fotoRegistro2) pendientes.push({ file: fotoRegistro2 });
    if (fotoGraficoHistorico) pendientes.push({ file: fotoGraficoHistorico });
    for (const f of photoFields) {
      if (f.file) pendientes.push({ file: f.file });
    }
    for (const { file } of pendientes) {
      const form = new FormData();
      form.append('foto', file);
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos`, { method: 'POST', body: form, isFormData: true });
    }
  };

  const guardar = async (accion: 'borrador' | 'generar') => {
    if (!proyecto || !agenteId) {
      setError('Falta el proyecto o el agente de higiene. Vuelva a seleccionarlos.');
      return;
    }
    setError(null);
    setExito(null);
    setGuardando(accion);
    try {
      const datosAgente = {
        jornadaLaboral,
        regimen,
        modeloDosimetro,
        numeroSerieDosimetro,
        modeloCalibrador,
        numeroSerieCalibrador,
        respuesta,
        tasaCambio,
        ponderacion,
        periodoEvaluacion,
        tiempoTotal,
        precalibracionDb: numOrUndef(precalibracionDb),
        postcalibracionDb: numOrUndef(postcalibracionDb),
        estatusOperacion,
        estrategiaMuestreo,
        lmp: numOrUndef(lmp),
        estadoEquipo,
        obsEpp,
        protOrejerasDescripcion,
        protOrejerasMarca,
        protOrejerasModelo,
        protOrejerasNrr: numOrUndef(protOrejerasNrr),
        protOrejerasUsoConstante,
        protTaponesDescripcion,
        protTaponesMarca,
        protTaponesModelo,
        protTaponesNrr: numOrUndef(protTaponesNrr),
        protTaponesUsoConstante,
        lpAeqT: numOrUndef(lpAeqT),
        dosisPorcentaje: numOrUndef(dosisPorcentaje),
        twa12DbA: numOrUndef(twa12DbA),
        tareasMonitoreo: tareas.filter((t) => t.descripcion.trim() || t.fuente.trim()),
        actividadMayorInfluencia,
        fuentesExposicionAsociadas,
        zonasTrabajo,
        responsableEvaluacion,
        supervisorResponsable,
        cantidadImagenesRegistro: cantidadImagenes,
      };

      const dto = {
        accion,
        proyectoId: proyecto.id,
        agenteId,
        fechaCampo,
        horaInicio,
        horaFin,
        dniEvaluado: dniEvaluado || undefined,
        nombreEvaluado: nombreEvaluado || undefined,
        puestoEvaluado: puestoEvaluado || undefined,
        areaEvaluado: areaEvaluado || undefined,
        valorMin: numOrUndef(valorMin),
        valorMax: numOrUndef(valorMax),
        valorPico: numOrUndef(valorPico),
        valorTwa: numOrUndef(valorTwa),
        limitePermisible: numOrUndef(lmp),
        notasCampo: notasCampo || undefined,
        datosAgente,
      };

      const res = await apiFetch<{ fichaId: string }>('/monitoreo/fichas/dosimetria', {
        method: 'POST',
        body: dto,
      });

      await subirFotos(res.fichaId);

      setExito(accion === 'generar' ? 'Ficha guardada y reporte generado.' : 'Borrador guardado.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la ficha.'));
    } finally {
      setGuardando(null);
    }
  };

  if (cargando) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <div className="h-24 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
      </div>
    );
  }

  if (!proyectoIdParam || !proyecto) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <section className="glass-card rounded-2xl p-6 flex flex-col items-start gap-3">
          <p className="text-sm text-[var(--lg-on-surface)]">
            No se encontró el proyecto para esta ficha. Vuelva a seleccionarlo.
          </p>
          <button type="button" onClick={volver} className={btnSecondary}>
            <IconArrowLeft size={16} /> Volver a Fichas de campo
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-6">
      <div className="relative">
      <button
        type="button"
        onClick={volver}
        className={`${btnSecondary} absolute right-full top-1/2 -translate-y-1/2 mr-3 -translate-x-24 md:-translate-x-28`}
      >
        <IconArrowLeft size={16} /> Volver
      </button>

      {/* Cabecera de contexto */}
      <section className="glass-card rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap w-full">
        <div className="flex items-center gap-3">
          <span
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{
              backgroundColor: `${agenteInfo?.color ?? '#f59e0b'}22`,
              color: agenteInfo?.color ?? '#f59e0b',
              border: `1px solid ${agenteInfo?.color ?? '#f59e0b'}55`,
            }}
          >
            <span className="material-symbols-outlined">{agenteInfo?.icono ?? 'graphic_eq'}</span>
          </span>
          <div>
            <p className="text-sm font-semibold text-[var(--lg-on-surface)]">Dosimetría de Ruido</p>
            <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
              {proyecto.codigo ? `${proyecto.codigo} — ${proyecto.nombre}` : proyecto.nombre}
            </p>
          </div>
        </div>
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: CV_ACCENT, background: 'rgba(255, 225, 108, 0.10)', border: '1px solid rgba(255, 225, 108, 0.25)' }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: CV_ACCENT }} />
          Dosimetría — {proyecto.nombre}
        </span>
      </section>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}
      {exito && (
        <div
          className="rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: 'rgba(255,225,108,0.4)', background: 'rgba(255,225,108,0.08)', color: 'var(--lg-on-surface)' }}
        >
          {exito}
        </div>
      )}

      {/* Datos del puesto y personal evaluado */}
      <Section title="Datos del puesto y personal evaluado">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Fecha de monitoreo" required>
            <input type="date" className={inputCls} value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} />
          </Field>
          <Field label="DNI del colaborador" required>
            <input className={inputCls} value={dniEvaluado} onChange={(e) => setDniEvaluado(e.target.value)} maxLength={8} />
          </Field>
          <Field label="Nombre del colaborador" required>
            <input className={inputCls} value={nombreEvaluado} onChange={(e) => setNombreEvaluado(e.target.value)} />
          </Field>
          <Field label="Puesto">
            <input className={inputCls} value={puestoEvaluado} onChange={(e) => setPuestoEvaluado(e.target.value)} />
          </Field>
          <Field label="Área">
            <input className={inputCls} value={areaEvaluado} onChange={(e) => setAreaEvaluado(e.target.value)} />
          </Field>
          <Field label="Jornada laboral">
            <select className={selectCls} value={jornadaLaboral} onChange={(e) => setJornadaLaboral(e.target.value)}>
              <option value="">Seleccione...</option>
              {JORNADA_OPTS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label="Régimen">
            <select className={selectCls} value={regimen} onChange={(e) => setRegimen(e.target.value)}>
              <option value="">Seleccione...</option>
              {REGIMEN_OPTS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      {/* Información técnica */}
      <Section title="Información técnica" subtitle="Puede autocompletar los campos subiendo el PDF de calibración/dosímetro.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Subir PDF de calibración/dosímetro para autocompletar">
            <input
              type="file"
              accept=".pdf"
              className={fileCls}
              onChange={(e) => {
                if (e.target.files?.length) aplicarPdf();
                e.target.value = '';
              }}
            />
          </Field>
          <Field label="Subir PDF data cortada">
            <input
              type="file"
              accept=".pdf"
              className={fileCls}
              onChange={(e) => {
                if (e.target.files?.length) aplicarPdf();
                e.target.value = '';
              }}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label={<>Modelo del dosímetro<Autocompletado activo={!!autocompletado.modeloDosimetro} /></>}>
            <input className={inputCls} value={modeloDosimetro} onChange={(e) => { setModeloDosimetro(e.target.value); marcarManual('modeloDosimetro'); }} />
          </Field>
          <Field label={<>Número de serie (dosímetro)<Autocompletado activo={!!autocompletado.numeroSerieDosimetro} /></>}>
            <input className={inputCls} value={numeroSerieDosimetro} onChange={(e) => { setNumeroSerieDosimetro(e.target.value); marcarManual('numeroSerieDosimetro'); }} />
          </Field>
          <Field label={<>Modelo calibrador<Autocompletado activo={!!autocompletado.modeloCalibrador} /></>}>
            <input className={inputCls} value={modeloCalibrador} onChange={(e) => { setModeloCalibrador(e.target.value); marcarManual('modeloCalibrador'); }} />
          </Field>
          <Field label={<>Número de serie (calibrador)<Autocompletado activo={!!autocompletado.numeroSerieCalibrador} /></>}>
            <input className={inputCls} value={numeroSerieCalibrador} onChange={(e) => { setNumeroSerieCalibrador(e.target.value); marcarManual('numeroSerieCalibrador'); }} />
          </Field>
          <Field label={<>Respuesta<Autocompletado activo={!!autocompletado.respuesta} /></>} required>
            <select className={selectCls} value={respuesta} onChange={(e) => { setRespuesta(e.target.value); marcarManual('respuesta'); }}>
              <option value="">Seleccione...</option>
              <option value="SLOW">SLOW</option>
              <option value="FAST">FAST</option>
            </select>
          </Field>
          <Field label={<>Tasa de cambio<Autocompletado activo={!!autocompletado.tasaCambio} /></>} required>
            <input className={inputCls} value={tasaCambio} onChange={(e) => { setTasaCambio(e.target.value); marcarManual('tasaCambio'); }} />
          </Field>
          <Field label={<>Ponderación<Autocompletado activo={!!autocompletado.ponderacion} /></>} required>
            <select className={selectCls} value={ponderacion} onChange={(e) => { setPonderacion(e.target.value); marcarManual('ponderacion'); }}>
              <option value="">Seleccione...</option>
              <option value="A">A</option>
              <option value="C">C</option>
              <option value="Z">Z</option>
            </select>
          </Field>
          <Field label={<>Periodo de evaluación<Autocompletado activo={!!autocompletado.periodoEvaluacion} /></>} required>
            <input className={inputCls} value={periodoEvaluacion} onChange={(e) => { setPeriodoEvaluacion(e.target.value); marcarManual('periodoEvaluacion'); }} />
          </Field>
          <Field label={<>Hora de inicio<Autocompletado activo={!!autocompletado.horaInicio} /></>} required>
            <input type="time" className={inputCls} value={horaInicio} onChange={(e) => { setHoraInicio(e.target.value); marcarManual('horaInicio'); }} />
          </Field>
          <Field label={<>Hora de finalización<Autocompletado activo={!!autocompletado.horaFin} /></>} required>
            <input type="time" className={inputCls} value={horaFin} onChange={(e) => { setHoraFin(e.target.value); marcarManual('horaFin'); }} />
          </Field>
          <Field label="Tiempo total (min)">
            <input className={inputCls} value={tiempoTotal ?? ''} disabled placeholder="Calculado automáticamente" />
          </Field>
          <Field label={<>Pre calibración dB(A)<Autocompletado activo={!!autocompletado.precalibracionDb} /></>} required>
            <input type="number" step="0.1" className={inputCls} value={precalibracionDb} onChange={(e) => { setPrecalibracionDb(e.target.value); marcarManual('precalibracionDb'); }} />
          </Field>
          <Field label={<>Post calibración dB(A)<Autocompletado activo={!!autocompletado.postcalibracionDb} /></>} required>
            <input type="number" step="0.1" className={inputCls} value={postcalibracionDb} onChange={(e) => { setPostcalibracionDb(e.target.value); marcarManual('postcalibracionDb'); }} />
          </Field>
          <Field label={<>Estatus de la operación<Autocompletado activo={!!autocompletado.estatusOperacion} /></>}>
            <input className={inputCls} value={estatusOperacion} onChange={(e) => { setEstatusOperacion(e.target.value); marcarManual('estatusOperacion'); }} />
          </Field>
          <Field label={<>Estrategia de muestreo<Autocompletado activo={!!autocompletado.estrategiaMuestreo} /></>} required>
            <input className={inputCls} value={estrategiaMuestreo} onChange={(e) => { setEstrategiaMuestreo(e.target.value); marcarManual('estrategiaMuestreo'); }} />
          </Field>
          <Field label={<>Límite máximo permisible dB(A)<Autocompletado activo={!!autocompletado.lmp} /></>} required>
            <input type="number" step="0.1" className={inputCls} value={lmp} onChange={(e) => { setLmp(e.target.value); marcarManual('lmp'); }} />
          </Field>
        </div>
      </Section>

      {/* Estado del equipo */}
      <Section title="Estado del equipo (línea amarilla o pesado)">
        <div className="flex flex-col gap-4">
          {ESTADO_EQUIPO_ETIQUETAS.map((etiqueta, idx) => (
            <div key={etiqueta} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={etiqueta}>
                <select
                  className={selectCls}
                  value={estadoEquipo[idx]?.campo ?? ''}
                  onChange={(e) => setEstadoEquipoCampo(idx, 'campo', e.target.value)}
                >
                  <option value="">Seleccione...</option>
                  {ESTADO_EQUIPO_OPTS.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </Field>
              <Field label="Detalles adicionales">
                <input
                  className={inputCls}
                  value={estadoEquipo[idx]?.detalles ?? ''}
                  onChange={(e) => setEstadoEquipoCampo(idx, 'detalles', e.target.value)}
                />
              </Field>
            </div>
          ))}
        </div>
      </Section>

      {/* Registro fotográfico estático + gráfico histórico */}
      <Section title="Registro fotográfico">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Fotografía 1">
            <input type="file" accept="image/*" className={fileCls} onChange={(e) => setFotoRegistro1(e.target.files?.[0] ?? null)} />
          </Field>
          <Field label="Fotografía 2">
            <input type="file" accept="image/*" className={fileCls} onChange={(e) => setFotoRegistro2(e.target.files?.[0] ?? null)} />
          </Field>
        </div>
      </Section>

      <Section title="Gráfico histórico de ruido en minutos">
        <Field label="Imagen del gráfico">
          <input type="file" accept="image/*" className={fileCls} onChange={(e) => setFotoGraficoHistorico(e.target.files?.[0] ?? null)} />
        </Field>
      </Section>

      {/* Registro fotográfico dinámico — Ambiente de trabajo */}
      <Section
        title="Registro fotográfico - Ambiente de trabajo"
        subtitle={`Cantidad de imágenes en registro: ${cantidadImagenes}`}
      >
        <div className="flex flex-col gap-4">
          {photoFields.map((f, idx) => (
            <div key={f.id} className="rounded-xl border border-[var(--lg-overlay-border)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[var(--lg-on-surface-variant)]">Bloque {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => removePhotoField(f.id)}
                  disabled={photoFields.length <= 1}
                  className="inline-flex items-center gap-1 text-[12px] text-red-300 hover:text-red-200 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <IconTrash size={14} /> Eliminar
                </button>
              </div>
              <input
                type="file"
                accept="image/*"
                className={fileCls}
                onChange={(e) => setPhotoFieldFile(f.id, e.target.files?.[0] ?? null)}
              />
              <input
                className={inputCls}
                placeholder="Descripción de la imagen"
                value={f.descripcion}
                onChange={(e) => setPhotoFieldDescripcion(f.id, e.target.value)}
              />
            </div>
          ))}
        </div>
        <button type="button" onClick={addPhotoField} className={btnSecondary + ' self-start'}>
          <IconPlus size={16} /> Añadir más campos
        </button>
      </Section>

      {/* EPP */}
      <Section title="Equipos de protección personal auditiva">
        <Field label="Obs.">
          <select className={selectCls} value={obsEpp} onChange={(e) => setObsEpp(e.target.value)}>
            <option value="">Seleccione...</option>
            {OBS_EPP_OPTS.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="flex flex-col gap-3">
            <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Orejeras</h3>
            <Field label="Descripción de uso">
              <input className={inputCls} value={protOrejerasDescripcion} onChange={(e) => setProtOrejerasDescripcion(e.target.value)} />
            </Field>
            <Field label="Marca">
              <input className={inputCls} value={protOrejerasMarca} onChange={(e) => setProtOrejerasMarca(e.target.value)} />
            </Field>
            <Field label="Modelo">
              <input className={inputCls} value={protOrejerasModelo} onChange={(e) => setProtOrejerasModelo(e.target.value)} />
            </Field>
            <Field label="NRR (dB)">
              <input type="number" step="0.1" className={inputCls} value={protOrejerasNrr} onChange={(e) => setProtOrejerasNrr(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-[12px] text-[var(--lg-on-surface-variant)]">
              <input type="checkbox" checked={protOrejerasUsoConstante} onChange={(e) => setProtOrejerasUsoConstante(e.target.checked)} />
              Uso constante
            </label>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Tapones</h3>
            <Field label="Descripción de uso">
              <input className={inputCls} value={protTaponesDescripcion} onChange={(e) => setProtTaponesDescripcion(e.target.value)} />
            </Field>
            <Field label="Marca">
              <input className={inputCls} value={protTaponesMarca} onChange={(e) => setProtTaponesMarca(e.target.value)} />
            </Field>
            <Field label="Modelo">
              <input className={inputCls} value={protTaponesModelo} onChange={(e) => setProtTaponesModelo(e.target.value)} />
            </Field>
            <Field label="NRR (dB)">
              <input type="number" step="0.1" className={inputCls} value={protTaponesNrr} onChange={(e) => setProtTaponesNrr(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-[12px] text-[var(--lg-on-surface-variant)]">
              <input type="checkbox" checked={protTaponesUsoConstante} onChange={(e) => setProtTaponesUsoConstante(e.target.checked)} />
              Uso constante
            </label>
          </div>
        </div>
      </Section>

      {/* Resultados de evaluación */}
      <Section title="Resultados de evaluación">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="L mín dB(A)">
            <input type="number" step="0.1" className={inputCls} value={valorMin} onChange={(e) => setValorMin(e.target.value)} />
          </Field>
          <Field label="L máx dB(A)">
            <input type="number" step="0.1" className={inputCls} value={valorMax} onChange={(e) => setValorMax(e.target.value)} />
          </Field>
          <Field label="L pico dB(C)">
            <input type="number" step="0.1" className={inputCls} value={valorPico} onChange={(e) => setValorPico(e.target.value)} />
          </Field>
          <Field label="TWA dB(A)">
            <input type="number" step="0.1" className={inputCls} value={valorTwa} onChange={(e) => setValorTwa(e.target.value)} />
          </Field>
          <Field label="LpAeqT dB(A)">
            <input type="number" step="0.1" className={inputCls} value={lpAeqT} onChange={(e) => setLpAeqT(e.target.value)} />
          </Field>
          <Field label="DOSIS (%)">
            <input type="number" step="0.1" min="0" max="100" className={inputCls} value={dosisPorcentaje} onChange={(e) => setDosisPorcentaje(e.target.value)} />
          </Field>
          <Field label="TWA(12) dB(A)">
            <input type="number" step="0.1" className={inputCls} value={twa12DbA} onChange={(e) => setTwa12DbA(e.target.value)} />
          </Field>
        </div>
      </Section>

      {/* Descripción de actividades / fuentes de ruido */}
      <Section title="Descripción de actividades y fuentes de ruido durante la medición">
        <div className="flex flex-col gap-3">
          {tareas.map((t, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-[168px_1fr_1fr_1fr_auto] gap-2 items-end">
              <Field label="Hora">
                <TimeInput12h value={t.hora} onChange={(hora24) => setTareaCampo(idx, 'hora', hora24)} />
              </Field>
              <Field label="Descripción de la actividad">
                <input className={inputCls} value={t.descripcion} onChange={(e) => setTareaCampo(idx, 'descripcion', e.target.value)} />
              </Field>
              <Field label="Ubicación">
                <input className={inputCls} value={t.ubicacion} onChange={(e) => setTareaCampo(idx, 'ubicacion', e.target.value)} />
              </Field>
              <Field label="Fuente de ruido">
                <input className={inputCls} value={t.fuente} onChange={(e) => setTareaCampo(idx, 'fuente', e.target.value)} />
              </Field>
              <button
                type="button"
                onClick={() => removeTarea(idx)}
                disabled={tareas.length <= 1}
                className="h-10 inline-flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] px-2 text-red-300 hover:text-red-200 disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Eliminar fila"
              >
                <IconTrash size={14} />
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={addTarea} className={btnSecondary + ' self-start'}>
          <IconPlus size={16} /> Añadir fila
        </button>
      </Section>

      {/* Comentarios y secciones complementarias */}
      <Section title="Comentarios y observaciones">
        <Field label="Comentarios / Observaciones">
          <textarea className={textareaCls} rows={3} value={notasCampo} onChange={(e) => setNotasCampo(e.target.value)} />
        </Field>
        <Field label="Actividad de mayor influencia">
          <textarea className={textareaCls} rows={2} value={actividadMayorInfluencia} onChange={(e) => setActividadMayorInfluencia(e.target.value)} />
        </Field>
        <Field label="Fuentes de exposición asociadas">
          <textarea className={textareaCls} rows={2} value={fuentesExposicionAsociadas} onChange={(e) => setFuentesExposicionAsociadas(e.target.value)} />
        </Field>
        <Field label="Zonas de trabajo">
          <textarea className={textareaCls} rows={2} value={zonasTrabajo} onChange={(e) => setZonasTrabajo(e.target.value)} />
        </Field>
      </Section>

      {/* Pie de formulario */}
      <Section title="Responsables">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Responsable de la evaluación (monitorista)" required>
            <input className={inputCls} value={responsableEvaluacion} onChange={(e) => setResponsableEvaluacion(e.target.value)} />
          </Field>
          <Field label="Supervisor responsable" required>
            <select className={selectCls} value={supervisorResponsable} onChange={(e) => setSupervisorResponsable(e.target.value)}>
              <option value="">Seleccione...</option>
              {SUPERVISORES_RESPONSABLES.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      {/* Acciones */}
      <div className="flex items-center justify-end gap-3 pb-10">
        <button type="button" onClick={volver} className={btnSecondary}>
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void guardar('borrador')}
          disabled={guardando !== null}
          className={btnSecondary}
        >
          {guardando === 'borrador' ? 'Guardando...' : 'Guardar borrador'}
        </button>
        <button
          type="button"
          onClick={() => void guardar('generar')}
          disabled={guardando !== null}
          className={btnPrimary}
          style={{ background: CV_ACCENT }}
        >
          <IconFileTypePdf size={16} />
          {guardando === 'generar' ? 'Generando...' : 'Guardar y generar reporte'}
        </button>
      </div>
    </div>
  );
}

export default function DosimetriaCerroVerdePage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-4xl h-24 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />}>
      <DosimetriaCerroVerdeContent />
    </Suspense>
  );
}
