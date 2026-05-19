'use client';

// app/(dashboard)/cronograma/[id]/page.tsx
// Detalle del proyecto — HU-13 (equipos) + navegación a días de campo y bloques

import { useEffect, useState, use, useCallback } from 'react';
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
  IconPick,
  IconTruck,
  IconSchool,
  IconUsers,
  IconLock,
  IconHelmet,
} from '@tabler/icons-react';
import dynamic from 'next/dynamic';

const AsignarEquiposModal = dynamic(
  () => import('../../../../components/equipos/AsignarEquiposModal'),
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
  sede?:             { id: string; nombre: string; diasTraslado: number; diasInduccion: number };
  sedeNombre?:       string;
}

interface BloqueProyectado {
  tipo_bloque: 'traslado' | 'induccion' | 'campo';
  fecha_inicio: string;
  fecha_fin: string;
  orden: number;
  duracion_dias: number;
}

interface PersonalAsignadoItem {
  asignacionId: string;
  nombres:       string;
  apellidos:     string;
  cargo?:        string;
  rolEnProyecto?: string;
  fechaAsignacion: string;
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

// ── Helpers ───────────────────────────────────────────────────────────────────

const getToken = () =>
  typeof window !== 'undefined' ? localStorage.getItem('sigma_token') ?? '' : '';

function fmt(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

const ESTADO_CONFIG: Record<string, { label: string; cls: string }> = {
  en_planificacion: { label: 'En planificación', cls: 'bg-blue-50   text-blue-600  dark:bg-blue-950/60  dark:text-blue-400'  },
  activo:           { label: 'Activo',           cls: 'bg-green-50  text-green-600 dark:bg-green-950/60 dark:text-green-400' },
  reprogramado:     { label: 'Reprogramado',     cls: 'bg-amber-50  text-amber-600 dark:bg-amber-950/60 dark:text-amber-400' },
  completado:       { label: 'Completado',       cls: 'bg-gray-100  text-gray-500  dark:bg-white/[0.06] dark:text-[#5a7a95]' },
  cerrado:          { label: 'Cerrado',          cls: 'bg-gray-100  text-gray-400  dark:bg-white/[0.04] dark:text-[#3d5a72]' },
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
          {rango && !bloqueado && (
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
  const [personalAsignado, setPersonalAsignado] = useState<PersonalAsignadoItem[]>([]);
  const [loadingPersonal,  setLoadingPersonal]  = useState(true);
  const [modalPersonal,    setModalPersonal]    = useState(false);
  const [activeRecurso,    setActiveRecurso]    = useState<'equipos' | 'personal'>('equipos');
  const [fadingRecurso,    setFadingRecurso]    = useState(false);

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
          fetch(`${API}/proyectos/${proyectoId}`, {
            headers: { Authorization: `Bearer ${getToken()}` },
          }),
          fetch(`${API}/cronograma/proyectos/${proyectoId}/bloques`, {
            headers: { Authorization: `Bearer ${getToken()}` },
          }),
        ]);
        const proy    = await rProy.json();
        const bloques = await rBloques.json();
        setProyecto(proy);
        setBloques(Array.isArray(bloques) ? bloques : []);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingP(false);
      }
    };
    void init();
  }, [proyectoId]);

  // ── Cargar equipos asignados ────────────────────────────────────────────────
  const cargarEquipos = useCallback(() => {
    fetch(`${API}/proyectos/${proyectoId}/equipos`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((r) => r.json())
      .then((json: { data: EquipoAsignadoItem[] }) => setEquipos(json.data ?? []))
      .catch(console.error)
      .finally(() => setLoadingEquipos(false));
  }, [proyectoId]);

  useEffect(() => { cargarEquipos(); }, [cargarEquipos]);

  // ── Cargar personal asignado ────────────────────────────────────────────────
  const cargarPersonal = useCallback(() => {
    fetch(`${API}/proyectos/${proyectoId}/personal`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((r) => r.json())
      .then((json: { data: PersonalAsignadoItem[] }) => setPersonalAsignado(json.data ?? []))
      .catch(console.error)
      .finally(() => setLoadingPersonal(false));
  }, [proyectoId]);

  useEffect(() => { cargarPersonal(); }, [cargarPersonal]);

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
  const diasTraslado       = proyecto.sede?.diasTraslado ?? 0;
  const diasInduccion      = proyecto.sede?.diasInduccion ?? 0;
  const estadoCfg          = ESTADO_CONFIG[proyecto.estado] ?? ESTADO_CONFIG.en_planificacion;
  const cronogramaActivado = bloques.length > 0;

  const bloqueCampo    = bloques.find(b => b.tipo_bloque === 'campo');
  const bloqueTraslado = bloques.find(b => b.tipo_bloque === 'traslado');
  const bloqueInduccion = bloques.find(b => b.tipo_bloque === 'induccion');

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
                <span className="opacity-40">·</span>
                <span className="flex items-center gap-1">
                  <IconMapPin size={11} /> {sedeNombre}
                </span>
                {proyecto.tipoServicio && (
                  <>
                    <span className="opacity-40">·</span>
                    <span>{proyecto.tipoServicio}</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 mt-2 text-[11.5px] text-gray-400 dark:text-[#3d5a72]">
                <IconCalendar size={11} />
                <span>{fmt(proyecto.fechaInicio)}</span>
                <span className="opacity-40">→</span>
                <span>{fmt(proyecto.fechaFin)}</span>
              </div>
            </div>

            {!cronogramaActivado && (
              <button
                onClick={() => router.push(`/cronograma/${proyectoId}/activar`)}
                className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:underline flex-shrink-0"
              >
                Activar cronograma
                <IconExternalLink size={11} />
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
            <button
              onClick={() => router.push(`/cronograma/${proyectoId}/activar`)}
              className="text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
            >
              {cronogramaActivado ? 'Editar cronograma →' : 'Activar cronograma →'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <TarjetaBloque
              icon={IconTruck}
              titulo="Traslado"
              descripcion={`${diasTraslado} día(s) configurados para esta sede`}
              rango={bloqueTraslado ? `${fmt(bloqueTraslado.fecha_inicio)} — ${fmt(bloqueTraslado.fecha_fin)}` : undefined}
              dias={bloqueTraslado?.duracion_dias}
              bloqueado={!cronogramaActivado}
              motivoBloqueo="Activa el cronograma primero"
              colorIcon="text-orange-500"
              colorBg="bg-orange-50 dark:bg-orange-950/20"
            />

            <TarjetaBloque
              icon={IconSchool}
              titulo="Inducción"
              descripcion={`${diasInduccion} día(s) configurados para esta sede`}
              rango={bloqueInduccion ? `${fmt(bloqueInduccion.fecha_inicio)} — ${fmt(bloqueInduccion.fecha_fin)}` : undefined}
              dias={bloqueInduccion?.duracion_dias}
              bloqueado={!cronogramaActivado}
              motivoBloqueo="Activa el cronograma primero"
              colorIcon="text-blue-500"
              colorBg="bg-blue-50 dark:bg-blue-950/20"
            />

            <TarjetaBloque
              icon={IconPick}
              titulo="Campo"
              descripcion="Días de ejecución del monitoreo"
              rango={bloqueCampo ? `${fmt(bloqueCampo.fecha_inicio)} — ${fmt(bloqueCampo.fecha_fin)}` : undefined}
              dias={bloqueCampo?.duracion_dias}
              bloqueado={!cronogramaActivado}
              motivoBloqueo="Activa el cronograma primero"
              colorIcon="text-amber-500"
              colorBg="bg-amber-50 dark:bg-amber-950/20"
              onClick={() => router.push(`/cronograma/${proyectoId}/dias-campo`)}
            />
          </div>
        </div>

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
              onClick={() => setModalAbierto(true)}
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
                  onClick={() => setModalAbierto(true)}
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
              onClick={() => setModalPersonal(true)}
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
                  onClick={() => setModalPersonal(true)}
                  className="text-[11.5px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline mt-2 block mx-auto"
                >
                  Asignar el primer trabajador →
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {personalAsignado.map((p) => (
                  <div
                    key={p.asignacionId}
                    className="flex items-center gap-3 p-3 rounded-xl border border-black/6 dark:border-white/6 bg-gray-50/50 dark:bg-white/[0.02]"
                  >
                    <div className="w-8 h-8 shrink-0 rounded-full bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      {`${p.nombres.charAt(0)}${p.apellidos.charAt(0)}`.toUpperCase()}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                          {p.apellidos}, {p.nombres}
                        </span>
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
          </div>
        </div>
        )}

        </div>{/* fin fade wrapper */}

      </div>

      {modalAbierto && (
        <AsignarEquiposModal
          proyectoId={proyectoId}
          proyectoNombre={proyecto.nombre}
          onClose={() => setModalAbierto(false)}
          onAsignado={() => { cargarEquipos(); setModalAbierto(false); }}
        />
      )}

      {modalPersonal && (
        <AsignarPersonalModal
          proyectoId={proyectoId}
          proyectoNombre={proyecto.nombre}
          onClose={() => setModalPersonal(false)}
          onAsignado={() => { cargarPersonal(); setModalPersonal(false); }}
        />
      )}
    </>
  );
}