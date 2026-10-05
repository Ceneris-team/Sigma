'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { horasExtraService, UMBRAL_COSTO_GERENCIA } from '@/modules/horas-extra/horas-extra.service';
import type { EstadoHorasExtra, HorasExtraSolicitud } from '@/modules/horas-extra/horas-extra.types';
import { fetchPersonalByDni, fetchPersonalList } from '@/modules/personal/api';
import type { DisponibilidadPersonal, PersonalItem } from '@/modules/personal/types';
import { ausenciasService } from '@/modules/ausencias/ausencias.service';
import type { AusenciaItem } from '@/modules/ausencias/ausencias.types';
import { apiFetch } from '@/lib/api';
import {
  IconAlertCircle,
  IconBuilding,
  IconClock,
  IconLoader,
  IconMapPin,
  IconPlus,
  IconX,
} from '@tabler/icons-react';

interface ProyectoOpt {
  id: string;
  nombre: string;
  codigo: string | null;
  rolEnProyecto: string | null;
  estado: string;
  clienteNombre: string;
  sedeNombre: string;
}

interface AsignacionProyectoPersonal {
  proyectoId: string;
  proyectoNombre: string;
  proyectoCodigo: string | null;
  rolEnProyecto: string | null;
  estado: string;
  clienteNombre: string;
  proyectoSedeNombre: string;
}

const ESTADO_PROYECTO_LABEL: Record<string, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

const ESTADO_PROYECTO_COLOR: Record<string, string> = {
  en_planificacion: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400',
  activo: 'bg-green-50 text-green-600 dark:bg-green-950 dark:text-green-400',
  reprogramado: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
  completado: 'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500',
  cerrado: 'bg-gray-100 text-gray-400 dark:bg-white/[0.05] dark:text-gray-600',
};

const DISPONIBILIDADES_ACTIVAS_HORAS_EXTRA: DisponibilidadPersonal[] = ['disponible', 'asignado'];

function etiquetaEstadoPersonal(p: PersonalItem): string {
  const map: Record<DisponibilidadPersonal, string> = {
    disponible: 'disponible',
    asignado: 'en campo',
    gabinete: 'gabinete',
    descanso: 'descanso',
    vacaciones: 'vacaciones',
    ausente: 'ausente',
    inactivo: 'inactivo',
  };
  if (!p.activo) return 'inactivo';
  return map[p.disponibilidad] ?? p.disponibilidad;
}

function esPersonalActivoParaHorasExtra(p: PersonalItem): boolean {
  return p.activo && DISPONIBILIDADES_ACTIVAS_HORAS_EXTRA.includes(p.disponibilidad);
}

function nombreCompletoPersonal(p: PersonalItem): string {
  return `${p.nombres} ${p.apellidos}`.trim();
}

interface PersonalHorasExtraOpcion {
  personal: PersonalItem;
  seleccionable: boolean;
  motivoBloqueo: string | null;
}

const TIPO_AUSENCIA_LABEL: Record<string, string> = {
  enfermedad: 'Enfermo',
  permiso: 'Permiso',
  vacaciones: 'Vacaciones',
  emergencia: 'Emergencia',
};

const ESTADOS_AUSENCIA_BLOQUEAN = new Set([
  'aprobada',
  'aprobado_lider',
  'pendiente_rrhh',
  'pendiente',
]);

function fmtRangoFecha(inicio: string, fin: string): string {
  const i = inicio.split('T')[0];
  const f = fin.split('T')[0];
  return `${i} – ${f}`;
}

function hoyIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function ausenciaVigenteHoy(ausencias: AusenciaItem[]): AusenciaItem | null {
  const hoy = hoyIso();
  return (
    ausencias.find(
      (a) =>
        a.estado !== 'rechazada' &&
        ESTADOS_AUSENCIA_BLOQUEAN.has(a.estado) &&
        a.fechaInicio.split('T')[0] <= hoy &&
        a.fechaFin.split('T')[0] >= hoy,
    ) ?? null
  );
}

function motivoBloqueoHorasExtra(p: PersonalItem, ausencia: AusenciaItem | null): string | null {
  if (ausencia) {
    const tipo = TIPO_AUSENCIA_LABEL[ausencia.tipo] ?? ausencia.tipo;
    return `${tipo}: ${fmtRangoFecha(ausencia.fechaInicio, ausencia.fechaFin)}`;
  }
  if (!esPersonalActivoParaHorasExtra(p)) {
    const etiqueta = etiquetaEstadoPersonal(p);
    const estado = etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1);
    if (p.fechaRetornoEstimada) {
      return `${estado}: ${fmtRangoFecha(p.fechaRetornoEstimada, p.fechaRetornoEstimada)}`;
    }
    return `${estado}: no disponible`;
  }
  return null;
}

