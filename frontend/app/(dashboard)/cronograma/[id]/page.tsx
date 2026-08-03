'use client';

// app/(dashboard)/cronograma/[id]/page.tsx
// Detalle del proyecto — HU-13 (equipos) + navegación a días de campo y bloques

import { useEffect, useState, use, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconChevronRight,
  IconLoader2,
  IconPlus,
  IconDeviceLaptop,
  IconCalendar,
  IconBuilding,
  IconMapPin,
  IconAlertTriangle,
  IconClockHour4,
  IconCheck,
  IconExternalLink,
  IconPencil,
  IconPick,
  IconTruck,
  IconSchool,
  IconUsers,
  IconLock,
  IconHelmet,
  IconSearch,
  IconStar,
  IconX,
  IconTrash,
  IconReportAnalytics,
  IconBed,
  IconChevronDown,
  IconHistory,
  IconLockOpen,
  IconLockFilled,
  IconArrowsRightLeft,
} from '@tabler/icons-react';
import dynamic from 'next/dynamic';
import { SedeCatalogoHeaderSelect } from '../../../../components/cronograma/SedeCatalogoHeaderSelect';
import { fetchSedesCatalogo, type SedeMineraAdmin } from '@/modules/sedes/sedes.api';
import {
  fetchConsolidadoProyecto,
  type ProyectoConsolidado,
} from '@/modules/cronograma/cronograma.api';
import CalendarioJornadasConsolidado, {
  type EventoCalendarioConsolidado,
} from '@/components/cronograma/CalendarioJornadasConsolidado';
import {
  reprogramarProyecto,
  cambiarEstadoProyecto,
  ConflictoReprogramacionError,
  type EstadoProyecto,
  type ConflictosReprogramacion,
} from '@/modules/proyectos/historial.api';

const AsignarEquiposModal = dynamic(
  () => import('../../../../components/equipos/AsignarEquiposModal'),
  { ssr: false },
);

const EditarProyectoModal = dynamic(
  () => import('../../../../components/proyectos/EditarProyectoModal'),
  { ssr: false },
);

const AsignarPersonalModal = dynamic(
  () => import('../../../../components/personal/AsignarPersonalModal'),
  { ssr: false },
);

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface Proyecto {
  id:                string;
  codigo:            string | null;
  nombre:            string;
  estado:            string;
  fechaInicio:       string;
  fechaFin:          string;
  alertaFacturacion: boolean;
  tipoServicio:      string | null;
  sustentoDocUrl:    string | null;
  cliente?:          { id: string; razonSocial: string };
  clienteRazonSocial?: string;
  sedeMineraId?:     string;
  headcount?:        number;
  sede?:             { id: string; nombre: string; headcount: number; diasTraslado: number; diasInduccion: number };
  sedeNombre?:       string;
  encargadoPersonalId?:       string | null;
  puntajeLider?:              number | null;
  puntajeLiderComentario?:  string | null;
  puntajeLiderRegistradoEn?: string | null;
}

interface BloqueProyectado {
  tipo_bloque: 'traslado' | 'induccion' | 'campo';
  fecha_inicio: string;
  fecha_fin: string;
  orden: number;
  duracion_dias: number;
}

interface PersonalAsignadoItem {
  asignacionId:    string;
  personalId:      string;
  nombres:         string;
  apellidos:       string;
  dni?:            string;
  cargo?:          string;
  rolEnProyecto?:  string;
  fechaAsignacion: string;
  esEncargado?:    boolean;
}

interface EquipoAsignadoItem {
  id:                 string;
  equipoId:           string;
  numeroSerie:        string;
  nombreModelo:       string | null;
  tipoEquipo:         string;
  estadoCalibracion:  string;
  estadoOperatividad: string;
  fechaAsignacion:    string;
}

// ── HU-Traslado: día de traslado individual registrado en cronograma_dias ──
interface DiaTrasladoItem {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'traslado';
  notas: string | null;
}

// ── HU-15: día de campo individual registrado en cronograma_dias ──
interface DiaCampoItem {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'campo';
  notas: string | null;
}

// ── HU-17: día de inducción individual registrado en cronograma_dias ──
interface DiaInduccionItem {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'induccion';
  notas: string | null;
}

// ── HU-18: día de gabinete individual registrado en cronograma_dias ──
interface DiaGabineteItem {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'gabinete';
  notas: string | null;
}

// ── HU-19: régimen laboral (catálogo 14x7, 21x7, etc.) ──
interface RegimenLaboral {
  id: string;
  codigo: string;
  nombre: string;
  dias_trabajo: number;
  dias_descanso: number;
  descripcion: string | null;
  activo: boolean;
}