async function construirCatalogoPersonalHorasExtra(
  personas: PersonalItem[],
): Promise<PersonalHorasExtraOpcion[]> {
  const resultado: PersonalHorasExtraOpcion[] = [];
  const CHUNK = 10;

  for (let i = 0; i < personas.length; i += CHUNK) {
    const chunk = personas.slice(i, i + CHUNK);
    const partes = await Promise.all(
      chunk.map(async (p) => {
        const [asignaciones, ausencias] = await Promise.all([
          ausenciasService.getAsignacionesPorPersonal(p.id).catch(() => []),
          ausenciasService.getAusenciasPorPersonal(p.id).catch(() => []),
        ]);
        if (asignaciones.length === 0) return null;

        const ausenciaHoy = ausenciaVigenteHoy(ausencias);
        const motivo = motivoBloqueoHorasExtra(p, ausenciaHoy);
        return {
          personal: p,
          seleccionable: motivo === null,
          motivoBloqueo: motivo,
        };
      }),
    );

    for (const item of partes) {
      if (item) resultado.push(item);
    }
  }

  return resultado;
}

const ESTADO_LABEL: Record<EstadoHorasExtra, { text: string; color: string }> = {
  solicitada: {
    text: 'Solicitada',
    color: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  },
  aprobada_jefe: {
    text: 'Aprobada jefe',
    color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  },
  aprobada_gerencia: {
    text: 'Aprobada gerencia',
    color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  },
  rechazada: {
    text: 'Rechazada',
    color: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  },
  ejecutada: {
    text: 'Ejecutada',
    color: 'bg-gray-200 text-gray-800 dark:bg-gray-700/50 dark:text-gray-200',
  },
  cancelada: {
    text: 'Cancelada',
    color: 'bg-gray-100 text-gray-600 dark:bg-gray-800/50 dark:text-gray-400',
  },
};

function nombrePersonal(s: HorasExtraSolicitud): string {
  const n = [s.personalNombre, s.personalApellidos].filter(Boolean).join(' ').trim();
  return n || '—';
}

function fmtFecha(fecha: string): string {
  const d = new Date(fecha + (fecha.includes('T') ? '' : 'T12:00:00'));
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function costoNumero(costo: string | null): number {
  if (!costo) return 0;
  const n = parseFloat(costo);
  return Number.isNaN(n) ? 0 : n;
}

const INPUT_SOLO_LECTURA =
  'w-full rounded-lg border border-gray-200/60 dark:border-white/5 bg-gray-100 dark:bg-white/[0.04] px-3 py-2 text-[12px] text-gray-700 dark:text-[#8ab4cc] cursor-default';

const INPUT_FECHA =
  'w-full rounded-lg border border-gray-200 dark:border-white/20 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[12px] text-gray-800 dark:text-[#8ab4cc] dark:[color-scheme:dark]';

function solicitudTieneAcciones(
  s: HorasExtraSolicitud,
  permisos: {
    puedeAprobarJefe: boolean;
    puedeAprobarGerencia: boolean;
    puedeEjecutar: boolean;
    puedeCrear: boolean;
  },
): boolean {
  const reqGerencia = costoNumero(s.costoEstimado) >= UMBRAL_COSTO_GERENCIA;
  if (permisos.puedeAprobarJefe && s.estado === 'solicitada') return true;
  if (permisos.puedeAprobarGerencia && s.estado === 'aprobada_jefe' && reqGerencia) return true;
  if (permisos.puedeEjecutar && s.estado === 'aprobada_gerencia') return true;
  if (
    (permisos.puedeAprobarJefe || permisos.puedeAprobarGerencia) &&
    !['rechazada', 'cancelada', 'ejecutada'].includes(s.estado)
  ) {
    return true;
  }
  if (permisos.puedeCrear && ['solicitada', 'aprobada_jefe'].includes(s.estado)) return true;
  return false;
}

export default function HorasExtraPage() {
  const { usuario } = useAuth();
  const rol = usuario?.rol?.nombre ?? '';

  const puedeCrear = ['monitorista', 'lider_proyecto', 'administrador'].includes(rol);
  const puedeAprobarJefe = ['lider_proyecto', 'administrador'].includes(rol);
  const puedeAprobarGerencia = rol === 'administrador';
  const puedeEjecutar = rol === 'administrador';

  const [solicitudes, setSolicitudes] = useState<HorasExtraSolicitud[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoOpt[]>([]);
  const [personal, setPersonal] = useState<PersonalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroProyecto, setFiltroProyecto] = useState('');
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  const [formAbierto, setFormAbierto] = useState(false);
  const [formDni, setFormDni] = useState('');
  const [personalForm, setPersonalForm] = useState<PersonalItem | null>(null);
  const [personalPerfilForm, setPersonalPerfilForm] = useState<PersonalItem | null>(null);
  const [proyectosAsignadosForm, setProyectosAsignadosForm] = useState<ProyectoOpt[]>([]);
  const [cargandoPersonalForm, setCargandoPersonalForm] = useState(false);
  const [dniBuscadorAbierto, setDniBuscadorAbierto] = useState(false);
  const [catalogoPersonalForm, setCatalogoPersonalForm] = useState<PersonalHorasExtraOpcion[]>([]);
  const [cargandoCatalogoForm, setCargandoCatalogoForm] = useState(false);
  const dniBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [formPersonalId, setFormPersonalId] = useState('');
  const [formProyectoId, setFormProyectoId] = useState('');
  const [formFecha, setFormFecha] = useState('');
  const [formHoras, setFormHoras] = useState('2');
  const [formCosto, setFormCosto] = useState('');
  const [formJustificacion, setFormJustificacion] = useState('');
  const [enviando, setEnviando] = useState(false);

  const [modalRechazo, setModalRechazo] = useState<{ open: boolean; id: string }>({ open: false, id: '' });
  const [motivoRechazo, setMotivoRechazo] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await horasExtraService.listar({
        estado: filtroEstado || undefined,
        proyectoId: filtroProyecto || undefined,
      });
      setSolicitudes(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar solicitudes');
    } finally {
      setLoading(false);
    }
  }, [filtroEstado, filtroProyecto]);

  useEffect(() => {
    queueMicrotask(() => {
      void cargar();
    });
  }, [cargar]);

  useEffect(() => {
    queueMicrotask(() => {
      void (async () => {
        try {
          const [proys, pers] = await Promise.all([
            apiFetch<ProyectoOpt[]>('/proyectos'),
            fetchPersonalList(),
          ]);
          setProyectos(proys);
          setPersonal(pers);
        } catch {
          /* formulario opcional */
        }
      })();
    });
  }, []);

  useEffect(() => {
    if (!formAbierto || personal.length === 0) return;

    let cancelled = false;

    queueMicrotask(() => {
      setCargandoCatalogoForm(true);

      void construirCatalogoPersonalHorasExtra(personal).then((catalogo) => {
        if (!cancelled) {
          setCatalogoPersonalForm(catalogo);
          setCargandoCatalogoForm(false);
        }
      });
    });

    return () => {
      cancelled = true;
    };
  }, [formAbierto, personal]);

  const solicitudesFiltradas = useMemo(() => solicitudes, [solicitudes]);

  const permisosAcciones = useMemo(
    () => ({
      puedeAprobarJefe,
      puedeAprobarGerencia,
      puedeEjecutar,
      puedeCrear,
    }),
    [puedeAprobarJefe, puedeAprobarGerencia, puedeEjecutar, puedeCrear],
  );

  const mostrarColumnaAcciones = useMemo(
    () => solicitudesFiltradas.some((s) => solicitudTieneAcciones(s, permisosAcciones)),
    [solicitudesFiltradas, permisosAcciones],
  );

  const columnasTabla = useMemo(() => {
    const cols = [
      'Personal',
      'Proyecto',
      'Fecha',
      'Horas',
      'Costo',
      'Justificación',
      'Motivo rechazo',
      'Estado',
    ];
    if (mostrarColumnaAcciones) cols.push('Acciones');
    return cols;
  }, [mostrarColumnaAcciones]);

  const sugerenciasPersonal = useMemo(() => {
    const q = formDni.trim().toUpperCase();
    if (!q) return [];
    return catalogoPersonalForm
      .filter((item) => item.personal.dni.toUpperCase().includes(q))
      .slice(0, 12);
  }, [formDni, catalogoPersonalForm]);

  const entradaCatalogoExacta = useMemo(() => {
    const q = formDni.trim().toUpperCase();
    if (!q) return null;
    return catalogoPersonalForm.find((item) => item.personal.dni.toUpperCase() === q) ?? null;
  }, [formDni, catalogoPersonalForm]);

  const personalSeleccionado = useMemo(() => {
    const p =
      entradaCatalogoExacta?.personal ??
      (personalForm && personalForm.dni.toUpperCase() === formDni.trim().toUpperCase()
        ? personalForm
        : null);
    return p;
  }, [entradaCatalogoExacta, personalForm, formDni]);

  const mostrarSugerenciasDni =
    dniBuscadorAbierto && formDni.trim().length > 0 && (sugerenciasPersonal.length > 0 || cargandoCatalogoForm);

  const resetFormularioSolicitud = useCallback(() => {
    setFormDni('');
    setPersonalForm(null);
    setPersonalPerfilForm(null);
    setProyectosAsignadosForm([]);
    setFormPersonalId('');
    setFormProyectoId('');
    setDniBuscadorAbierto(false);
  }, []);

  const cargarPerfilPorDni = useCallback(async (dni: string) => {
    try {
      const perfil = await fetchPersonalByDni(dni);
      setPersonalPerfilForm(perfil);
      return perfil;
    } catch {
      setPersonalPerfilForm(null);
      return null;
    }
  }, []);

  const cargarProyectosAsignados = useCallback(async (p: PersonalItem) => {
    setCargandoPersonalForm(true);
    try {
      const asignaciones = await apiFetch<AsignacionProyectoPersonal[]>(
        `/ausencias/personal/${p.id}/asignaciones`,
      );
      const proys: ProyectoOpt[] = asignaciones.map((a) => ({
        id: a.proyectoId,
        nombre: a.proyectoNombre,
        codigo: a.proyectoCodigo,
        rolEnProyecto: a.rolEnProyecto,
        estado: a.estado,
        clienteNombre: a.clienteNombre,
        sedeNombre: a.proyectoSedeNombre,
      }));
      setProyectosAsignadosForm(proys);
      setFormProyectoId((prev) => {
        if (prev && proys.some((pr) => pr.id === prev)) return prev;
        return proys.length === 1 ? proys[0].id : (proys[0]?.id ?? '');
      });
    } catch {
      setProyectosAsignadosForm([]);
      setFormProyectoId('');
    } finally {
      setCargandoPersonalForm(false);
    }
  }, []);

  const resolverPersonal = useCallback(
    async (dni: string) => {
      const norm = dni.trim().toUpperCase();
      if (!norm) {
        setPersonalForm(null);
        setPersonalPerfilForm(null);
        setProyectosAsignadosForm([]);
        setFormPersonalId('');
        setFormProyectoId('');
        return;
      }

      const entrada =
        catalogoPersonalForm.find((item) => item.personal.dni.toUpperCase() === norm) ?? null;

      if (!entrada) {
        setPersonalForm(null);
        setPersonalPerfilForm(null);
        setFormPersonalId('');
        setProyectosAsignadosForm([]);
        setFormProyectoId('');
        return;
      }

      setPersonalForm(entrada.personal);
      setFormPersonalId(entrada.personal.id);

      if (!entrada.seleccionable) {
        setPersonalPerfilForm(null);
        setProyectosAsignadosForm([]);
        setFormProyectoId('');
        return;
      }

      const mismoPersonalYaCargado =
        formPersonalId === entrada.personal.id && proyectosAsignadosForm.length > 0;

      await Promise.all([
        cargarPerfilPorDni(norm),
        mismoPersonalYaCargado
          ? Promise.resolve()
          : cargarProyectosAsignados(entrada.personal),
      ]);
    },
    [
      catalogoPersonalForm,
      cargarProyectosAsignados,
      cargarPerfilPorDni,
      formPersonalId,
      proyectosAsignadosForm.length,
    ],
  );

  const seleccionarProyectoForm = useCallback((proyectoId: string) => {
    if (dniBlurTimerRef.current) {
      clearTimeout(dniBlurTimerRef.current);
      dniBlurTimerRef.current = null;
    }
    setFormProyectoId(proyectoId);
  }, []);

  const seleccionarSugerenciaDni = useCallback(
    (item: PersonalHorasExtraOpcion) => {
      if (!item.seleccionable) return;
      if (dniBlurTimerRef.current) {
        clearTimeout(dniBlurTimerRef.current);
        dniBlurTimerRef.current = null;
      }
      setFormDni(item.personal.dni);
      setDniBuscadorAbierto(false);
      void resolverPersonal(item.personal.dni);
    },
    [resolverPersonal],
  );

  const personalFormActivo = entradaCatalogoExacta?.seleccionable ?? false;

  const personalDatosForm = useMemo(() => {
    if (!personalFormActivo) return null;
    const p = personalPerfilForm ?? personalSeleccionado;
    if (!p) return null;
    return {
      nombre: nombreCompletoPersonal(p),
      cargo: p.cargo?.trim() || '—',
      area: p.areaNombre?.trim() || '—',
    };
  }, [personalFormActivo, personalPerfilForm, personalSeleccionado]);

  const formularioListoParaEnviar =
    personalFormActivo && proyectosAsignadosForm.length > 0 && Boolean(formProyectoId);

  const handleCrear = async () => {
    if (!formPersonalId || !formProyectoId || !formFecha) {
      setError('Complete personal, proyecto y fecha.');
      return;
    }
    if (formJustificacion.trim().length < 10) {
      setError('La justificación debe tener al menos 10 caracteres.');
      return;
    }
    const horas = parseFloat(formHoras);
    if (Number.isNaN(horas) || horas <= 0 || horas > 12) {
      setError('Las horas deben estar entre 0.1 y 12.');
      return;
    }

    setEnviando(true);
    setError('');
    try {
      await horasExtraService.crear({
        personalId: formPersonalId,
        proyectoId: formProyectoId,
        fechaTrabajo: formFecha,
        horasSolicitadas: horas,
        costoEstimado: formCosto ? parseFloat(formCosto) : undefined,
        justificacion: formJustificacion.trim(),
      });
      setFormAbierto(false);
      resetFormularioSolicitud();
      setFormJustificacion('');
      setFormCosto('');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al crear solicitud');
    } finally {
      setEnviando(false);
    }
  };

  const ejecutar = async (id: string, fn: () => Promise<unknown>) => {
    setProcesandoId(id);
    setError('');
    try {
      await fn();
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error en la operación');
    } finally {
      setProcesandoId(null);
    }
  };

  const confirmarRechazo = async () => {
    if (motivoRechazo.trim().length < 5) {
      setError('El motivo de rechazo debe tener al menos 5 caracteres.');
      return;
    }
    const { id } = modalRechazo;
    setModalRechazo({ open: false, id: '' });
    await ejecutar(id, () => horasExtraService.rechazar(id, motivoRechazo.trim()));
    setMotivoRechazo('');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <IconClock size={20} className="text-[#185FA5]" />
            <h1 className="text-[18px] font-semibold text-[#1a2b3c] dark:text-[#7a9ab5]">
              Horas extra
            </h1>
          </div>
          <p className="text-[12px] text-gray-500 dark:text-[#5b7a8e] mt-1 max-w-xl">
            Flujo: monitorista solicita → jefe aprueba → gerencia (si costo ≥ S/{UMBRAL_COSTO_GERENCIA}) →
            notificación comercial → RRHH marca ejecutada.
          </p>
        </div>
        {puedeCrear && (
          <button
            type="button"
            onClick={() => {
              setFormAbierto((v) => {
                if (v) resetFormularioSolicitud();
                return !v;
              });
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium hover:bg-[#134a82] transition-colors shrink-0"
          >
            <IconPlus size={14} />
            Nueva solicitud
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-4 py-3">
          <IconAlertCircle size={18} />
          <span className="text-[13px]">{error}</span>
          <button type="button" onClick={() => setError('')} className="ml-auto text-[11px] underline">
            Cerrar
          </button>
        </div>
      )}

      {formAbierto && puedeCrear && (
        <div className="rounded-xl border border-[#185FA5]/25 bg-[#185FA5]/[0.04] dark:bg-[#185FA5]/10 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
              <div className="relative">
                <label className="text-[11px] text-gray-500 block mb-1">Personal (DNI)</label>
                <input
                type="text"
                value={formDni}
                onChange={(e) => {
                  const valor = e.target.value;
                  setFormDni(valor);
                  setDniBuscadorAbierto(true);
                  if (!valor.trim()) {
                    setPersonalForm(null);
                    setPersonalPerfilForm(null);
                    setProyectosAsignadosForm([]);
                    setFormPersonalId('');
                    setFormProyectoId('');
                    return;
                  }
                  const exacto = catalogoPersonalForm.find(
                    (item) => item.personal.dni.toUpperCase() === valor.trim().toUpperCase(),
                  );
                  if (exacto) {
                    setPersonalForm(exacto.personal);
                    setFormPersonalId(exacto.personal.id);
                    if (exacto.seleccionable) {
                      void cargarPerfilPorDni(valor.trim());
                      void cargarProyectosAsignados(exacto.personal);
                    } else {
                      setPersonalPerfilForm(null);
                      setProyectosAsignadosForm([]);
                      setFormProyectoId('');
                    }
                  } else {
                    setPersonalForm(null);
                    setPersonalPerfilForm(null);
                    setProyectosAsignadosForm([]);
                    setFormPersonalId('');
                    setFormProyectoId('');
                  }
                }}
                onFocus={() => {
                  if (dniBlurTimerRef.current) {
                    clearTimeout(dniBlurTimerRef.current);
                    dniBlurTimerRef.current = null;
                  }
                  setDniBuscadorAbierto(true);
                }}
                onBlur={() => {
                  dniBlurTimerRef.current = setTimeout(() => {
                    setDniBuscadorAbierto(false);
                    void resolverPersonal(formDni);
                  }, 180);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setDniBuscadorAbierto(false);
                  const primeraSeleccionable = sugerenciasPersonal.find((s) => s.seleccionable);
                  if (e.key === 'Enter' && primeraSeleccionable) {
                    e.preventDefault();
                    seleccionarSugerenciaDni(primeraSeleccionable);
                  }
                }}
                placeholder="Buscar por DNI (ej. 453)"
                autoComplete="off"
                className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[12px]"
                />
                {mostrarSugerenciasDni && (
                <ul className="absolute z-30 left-0 right-0 top-full mt-1 max-h-52 overflow-y-auto rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] shadow-lg">
                  {cargandoCatalogoForm && sugerenciasPersonal.length === 0 && (
                    <li className="px-3 py-2 text-[11px] text-gray-400 flex items-center gap-1.5">
                      <IconLoader size={12} className="animate-spin" />
                      Cargando personal con proyecto...
                    </li>
                  )}
                  {sugerenciasPersonal.map((item) => (
                    <li key={item.personal.id}>
                      <button
                        type="button"
                        disabled={!item.seleccionable}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => seleccionarSugerenciaDni(item)}
                        className={`w-full text-left px-3 py-2 border-b border-gray-100 dark:border-white/5 last:border-0 ${
                          item.seleccionable
                            ? 'hover:bg-[#185FA5]/10 dark:hover:bg-[#185FA5]/20 cursor-pointer'
                            : 'opacity-70 cursor-not-allowed bg-gray-50/80 dark:bg-white/[0.02]'
                        }`}
                      >
                        <span
                          className={`block text-[12px] font-semibold ${
                            item.seleccionable
                              ? 'text-[#0B2341] dark:text-[#8ab4cc]'
                              : 'text-gray-500 dark:text-[#5b7a8e]'
                          }`}
                        >
                          {item.personal.dni}
                        </span>
                        <span className="block text-[10px] text-gray-500 dark:text-[#5b7a8e] truncate">
                          {nombreCompletoPersonal(item.personal)}
                        </span>
                        {item.motivoBloqueo && (
                          <span className="block text-[10px] text-red-600 dark:text-red-400 mt-0.5">
                            {item.motivoBloqueo}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
                )}
              </div>
              <div>
                <label className="text-[11px] text-gray-500 block mb-1">Nombre completo</label>
                <input
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={personalDatosForm?.nombre ?? ''}
                  placeholder="—"
                  title={personalDatosForm?.nombre}
                  className={INPUT_SOLO_LECTURA}
                />
              </div>
              <div>
                <label className="text-[11px] text-gray-500 block mb-1">Cargo / Puesto</label>
                <input
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={personalDatosForm?.cargo ?? ''}
                  placeholder="—"
                  className={INPUT_SOLO_LECTURA}
                />
              </div>
              <div>
                <label className="text-[11px] text-gray-500 block mb-1">Área</label>
                <input
                  type="text"
                  readOnly
                  tabIndex={-1}
                  value={personalDatosForm?.area ?? ''}
                  placeholder="—"
                  className={INPUT_SOLO_LECTURA}
                />
              </div>
            </div>
            {!personalDatosForm && (
              <p className="text-[11px] text-gray-400 dark:text-[#5b7a8e] italic mt-2">
                Los datos del trabajador aparecerán al seleccionar un DNI válido y activo
              </p>
            )}
            {formDni.trim().length > 0 &&
              dniBuscadorAbierto &&
              !cargandoCatalogoForm &&
              sugerenciasPersonal.length === 0 && (
              <p className="text-[11px] text-gray-400 mt-1">
                Sin coincidencias con proyecto asignado para &quot;{formDni.trim()}&quot;.
              </p>
            )}
            {cargandoPersonalForm && (
              <p className="text-[11px] text-gray-400 mt-1 flex items-center gap-1">
                <IconLoader size={12} className="animate-spin" />
                Verificando personal...
              </p>
            )}
            {entradaCatalogoExacta && !cargandoPersonalForm && !entradaCatalogoExacta.seleccionable && (
              <p className="text-[11px] text-red-600 dark:text-red-400 mt-1.5">
                No está disponible actualmente ({entradaCatalogoExacta.motivoBloqueo}). Solo se puede
                solicitar horas extra para personal activo.
              </p>
            )}
            {formDni.trim() &&
              !entradaCatalogoExacta &&
              !cargandoPersonalForm &&
              !dniBuscadorAbierto &&
              !cargandoCatalogoForm && (
              sugerenciasPersonal.length > 0 ? (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                  Hay {sugerenciasPersonal.length} coincidencia(s). Seleccione un DNI de la lista.
                </p>
              ) : (
                <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                  No se encontró personal con proyecto asignado para DNI {formDni.trim()}.
                </p>
              )
            )}
            {personalFormActivo && (
              <div className="mt-3 pt-3 border-t border-[#185FA5]/15 dark:border-[#185FA5]/25">
                <p className="text-[11px] font-medium text-gray-500 dark:text-[#5b7a8e] mb-2">
                  Proyectos asignados
                </p>
                {cargandoPersonalForm ? (
                  <p className="text-[11px] text-gray-400 flex items-center gap-1">
                    <IconLoader size={12} className="animate-spin" />
                    Cargando proyectos...
                  </p>
                ) : proyectosAsignadosForm.length === 0 ? (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Este trabajador no tiene proyectos asignados actualmente.
                  </p>
                ) : (
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch"
                    role="radiogroup"
                    aria-label="Proyectos asignados"
                  >
                    {proyectosAsignadosForm.map((p) => {
                      const seleccionado = formProyectoId === p.id;
                      const estadoLabel = ESTADO_PROYECTO_LABEL[p.estado] ?? p.estado;
                      const estadoColor =
                        ESTADO_PROYECTO_COLOR[p.estado] ?? 'bg-gray-100 text-gray-500';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          role="radio"
                          aria-checked={seleccionado}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => seleccionarProyectoForm(p.id)}
                          className={`h-full w-full text-left rounded-xl px-3 py-2.5 flex flex-col transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#185FA5]/50 ${
                            seleccionado
                              ? 'border border-[#185FA5] dark:border-[#5ba3d9] ring-2 ring-[#185FA5]/25 dark:ring-[#5ba3d9]/25 bg-[#185FA5]/10 dark:bg-[#185FA5]/20'
                              : 'border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] hover:border-[#185FA5]/40 dark:hover:border-[#5ba3d9]/40'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap min-h-[22px] mb-1">
                            {p.codigo && (
                              <span className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] bg-gray-50 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] px-2 py-[2px] rounded-full">
                                {p.codigo}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-medium px-2 py-[2px] rounded-full ${estadoColor}`}
                            >
                              {estadoLabel}
                            </span>
                          </div>
                          <span className="block text-[12px] font-medium text-gray-800 dark:text-[#8ab4cc] line-clamp-2 min-h-[2.5rem] flex-1">
                            {p.nombre}
                          </span>
                          <div className="flex items-center gap-3 mt-auto pt-1.5 flex-wrap">
                            <span className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-[#3d5a72] min-w-0 flex-1">
                              <IconBuilding size={11} className="shrink-0" />
                              <span className="truncate">{p.clienteNombre}</span>
                            </span>
                            <span className="flex items-center gap-1 text-[10px] text-gray-400 dark:text-[#3d5a72] shrink-0">
                              <IconMapPin size={11} className="shrink-0" />
                              {p.sedeNombre}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          <div>
            <label className="text-[11px] text-gray-500 block mb-1">Fecha de trabajo</label>
            <input
              type="date"
              value={formFecha}
              onChange={(e) => setFormFecha(e.target.value)}
              className={INPUT_FECHA}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-gray-500 block mb-1">Horas (máx. 12)</label>
              <input
                type="number"
                min="0.5"
                max="12"
                step="0.5"
                value={formHoras}
                onChange={(e) => setFormHoras(e.target.value)}
                className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[12px]"
              />
            </div>
            <div>
              <label className="text-[11px] text-gray-500 block mb-1">Costo estimado (S/)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formCosto}
                onChange={(e) => setFormCosto(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[12px]"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="text-[11px] text-gray-500 block mb-1">Justificación (mín. 10 caracteres)</label>
            <textarea
              value={formJustificacion}
              onChange={(e) => setFormJustificacion(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[12px] resize-y"
              placeholder="Motivo de las horas extra en campo..."
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormAbierto(false);
                resetFormularioSolicitud();
              }}
              className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 text-[12px]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleCrear()}
              disabled={enviando || !formularioListoParaEnviar}
              className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-[12px] font-medium disabled:opacity-50"
            >
              {enviando ? 'Enviando...' : 'Enviar solicitud'}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <select
          value={filtroProyecto}
          onChange={(e) => setFiltroProyecto(e.target.value)}
          className="rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[12px] text-black dark:text-white"
        >
          <option value="">Todos los proyectos</option>
          {proyectos.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[12px] text-black dark:text-white"
        >
          <option value="">Todos los estados</option>
          {(Object.keys(ESTADO_LABEL) as EstadoHorasExtra[]).map((e) => (
            <option key={e} value={e}>{ESTADO_LABEL[e].text}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 gap-2 text-gray-500">
          <IconLoader size={20} className="animate-spin" />
          <span className="text-[13px]">Cargando solicitudes...</span>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.07] rounded-xl overflow-hidden">
          {solicitudesFiltradas.length === 0 ? (
            <p className="text-center py-12 text-[13px] text-gray-400">No hay solicitudes de horas extra.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[1020px] table-fixed">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-white/[0.07] bg-gray-50/50 dark:bg-white/[0.02]">
                    {columnasTabla.map((h) => (
                      <th
                        key={h}
                        className={`px-3 py-2.5 text-[10px] font-semibold text-black dark:text-[#5b7a8e] uppercase tracking-wide ${
                          h === 'Personal'
                            ? 'w-[12%]'
                            : h === 'Proyecto'
                              ? 'w-[14%]'
                              : h === 'Fecha'
                                ? 'w-[7%]'
                                : h === 'Horas'
                                  ? 'w-[6%]'
                                  : h === 'Costo'
                                    ? 'w-[8%]'
                                    : h === 'Justificación'
                                      ? 'w-[18%]'
                                      : h === 'Motivo rechazo'
                                        ? 'w-[16%]'
                                        : h === 'Estado'
                                          ? 'w-[10%]'
                                          : 'w-[9%]'
                        }`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {solicitudesFiltradas.map((s) => {
                    const est = ESTADO_LABEL[s.estado];
                    const costo = costoNumero(s.costoEstimado);
                    const reqGerencia = costo >= UMBRAL_COSTO_GERENCIA;
                    const busy = procesandoId === s.id;

                    return (
                      <tr
                        key={s.id}
                        className="border-b border-gray-100 dark:border-white/[0.05] hover:bg-gray-50/40 dark:hover:bg-white/[0.02]"
                      >
                        <td className="px-3 py-2.5 text-[12px] text-black dark:text-[#8ab4cc]">
                          <div className="font-medium">{nombrePersonal(s)}</div>
                          <div className="text-[10px] text-black dark:text-[#5b7a8e]">{s.personalDni ?? '—'}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-black dark:text-[#8ab4cc]">
                          {s.proyectoCodigo ? (
                            <span className="text-[10px] text-[#185FA5] font-medium">{s.proyectoCodigo}</span>
                          ) : null}
                          <div>{s.proyectoNombre ?? '—'}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-black dark:text-[#8ab4cc]">{fmtFecha(s.fechaTrabajo)}</td>
                        <td className="px-3 py-2.5 text-[12px] font-medium text-black dark:text-[#8ab4cc]">{s.horasSolicitadas} h</td>
                        <td className="px-3 py-2.5 text-[12px] text-black dark:text-[#8ab4cc]">
                          {costo > 0 ? `S/ ${costo.toFixed(2)}` : '—'}
                          {reqGerencia && (
                            <span className="block text-[9px] text-amber-600">Req. gerencia</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-gray-600 dark:text-[#8ab4cc] align-top">
                          <p className="whitespace-pre-wrap break-words leading-snug">{s.justificacion}</p>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] align-top">
                          {s.estado === 'rechazada' && s.rechazoMotivo ? (
                            <p className="text-red-600 dark:text-red-400 whitespace-pre-wrap break-words leading-snug">
                              {s.rechazoMotivo}
                            </p>
                          ) : (
                            <span className="text-black dark:text-[#5b7a8e]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium ${est.color}`}>
                            {est.text}
                          </span>
                          {s.notificadoComercialEn && (
                            <span className="block text-[9px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                              Comercial notificado
                            </span>
                          )}
                        </td>
                        {mostrarColumnaAcciones && (
                          <td className="px-3 py-2.5 align-top">
                            {busy ? (
                              <IconLoader size={16} className="animate-spin text-[#185FA5]" />
                            ) : solicitudTieneAcciones(s, permisosAcciones) ? (
                              <div className="flex flex-wrap gap-1">
                                {puedeAprobarJefe && s.estado === 'solicitada' && (
                                  <button
                                    type="button"
                                    onClick={() => void ejecutar(s.id, () => horasExtraService.aprobarJefe(s.id))}
                                    className="px-2 py-1 rounded text-[10px] font-medium bg-emerald-500 text-white"
                                  >
                                    Aprobar jefe
                                  </button>
                                )}
                                {puedeAprobarGerencia && s.estado === 'aprobada_jefe' && reqGerencia && (
                                  <button
                                    type="button"
                                    onClick={() => void ejecutar(s.id, () => horasExtraService.aprobarGerencia(s.id))}
                                    className="px-2 py-1 rounded text-[10px] font-medium bg-blue-600 text-white"
                                  >
                                    Aprobar gerencia
                                  </button>
                                )}
                                {puedeEjecutar && s.estado === 'aprobada_gerencia' && (
                                  <button
                                    type="button"
                                    onClick={() => void ejecutar(s.id, () => horasExtraService.marcarEjecutada(s.id))}
                                    className="px-2 py-1 rounded text-[10px] font-medium bg-gray-700 text-white"
                                  >
                                    Marcar ejecutada
                                  </button>
                                )}
                                {(puedeAprobarJefe || puedeAprobarGerencia) &&
                                  !['rechazada', 'cancelada', 'ejecutada'].includes(s.estado) && (
                                  <button
                                    type="button"
                                    onClick={() => setModalRechazo({ open: true, id: s.id })}
                                    className="px-2 py-1 rounded text-[10px] font-medium bg-red-500 text-white"
                                  >
                                    Rechazar
                                  </button>
                                )}
                                {puedeCrear && ['solicitada', 'aprobada_jefe'].includes(s.estado) && (
                                  <button
                                    type="button"
                                    onClick={() => void ejecutar(s.id, () => horasExtraService.cancelar(s.id))}
                                    className="px-2 py-1 rounded text-[10px] font-medium border border-gray-300 text-gray-600 dark:text-gray-300"
                                  >
                                    Cancelar
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] text-gray-400">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {modalRechazo.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/10 p-5 w-full max-w-md shadow-xl">
            <h3 className="text-[14px] font-semibold mb-3">Rechazar solicitud</h3>
            <textarea
              value={motivoRechazo}
              onChange={(e) => setMotivoRechazo(e.target.value)}
              rows={4}
              placeholder="Motivo del rechazo (mín. 5 caracteres)"
              className="w-full rounded-lg border border-gray-200 dark:border-white/10 px-3 py-2 text-[12px] mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalRechazo({ open: false, id: '' });
                  setMotivoRechazo('');
                }}
                className="px-3 py-2 rounded-lg border text-[12px]"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => void confirmarRechazo()}
                className="px-3 py-2 rounded-lg bg-red-600 text-white text-[12px] font-medium flex items-center gap-1"
              >
                <IconX size={14} />
                Confirmar rechazo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