// ── HU-19: día de descanso individual registrado en cronograma_dias ──
interface DiaDescansoItem {
  id: string;
  proyecto_id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: 'descanso';
  notas: string | null;
  regimen_id: string | null;
  regimen: {
    id: string;
    codigo: string;
    nombre: string;
    dias_trabajo: number;
    dias_descanso: number;
  } | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Cookie HttpOnly maneja el auth — solo usamos `credentials: 'include'`.

function fmt(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function SelectorPuntajeLider({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          onClick={() => onChange(n)}
          className={`min-w-[36px] h-9 px-2 rounded-lg text-[12px] font-semibold border transition-colors disabled:opacity-50 ${
            value === n
              ? 'bg-amber-100 dark:bg-amber-950/50 border-amber-400 dark:border-amber-600 text-amber-800 dark:text-amber-300'
              : 'bg-gray-50 dark:bg-white/[0.03] border-black/[0.08] dark:border-white/[0.08] text-gray-600 dark:text-[#7a9ab5] hover:border-amber-300'
          }`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

// HU-49: menú desplegable para cambiar el estado del proyecto
const TRANSICIONES: Record<EstadoProyecto, EstadoProyecto[]> = {
  en_planificacion: ['activo'],
  activo: ['reprogramado', 'completado'],
  reprogramado: ['completado', 'activo'],
  completado: ['cerrado', 'activo'],
  cerrado: [],
};

const ESTADO_LABEL_MENU: Record<EstadoProyecto, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

function CambiarEstadoMenu({
  estadoActual,
  proyectoCerrado,
  onSeleccionar,
}: {
  estadoActual: EstadoProyecto;
  proyectoCerrado: boolean;
  onSeleccionar: (s: EstadoProyecto) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const disponibles = TRANSICIONES[estadoActual] ?? [];

  if (proyectoCerrado || disponibles.length === 0) {
    return (
      <span className="text-[9.5px] text-gray-400 dark:text-[#3d5a72] italic flex items-center gap-1">
        <IconLockFilled size={9} /> Sin transiciones disponibles
      </span>
    );
  }

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="flex items-center gap-1 text-[9.5px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:underline px-1.5 py-0.5 rounded border border-[#185FA5]/30 dark:border-[#5ba3d9]/30"
      >
        Cambiar estado <IconChevronDown size={9} />
      </button>
      {abierto && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAbierto(false)} />
          <div className="absolute z-50 top-full mt-1 left-0 bg-white dark:bg-[#0e1c2f] border border-black/[0.08] dark:border-white/[0.08] rounded-lg shadow-lg py-1 min-w-[180px]">
            {disponibles.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => { setAbierto(false); onSeleccionar(s); }}
                className="w-full text-left px-3 py-1.5 text-[11.5px] text-gray-700 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-white/[0.05] flex items-center gap-2"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${
                  s === 'cerrado' ? 'bg-slate-400' :
                  s === 'completado' ? 'bg-blue-500' :
                  s === 'activo' ? 'bg-green-500' :
                  'bg-amber-500'
                }`} />
                {ESTADO_LABEL_MENU[s]}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function fmtFechaHora(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const ESTADO_CONFIG: Record<string, { label: string; cls: string }> = {
  en_planificacion: { label: 'En planificación', cls: 'bg-blue-50   text-blue-600  dark:bg-blue-950/60  dark:text-blue-400'  },
  activo:           { label: 'Activo',           cls: 'bg-green-50  text-green-600 dark:bg-green-950/60 dark:text-green-400' },
  reprogramado:     { label: 'Reprogramado',     cls: 'bg-amber-50  text-amber-600 dark:bg-amber-950/60 dark:text-amber-400' },
  completado:       { label: 'Completado',       cls: 'bg-blue-50   text-blue-600  dark:bg-blue-950/60  dark:text-blue-400'  },
  cerrado:          { label: 'Cerrado',          cls: 'bg-slate-200 text-slate-700 dark:bg-slate-700/50 dark:text-slate-300' },
};

const CALIBRACION_CFG: Record<string, string> = {
  vigente:         'bg-green-100  text-green-700  dark:bg-green-950/60  dark:text-green-400',
  por_vencer:      'bg-amber-100  text-amber-700  dark:bg-amber-950/60  dark:text-amber-400',
  vencida:         'bg-red-100    text-red-700    dark:bg-red-950/60    dark:text-red-400',
  sin_certificado: 'bg-gray-100   text-gray-500   dark:bg-white/[0.05]  dark:text-[#3d5a72]',
};

const CALIBRACION_LABEL: Record<string, string> = {
  vigente:         'Cal. vigente',
  por_vencer:      'Por vencer',
  vencida:         'Cal. vencida',
  sin_certificado: 'Sin cert.',
};

// ── Componente tarjeta de acción (bloques) ────────────────────────────────────

function TarjetaBloque({
  icon: Icon,
  titulo,
  descripcion,
  rango,
  dias,
  bloqueado,
  motivoBloqueo,
  colorIcon,
  colorBg,
  onClick,
}: {
  icon: React.ElementType;
  titulo: string;
  descripcion: string;
  rango?: string;
  dias?: number;
  bloqueado?: boolean;
  motivoBloqueo?: string;
  colorIcon: string;
  colorBg: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={bloqueado ? undefined : onClick}
      disabled={bloqueado || !onClick}
      className={`
        w-full text-left p-3.5 rounded-xl border transition-all
        ${bloqueado || !onClick
          ? 'bg-gray-50 dark:bg-white/[0.02] border-black/[0.05] dark:border-white/[0.04] cursor-default opacity-60'
          : 'bg-white dark:bg-[#0e1c2f] border-black/[0.07] dark:border-white/[0.07] cursor-pointer hover:shadow-sm hover:border-black/[0.12] dark:hover:border-white/[0.12]'
        }
      `}
    >
      <div className="flex items-center gap-3">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
          bloqueado ? 'bg-gray-100 dark:bg-white/[0.04]' : colorBg
        }`}>
          {bloqueado
            ? <IconLock size={13} className="text-gray-300 dark:text-white/20" />
            : <Icon size={15} className={colorIcon} />
          }
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[12.5px] font-semibold text-gray-700 dark:text-[#8ab4cc]">{titulo}</p>
          <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            {bloqueado ? motivoBloqueo : descripcion}
          </p>
          {rango && (
            <p className="text-[10.5px] text-gray-400 dark:text-[#3d5a72] mt-1 flex items-center gap-1">
              <IconCalendar size={9} />
              {rango}
              {dias !== undefined && (
                <span className="ml-1 font-semibold">{dias}d</span>
              )}
            </p>
          )}
        </div>
        {!bloqueado && onClick && (
          <IconChevronRight size={13} className="text-gray-300 dark:text-white/20 flex-shrink-0" />
        )}
      </div>
    </button>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────

export default function DetalleProyectoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: proyectoId } = use(params);
  const router = useRouter();

  const [proyecto,         setProyecto]         = useState<Proyecto | null>(null);
  const [loadingP,         setLoadingP]         = useState(true);
  const [bloques,          setBloques]          = useState<BloqueProyectado[]>([]);
  const [equipos,          setEquipos]          = useState<EquipoAsignadoItem[]>([]);
  const [loadingEquipos,   setLoadingEquipos]   = useState(true);
  const [modalAbierto,     setModalAbierto]     = useState(false);
  const [modalEquiposKey,  setModalEquiposKey]  = useState(0);
  const [personalAsignado, setPersonalAsignado] = useState<PersonalAsignadoItem[]>([]);
  const [loadingPersonal,  setLoadingPersonal]  = useState(true);
  const [modalPersonal,    setModalPersonal]    = useState(false);
  const [modalPersonalKey, setModalPersonalKey] = useState(0);
  const [busquedaPersonal, setBusquedaPersonal] = useState('');
  const [encargadoPersonalId, setEncargadoPersonalId] = useState<string | null>(null);
  const [guardandoEncargado, setGuardandoEncargado] = useState(false);
  const [errorEncargado, setErrorEncargado] = useState('');
  const [activeRecurso,    setActiveRecurso]    = useState<'equipos' | 'personal'>('equipos');
  const [fadingRecurso,    setFadingRecurso]    = useState(false);

  const [editandoBloques,  setEditandoBloques]  = useState(false);
  const [fechaInicioEdit,  setFechaInicioEdit]  = useState('');
  const [fechaFinEdit,     setFechaFinEdit]     = useState('');
  const [diasTrasladoEdit, setDiasTrasladoEdit] = useState(0);
  const [diasInduccionEdit,setDiasInduccionEdit]= useState(0);
  const [motivoReprog,     setMotivoReprog]     = useState('');
  const [bloquesPreview,   setBloquesPreview]   = useState<BloqueProyectado[]>([]);
  const [loadingPreview,   setLoadingPreview]   = useState(false);
  const [previewError,     setPreviewError]     = useState('');
  const [conflictosPreview, setConflictosPreview] = useState<ConflictosReprogramacion | null>(null);
  const [guardandoBloques, setGuardandoBloques] = useState(false);
  const [errorBloques,     setErrorBloques]     = useState('');
  const [exitoBloques,     setExitoBloques]     = useState('');

  const [sedesCatalogo,    setSedesCatalogo]    = useState<SedeMineraAdmin[]>([]);
  const [guardandoSede,    setGuardandoSede]    = useState(false);
  const [errorSede,        setErrorSede]        = useState('');
  const [exitoSede,        setExitoSede]        = useState('');
  const [headcountEdit,    setHeadcountEdit]    = useState(0);
  const [guardandoHc,      setGuardandoHc]      = useState(false);
  const [errorHc,          setErrorHc]          = useState('');
  const [exitoHc,          setExitoHc]          = useState('');

  // ── HU-12: modal de edición de la información básica del proyecto ──
  const [modalEditarAbierto, setModalEditarAbierto] = useState(false);
  const [exitoEdicion, setExitoEdicion] = useState('');

  const [modalCerrarAbierto, setModalCerrarAbierto] = useState(false);
  const [modalCambioEstadoAbierto, setModalCambioEstadoAbierto] = useState<EstadoProyecto | null>(null);
  const [puntajeForm, setPuntajeForm] = useState<number | null>(null);
  const [comentarioPuntaje, setComentarioPuntaje] = useState('');
  const [guardandoCierre, setGuardandoCierre] = useState(false);
  const [errorCierre, setErrorCierre] = useState('');
  const [exitoCierre, setExitoCierre] = useState('');

  // ── HU-Traslado: estado del modal de días de traslado individuales ──
  const [modalTrasladoAbierto, setModalTrasladoAbierto] = useState(false);
  const [diasTrasladoRegistrados, setDiasTrasladoRegistrados] = useState<DiaTrasladoItem[]>([]);
  const [cargandoTraslados, setCargandoTraslados] = useState(false);
  const [nuevaFechaTraslado, setNuevaFechaTraslado] = useState('');
  const [nuevoComentarioTraslado, setNuevoComentarioTraslado] = useState('');
  const [guardandoTraslados, setGuardandoTraslados] = useState(false);
  const [errorTraslado, setErrorTraslado] = useState('');
  const [exitoTraslado, setExitoTraslado] = useState('');
  const [trasladoCountBackend, setTrasladoCountBackend] = useState<number | null>(null);

  // ── HU-17: estado del modal de días de inducción individuales ──
  const [modalInduccionAbierto, setModalInduccionAbierto] = useState(false);
  const [diasInduccionRegistrados, setDiasInduccionRegistrados] = useState<DiaInduccionItem[]>([]);
  const [cargandoInducciones, setCargandoInducciones] = useState(false);
  const [nuevaFechaInduccion, setNuevaFechaInduccion] = useState('');
  const [nuevoComentarioInduccion, setNuevoComentarioInduccion] = useState('');
  const [guardandoInducciones, setGuardandoInducciones] = useState(false);
  const [errorInduccion, setErrorInduccion] = useState('');
  const [exitoInduccion, setExitoInduccion] = useState('');
  const [induccionCountBackend, setInduccionCountBackend] = useState<number | null>(null);

  // ── HU-18: estado del modal de días de gabinete individuales ──
  const [modalGabineteAbierto, setModalGabineteAbierto] = useState(false);
  const [diasGabineteRegistrados, setDiasGabineteRegistrados] = useState<DiaGabineteItem[]>([]);
  const [cargandoGabinetes, setCargandoGabinetes] = useState(false);
  const [nuevaFechaGabinete, setNuevaFechaGabinete] = useState('');
  const [nuevoComentarioGabinete, setNuevoComentarioGabinete] = useState('');
  const [guardandoGabinetes, setGuardandoGabinetes] = useState(false);
  const [errorGabinete, setErrorGabinete] = useState('');
  const [exitoGabinete, setExitoGabinete] = useState('');
  const [gabineteCountBackend, setGabineteCountBackend] = useState<number | null>(null);

  // ── HU-19: estado del modal de días de descanso (régimen) ──
  const [modalDescansoAbierto, setModalDescansoAbierto] = useState(false);
  const [diasDescansoRegistrados, setDiasDescansoRegistrados] = useState<DiaDescansoItem[]>([]);
  const [cargandoDescansos, setCargandoDescansos] = useState(false);
  const [nuevaFechaDescanso, setNuevaFechaDescanso] = useState('');
  const [regimenSeleccionado, setRegimenSeleccionado] = useState<string>('');
  const [nuevoComentarioDescanso, setNuevoComentarioDescanso] = useState('');
  const [guardandoDescansos, setGuardandoDescansos] = useState(false);
  const [errorDescanso, setErrorDescanso] = useState('');
  const [exitoDescanso, setExitoDescanso] = useState('');
  const [descansoCountBackend, setDescansoCountBackend] = useState<number | null>(null);
  const [regimenes, setRegimenes] = useState<RegimenLaboral[]>([]);
  const [cargandoRegimenes, setCargandoRegimenes] = useState(false);

  // ── HU-15: estado del modal de días de campo individuales ──
  const [modalCampoAbierto, setModalCampoAbierto] = useState(false);
  const [diasCampoRegistrados, setDiasCampoRegistrados] = useState<DiaCampoItem[]>([]);
  const [cargandoCampos, setCargandoCampos] = useState(false);
  const [nuevaFechaCampo, setNuevaFechaCampo] = useState('');
  const [nuevoComentarioCampo, setNuevoComentarioCampo] = useState('');
  const [guardandoCampos, setGuardandoCampos] = useState(false);
  const [errorCampo, setErrorCampo] = useState('');
  const [exitoCampo, setExitoCampo] = useState('');
  const [campoCountBackend, setCampoCountBackend] = useState<number | null>(null);

  // ── HU-20: estado del mini-cronograma consolidado ──
  const [consolidado, setConsolidado] = useState<ProyectoConsolidado | null>(null);
  const [cargandoConsolidado, setCargandoConsolidado] = useState(false);
  const [miniCronogramaAbierto, setMiniCronogramaAbierto] = useState(false);

  // Identificador de request para evitar race conditions (responses viejas sobrescriban nuevas)
  const consolidadoReqIdRef = useRef(0);

  // HU-49 fix: ref para que los handlers (declarados antes) puedan llamar a cargarConsolidado
  const cargarConsolidadoRef = useRef<() => Promise<void>>(async () => {});

  const cargarConsolidado = useCallback(async () => {
    const reqId = ++consolidadoReqIdRef.current;
    setCargandoConsolidado(true);
    try {
      const data = await fetchConsolidadoProyecto(proyectoId);
      if (reqId !== consolidadoReqIdRef.current) return; // respuesta vieja, descartar
      setConsolidado(data.proyecto);
    } catch {
      if (reqId !== consolidadoReqIdRef.current) return;
      setConsolidado(null);
    } finally {
      if (reqId === consolidadoReqIdRef.current) {
        setCargandoConsolidado(false);
      }
    }
  }, [proyectoId]);

  useEffect(() => {
    cargarConsolidadoRef.current = cargarConsolidado;
  }, [cargarConsolidado]);

  useEffect(() => {
    if (!miniCronogramaAbierto) return;
    const timer = window.setTimeout(() => {
      void cargarConsolidadoRef.current();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [miniCronogramaAbierto, cargarConsolidado]);

  // Refrescar el consolidado cada vez que se cierra uno de los 5 modales de días,
  // para que el calendario visual del proyecto muestre los cambios recién hechos.
  const prevModalesDiasRef = useRef({
    traslado: modalTrasladoAbierto,
    induccion: modalInduccionAbierto,
    gabinete: modalGabineteAbierto,
    descanso: modalDescansoAbierto,
    campo: modalCampoAbierto,
  });

  useEffect(() => {
    const prev = prevModalesDiasRef.current;
    const cerroAlguno =
      (prev.traslado && !modalTrasladoAbierto) ||
      (prev.induccion && !modalInduccionAbierto) ||
      (prev.gabinete && !modalGabineteAbierto) ||
      (prev.descanso && !modalDescansoAbierto) ||
      (prev.campo && !modalCampoAbierto);

    prevModalesDiasRef.current = {
      traslado: modalTrasladoAbierto,
      induccion: modalInduccionAbierto,
      gabinete: modalGabineteAbierto,
      descanso: modalDescansoAbierto,
      campo: modalCampoAbierto,
    };

    if (!cerroAlguno) return;
    const timer = window.setTimeout(() => void cargarConsolidado(), 0);
    return () => window.clearTimeout(timer);
  }, [
    modalTrasladoAbierto,
    modalInduccionAbierto,
    modalGabineteAbierto,
    modalDescansoAbierto,
    modalCampoAbierto,
    cargarConsolidado,
  ]);

  // Recargar también al volver al tab
  useEffect(() => {
    const onFocus = () => {
      if (miniCronogramaAbierto) void cargarConsolidadoRef.current();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [miniCronogramaAbierto, cargarConsolidado]);

  const switchRecurso = useCallback((seccion: 'equipos' | 'personal') => {
    if (seccion === activeRecurso) return;
    setFadingRecurso(true);
    setTimeout(() => {
      setActiveRecurso(seccion);
      setFadingRecurso(false);
    }, 180);
  }, [activeRecurso]);

  // ── Cargar proyecto + bloques en paralelo ───────────────────────────────────
  useEffect(() => {
    const init = async () => {
      try {
        const [rProy, rBloques] = await Promise.all([
          fetch(`${API}/proyectos/${proyectoId}`, { credentials: 'include' }),
          fetch(`${API}/cronograma/proyectos/${proyectoId}/bloques`, { credentials: 'include' }),
        ]);
        const proy    = await rProy.json();
        const bloques = await rBloques.json();
        setProyecto(proy);
        setEncargadoPersonalId(proy.encargadoPersonalId ?? null);
        setHeadcountEdit(proy.headcount ?? proy.sede?.headcount ?? 0);
        setBloques(Array.isArray(bloques) ? bloques : []);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingP(false);
      }
    };
    void init();
    void fetchSedesCatalogo().then(setSedesCatalogo).catch(() => setSedesCatalogo([]));
  }, [proyectoId, cargarConsolidado]);

  // ── Cargar equipos asignados ────────────────────────────────────────────────
  const cargarEquipos = useCallback(() => {
    fetch(`${API}/proyectos/${proyectoId}/equipos`, { credentials: 'include' })
      .then((r) => r.json())
      .then((json: { data: EquipoAsignadoItem[] }) => setEquipos(json.data ?? []))
      .catch(console.error)
      .finally(() => setLoadingEquipos(false));
  }, [proyectoId, cargarConsolidado]);

  useEffect(() => { cargarEquipos(); }, [cargarEquipos]);

  // ── Cargar personal asignado ────────────────────────────────────────────────
  const cargarPersonal = useCallback(() => {
    fetch(`${API}/proyectos/${proyectoId}/personal`, { credentials: 'include' })
      .then((r) => r.json())
      .then((json: { data: PersonalAsignadoItem[]; encargadoPersonalId?: string | null }) => {
        setPersonalAsignado(json.data ?? []);
        setEncargadoPersonalId(json.encargadoPersonalId ?? null);
      })
      .catch(console.error)
      .finally(() => setLoadingPersonal(false));
  }, [proyectoId, cargarConsolidado]);

  const personalFiltrado = useMemo(() => {
    const q = busquedaPersonal.toLowerCase().trim();
    if (!q) return personalAsignado;
    return personalAsignado.filter(
      (p) =>
        p.nombres.toLowerCase().includes(q) ||
        p.apellidos.toLowerCase().includes(q) ||
        (p.dni?.toLowerCase().includes(q) ?? false) ||
        (p.cargo?.toLowerCase().includes(q) ?? false) ||
        (p.rolEnProyecto?.toLowerCase().includes(q) ?? false),
    );
  }, [personalAsignado, busquedaPersonal]);

  const handleDesignarEncargado = async (personalId: string) => {
    setGuardandoEncargado(true);
    setErrorEncargado('');
    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/personal/encargado`, {
        method:  'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personalId: personalId || null }),
      });
      if (!res.ok) {
        const err = await res.json() as { message?: string | string[] };
        setErrorEncargado(
          Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'No se pudo designar encargado.',
        );
        return;
      }
      const json = await res.json() as { data: PersonalAsignadoItem[]; encargadoPersonalId: string | null };
      setPersonalAsignado(json.data ?? []);
      setEncargadoPersonalId(json.encargadoPersonalId ?? null);
    } catch {
      setErrorEncargado('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoEncargado(false);
    }
  };

  useEffect(() => { cargarPersonal(); }, [cargarPersonal]);

  const sedeEditable = proyecto && !['completado', 'cerrado'].includes(proyecto.estado);

  const encargadoLider = useMemo(() => {
    if (!encargadoPersonalId) return null;
    const p = personalAsignado.find((x) => x.personalId === encargadoPersonalId);
    return p ? `${p.apellidos}, ${p.nombres}` : null;
  }, [encargadoPersonalId, personalAsignado]);

  const enviarPuntajeLider = async (endpoint: 'cerrar' | 'puntaje-lider') => {
    if (puntajeForm === null) {
      setErrorCierre('Seleccione un puntaje entre 0 y 5.');
      return;
    }
    setGuardandoCierre(true);
    setErrorCierre('');
    setExitoCierre('');
    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          puntaje: puntajeForm,
          comentario: comentarioPuntaje.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string | string[] };
        setErrorCierre(
          Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'No se pudo registrar la evaluación.',
        );
        return;
      }
      const data = (await res.json()) as Proyecto;
      setProyecto(data);
      setModalCerrarAbierto(false);
      setPuntajeForm(null);
      setComentarioPuntaje('');
      setExitoCierre(
        endpoint === 'cerrar'
          ? 'Proyecto cerrado y evaluación de liderazgo registrada.'
          : 'Evaluación de liderazgo registrada.',
      );
    } catch {
      setErrorCierre('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoCierre(false);
    }
  };

  const handleCambioSedeHeader = async (nuevaSedeId: string) => {
    const actual = proyecto?.sede?.id ?? proyecto?.sedeMineraId ?? '';
    if (!nuevaSedeId || nuevaSedeId === actual) return;
    setGuardandoSede(true);
    setErrorSede('');
    setExitoSede('');
    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/sede`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sedeMineraId: nuevaSedeId }),
      });
      if (!res.ok) {
        const err = await res.json() as { message?: string | string[] };
        setErrorSede(
          Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al cambiar la sede.',
        );
        return;
      }
      const data = await res.json() as Proyecto;
      setProyecto(data);
      setHeadcountEdit(data.headcount ?? data.sede?.headcount ?? 0);
      setDiasTrasladoEdit(data.sede?.diasTraslado ?? 0);
      setDiasInduccionEdit(data.sede?.diasInduccion ?? 0);
      setExitoSede(
        `Sede actualizada. Se aplicaron headcount y días de la sede (macro Excel).`,
      );
      if (editandoBloques) {
        setPreviewError('');
        void fetchPreviewBloques(
          data.sede?.id ?? nuevaSedeId,
          fechaInicioEdit,
          fechaFinEdit,
          data.sede?.diasTraslado ?? 0,
          data.sede?.diasInduccion ?? 0,
        );
      }
    } catch {
      setErrorSede('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoSede(false);
    }
  };

  const handleGuardarHeadcount = async () => {
    setGuardandoHc(true);
    setErrorHc('');
    setExitoHc('');
    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/headcount`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ headcount: headcountEdit }),
      });
      if (!res.ok) {
        const err = await res.json() as { message?: string | string[] };
        setErrorHc(
          Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al guardar headcount.',
        );
        return;
      }
      const data = await res.json() as Proyecto;
      setProyecto(data);
      setHeadcountEdit(data.headcount ?? 0);
      setExitoHc('Headcount del proyecto guardado.');
    } catch {
      setErrorHc('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoHc(false);
    }
  };

  const iniciarEdicionBloques = useCallback(() => {
    if (!proyecto) return;
    const trasladoGuardado = bloques.find(b => b.tipo_bloque === 'traslado')?.duracion_dias;
    const induccionGuardada = bloques.find(b => b.tipo_bloque === 'induccion')?.duracion_dias;
    setFechaInicioEdit(proyecto.fechaInicio?.substring(0, 10) ?? '');
    setFechaFinEdit(proyecto.fechaFin?.substring(0, 10) ?? '');
    setDiasTrasladoEdit(trasladoGuardado ?? proyecto.sede?.diasTraslado ?? 0);
    setDiasInduccionEdit(induccionGuardada ?? proyecto.sede?.diasInduccion ?? 0);
    setBloquesPreview(bloques);
    setPreviewError('');
    setErrorBloques('');
    setExitoBloques('');
    setMotivoReprog('');
    setConflictosPreview(null);
    setEditandoBloques(true);
  }, [proyecto, bloques]);

  const cancelarEdicionBloques = useCallback(() => {
    setEditandoBloques(false);
    setPreviewError('');
    setErrorBloques('');
    setExitoBloques('');
    setMotivoReprog('');
    setConflictosPreview(null);
  }, []);

  const fetchPreviewBloques = useCallback(async (
    sedeId: string,
    inicio: string,
    fin: string,
    diasTraslado: number,
    diasInduccion: number,
  ) => {
    if (!sedeId || !inicio || !fin || fin < inicio) return;
    setLoadingPreview(true);
    setPreviewError('');
    try {
      const params = new URLSearchParams({
        sede_id: sedeId,
        fecha_inicio: inicio,
        fecha_fin: fin,
        dias_traslado: String(diasTraslado),
        dias_induccion: String(diasInduccion),
      });
      const res = await fetch(`${API}/cronograma/preview-bloques?${params}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json();
        setPreviewError(err.message ?? 'Error al calcular bloques.');
        setBloquesPreview([]);
        return;
      }
      const data = await res.json() as { bloques: BloqueProyectado[] };
      setBloquesPreview(data.bloques ?? []);
    } catch {
      setPreviewError('No se pudo calcular la proyección.');
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (!editandoBloques || !proyecto) return;
    const sedeId = proyecto.sede?.id ?? proyecto.sedeMineraId;
    if (!sedeId || !fechaInicioEdit || !fechaFinEdit) return;
    const timeout = setTimeout(() => {
      void fetchPreviewBloques(
        sedeId,
        fechaInicioEdit,
        fechaFinEdit,
        diasTrasladoEdit,
        diasInduccionEdit,
      );
    }, 400);
    return () => clearTimeout(timeout);
  }, [
    editandoBloques,
    proyecto,
    fechaInicioEdit,
    fechaFinEdit,
    diasTrasladoEdit,
    diasInduccionEdit,
    fetchPreviewBloques,
  ]);

  // ── HU-Traslado: funciones para gestionar días de traslado individuales ──

  const cargarDiasTraslado = useCallback(async () => {
    setCargandoTraslados(true);
    setErrorTraslado('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-traslado`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorTraslado(
          (err as { message?: string }).message ?? 'Error al cargar días de traslado.',
        );
        return;
      }
      const data = await res.json() as {
        dias: DiaTrasladoItem[];
        total: number;
        proyectos_dias_traslado_count: number;
      };
      setDiasTrasladoRegistrados(data.dias ?? []);
      setTrasladoCountBackend(data.proyectos_dias_traslado_count);
    } catch {
      setErrorTraslado('No se pudo conectar con el servidor.');
    } finally {
      setCargandoTraslados(false);
    }
  }, [proyectoId, cargarConsolidado]);

  useEffect(() => {
    if (!modalTrasladoAbierto) return;
    const timer = window.setTimeout(() => {
      setNuevaFechaTraslado('');
      setNuevoComentarioTraslado('');
      setErrorTraslado('');
      setExitoTraslado('');
      void cargarDiasTraslado();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [modalTrasladoAbierto, cargarDiasTraslado]);

  const handleAgregarFechaTraslado = useCallback(async () => {
    if (!nuevaFechaTraslado) {
      setErrorTraslado('Selecciona una fecha.');
      return;
    }
    if (proyecto) {
      if (nuevaFechaTraslado < proyecto.fechaInicio || nuevaFechaTraslado > proyecto.fechaFin) {
        setErrorTraslado(
          `La fecha debe estar entre ${proyecto.fechaInicio} y ${proyecto.fechaFin}.`,
        );
        return;
      }
    }
    setGuardandoTraslados(true);
    setErrorTraslado('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-traslado`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fechas: [nuevaFechaTraslado],
          notas: nuevoComentarioTraslado || undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string | string[] }).message;
        setErrorTraslado(
          Array.isArray(msg) ? msg.join(' · ') : msg ?? 'Error al registrar el día.',
        );
        return;
      }
      const data = await res.json() as {
        insertados: number;
        duplicados: string[];
        dias: DiaTrasladoItem[];
        proyectos_dias_traslado_count: number;
      };
      setDiasTrasladoRegistrados(data.dias);
      setTrasladoCountBackend(data.proyectos_dias_traslado_count);
      if (data.duplicados.length > 0) {
        setExitoTraslado(`Fecha ya registrada (se omitió).`);
      } else {
        setExitoTraslado(`Día de traslado registrado correctamente.`);
      }
      setNuevaFechaTraslado('');
      setNuevoComentarioTraslado('');
    } catch {
      setErrorTraslado('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoTraslados(false);
    }
  }, [nuevaFechaTraslado, nuevoComentarioTraslado, proyecto, proyectoId]);

  const handleEliminarDiaTraslado = useCallback(async (diaId: string) => {
    if (!window.confirm('¿Eliminar este día de traslado?')) return;
    setGuardandoTraslados(true);
    setErrorTraslado('');
    try {
      const res = await fetch(
        `${API}/cronograma/proyectos/${proyectoId}/dias-traslado/${diaId}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string }).message;
        setErrorTraslado(msg ?? 'Error al eliminar.');
        return;
      }
      const data = await res.json() as {
        dias_restantes: number;
        proyectos_dias_traslado_count: number;
      };
      setDiasTrasladoRegistrados((prev) => prev.filter((d) => d.id !== diaId));
      setTrasladoCountBackend(data.proyectos_dias_traslado_count);
      // HU-49: refrescar consolidado para que el mini-cronograma refleje el cambio
      void cargarConsolidadoRef.current();
      setExitoTraslado('Día de traslado eliminado.');
    } catch {
      setErrorTraslado('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoTraslados(false);
    }
  }, [proyectoId, cargarConsolidado]);

  // ── HU-17: funciones para gestionar días de inducción individuales ──

  const cargarDiasInduccion = useCallback(async () => {
    setCargandoInducciones(true);
    setErrorInduccion('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-induccion`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorInduccion(
          (err as { message?: string }).message ?? 'Error al cargar días de inducción.',
        );
        return;
      }
      const data = await res.json() as {
        dias: DiaInduccionItem[];
        total: number;
        proyectos_dias_induccion_count: number;
      };
      setDiasInduccionRegistrados(data.dias ?? []);
      setInduccionCountBackend(data.proyectos_dias_induccion_count);
    } catch {
      setErrorInduccion('No se pudo conectar con el servidor.');
    } finally {
      setCargandoInducciones(false);
    }
  }, [proyectoId, cargarConsolidado]);

  useEffect(() => {
    if (!modalInduccionAbierto) return;
    const timer = window.setTimeout(() => {
      setNuevaFechaInduccion('');
      setNuevoComentarioInduccion('');
      setErrorInduccion('');
      setExitoInduccion('');
      void cargarDiasInduccion();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [modalInduccionAbierto, cargarDiasInduccion]);

  const handleAgregarFechaInduccion = useCallback(async () => {
    if (!nuevaFechaInduccion) {
      setErrorInduccion('Selecciona una fecha.');
      return;
    }
    if (proyecto) {
      if (nuevaFechaInduccion < proyecto.fechaInicio || nuevaFechaInduccion > proyecto.fechaFin) {
        setErrorInduccion(
          `La fecha debe estar entre ${proyecto.fechaInicio} y ${proyecto.fechaFin}.`,
        );
        return;
      }
    }
    setGuardandoInducciones(true);
    setErrorInduccion('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-induccion`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fechas: [nuevaFechaInduccion],
          notas: nuevoComentarioInduccion || undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string | string[] }).message;
        setErrorInduccion(
          Array.isArray(msg) ? msg.join(' · ') : msg ?? 'Error al registrar el día.',
        );
        return;
      }
      const data = await res.json() as {
        insertados: number;
        duplicados: string[];
        dias: DiaInduccionItem[];
        proyectos_dias_induccion_count: number;
      };
      setDiasInduccionRegistrados(data.dias);
      setInduccionCountBackend(data.proyectos_dias_induccion_count);
      if (data.duplicados.length > 0) {
        setExitoInduccion(`Fecha ya registrada (se omitió).`);
      } else {
        setExitoInduccion(`Día de inducción registrado correctamente.`);
      }
      setNuevaFechaInduccion('');
      setNuevoComentarioInduccion('');
    } catch {
      setErrorInduccion('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoInducciones(false);
    }
  }, [nuevaFechaInduccion, nuevoComentarioInduccion, proyecto, proyectoId]);

  const handleEliminarDiaInduccion = useCallback(async (diaId: string) => {
    if (!window.confirm('¿Eliminar este día de inducción?')) return;
    setGuardandoInducciones(true);
    setErrorInduccion('');
    try {
      const res = await fetch(
        `${API}/cronograma/proyectos/${proyectoId}/dias-induccion/${diaId}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string }).message;
        setErrorInduccion(msg ?? 'Error al eliminar.');
        return;
      }
      const data = await res.json() as {
        dias_restantes: number;
        proyectos_dias_induccion_count: number;
      };
      setDiasInduccionRegistrados((prev) => prev.filter((d) => d.id !== diaId));
      setInduccionCountBackend(data.proyectos_dias_induccion_count);
      setExitoInduccion('Día de inducción eliminado.');
      void cargarConsolidadoRef.current();
    } catch {
      setErrorInduccion('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoInducciones(false);
    }
  }, [proyectoId, cargarConsolidado]);

  // ── HU-18: funciones para gestionar días de gabinete individuales ──

  const cargarDiasGabinete = useCallback(async () => {
    setCargandoGabinetes(true);
    setErrorGabinete('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-gabinete`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string }).message;
        setErrorGabinete(msg ?? 'Error al cargar días de gabinete.');
        return;
      }
      const data = await res.json() as {
        dias: DiaGabineteItem[];
        total: number;
        proyectos_dias_gabinete_count: number;
      };
      setDiasGabineteRegistrados(data.dias ?? []);
      setGabineteCountBackend(data.proyectos_dias_gabinete_count);
    } catch {
      setErrorGabinete('No se pudo conectar con el servidor.');
    } finally {
      setCargandoGabinetes(false);
    }
  }, [proyectoId, cargarConsolidado]);

  useEffect(() => {
    if (!modalGabineteAbierto) return;
    const timer = window.setTimeout(() => {
      setNuevaFechaGabinete('');
      setNuevoComentarioGabinete('');
      setErrorGabinete('');
      setExitoGabinete('');
      void cargarDiasGabinete();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [modalGabineteAbierto, cargarDiasGabinete]);

  const handleAgregarFechaGabinete = useCallback(async () => {
    if (!nuevaFechaGabinete) {
      setErrorGabinete('Selecciona una fecha.');
      return;
    }
    if (proyecto) {
      if (nuevaFechaGabinete < proyecto.fechaInicio || nuevaFechaGabinete > proyecto.fechaFin) {
        setErrorGabinete(
          `La fecha debe estar entre ${proyecto.fechaInicio} y ${proyecto.fechaFin}.`,
        );
        return;
      }
    }
    setGuardandoGabinetes(true);
    setErrorGabinete('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-gabinete`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fechas: [nuevaFechaGabinete],
          notas: nuevoComentarioGabinete || undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string | string[] }).message;
        setErrorGabinete(
          Array.isArray(msg) ? msg.join(' · ') : msg ?? 'Error al registrar el día.',
        );
        return;
      }
      const data = await res.json() as {
        insertados: number;
        duplicados: string[];
        dias: DiaGabineteItem[];
        proyectos_dias_gabinete_count: number;
      };
      setDiasGabineteRegistrados(data.dias);
      setGabineteCountBackend(data.proyectos_dias_gabinete_count);
      if (data.duplicados.length > 0) {
        setExitoGabinete(`Fecha ya registrada (se omitió).`);
      } else {
        setExitoGabinete(`Día de gabinete registrado correctamente.`);
      }
      setNuevaFechaGabinete('');
      setNuevoComentarioGabinete('');
    } catch {
      setErrorGabinete('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoGabinetes(false);
    }
  }, [nuevaFechaGabinete, nuevoComentarioGabinete, proyecto, proyectoId]);

  const handleEliminarDiaGabinete = useCallback(async (diaId: string) => {
    if (!window.confirm('¿Eliminar este día de gabinete?')) return;
    setGuardandoGabinetes(true);
    setErrorGabinete('');
    try {
      const res = await fetch(
        `${API}/cronograma/proyectos/${proyectoId}/dias-gabinete/${diaId}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string }).message;
        setErrorGabinete(msg ?? 'Error al eliminar.');
        return;
      }
      const data = await res.json() as {
        dias_restantes: number;
        proyectos_dias_gabinete_count: number;
      };
      setDiasGabineteRegistrados((prev) => prev.filter((d) => d.id !== diaId));
      setGabineteCountBackend(data.proyectos_dias_gabinete_count);
      setExitoGabinete('Día de gabinete eliminado.');
      void cargarConsolidadoRef.current();
    } catch {
      setErrorGabinete('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoGabinetes(false);
    }
  }, [proyectoId, cargarConsolidado]);

  // ── HU-19: funciones para gestionar días de descanso (régimen) ──

  const cargarRegimenes = useCallback(async () => {
    setCargandoRegimenes(true);
    try {
      const res = await fetch(`${API}/cronograma/regimenes-laborales`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Error al cargar regimenes');
      const data = await res.json() as RegimenLaboral[];
      setRegimenes(data);
    } catch {
      setRegimenes([]);
    } finally {
      setCargandoRegimenes(false);
    }
  }, []);

  const cargarDiasDescanso = useCallback(async () => {
    setCargandoDescansos(true);
    setErrorDescanso('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-descanso`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string }).message;
        setErrorDescanso(msg ?? 'Error al cargar días de descanso.');
        return;
      }
      const data = await res.json() as {
        dias: DiaDescansoItem[];
        total: number;
        proyectos_dias_descanso_count: number;
      };
      setDiasDescansoRegistrados(data.dias ?? []);
      setDescansoCountBackend(data.proyectos_dias_descanso_count);
    } catch {
      setErrorDescanso('No se pudo conectar con el servidor.');
    } finally {
      setCargandoDescansos(false);
    }
  }, [proyectoId, cargarConsolidado]);

  useEffect(() => {
    if (!modalDescansoAbierto) return;
    const timer = window.setTimeout(() => {
      setNuevaFechaDescanso('');
      setRegimenSeleccionado('');
      setNuevoComentarioDescanso('');
      setErrorDescanso('');
      setExitoDescanso('');
      void cargarDiasDescanso();
      void cargarRegimenes();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [modalDescansoAbierto, cargarDiasDescanso, cargarRegimenes]);

  const handleAgregarFechaDescanso = useCallback(async () => {
    if (!nuevaFechaDescanso) {
      setErrorDescanso('Selecciona una fecha.');
      return;
    }
    if (proyecto) {
      if (nuevaFechaDescanso < proyecto.fechaInicio || nuevaFechaDescanso > proyecto.fechaFin) {
        setErrorDescanso(
          `La fecha debe estar entre ${proyecto.fechaInicio} y ${proyecto.fechaFin}.`,
        );
        return;
      }
    }
    setGuardandoDescansos(true);
    setErrorDescanso('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-descanso`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fechas: [nuevaFechaDescanso],
          regimenId: regimenSeleccionado || undefined,
          notas: nuevoComentarioDescanso || undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string | string[] }).message;
        setErrorDescanso(
          Array.isArray(msg) ? msg.join(' · ') : msg ?? 'Error al registrar el día.',
        );
        return;
      }
      const data = await res.json() as {
        insertados: number;
        duplicados: string[];
        dias: DiaDescansoItem[];
        proyectos_dias_descanso_count: number;
      };
      setDiasDescansoRegistrados(data.dias);
      setDescansoCountBackend(data.proyectos_dias_descanso_count);
      if (data.duplicados.length > 0) {
        setExitoDescanso(`Fecha ya registrada (se omitió).`);
      } else {
        setExitoDescanso(`Día de descanso registrado correctamente.`);
      }
      setNuevaFechaDescanso('');
      setRegimenSeleccionado('');
      setNuevoComentarioDescanso('');
    } catch {
      setErrorDescanso('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoDescansos(false);
    }
  }, [nuevaFechaDescanso, regimenSeleccionado, nuevoComentarioDescanso, proyecto, proyectoId]);

  const handleEliminarDiaDescanso = useCallback(async (diaId: string) => {
    if (!window.confirm('¿Eliminar este día de descanso?')) return;
    setGuardandoDescansos(true);
    setErrorDescanso('');
    try {
      const res = await fetch(
        `${API}/cronograma/proyectos/${proyectoId}/dias-descanso/${diaId}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string }).message;
        setErrorDescanso(msg ?? 'Error al eliminar.');
        return;
      }
      const data = await res.json() as {
        dias_restantes: number;
        proyectos_dias_descanso_count: number;
      };
      setDiasDescansoRegistrados((prev) => prev.filter((d) => d.id !== diaId));
      setDescansoCountBackend(data.proyectos_dias_descanso_count);
      setExitoDescanso('Día de descanso eliminado.');
      void cargarConsolidadoRef.current();
    } catch {
      setErrorDescanso('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoDescansos(false);
    }
  }, [proyectoId, cargarConsolidado]);

  // ── HU-15: funciones para gestionar días de campo individuales ──

  const cargarDiasCampo = useCallback(async () => {
    setCargandoCampos(true);
    setErrorCampo('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-campo`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorCampo(
          (err as { message?: string }).message ?? 'Error al cargar días de campo.',
        );
        return;
      }
      const data = await res.json() as {
        dias: DiaCampoItem[];
        total: number;
      };
      setDiasCampoRegistrados(data.dias ?? []);
      setCampoCountBackend(data.total);
    } catch {
      setErrorCampo('No se pudo conectar con el servidor.');
    } finally {
      setCargandoCampos(false);
    }
  }, [proyectoId, cargarConsolidado]);

  useEffect(() => {
    if (!modalCampoAbierto) return;
    const timer = window.setTimeout(() => {
      setNuevaFechaCampo('');
      setNuevoComentarioCampo('');
      setErrorCampo('');
      setExitoCampo('');
      void cargarDiasCampo();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [modalCampoAbierto, cargarDiasCampo]);

  const handleAgregarFechaCampo = useCallback(async () => {
    if (!nuevaFechaCampo) {
      setErrorCampo('Selecciona una fecha.');
      return;
    }
    if (proyecto) {
      if (nuevaFechaCampo < proyecto.fechaInicio || nuevaFechaCampo > proyecto.fechaFin) {
        setErrorCampo(
          `La fecha debe estar entre ${proyecto.fechaInicio} y ${proyecto.fechaFin}.`,
        );
        return;
      }
    }
    setGuardandoCampos(true);
    setErrorCampo('');
    try {
      const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-campo`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fechas: [nuevaFechaCampo],
          notas: nuevoComentarioCampo || undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string | string[] }).message;
        setErrorCampo(
          Array.isArray(msg) ? msg.join(' · ') : msg ?? 'Error al registrar el día.',
        );
        return;
      }
      const data = await res.json() as {
        insertados: number;
        duplicados: string[];
        dias: DiaCampoItem[];
      };
      setDiasCampoRegistrados(data.dias);
      setCampoCountBackend(data.dias.length);
      if (data.duplicados.length > 0) {
        setExitoCampo(`Fecha ya registrada (se omitió).`);
      } else {
        setExitoCampo(`Día de campo registrado correctamente.`);
      }
      setNuevaFechaCampo('');
      setNuevoComentarioCampo('');
    } catch {
      setErrorCampo('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoCampos(false);
    }
  }, [nuevaFechaCampo, nuevoComentarioCampo, proyecto, proyectoId]);

  const handleEliminarDiaCampo = useCallback(async (diaId: string) => {
    if (!window.confirm('¿Eliminar este día de campo?')) return;
    setGuardandoCampos(true);
    setErrorCampo('');
    try {
      const res = await fetch(
        `${API}/cronograma/proyectos/${proyectoId}/dias-campo/${diaId}`,
        { method: 'DELETE', credentials: 'include' },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = (err as { message?: string }).message;
        setErrorCampo(msg ?? 'Error al eliminar.');
        return;
      }
      const data = await res.json() as {
        dias_restantes: number;
      };
      setDiasCampoRegistrados((prev) => prev.filter((d) => d.id !== diaId));
      setCampoCountBackend(data.dias_restantes);
      setExitoCampo('Día de campo eliminado.');
      void cargarConsolidadoRef.current();
    } catch {
      setErrorCampo('No se pudo conectar con el servidor.');
    } finally {
      setGuardandoCampos(false);
    }
  }, [proyectoId, cargarConsolidado]);

  const handleGuardarBloques = async () => {
    setErrorBloques('');
    setExitoBloques('');
    setConflictosPreview(null);

    if (!fechaInicioEdit) {
      setErrorBloques('La fecha de inicio es obligatoria.');
      return;
    }
    if (!fechaFinEdit) {
      setErrorBloques('La fecha de fin es obligatoria.');
      return;
    }
    if (fechaFinEdit < fechaInicioEdit) {
      setErrorBloques('La fecha de fin no puede ser anterior al inicio.');
      return;
    }
    if (motivoReprog.trim().length < 5) {
      setErrorBloques('El motivo es obligatorio (mínimo 5 caracteres).');
      return;
    }

    setGuardandoBloques(true);
    try {
      const data = await reprogramarProyecto(proyectoId, {
        fecha_inicio: fechaInicioEdit,
        fecha_fin: fechaFinEdit,
        dias_traslado: diasTrasladoEdit,
        dias_induccion: diasInduccionEdit,
        motivo: motivoReprog.trim(),
      });
      const rProy = await fetch(`${API}/proyectos/${proyectoId}`, { credentials: 'include' });
      if (rProy.ok) {
        setProyecto(await rProy.json());
      } else {
        const dataTyped = data as Record<string, unknown> & { proyecto?: Record<string, unknown>; bloques?: unknown[] };
        const proyecto = dataTyped.proyecto as Record<string, unknown>;
        setProyecto((prev) => prev ? {
          ...prev,
          estado: (proyecto?.estado as string) ?? prev.estado,
          fechaInicio: (proyecto?.fecha_inicio as string) ?? prev.fechaInicio,
          fechaFin: (proyecto?.fecha_fin as string) ?? prev.fechaFin,
          alertaFacturacion: (proyecto?.alerta_facturacion as boolean) ?? prev.alertaFacturacion,
          sede: prev.sede ? {
            ...prev.sede,
            diasTraslado: diasTrasladoEdit,
            diasInduccion: diasInduccionEdit,
          } : prev.sede,
        } : prev);
      }
      setBloques(((data as Record<string, unknown> & { bloques?: unknown[] }).bloques ?? []) as BloqueProyectado[]);
      setEditandoBloques(false);
      setMotivoReprog('');
      setExitoBloques('Bloques de ejecución actualizados correctamente.');
    } catch (e) {
      if (e instanceof ConflictoReprogramacionError) {
        setConflictosPreview(e.conflictos);
        setErrorBloques(e.message);
      } else {
        setErrorBloques((e as Error).message ?? 'No se pudo conectar con el servidor.');
      }
    } finally {
      setGuardandoBloques(false);
    }
  };

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (loadingP) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400 dark:text-[#3d5a72]">
        <IconLoader2 size={18} className="animate-spin mr-2" /> Cargando proyecto...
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

  const clienteNombre      = proyecto.cliente?.razonSocial ?? proyecto.clienteRazonSocial ?? '—';
  const sedeNombre         = proyecto.sede?.nombre ?? proyecto.sedeNombre ?? '—';
  const estadoCfg          = ESTADO_CONFIG[proyecto.estado] ?? ESTADO_CONFIG.en_planificacion;
  const cronogramaActivado = bloques.length > 0;
  const proyectoCerrado    = ['completado', 'cerrado'].includes(proyecto.estado);
  const proyectoPuedeCerrar = ['activo', 'reprogramado'].includes(proyecto.estado);
  const tienePuntajeLider  = proyecto.puntajeLider != null;

  const bloquesMostrar = editandoBloques && bloquesPreview.length > 0 ? bloquesPreview : bloques;
  const bloqueTraslado = bloquesMostrar.find(b => b.tipo_bloque === 'traslado');
  const bloqueInduccion = bloquesMostrar.find(b => b.tipo_bloque === 'induccion');
  const diasTraslado = bloqueTraslado?.duracion_dias ?? proyecto.sede?.diasTraslado ?? 0;
  const diasInduccion = bloqueInduccion?.duracion_dias ?? proyecto.sede?.diasInduccion ?? 0;
  const diasTrasladoMostrar = editandoBloques ? diasTrasladoEdit : diasTraslado;
  const diasInduccionMostrar = editandoBloques ? diasInduccionEdit : diasInduccion;

  return (
    <>
      <div className="max-w-3xl mx-auto">

        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-6 text-[12px] text-gray-400 dark:text-[#3d5a72]">
          <button
            onClick={() => router.push('/cronograma')}
            className="flex items-center gap-1.5 hover:text-gray-600 dark:hover:text-[#5a7a95] transition-colors"
          >
            <IconArrowLeft size={13} />
            Cronograma
          </button>
          <IconChevronRight size={11} className="opacity-40" />
          <span className="text-gray-700 dark:text-[#8ab4cc] truncate max-w-[300px]">
            {proyecto.nombre}
          </span>
          <button
            type="button"
            onClick={() => router.push(`/cronograma/${proyectoId}/historial`)}
            className="ml-auto flex items-center gap-1 text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] hover:text-[#185FA5] dark:hover:text-[#5ba3d9]"
          >
            <IconHistory size={11} /> Ver historial
          </button>
        </div>

        {/* Header del proyecto */}
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 mb-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                {proyecto.codigo && (
                  <span className="text-[10px] font-mono text-gray-400 dark:text-[#3d5a72] bg-gray-100 dark:bg-white/[0.05] px-2 py-0.5 rounded">
                    {proyecto.codigo}
                  </span>
                )}
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${estadoCfg.cls}`}>
                  {estadoCfg.label}
                </span>
                {/* HU-49: selector manual de estado */}
                <CambiarEstadoMenu
                  estadoActual={proyecto.estado as EstadoProyecto}
                  proyectoCerrado={proyectoCerrado}
                  onSeleccionar={(s) => setModalCambioEstadoAbierto(s)}
                />
                {proyecto.alertaFacturacion && (
                  <span className="flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full">
                    <IconAlertTriangle size={9} /> Alerta facturación
                  </span>
                )}
              </div>

              <h1 className="text-[17px] font-semibold text-gray-800 dark:text-[#8ab4cc] leading-snug">
                {proyecto.nombre}
              </h1>

              <div className="flex items-center gap-3 mt-2 flex-wrap text-[11.5px] text-gray-400 dark:text-[#3d5a72]">
                <span className="flex items-center gap-1">
                  <IconBuilding size={11} /> {clienteNombre}
                </span>
                {proyecto.tipoServicio && (
                  <>
                    <span className="opacity-40">·</span>
                    <span>{proyecto.tipoServicio}</span>
                  </>
                )}
              </div>

              <div className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
                {sedeEditable ? (
                  <SedeCatalogoHeaderSelect
                    sedeId={proyecto.sede?.id ?? proyecto.sedeMineraId ?? ''}
                    sedes={sedesCatalogo}
                    onChange={(id) => void handleCambioSedeHeader(id)}
                    disabled={!sedeEditable}
                    loading={guardandoSede}
                    label="Sede del proyecto"
                  />
                ) : (
                  <p className="text-[12px] text-gray-600 dark:text-[#7a9ab5] flex items-center gap-1.5">
                    <IconMapPin size={12} /> {sedeNombre}
                  </p>
                )}
                {exitoSede && (
                  <p className="text-[10px] text-green-600 dark:text-green-400 mt-2">{exitoSede}</p>
                )}
                {errorSede && (
                  <p className="text-[10px] text-red-600 dark:text-red-400 mt-2">{errorSede}</p>
                )}
                <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-1.5">
                  Al cambiar sede se cargan headcount, traslado e inducción preconfigurados (tipo macro Excel).
                </p>
              </div>

              <div className="flex items-center gap-1.5 mt-2 text-[11.5px] text-gray-400 dark:text-[#3d5a72]">
                <IconCalendar size={11} />
                <span>{fmt(proyecto.fechaInicio)}</span>
                <span className="opacity-40">→</span>
                <span>{fmt(proyecto.fechaFin)}</span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2 flex-shrink-0">
              {/* HU-12: edición de la información básica del proyecto */}
              <button
                type="button"
                onClick={() => { setExitoEdicion(''); setModalEditarAbierto(true); }}
                disabled={proyectoCerrado}
                title={
                  proyectoCerrado
                    ? 'No se puede editar un proyecto completado o cerrado.'
                    : undefined
                }
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-black/[0.1] dark:border-white/[0.1] text-[11.5px] font-medium text-gray-600 dark:text-[#7a9ab5] hover:border-[#185FA5] hover:text-[#185FA5] dark:hover:text-[#5ba3d9] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-black/[0.1] disabled:hover:text-gray-600"
              >
                <IconPencil size={12} />
                Editar proyecto
              </button>

              {!cronogramaActivado && (
                <button
                  onClick={() => router.push(`/cronograma/${proyectoId}/activar`)}
                  className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
                >
                  Activar cronograma
                  <IconExternalLink size={11} />
                </button>
              )}
            </div>
          </div>

          {exitoEdicion && (
            <p className="mt-3 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
              {exitoEdicion}
            </p>
          )}
        </div>

        {/* ── Req #15: Evaluación de liderazgo al cierre ─────────────────── */}
        {(proyectoPuedeCerrar || (proyectoCerrado && !tienePuntajeLider) || tienePuntajeLider) && (
          <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 mb-5">
            <div className="flex items-center gap-2 mb-2">
              <IconStar size={14} className="text-amber-500" />
              <p className="text-[12.5px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
                Puntaje de liderazgo al cierre
              </p>
            </div>

            {exitoCierre && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
                {exitoCierre}
              </div>
            )}
            {errorCierre && !modalCerrarAbierto && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                {errorCierre}
              </div>
            )}

            {tienePuntajeLider ? (
              <div className="rounded-lg border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/15 px-4 py-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[28px] font-bold text-amber-600 dark:text-amber-400 leading-none">
                    {proyecto.puntajeLider}
                  </span>
                  <span className="text-[12px] text-gray-500 dark:text-[#5a7a95]">/ 5</span>
                  {encargadoLider && (
                    <span className="text-[11px] text-gray-500 dark:text-[#5a7a95] ml-1">
                      — Líder: <strong className="text-gray-700 dark:text-[#8ab4cc]">{encargadoLider}</strong>
                    </span>
                  )}
                </div>
                {proyecto.puntajeLiderComentario && (
                  <p className="text-[12px] text-gray-600 dark:text-[#8ab4cc] mt-2 whitespace-pre-wrap">
                    {proyecto.puntajeLiderComentario}
                  </p>
                )}
                {proyecto.puntajeLiderRegistradoEn && (
                  <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-2">
                    Registrado el {fmtFechaHora(proyecto.puntajeLiderRegistradoEn)}
                  </p>
                )}
              </div>
            ) : proyectoPuedeCerrar ? (
              <div className="space-y-3">
                <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">
                  Al cerrar el proyecto registre la evaluación del liderazgo en campo (escala 0 a 5).
                  {encargadoLider ? (
                    <> Líder designado: <strong>{encargadoLider}</strong>.</>
                  ) : (
                    <> Designe primero un encargado en la sección de personal asignado.</>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setErrorCierre('');
                    setPuntajeForm(null);
                    setComentarioPuntaje('');
                    setModalCerrarAbierto(true);
                  }}
                  disabled={!encargadoPersonalId}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B2341] dark:bg-[#185FA5] text-white text-[11.5px] font-medium hover:opacity-90 disabled:opacity-50"
                >
                  <IconLock size={13} />
                  Cerrar proyecto y evaluar liderazgo
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">
                  Proyecto cerrado sin evaluación registrada.
                  {encargadoLider ? ` Líder: ${encargadoLider}.` : ' Sin líder designado.'}
                </p>
                {encargadoPersonalId && (
                  <>
                    <div>
                      <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1.5 block">
                        Puntaje (0 = muy deficiente, 5 = excelente)
                      </label>
                      <SelectorPuntajeLider
                        value={puntajeForm}
                        onChange={setPuntajeForm}
                        disabled={guardandoCierre}
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                        Comentario (opcional)
                      </label>
                      <textarea
                        value={comentarioPuntaje}
                        onChange={(e) => setComentarioPuntaje(e.target.value)}
                        rows={2}
                        maxLength={500}
                        disabled={guardandoCierre}
                        placeholder="Observaciones del cliente o del responsable de cierre..."
                        className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] disabled:opacity-50 resize-y"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void enviarPuntajeLider('puntaje-lider')}
                      disabled={guardandoCierre || puntajeForm === null}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-[11.5px] font-medium hover:bg-amber-700 disabled:opacity-50"
                    >
                      {guardandoCierre && <IconLoader2 size={12} className="animate-spin" />}
                      Registrar evaluación
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Headcount del proyecto ─────────────────────────────────────── */}
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 mb-5">
          <div className="flex items-center gap-2 mb-3">
            <IconUsers size={14} className="text-gray-400 dark:text-[#3d5a72]" />
            <p className="text-[12.5px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
              Headcount del proyecto
            </p>
          </div>
          <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mb-3">
            Referencia sede ({sedeNombre}): <strong>{proyecto.sede?.headcount ?? '—'}</strong> personas.
            Los días de traslado e inducción se editan en bloques de ejecución.
          </p>
          {exitoHc && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
              {exitoHc}
            </div>
          )}
          {errorHc && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
              {errorHc}
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                Headcount planificado
              </label>
              <input
                type="number"
                min={0}
                value={headcountEdit}
                onChange={(e) => setHeadcountEdit(Math.max(0, Number(e.target.value) || 0))}
                disabled={!sedeEditable || guardandoHc}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] disabled:opacity-50"
              />
            </div>
            {sedeEditable && (
              <button
                type="button"
                onClick={() => void handleGuardarHeadcount()}
                disabled={guardandoHc}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-medium hover:bg-[#145089] disabled:opacity-50"
              >
                {guardandoHc && <IconLoader2 size={12} className="animate-spin" />}
                Guardar headcount
              </button>
            )}
          </div>
        </div>

        {/* ── Bloques de ejecución ────────────────────────────────────────── */}
        <div className="mb-5">
          <div className="flex items-center justify-between px-1 mb-2">
            <p className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
              Bloques de ejecución
            </p>
            {cronogramaActivado ? (
              editandoBloques ? (
                <button
                  onClick={cancelarEdicionBloques}
                  className="text-[11px] text-gray-500 dark:text-[#5a7a95] hover:underline"
                >
                  Cancelar edición
                </button>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => router.push(`/cronograma/${proyectoId}/activar`)}
                    className="text-[11px] text-gray-400 dark:text-[#3d5a72] hover:underline"
                  >
                    Sustento documental →
                  </button>
                  {proyectoCerrado ? (
                    <span
                      className="text-[11px] text-gray-300 dark:text-white/20 cursor-not-allowed"
                      title="Proyecto cerrado: las fechas no se pueden modificar"
                    >
                      Editar bloques →
                    </span>
                  ) : (
                    <button
                      onClick={iniciarEdicionBloques}
                      className="text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
                    >
                      Editar bloques →
                    </button>
                  )}
                </div>
              )
            ) : (
              <button
                onClick={() => router.push(`/cronograma/${proyectoId}/activar`)}
                className="text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
              >
                Activar cronograma →
              </button>
            )}
          </div>

          {exitoBloques && !editandoBloques && (
            <div className="mb-2 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
              {exitoBloques}
            </div>
          )}

          {editandoBloques && (
            <div className="mb-3 p-4 rounded-xl bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07]">
              <p className="text-[11.5px] font-medium text-gray-600 dark:text-[#5a7a95] mb-3">
                Ajusta fechas y días de traslado/inducción. Los bloques se recalculan automáticamente.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Fecha de inicio
                  </label>
                  <input
                    type="date"
                    value={fechaInicioEdit}
                    onChange={(e) => setFechaInicioEdit(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Fecha de fin
                  </label>
                  <input
                    type="date"
                    value={fechaFinEdit}
                    onChange={(e) => setFechaFinEdit(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Días de traslado
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={diasTrasladoEdit}
                    onChange={(e) => setDiasTrasladoEdit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Días de inducción
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={diasInduccionEdit}
                    onChange={(e) => setDiasInduccionEdit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
                  />
                </div>
              </div>

              {loadingPreview && (
                <div className="flex items-center gap-2 text-[11px] text-gray-400 dark:text-[#3d5a72] mb-2">
                  <IconLoader2 size={12} className="animate-spin" /> Recalculando bloques...
                </div>
              )}
              {previewError && (
                <div className="mb-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                  {previewError}
                </div>
              )}
              {errorBloques && (
                <div className="mb-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                  {errorBloques}
                </div>
              )}
              {conflictosPreview && (
                <div className="mb-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-700 dark:text-amber-300">
                  <p className="font-semibold mb-1">Conflictos detectados:</p>
                  {conflictosPreview.personales?.length > 0 && (
                    <p>• {conflictosPreview.personales.length} personal(es) asignado(s) a otro proyecto en el rango</p>
                  )}
                  {conflictosPreview.equipos?.length > 0 && (
                    <p>• {conflictosPreview.equipos.length} equipo(s) asignado(s) a otro proyecto en el rango</p>
                  )}
                  {conflictosPreview.ausencias?.length > 0 && (
                    <p>• {conflictosPreview.ausencias.length} ausencia(s) aprobada(s) en el rango</p>
                  )}
                  <p className="mt-1">No se puede guardar la reprogramación hasta resolverlos.</p>
                </div>
              )}

              <div>
                <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                  Motivo de la reprogramación <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={motivoReprog}
                  onChange={(e) => setMotivoReprog(e.target.value)}
                  placeholder="Ej. Bloqueo de vías, solicitud del cliente"
                  className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={cancelarEdicionBloques}
                  disabled={guardandoBloques}
                  className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.03] disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleGuardarBloques()}
                  disabled={guardandoBloques || !!previewError || loadingPreview}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-medium hover:bg-[#145089] disabled:opacity-50 transition-colors"
                >
                  {guardandoBloques && <IconLoader2 size={12} className="animate-spin" />}
                  Guardar cambios
                </button>
              </div>
            </div>
          )}

          <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 ${editandoBloques ? 'opacity-90' : ''}`}>
            <TarjetaBloque
              icon={IconTruck}
              titulo="Traslado"
              descripcion={`${diasTrasladoMostrar} día${diasTrasladoMostrar === 1 ? '' : 's'} registrado${diasTrasladoMostrar === 1 ? '' : 's'}`}
              bloqueado={!cronogramaActivado}
              motivoBloqueo="Activa el cronograma primero"
              colorIcon="text-orange-500"
              colorBg="bg-orange-50 dark:bg-orange-950/20"
              onClick={
                editandoBloques || !cronogramaActivado
                  ? undefined
                  : () => setModalTrasladoAbierto(true)
              }
            />

            <TarjetaBloque
              icon={IconSchool}
              titulo="Inducción"
              descripcion={`${diasInduccionMostrar} día${diasInduccionMostrar === 1 ? '' : 's'} registrado${diasInduccionMostrar === 1 ? '' : 's'}`}
              bloqueado={!cronogramaActivado}
              motivoBloqueo="Activa el cronograma primero"
              colorIcon="text-blue-500"
              colorBg="bg-blue-50 dark:bg-blue-950/20"
              onClick={
                editandoBloques || !cronogramaActivado
                  ? undefined
                  : () => setModalInduccionAbierto(true)
              }
            />

            <TarjetaBloque
              icon={IconReportAnalytics}
              titulo="Gabinete"
              descripcion={`${gabineteCountBackend ?? 0} día${(gabineteCountBackend ?? 0) === 1 ? '' : 's'} registrado${(gabineteCountBackend ?? 0) === 1 ? '' : 's'}`}
              bloqueado={!cronogramaActivado || editandoBloques}
              motivoBloqueo={editandoBloques ? 'Guarda los cambios primero' : 'Activa el cronograma primero'}
              colorIcon="text-gray-600 dark:text-gray-400"
              colorBg="bg-gray-100 dark:bg-gray-800/30"
              onClick={
                editandoBloques || !cronogramaActivado
                  ? undefined
                  : () => setModalGabineteAbierto(true)
              }
            />

            <TarjetaBloque
              icon={IconPick}
              titulo="Campo"
              descripcion={`${campoCountBackend ?? 0} día${(campoCountBackend ?? 0) === 1 ? '' : 's'} registrado${(campoCountBackend ?? 0) === 1 ? '' : 's'}`}
              bloqueado={!cronogramaActivado || editandoBloques}
              motivoBloqueo={editandoBloques ? 'Guarda los cambios primero' : 'Activa el cronograma primero'}
              colorIcon="text-amber-500"
              colorBg="bg-amber-50 dark:bg-amber-950/20"
              onClick={
                editandoBloques || !cronogramaActivado
                  ? undefined
                  : () => setModalCampoAbierto(true)
              }
            />

            <TarjetaBloque
              icon={IconBed}
              titulo="Descanso"
              descripcion={`${descansoCountBackend ?? 0} día${(descansoCountBackend ?? 0) === 1 ? '' : 's'} registrado${(descansoCountBackend ?? 0) === 1 ? '' : 's'}`}
              bloqueado={!cronogramaActivado || editandoBloques}
              motivoBloqueo={editandoBloques ? 'Guarda los cambios primero' : 'Activa el cronograma primero'}
              colorIcon="text-green-600 dark:text-green-400"
              colorBg="bg-green-50 dark:bg-green-950/20"
              onClick={
                editandoBloques || !cronogramaActivado
                  ? undefined
                  : () => setModalDescansoAbierto(true)
              }
            />
          </div>
        </div>

        {/* ── HU-20: Botón para ver el mini-cronograma visual del proyecto ── */}
        {cronogramaActivado && (
          <div className="mb-5">
            <button
              type="button"
              onClick={() => setMiniCronogramaAbierto(true)}
              className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] hover:border-[#185FA5] dark:hover:border-[#5ba3d9] hover:shadow-sm transition-all"
            >
              <div className="flex items-center gap-3">
                <IconCalendar size={15} className="text-[#185FA5] dark:text-[#5ba3d9]" />
                <div className="text-left">
                  <p className="text-[12.5px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                    Ver cronograma visual del proyecto
                  </p>
                  <p className="text-[10.5px] text-gray-500 dark:text-[#5a7a95]">
                    Línea de tiempo con todos los tipos de días (traslado, inducción, campo, gabinete, descanso)
                  </p>
                </div>
              </div>
              <IconChevronRight size={14} className="text-gray-400" />
            </button>
          </div>
        )}

        {/* ── Recursos ────────────────────────────────────────────────────── */}
        <div className="mb-5">
          <p className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide px-1 mb-2">
            Recursos
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <TarjetaBloque
              icon={IconDeviceLaptop}
              titulo="Equipos"
              descripcion={`${equipos.length} equipo${equipos.length !== 1 ? 's' : ''} asignado${equipos.length !== 1 ? 's' : ''}`}
              bloqueado={!cronogramaActivado}
              motivoBloqueo="Activa el cronograma primero"
              colorIcon="text-purple-500"
              colorBg={activeRecurso === 'equipos' ? 'bg-purple-100 dark:bg-purple-950/40' : 'bg-purple-50 dark:bg-purple-950/20'}
              onClick={() => switchRecurso('equipos')}
            />

            <TarjetaBloque
              icon={IconUsers}
              titulo="Personal"
              descripcion={`${personalAsignado.length} persona${personalAsignado.length !== 1 ? 's' : ''} asignada${personalAsignado.length !== 1 ? 's' : ''}`}
              bloqueado={!cronogramaActivado}
              motivoBloqueo="Activa el cronograma primero"
              colorIcon="text-teal-500"
              colorBg={activeRecurso === 'personal' ? 'bg-teal-100 dark:bg-teal-950/40' : 'bg-teal-50 dark:bg-teal-950/20'}
              onClick={() => switchRecurso('personal')}
            />
          </div>
        </div>

        {/* ── Secciones de recursos con fade ──────────────────────────────── */}
        <div
          className="transition-opacity duration-[180ms]"
          style={{ opacity: fadingRecurso ? 0 : 1 }}
        >

        {/* ── Sección equipos detallada (HU-13) ───────────────────────────── */}
        {activeRecurso === 'equipos' && (
        <div
          id="seccion-equipos"
          className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.05]">
            <div className="flex items-center gap-2">
              <IconDeviceLaptop size={14} className="text-gray-400 dark:text-[#3d5a72]" />
              <h2 className="text-[12.5px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
                Equipos asignados
              </h2>
              {!loadingEquipos && (
                <span className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] bg-gray-100 dark:bg-white/[0.05] px-2 py-0.5 rounded-full">
                  {equipos.length}
                </span>
              )}
            </div>
            <button
              onClick={() => { setModalEquiposKey((k) => k + 1); setModalAbierto(true); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-medium hover:bg-[#145089] transition-colors"
            >
              <IconPlus size={12} />
              Asignar equipos
            </button>
          </div>

          <div className="p-5">
            {loadingEquipos ? (
              <div className="flex items-center gap-2 py-6 justify-center text-gray-400 dark:text-[#3d5a72] text-[12px]">
                <IconLoader2 size={13} className="animate-spin" /> Cargando equipos...
              </div>
            ) : equipos.length === 0 ? (
              <div className="py-8 text-center">
                <div className="w-10 h-10 mx-auto rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] flex items-center justify-center mb-3">
                  <IconDeviceLaptop size={18} className="text-gray-300 dark:text-[#2a4a62]" />
                </div>
                <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
                  No hay equipos asignados a este proyecto.
                </p>
                <button
                  onClick={() => { setModalEquiposKey((k) => k + 1); setModalAbierto(true); }}
                  className="text-[11.5px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline mt-2 block mx-auto"
                >
                  Asignar el primer equipo →
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {equipos.map((equipo) => (
                  <div
                    key={equipo.id}
                    className="flex items-center gap-3 p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-gray-50/50 dark:bg-white/[0.02]"
                  >
                    <div className="w-8 h-8 flex-shrink-0 rounded-lg bg-white dark:bg-[#0a1828] border border-black/[0.07] dark:border-white/[0.07] flex items-center justify-center">
                      <IconDeviceLaptop size={14} className="text-[#185FA5] dark:text-[#5ba3d9]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                          {equipo.numeroSerie}
                        </span>
                        <span className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
                          {equipo.tipoEquipo}
                        </span>
                      </div>
                      {equipo.nombreModelo && (
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                          {equipo.nombreModelo}
                        </p>
                      )}
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${CALIBRACION_CFG[equipo.estadoCalibracion] ?? ''}`}>
                          {CALIBRACION_LABEL[equipo.estadoCalibracion] ?? equipo.estadoCalibracion}
                        </span>
                        {equipo.estadoCalibracion === 'vencida' && (
                          <span className="flex items-center gap-0.5 text-[10px] text-red-500 dark:text-red-400">
                            <IconAlertTriangle size={9} /> Requiere atención
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="flex items-center gap-1 text-[10.5px] text-gray-400 dark:text-[#3d5a72]">
                        <IconClockHour4 size={10} />
                        <span>Desde {fmt(equipo.fechaAsignacion)}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 justify-end">
                        <IconCheck size={9} className="text-green-500" />
                        <span className="text-[10px] text-green-600 dark:text-green-400 font-medium">
                          Asignado
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        )}

        {/* ── Sección: Personal asignado (HU-14) ──────────────────────────── */}
        {activeRecurso === 'personal' && (
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">

          <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.05]">
            <div className="flex items-center gap-2">
              <IconUsers size={14} className="text-gray-400 dark:text-[#3d5a72]" />
              <h2 className="text-[12.5px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
                Personal asignado
              </h2>
              {!loadingPersonal && (
                <span className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] bg-gray-100 dark:bg-white/5 px-2 py-0.5 rounded-full">
                  {personalAsignado.length}
                </span>
              )}
            </div>
            <button
              onClick={() => { setModalPersonalKey((k) => k + 1); setModalPersonal(true); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-medium hover:bg-[#145089] transition-colors"
            >
              <IconPlus size={12} />
              Asignar personal
            </button>
          </div>

          <div className="p-5">
            {loadingPersonal ? (
              <div className="flex items-center gap-2 py-6 justify-center text-gray-400 dark:text-[#3d5a72] text-[12px]">
                <IconLoader2 size={13} className="animate-spin" /> Cargando personal...
              </div>
            ) : personalAsignado.length === 0 ? (
              <div className="py-8 text-center">
                <div className="w-10 h-10 mx-auto rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-black/6 dark:border-white/6 flex items-center justify-center mb-3">
                  <IconHelmet size={18} className="text-gray-300 dark:text-[#2a4a62]" />
                </div>
                <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
                  No hay personal asignado a este proyecto.
                </p>
                <button
                  onClick={() => { setModalPersonalKey((k) => k + 1); setModalPersonal(true); }}
                  className="text-[11.5px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline mt-2 block mx-auto"
                >
                  Asignar el primer trabajador →
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row gap-3 mb-4">
                  <div className="relative flex-1">
                    <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#3d5a72]" />
                    <input
                      type="text"
                      placeholder="Buscar por nombre, DNI o cargo..."
                      value={busquedaPersonal}
                      onChange={(e) => setBusquedaPersonal(e.target.value)}
                      className="
                        w-full pl-8 pr-3 py-2 rounded-lg text-[12px] border outline-none transition-colors
                        text-gray-700 dark:text-[#7a9ab5]
                        placeholder:text-gray-300 dark:placeholder:text-[#2a4a62]
                        border-black/[0.1] dark:border-white/[0.08]
                        bg-white dark:bg-[#0a1828]
                        focus:border-[#185FA5] dark:focus:border-[#5ba3d9]
                      "
                    />
                  </div>
                  <div className="sm:w-64">
                    <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                      Encargado / líder del proyecto
                    </label>
                    <select
                      value={encargadoPersonalId ?? ''}
                      disabled={guardandoEncargado || proyectoCerrado}
                      onChange={(e) => void handleDesignarEncargado(e.target.value)}
                      className="
                        w-full px-3 py-2 rounded-lg text-[12px] border outline-none transition-colors
                        text-gray-700 dark:text-[#7a9ab5]
                        border-black/[0.1] dark:border-white/[0.08]
                        bg-white dark:bg-[#0a1828]
                        focus:border-[#185FA5] dark:focus:border-[#5ba3d9]
                        disabled:opacity-60
                      "
                    >
                      <option value="">— Sin designar —</option>
                      {personalAsignado.map((p) => (
                        <option key={p.personalId} value={p.personalId}>
                          {p.apellidos}, {p.nombres}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {errorEncargado && (
                  <div className="mb-3 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                    {errorEncargado}
                  </div>
                )}

                {personalFiltrado.length === 0 ? (
                  <p className="py-6 text-center text-[12px] text-gray-400 dark:text-[#3d5a72]">
                    No se encontraron trabajadores con esa búsqueda.
                  </p>
                ) : (
              <div className="flex flex-col gap-2">
                {personalFiltrado.map((p) => (
                  <div
                    key={p.asignacionId}
                    className={`flex items-center gap-3 p-3 rounded-xl border bg-gray-50/50 dark:bg-white/[0.02] ${
                      p.esEncargado
                        ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/10'
                        : 'border-black/6 dark:border-white/6'
                    }`}
                  >
                    <div className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-[11px] font-semibold ${
                      p.esEncargado
                        ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400'
                        : 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                    }`}>
                      {`${p.nombres.charAt(0)}${p.apellidos.charAt(0)}`.toUpperCase()}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                          {p.apellidos}, {p.nombres}
                        </span>
                        {p.esEncargado && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded-full font-semibold">
                            <IconStar size={9} /> Encargado
                          </span>
                        )}
                        {p.rolEnProyecto && (
                          <span className="text-[10px] bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded-full font-medium">
                            {p.rolEnProyecto}
                          </span>
                        )}
                      </div>
                      {p.cargo && (
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">{p.cargo}</p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div className="flex items-center gap-1 text-[10.5px] text-gray-400 dark:text-[#3d5a72]">
                        <IconClockHour4 size={10} />
                        <span>Desde {fmt(p.fechaAsignacion)}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 justify-end">
                        <IconCheck size={9} className="text-green-500" />
                        <span className="text-[10px] text-green-600 dark:text-green-400 font-medium">Asignado</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
                )}
              </>
            )}
          </div>
        </div>
        )}

        </div>{/* fin fade wrapper */}

      </div>

      {modalAbierto && (
        <AsignarEquiposModal
          key={`equipos-${modalEquiposKey}`}
          proyectoId={proyectoId}
          proyectoNombre={proyecto.nombre}
          onClose={() => setModalAbierto(false)}
          onAsignado={() => { cargarEquipos(); setModalAbierto(false); }}
        />
      )}

      {modalPersonal && (
        <AsignarPersonalModal
          key={`personal-${modalPersonalKey}`}
          proyectoId={proyectoId}
          proyectoNombre={proyecto.nombre}
          onClose={() => setModalPersonal(false)}
          onAsignado={() => { cargarPersonal(); setModalPersonal(false); }}
        />
      )}

      {/* HU-12: Modal de edición de la información básica del proyecto */}
      {modalEditarAbierto && (
        <EditarProyectoModal
          proyecto={{
            id: proyectoId,
            nombre: proyecto.nombre,
            clienteId: proyecto.cliente?.id ?? '',
            clienteNombre: clienteNombre === '—' ? '' : clienteNombre,
            sedeMineraId: proyecto.sede?.id ?? proyecto.sedeMineraId ?? '',
            sedeNombre: sedeNombre === '—' ? '' : sedeNombre,
            fechaInicio: proyecto.fechaInicio,
            fechaFin: proyecto.fechaFin,
            tipoServicio: proyecto.tipoServicio,
          }}
          onClose={() => setModalEditarAbierto(false)}
          onGuardado={(actualizado) => {
            setProyecto(actualizado as unknown as Proyecto);
            setModalEditarAbierto(false);
            setExitoEdicion('Información del proyecto actualizada correctamente.');
            void cargarConsolidadoRef.current();
          }}
        />
      )}

      {/* HU-49: Modal de cambio manual de estado */}
      {modalCambioEstadoAbierto && (
        <ModalCambioEstado
          estadoActual={proyecto.estado as EstadoProyecto}
          estadoNuevo={modalCambioEstadoAbierto}
          onClose={() => setModalCambioEstadoAbierto(null)}
          onConfirmado={async (motivo) => {
            try {
              const actualizado = await cambiarEstadoProyecto(proyectoId, {
                estado: modalCambioEstadoAbierto,
                motivo,
              });
              setProyecto((actualizado as unknown) as Proyecto ?? proyecto);
              setExitoBloques(`Estado actualizado a "${ESTADO_LABEL_MENU[modalCambioEstadoAbierto]}".`);
              setModalCambioEstadoAbierto(null);
              // refrescar consolidado
              void cargarConsolidadoRef.current();
            } catch (e) {
              setErrorBloques((e as Error).message);
            }
          }}
        />
      )}

      {modalCerrarAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/10 p-5 w-full max-w-md shadow-xl">
            <h3 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc] mb-1">
              Cerrar proyecto y evaluar liderazgo
            </h3>
            <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95] mb-4">
              El proyecto pasará a estado <strong>Completado</strong>.
              {encargadoLider ? (
                <> Evalúe al líder <strong>{encargadoLider}</strong> (0 a 5).</>
              ) : null}
            </p>

            {errorCierre && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                {errorCierre}
              </div>
            )}

            <div className="space-y-3 mb-4">
              <div>
                <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1.5 block">
                  Puntaje de liderazgo (obligatorio)
                </label>
                <SelectorPuntajeLider
                  value={puntajeForm}
                  onChange={setPuntajeForm}
                  disabled={guardandoCierre}
                />
              </div>
              <div>
                <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                  Comentario (opcional)
                </label>
                <textarea
                  value={comentarioPuntaje}
                  onChange={(e) => setComentarioPuntaje(e.target.value)}
                  rows={3}
                  maxLength={500}
                  disabled={guardandoCierre}
                  placeholder="Observaciones del cliente sobre el liderazgo en campo..."
                  className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] disabled:opacity-50 resize-y"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={guardandoCierre}
                onClick={() => {
                  setModalCerrarAbierto(false);
                  setErrorCierre('');
                }}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 text-[12px]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardandoCierre || puntajeForm === null}
                onClick={() => void enviarPuntajeLider('cerrar')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B2341] dark:bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50"
              >
                {guardandoCierre && <IconLoader2 size={13} className="animate-spin" />}
                <IconLock size={13} />
                Confirmar cierre
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HU-Traslado: Modal de días de traslado individuales ─────────── */}
      {modalTrasladoAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setModalTrasladoAbierto(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <IconTruck size={15} className="text-orange-500" />
                <h3 className="text-[13.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                  Registrar días de traslado
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalTrasladoAbierto(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">
                Registra fechas específicas destinadas al traslado del equipo hacia/desde la sede minera.
                Rango del proyecto: <strong>{proyecto?.fechaInicio}</strong> — <strong>{proyecto?.fechaFin}</strong>.
                {trasladoCountBackend !== null && (
                  <span className="ml-1">
                    Total registrados: <strong>{trasladoCountBackend}</strong>.
                  </span>
                )}
              </p>

              {exitoTraslado && (
                <div className="px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
                  {exitoTraslado}
                </div>
              )}
              {errorTraslado && (
                <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                  {errorTraslado}
                </div>
              )}

              {/* Form para agregar nueva fecha */}
              <div className="p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-gray-50/50 dark:bg-white/[0.02] space-y-2">
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Nueva fecha de traslado
                  </label>
                  <input
                    type="date"
                    value={nuevaFechaTraslado}
                    min={proyecto?.fechaInicio ?? ''}
                    max={proyecto?.fechaFin ?? ''}
                    onChange={(e) => setNuevaFechaTraslado(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Comentario (opcional)
                  </label>
                  <input
                    type="text"
                    value={nuevoComentarioTraslado}
                    onChange={(e) => setNuevoComentarioTraslado(e.target.value)}
                    placeholder="Ej. Viaje Lima → Atocongo"
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleAgregarFechaTraslado()}
                  disabled={guardandoTraslados || !nuevaFechaTraslado}
                  className="flex items-center gap-1.5 w-full justify-center px-3 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[12px] font-medium disabled:opacity-50"
                >
                  {guardandoTraslados ? <IconLoader2 size={12} className="animate-spin" /> : <IconPlus size={12} />}
                  Agregar día
                </button>
              </div>

              {/* Lista de días registrados */}
              <div>
                <p className="text-[10.5px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide mb-2">
                  Días registrados ({diasTrasladoRegistrados.length})
                </p>
                {cargandoTraslados ? (
                  <div className="flex items-center gap-2 py-4 justify-center text-gray-400 text-[11px]">
                    <IconLoader2 size={12} className="animate-spin" /> Cargando...
                  </div>
                ) : diasTrasladoRegistrados.length === 0 ? (
                  <div className="py-6 text-center text-gray-400 dark:text-[#3d5a72] text-[11.5px]">
                    Aún no hay días de traslado registrados.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {diasTrasladoRegistrados.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center gap-2 p-2.5 rounded-lg border border-orange-200/60 dark:border-orange-800/40 bg-orange-50/40 dark:bg-orange-950/20"
                      >
                        <IconTruck size={13} className="text-orange-500 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                            {fmt(d.fecha)}
                          </p>
                          {d.notas && (
                            <p className="text-[10.5px] text-gray-500 dark:text-[#5a7a95] truncate">
                              {d.notas}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleEliminarDiaTraslado(d.id)}
                          disabled={guardandoTraslados}
                          className="text-red-500 hover:text-red-600 dark:text-red-400 p-1 disabled:opacity-50"
                          title="Eliminar"
                        >
                          <IconTrash size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 p-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setModalTrasladoAbierto(false)}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.03]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HU-19: Modal de días de descanso (régimen laboral) ────────── */}
      {modalDescansoAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setModalDescansoAbierto(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <IconBed size={15} className="text-green-600 dark:text-green-400" />
                <h3 className="text-[13.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                  Registrar días de descanso
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalDescansoAbierto(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">
                Registra fechas específicas de descanso del personal según su régimen laboral.
                Rango del proyecto: <strong>{proyecto?.fechaInicio}</strong> — <strong>{proyecto?.fechaFin}</strong>.
                {descansoCountBackend !== null && (
                  <span className="ml-1">
                    Total registrados: <strong>{descansoCountBackend}</strong>.
                  </span>
                )}
              </p>

              {exitoDescanso && (
                <div className="px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
                  {exitoDescanso}
                </div>
              )}
              {errorDescanso && (
                <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                  {errorDescanso}
                </div>
              )}

              {/* Form para agregar nueva fecha */}
              <div className="p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-gray-50/50 dark:bg-white/[0.02] space-y-2">
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Nueva fecha de descanso
                  </label>
                  <input
                    type="date"
                    value={nuevaFechaDescanso}
                    min={proyecto?.fechaInicio ?? ''}
                    max={proyecto?.fechaFin ?? ''}
                    onChange={(e) => setNuevaFechaDescanso(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Régimen laboral (opcional)
                  </label>
                  <select
                    value={regimenSeleccionado}
                    onChange={(e) => setRegimenSeleccionado(e.target.value)}
                    disabled={cargandoRegimenes}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] disabled:opacity-50"
                  >
                    <option value="">— Sin régimen (manual) —</option>
                    {regimenes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.codigo} · {r.dias_trabajo} trabajo / {r.dias_descanso} descanso
                      </option>
                    ))}
                  </select>
                  {regimenSeleccionado && (
                    <p className="text-[10px] text-gray-500 dark:text-[#5a7a95] mt-1 italic">
                      {regimenes.find((r) => r.id === regimenSeleccionado)?.descripcion}
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Comentario (opcional)
                  </label>
                  <input
                    type="text"
                    value={nuevoComentarioDescanso}
                    onChange={(e) => setNuevoComentarioDescanso(e.target.value)}
                    placeholder="Ej. Turno noche, descanso largo, etc."
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleAgregarFechaDescanso()}
                  disabled={guardandoDescansos || !nuevaFechaDescanso}
                  className="flex items-center gap-1.5 w-full justify-center px-3 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-[12px] font-medium disabled:opacity-50"
                >
                  {guardandoDescansos ? <IconLoader2 size={12} className="animate-spin" /> : <IconPlus size={12} />}
                  Agregar día
                </button>
              </div>

              {/* Lista de días registrados */}
              <div>
                <p className="text-[10.5px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide mb-2">
                  Días registrados ({diasDescansoRegistrados.length})
                </p>
                {cargandoDescansos ? (
                  <div className="flex items-center gap-2 py-4 justify-center text-gray-400 text-[11px]">
                    <IconLoader2 size={12} className="animate-spin" /> Cargando...
                  </div>
                ) : diasDescansoRegistrados.length === 0 ? (
                  <div className="py-6 text-center text-gray-400 dark:text-[#3d5a72] text-[11.5px]">
                    Aún no hay días de descanso registrados.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {diasDescansoRegistrados.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center gap-2 p-2.5 rounded-lg border border-green-200/60 dark:border-green-800/40 bg-green-50/40 dark:bg-green-950/20"
                      >
                        <IconBed size={13} className="text-green-600 dark:text-green-400 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                              {fmt(d.fecha)}
                            </p>
                            {d.regimen && (
                              <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
                                {d.regimen.codigo}
                              </span>
                            )}
                          </div>
                          {d.notas && (
                            <p className="text-[10.5px] text-gray-500 dark:text-[#5a7a95] truncate">
                              {d.notas}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleEliminarDiaDescanso(d.id)}
                          disabled={guardandoDescansos}
                          className="text-red-500 hover:text-red-600 dark:text-red-400 p-1 disabled:opacity-50"
                          title="Eliminar"
                        >
                          <IconTrash size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 p-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setModalDescansoAbierto(false)}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.03]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HU-15: Modal de días de campo individuales ──────────────────── */}
      {modalCampoAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setModalCampoAbierto(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <IconPick size={15} className="text-amber-500" />
                <h3 className="text-[13.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                  Días de campo
                </h3>
                <span className="text-[10.5px] text-gray-400 dark:text-[#3d5a72]">
                  ({diasCampoRegistrados.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setModalCampoAbierto(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="p-3 overflow-y-auto flex-1 space-y-3">
              {exitoCampo && (
                <div className="px-3 py-1.5 rounded-md bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
                  {exitoCampo}
                </div>
              )}
              {errorCampo && (
                <div className="px-3 py-1.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                  {errorCampo}
                </div>
              )}

              <p className="text-[11px] text-gray-500 dark:text-[#5a7a95]">
                Rango del proyecto: <strong>{proyecto?.fechaInicio}</strong> — <strong>{proyecto?.fechaFin}</strong>.
                {campoCountBackend !== null && (
                  <span className="ml-1">Total: <strong>{campoCountBackend}</strong>.</span>
                )}
              </p>

              {/* Form minimalista: fecha + botón */}
              <div className="flex gap-2">
                <input
                  type="date"
                  value={nuevaFechaCampo}
                  min={proyecto?.fechaInicio ?? ''}
                  max={proyecto?.fechaFin ?? ''}
                  onChange={(e) => setNuevaFechaCampo(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                />
                <button
                  type="button"
                  onClick={() => void handleAgregarFechaCampo()}
                  disabled={guardandoCampos || !nuevaFechaCampo}
                  className="flex items-center gap-1 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[12px] font-medium disabled:opacity-50"
                >
                  {guardandoCampos ? <IconLoader2 size={12} className="animate-spin" /> : <IconPlus size={12} />}
                </button>
              </div>

              {cargandoCampos ? (
                <div className="flex items-center justify-center py-3 text-gray-400 text-[11px]">
                  <IconLoader2 size={12} className="animate-spin" />
                </div>
              ) : diasCampoRegistrados.length === 0 ? (
                <p className="py-4 text-center text-gray-400 dark:text-[#3d5a72] text-[11px]">
                  Sin días registrados.
                </p>
              ) : (
                <ul className="space-y-1">
                  {diasCampoRegistrados.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-gray-50 dark:hover:bg-white/[0.04] group"
                    >
                      <IconPick size={12} className="text-amber-500 flex-shrink-0" />
                      <span className="flex-1 text-[12px] text-gray-700 dark:text-[#8ab4cc]">
                        {fmt(d.fecha)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleEliminarDiaCampo(d.id)}
                        disabled={guardandoCampos}
                        className="text-gray-300 hover:text-red-500 dark:text-gray-600 dark:hover:text-red-400 p-0.5 disabled:opacity-50"
                        title="Eliminar"
                      >
                        <IconTrash size={11} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── HU-17: Modal de días de inducción individuales ──────────────── */}
      {modalInduccionAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setModalInduccionAbierto(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <IconSchool size={15} className="text-blue-500" />
                <h3 className="text-[13.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                  Registrar días de inducción
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalInduccionAbierto(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">
                Registra fechas específicas destinadas a la inducción del personal en la sede minera.
                Rango del proyecto: <strong>{proyecto?.fechaInicio}</strong> — <strong>{proyecto?.fechaFin}</strong>.
                {induccionCountBackend !== null && (
                  <span className="ml-1">
                    Total registrados: <strong>{induccionCountBackend}</strong>.
                  </span>
                )}
              </p>

              {exitoInduccion && (
                <div className="px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
                  {exitoInduccion}
                </div>
              )}
              {errorInduccion && (
                <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                  {errorInduccion}
                </div>
              )}

              {/* Form para agregar nueva fecha */}
              <div className="p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-gray-50/50 dark:bg-white/[0.02] space-y-2">
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Nueva fecha de inducción
                  </label>
                  <input
                    type="date"
                    value={nuevaFechaInduccion}
                    min={proyecto?.fechaInicio ?? ''}
                    max={proyecto?.fechaFin ?? ''}
                    onChange={(e) => setNuevaFechaInduccion(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Comentario (opcional)
                  </label>
                  <input
                    type="text"
                    value={nuevoComentarioInduccion}
                    onChange={(e) => setNuevoComentarioInduccion(e.target.value)}
                    placeholder="Ej. Inducción SSOMA, inducción de operaciones"
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleAgregarFechaInduccion()}
                  disabled={guardandoInducciones || !nuevaFechaInduccion}
                  className="flex items-center gap-1.5 w-full justify-center px-3 py-2 rounded-lg bg-blue-500 hover:bg-blue-600 text-white text-[12px] font-medium disabled:opacity-50"
                >
                  {guardandoInducciones ? <IconLoader2 size={12} className="animate-spin" /> : <IconPlus size={12} />}
                  Agregar día
                </button>
              </div>

              {/* Lista de días registrados */}
              <div>
                <p className="text-[10.5px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide mb-2">
                  Días registrados ({diasInduccionRegistrados.length})
                </p>
                {cargandoInducciones ? (
                  <div className="flex items-center gap-2 py-4 justify-center text-gray-400 text-[11px]">
                    <IconLoader2 size={12} className="animate-spin" /> Cargando...
                  </div>
                ) : diasInduccionRegistrados.length === 0 ? (
                  <div className="py-6 text-center text-gray-400 dark:text-[#3d5a72] text-[11.5px]">
                    Aún no hay días de inducción registrados.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {diasInduccionRegistrados.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center gap-2 p-2.5 rounded-lg border border-blue-200/60 dark:border-blue-800/40 bg-blue-50/40 dark:bg-blue-950/20"
                      >
                        <IconSchool size={13} className="text-blue-500 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                            {fmt(d.fecha)}
                          </p>
                          {d.notas && (
                            <p className="text-[10.5px] text-gray-500 dark:text-[#5a7a95] truncate">
                              {d.notas}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleEliminarDiaInduccion(d.id)}
                          disabled={guardandoInducciones}
                          className="text-red-500 hover:text-red-600 dark:text-red-400 p-1 disabled:opacity-50"
                          title="Eliminar"
                        >
                          <IconTrash size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 p-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setModalInduccionAbierto(false)}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.03]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HU-18: Modal de días de gabinete individuales ────────────────── */}
      {modalGabineteAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setModalGabineteAbierto(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <IconReportAnalytics size={15} className="text-gray-500" />
                <h3 className="text-[13.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                  Registrar días de gabinete
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalGabineteAbierto(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">
                Registra fechas específicas para trabajo de gabinete (análisis de datos y elaboración de informes técnicos).
                Estos días se registran <strong>después de los días de campo</strong>, como parte final del proceso operativo.
                Rango del proyecto: <strong>{proyecto?.fechaInicio}</strong> — <strong>{proyecto?.fechaFin}</strong>.
                {gabineteCountBackend !== null && (
                  <span className="ml-1">
                    Total registrados: <strong>{gabineteCountBackend}</strong>.
                  </span>
                )}
              </p>

              {exitoGabinete && (
                <div className="px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11px] text-green-700 dark:text-green-400">
                  {exitoGabinete}
                </div>
              )}
              {errorGabinete && (
                <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
                  {errorGabinete}
                </div>
              )}

              {/* Form para agregar nueva fecha */}
              <div className="p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-gray-50/50 dark:bg-white/[0.02] space-y-2">
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Nueva fecha de gabinete
                  </label>
                  <input
                    type="date"
                    value={nuevaFechaGabinete}
                    min={proyecto?.fechaInicio ?? ''}
                    max={proyecto?.fechaFin ?? ''}
                    onChange={(e) => setNuevaFechaGabinete(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
                    Comentario (opcional)
                  </label>
                  <input
                    type="text"
                    value={nuevoComentarioGabinete}
                    onChange={(e) => setNuevoComentarioGabinete(e.target.value)}
                    placeholder="Ej. Análisis de datos, elaboración de informe"
                    className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleAgregarFechaGabinete()}
                  disabled={guardandoGabinetes || !nuevaFechaGabinete}
                  className="flex items-center gap-1.5 w-full justify-center px-3 py-2 rounded-lg bg-gray-700 hover:bg-gray-800 text-white text-[12px] font-medium disabled:opacity-50"
                >
                  {guardandoGabinetes ? <IconLoader2 size={12} className="animate-spin" /> : <IconPlus size={12} />}
                  Agregar día
                </button>
              </div>

              {/* Lista de días registrados */}
              <div>
                <p className="text-[10.5px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide mb-2">
                  Días registrados ({diasGabineteRegistrados.length})
                </p>
                {cargandoGabinetes ? (
                  <div className="flex items-center gap-2 py-4 justify-center text-gray-400 text-[11px]">
                    <IconLoader2 size={12} className="animate-spin" /> Cargando...
                  </div>
                ) : diasGabineteRegistrados.length === 0 ? (
                  <div className="py-6 text-center text-gray-400 dark:text-[#3d5a72] text-[11.5px]">
                    Aún no hay días de gabinete registrados.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {diasGabineteRegistrados.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-300/60 dark:border-gray-600/40 bg-gray-100/50 dark:bg-gray-800/30"
                      >
                        <IconReportAnalytics size={13} className="text-gray-500 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                            {fmt(d.fecha)}
                          </p>
                          {d.notas && (
                            <p className="text-[10.5px] text-gray-500 dark:text-[#5a7a95] truncate">
                              {d.notas}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleEliminarDiaGabinete(d.id)}
                          disabled={guardandoGabinetes}
                          className="text-red-500 hover:text-red-600 dark:text-red-400 p-1 disabled:opacity-50"
                          title="Eliminar"
                        >
                          <IconTrash size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 p-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setModalGabineteAbierto(false)}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.03]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HU-20: Modal de mini-cronograma visual del proyecto ─────── */}
      {miniCronogramaAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setMiniCronogramaAbierto(false)}
        >
          <div
            className="w-full max-w-4xl bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <IconCalendar size={15} className="text-[#185FA5] dark:text-[#5ba3d9]" />
                <h3 className="text-[13.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                  Mini-cronograma del proyecto
                </h3>
                {consolidado && (
                  <span className="text-[10.5px] text-gray-400 dark:text-[#3d5a72]">
                    {consolidado.codigo} · {consolidado.fecha_inicio} → {consolidado.fecha_fin}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMiniCronogramaAbierto(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {cargandoConsolidado ? (
                <div className="flex items-center justify-center py-10 text-gray-400 text-[12px]">
                  <IconLoader2 size={14} className="animate-spin mr-2" /> Cargando cronograma…
                </div>
              ) : !consolidado ? (
                <div className="py-8 text-center text-gray-400 dark:text-[#3d5a72] text-[12px]">
                  No se pudo cargar el consolidado.
                </div>
              ) : (
                <CalendarioProyecto consolidado={consolidado} />
              )}
            </div>

            <div className="flex items-center justify-end gap-2 p-3 border-t border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setMiniCronogramaAbierto(false)}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.03]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ────────────────────────────────────────────────────────────────────────
// HU-20: Calendario visual del proyecto (consolidado)
// ────────────────────────────────────────────────────────────────────────

function CalendarioProyecto({ consolidado }: { consolidado: ProyectoConsolidado }) {
  // Mapear bloques multi-día a eventos del calendario
  const eventosBloques: EventoCalendarioConsolidado[] = consolidado.bloques.map((b) => ({
    fechaInicio: b.fecha_inicio,
    fechaFin: b.fecha_fin,
    tipo: b.tipo_bloque,
    titulo: `${b.fecha_inicio} → ${b.fecha_fin} (${b.duracion_dias} día${b.duracion_dias !== 1 ? 's' : ''})`,
  }));

  // Mapear días individuales (los ingresados desde los 5 modales) a eventos de 1 día
  const eventosDias: EventoCalendarioConsolidado[] = consolidado.dias.map((d) => ({
    fechaInicio: d.fecha,
    fechaFin: d.fecha,
    tipo: d.tipo_dia,
    regimen: d.regimen ? { codigo: d.regimen.codigo, nombre: d.regimen.nombre } : null,
  }));

  // Prioridad: días individuales (modales) sobre bloques automáticos
  const eventos: EventoCalendarioConsolidado[] = [...eventosDias, ...eventosBloques];

  return (
    <CalendarioJornadasConsolidado
      eventos={eventos}
      fechaInicioProyecto={consolidado.fecha_inicio}
      fechaFinProyecto={consolidado.fecha_fin}
    />
  );
}

// HU-49: Modal de cambio manual de estado con motivo obligatorio
function ModalCambioEstado({
  estadoActual,
  estadoNuevo,
  onClose,
  onConfirmado,
}: {
  estadoActual: EstadoProyecto;
  estadoNuevo: EstadoProyecto;
  onClose: () => void;
  onConfirmado: (motivo: string) => Promise<void> | void;
}) {
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const esCierre = estadoNuevo === 'cerrado';
  const esReactiv = estadoActual === 'completado' && estadoNuevo === 'activo';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            {esCierre ? <IconLockFilled size={14} className="text-slate-500" /> :
             esReactiv ? <IconLockOpen size={14} className="text-blue-500" /> :
             <IconArrowsRightLeft size={14} className="text-emerald-500" />}
            <h3 className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Cambiar estado del proyecto
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1">
            <IconX size={16} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">
            {esCierre && (
              <>El proyecto pasará a estado <strong>Cerrado</strong> de forma definitiva. No podrá reactivarse.</>
            )}
            {esReactiv && (
              <>El proyecto volverá a estado <strong>Activo</strong> (reprogramado). Se limpiará el puntaje de líder si ya estaba registrado.</>
            )}
            {!esCierre && !esReactiv && (
              <>El proyecto cambiará de <strong>{ESTADO_LABEL_MENU[estadoActual]}</strong> a <strong>{ESTADO_LABEL_MENU[estadoNuevo]}</strong>.</>
            )}
          </p>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <div>
            <label className="text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block">
              Motivo del cambio <span className="text-red-500">*</span>
            </label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder={
                esCierre ? 'Ej. Proyecto finalizado y facturado'
                : esReactiv ? 'Ej. Cliente requiere extender el alcance'
                : 'Ej. Cambio de alcance, solicitud del cliente'
              }
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] resize-none"
            />
            <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-1">
              Mínimo 5 caracteres. Quedará registrado en el historial del proyecto.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 p-3 border-t border-black/[0.06] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.08] hover:bg-gray-50 dark:hover:bg-white/[0.03] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={guardando || motivo.trim().length < 5}
            onClick={async () => {
              setError('');
              setGuardando(true);
              try {
                await onConfirmado(motivo.trim());
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setGuardando(false);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-medium hover:bg-[#145089] disabled:opacity-50"
          >
            {guardando && <IconLoader2 size={12} className="animate-spin" />}
            {esCierre ? 'Cerrar definitivamente' : esReactiv ? 'Reactivar' : 'Confirmar cambio'}
          </button>
        </div>
      </div>
    </div>
  );
}