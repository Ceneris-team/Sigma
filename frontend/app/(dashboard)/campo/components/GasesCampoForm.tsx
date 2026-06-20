'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconDeviceFloppy, IconLoader2, IconPhoto, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from './EquipoSelector';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from './NombreTrabajadorBuscador';
import { cachePersonal, cargarCatalogosCampo, construirFichaOfflinePendiente, type EquipoProyectoCache, getPersonalCached, getRosterProyectoCached, guardarFichaPendiente, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { parsearCsvCov } from '../cov-data.parser';

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function urlFotoGrafico(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${API_URL}${path}`;
}

interface FotoFichaCov {
  id: string;
  fotoUrl: string;
  fotoNombre: string | null;
  orden: number;
  createdAt: string;
}

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface FilaAgente {
  agenteEvaluado: string;
  resultado: string;
}

interface FilaTarea {
  ubicacion: string;
  descripcion: string;
  duracion: string;
}

function filasAgenteVacias(): FilaAgente[] {
  return Array.from({ length: 4 }, () => ({ agenteEvaluado: '', resultado: '' }));
}

function filasTareasVacias(): FilaTarea[] {
  return Array.from({ length: 3 }, () => ({ ubicacion: '', descripcion: '', duracion: '' }));
}

function SiNoOpciones({
  groupName,
  valor,
  onChange,
}: {
  groupName: string;
  valor: boolean | null;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-4 text-[12px]">
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="radio" name={groupName} checked={valor === true} onChange={() => onChange(true)} />
        Sí
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="radio" name={groupName} checked={valor === false} onChange={() => onChange(false)} />
        No
      </label>
    </div>
  );
}

export function GasesCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const agenteSlug = searchParams.get('agente') ?? 'gases';
  const esCov = agenteSlug.toLowerCase().includes('cov');
  const agenteEvaluadoDefault = esCov ? 'COVs' : 'Gases';

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [monitoristaPrefill, setMonitoristaPrefill] = useState('');
  const monitoristaNombre = useMemo(() => {
    if (monitoristaPrefill) return monitoristaPrefill;
    if (usuario) return `${usuario.nombres} ${usuario.apellidos}`.trim();
    return '';
  }, [monitoristaPrefill, usuario]);

  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);

  const [fechaCampo, setFechaCampo] = useState('');
  const [horaInicio, setHoraInicio] = useState('07:00');
  const [horaFin, setHoraFin] = useState('19:00');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [errorDni, setErrorDni] = useState('');

  const [serieEquipo, setSerieEquipo] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [errorEquipo, setErrorEquipo] = useState('');

  const [horaMonitoreoInicio, setHoraMonitoreoInicio] = useState('');
  const [horaMonitoreoFin, setHoraMonitoreoFin] = useState('');
  const [tiempoExposicion, setTiempoExposicion] = useState('');
  const [filasAgentes, setFilasAgentes] = useState<FilaAgente[]>(() => {
    const filas = filasAgenteVacias();
    filas[0] = { ...filas[0], agenteEvaluado: agenteEvaluadoDefault };
    return filas;
  });
  const [filaTareas, setFilaTareas] = useState<FilaTarea[]>(filasTareasVacias());
  const [materialCompuesto, setMaterialCompuesto] = useState('');
  const [frecuenciaTiempoUso, setFrecuenciaTiempoUso] = useState('');
  const [descripcionActividadesPuesto, setDescripcionActividadesPuesto] = useState('');
  const [descripcionAreaZona, setDescripcionAreaZona] = useState('');

  const [cuentaRespirador, setCuentaRespirador] = useState<boolean | null>(null);
  const [respiradorMarcaModelo, setRespiradorMarcaModelo] = useState('');
  const [respiradorFrecuencia, setRespiradorFrecuencia] = useState('');
  const [cuentaFiltro, setCuentaFiltro] = useState<boolean | null>(null);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroCodigo, setFiltroCodigo] = useState('');
  const [filtroFrecuencia, setFiltroFrecuencia] = useState('');
  const [cuentaMascarilla, setCuentaMascarilla] = useState<boolean | null>(null);
  const [mascarillaModelo, setMascarillaModelo] = useState('');
  const [mascarillaFrecuencia, setMascarillaFrecuencia] = useState('');

  const [fuenteExposicion, setFuenteExposicion] = useState('');
  const [medidasControl, setMedidasControl] = useState('');

  const [archivoCovNombre, setArchivoCovNombre] = useState('');
  const [cargandoArchivoCov, setCargandoArchivoCov] = useState(false);
  const [errorArchivoCov, setErrorArchivoCov] = useState('');

  const [fotosGrafico, setFotosGrafico] = useState<FotoFichaCov[]>([]);
  const [subiendoFotoGrafico, setSubiendoFotoGrafico] = useState(false);
  const [errorFotoGrafico, setErrorFotoGrafico] = useState('');

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid, agente: agenteSlug });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    try {
      const data = await apiFetch<{
        agente: Agente;
        fechaCampo: string;
        codigoCadena: string;
        monitorista: { nombre: string } | null;
        trabajador: {
          personalId: string;
          dni: string;
          nombre: string;
          puesto: string | null;
          area: string | null;
        } | null;
      }>(`/monitoreo/gases/prefill?${qs}`);
      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
      if (data.monitorista?.nombre) setMonitoristaPrefill(data.monitorista.nombre);
      if (data.trabajador) {
        setPersonalId(data.trabajador.personalId);
        setDni(data.trabajador.dni);
        setNombre(data.trabajador.nombre);
        setPuesto(data.trabajador.puesto ?? '');
        setArea(data.trabajador.area ?? '');
        setErrorDni('');
        cachePersonal({
          id: data.trabajador.personalId,
          dni: data.trabajador.dni,
          nombres: data.trabajador.nombre,
          apellidos: '',
          cargo: data.trabajador.puesto,
          nombreCompleto: data.trabajador.nombre,
          puestoReal: data.trabajador.puesto,
          area: data.trabajador.area,
          proyectoId: pid,
        });
      } else if (dniVal?.trim()) {
        limpiarTrabajador();
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    } catch {
      if (!dniVal?.trim()) return;
      const cached = getPersonalCached(dniVal.trim());
      if (cached && cached.proyectoId === pid) {
        setPersonalId(cached.id);
        setDni(cached.dni);
        setNombre(cached.nombreCompleto ?? `${cached.nombres} ${cached.apellidos}`.trim());
        setPuesto(cached.puestoReal ?? cached.cargo ?? '');
        setArea(cached.area ?? '');
        setErrorDni('');
      } else {
        limpiarTrabajador();
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    }
  }, [limpiarTrabajador, agenteSlug]);

  const seleccionarTrabajador = useCallback((trabajador: DniTrabajadorResult) => {
    setPersonalId(trabajador.id);
    setDni(trabajador.dni);
    setNombre(`${trabajador.apellidos} ${trabajador.nombres}`.trim());
    setPuesto(trabajador.cargo ?? '');
    setArea(trabajador.area ?? '');
    setErrorDni('');
    cachePersonal({
      id: trabajador.id,
      dni: trabajador.dni,
      nombres: trabajador.nombres,
      apellidos: trabajador.apellidos,
      cargo: trabajador.cargo,
      nombreCompleto: `${trabajador.apellidos} ${trabajador.nombres}`.trim(),
      puestoReal: trabajador.cargo,
      area: trabajador.area,
      proyectoId,
    });
  }, [proyectoId]);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const ag = agentes.find((a) => a.nombre === (esCov ? 'COV' : 'Gases'));
        if (ag) setAgenteId(ag.id);
        if (proyectoIdParam) {
          if (offline) setProyectoId(proyectoIdParam);
          else await cargarPrefill(proyectoIdParam);
          void precargarRosterProyecto(
            proyectoIdParam,
            () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
            () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoIdParam}`),
          );
        }
      } catch (e) {
        setError(getErrorMessage(e, 'Error al cargar datos.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill, esCov]);

  const actualizarFilaAgente = (idx: number, campo: keyof FilaAgente, valor: string) => {
    setFilasAgentes((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const actualizarFilaTarea = (idx: number, campo: keyof FilaTarea, valor: string) => {
    setFilaTareas((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const cargarDatosEquipoCov = async (file: File) => {
    setErrorArchivoCov('');
    setCargandoArchivoCov(true);
    try {
      const contenido = await file.text();
      const datos = parsearCsvCov(contenido);
      if (datos.promedioTvoc !== null) {
        setFilasAgentes((prev) => {
          const next = [...prev];
          next[0] = {
            agenteEvaluado: next[0].agenteEvaluado.trim() || agenteEvaluadoDefault,
            resultado: `${datos.promedioTvoc!.toFixed(2)} ppm`,
          };
          return next;
        });
      }
      if (datos.horaInicio) setHoraMonitoreoInicio(datos.horaInicio);
      if (datos.horaFin) setHoraMonitoreoFin(datos.horaFin);
      if (datos.tiempoExposicion) setTiempoExposicion(datos.tiempoExposicion);
      setArchivoCovNombre(file.name);
    } catch (e) {
      setErrorArchivoCov(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally {
      setCargandoArchivoCov(false);
    }
  };

  const cargarFotosGrafico = useCallback(async (id: string) => {
    try {
      const lista = await apiFetch<FotoFichaCov[]>(`/monitoreo/fichas/${id}/fotos`);
      setFotosGrafico(lista);
    } catch {
      // si la ficha aún no existe o falla la carga, se deja la lista como está
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (fichaId) void cargarFotosGrafico(fichaId);
  }, [fichaId, cargarFotosGrafico]);

  const subirFotoGrafico = async (file: File) => {
    setErrorFotoGrafico('');
    if (!apiOnline) {
      setErrorFotoGrafico('Sin conexión: no se pueden subir capturas en este momento.');
      return;
    }
    setSubiendoFotoGrafico(true);
    try {
      const id = fichaId ?? (await guardarFichaBorrador());
      if (!id) return;
      const form = new FormData();
      form.append('foto', file);
      await apiFetch<FotoFichaCov>(`/monitoreo/fichas/${id}/fotos`, {
        method: 'POST',
        body: form,
        isFormData: true,
      });
      await cargarFotosGrafico(id);
    } catch (e) {
      setErrorFotoGrafico(getErrorMessage(e, 'No se pudo subir la imagen.'));
    } finally {
      setSubiendoFotoGrafico(false);
    }
  };

  const eliminarFotoGrafico = async (fotoId: string) => {
    if (!fichaId) return;
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos/${fotoId}`, { method: 'DELETE' });
      await cargarFotosGrafico(fichaId);
    } catch (e) {
      setErrorFotoGrafico(getErrorMessage(e, 'No se pudo eliminar la imagen.'));
    }
  };

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId,
    codigoCadena,
    proyectoId,
    personalId: personalId || undefined,
    equipoId,
    agenteId,
    fechaCampo,
    horaInicio,
    horaFin,
    dniEvaluado: dni,
    nombreEvaluado: nombre,
    puestoEvaluado: puesto,
    areaEvaluado: area,
    puntoMonitoreo: ubicacion || undefined,
    notasCampo: medidasControl || undefined,
    datosAgente: {
      empresa: EMPRESA_DEFAULT,
      monitorista: monitoristaNombre,
      ubicacion: ubicacion || undefined,
      horaMonitoreoInicio: horaMonitoreoInicio || undefined,
      horaMonitoreoFin: horaMonitoreoFin || undefined,
      tiempoExposicion: tiempoExposicion || undefined,
      filasAgentes: filasAgentes.map((f) => ({
        agenteEvaluado: f.agenteEvaluado.trim() || undefined,
        resultado: f.resultado.trim() || undefined,
      })),
      materialCompuesto: materialCompuesto || undefined,
      frecuenciaTiempoUso: frecuenciaTiempoUso || undefined,
      ubicacionMonitoreo: filaTareas[0]?.ubicacion.trim() || ubicacion || undefined,
      descripcionTareasMonitoreo: filaTareas[0]?.descripcion.trim() || undefined,
      duracionFrecuenciaTarea: filaTareas[0]?.duracion.trim() || undefined,
      filasCaracterizacion: filaTareas.map((f) => ({
        ubicacion: f.ubicacion.trim() || undefined,
        descripcion: f.descripcion.trim() || undefined,
        duracion: f.duracion.trim() || undefined,
      })),
      descripcionActividadesPuesto: descripcionActividadesPuesto || undefined,
      descripcionAreaZona: descripcionAreaZona || undefined,
      proteccionRespiratoria: {
        cuentaRespirador: cuentaRespirador === true,
        marcaModeloSerie: cuentaRespirador === true ? respiradorMarcaModelo || undefined : undefined,
        frecuenciaCambio: cuentaRespirador === true ? respiradorFrecuencia || undefined : undefined,
        cuentaFiltro: cuentaFiltro === true,
        filtroTipo: cuentaFiltro === true ? filtroTipo || undefined : undefined,
        filtroCodigo: cuentaFiltro === true ? filtroCodigo || undefined : undefined,
        filtroFrecuencia: cuentaFiltro === true ? filtroFrecuencia || undefined : undefined,
        cuentaMascarilla: cuentaMascarilla === true,
        mascarillaModelo: cuentaMascarilla === true ? mascarillaModelo || undefined : undefined,
        mascarillaFrecuencia: cuentaMascarilla === true ? mascarillaFrecuencia || undefined : undefined,
      },
      fuenteExposicion: fuenteExposicion || undefined,
      medidasControl: medidasControl || undefined,
      serieEquipo,
    },
  });

  const validarAntesDeGuardar = (accion: 'borrador' | 'firmas'): string | null => {
    if (!proyectoId) return 'Seleccione un proyecto.';
    if (!agenteId) {
      return esCov
        ? 'No se pudo cargar el agente COV. Recargue la página.'
        : 'No se pudo cargar el agente Gases. Recargue la página.';
    }
    if (!fechaCampo) return 'Indique la fecha de campo.';
    if (!equipoId) return 'Registre el detector de gases por número de serie.';
    if (accion === 'firmas') {
      if (!dni.trim()) return 'Ingrese el DNI del trabajador.';
      if (!nombre.trim()) return 'Busque y seleccione un trabajador válido por DNI.';
    }
    return null;
  };

  const guardarFichaBorrador = async (): Promise<string | null> => {
    const validacion = validarAntesDeGuardar('borrador');
    if (validacion) {
      setError(validacion);
      return null;
    }
    setError('');
    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/gases',
        { method: 'POST', body: buildPayload('borrador') },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      return res.fichaId;
    } catch (e) {
      setError(getErrorMessage(e, 'Error al guardar.'));
      return null;
    }
  };

  const guardar = async (accion: 'borrador' | 'firmas') => {
    const validacion = validarAntesDeGuardar(accion);
    if (validacion) {
      setError(validacion);
      return;
    }
    setError('');

    if (!apiOnline) {
      if (!dni.trim()) {
        setError('Ingrese el DNI del trabajador antes de guardar sin conexión.');
        return;
      }
      guardarFichaPendiente(construirFichaOfflinePendiente(buildPayload(accion)));
      setGuardadoOffline(true);
      setTimeout(() => setGuardadoOffline(false), 8000);
      return;
    }

    setGuardando(true);
    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/gases',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
    } catch (e) {
      setError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20 text-gray-400">
        <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando formulario...
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              COV&apos;s y Gases — Lectura directa
            </h1>
            <p className="text-[12px] text-gray-500 mt-1">
              Código de evaluación:{' '}
              <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
            </p>
          </div>
          <span
            className={`text-[10px] font-medium px-2.5 py-1 rounded-full shrink-0 ${
              apiOnline
                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
            }`}
          >
            ● {apiOnline ? 'En línea' : 'Sin conexión — guardado local'}
          </span>
        </div>
        <div className="pt-2 border-t border-black/[0.06] space-y-3">
          <div>
            <label className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 block mb-1">
              Proyecto
            </label>
            <select
              value={proyectoId}
              onChange={(e) => {
                const nextId = e.target.value;
                setProyectoId(nextId);
                if (nextId) void cargarPrefill(nextId, dni);
                else setCodigoCadena('');
                if (nextId) {
                  void precargarRosterProyecto(
                    nextId,
                    () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${nextId}`),
                    () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${nextId}`),
                  );
                }
              }}
              className={inputCls}
            >
              <option value="">Seleccione…</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} — {p.nombre}
                </option>
              ))}
            </select>
          </div>
          {proyectoId ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura />
          ) : null}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[12px] text-red-600">{error}</div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos del colaborador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Empresa</label>
            <input readOnly value={EMPRESA_DEFAULT} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <NombreTrabajadorBuscador
              proyectoId={proyectoId}
              nombre={nombre}
              onNombreChange={setNombre}
              onSeleccionar={seleccionarTrabajador}
              onLimpiar={limpiarTrabajador}
              errorNombre={errorDni}
              roster={getRosterProyectoCached(proyectoId)}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">DNI</label>
            <input readOnly value={dni} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Puesto</label>
            <input readOnly value={puesto} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área</label>
            <input readOnly value={area} className={inputReadonly} />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona donde labora</label>
            <input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Horario inicio</label>
            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Horario fin</label>
            <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo y medición</h2>
        <EquipoSelector
          titulo="Detector de gases"
          requerido
          proyectoId={proyectoId}
          filtroTipo="gas"
          value={equipoId}
          error={errorEquipo}
          onChange={(eq) => {
            setEquipoId(eq?.id ?? '');
            setSerieEquipo(eq?.numeroSerie ?? '');
            setErrorEquipo('');
          }}
        />
        {esCov && (
          <div className="rounded-lg border border-dashed border-[#185FA5]/40 bg-[#185FA5]/5 p-3 space-y-2">
            <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
              Cargar datos de equipo (CSV del datalogger COV)
            </label>
            <input
              type="file"
              accept=".csv,.txt"
              disabled={cargandoArchivoCov}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void cargarDatosEquipoCov(file);
                e.target.value = '';
              }}
              className="block w-full text-[11px] text-gray-600 dark:text-gray-300"
            />
            {cargandoArchivoCov && <p className="text-[10px] text-gray-400">Leyendo archivo…</p>}
            {archivoCovNombre && !errorArchivoCov && (
              <p className="text-[10px] text-green-600">
                ✓ Datos cargados desde {archivoCovNombre}. Resultado, horario y tiempo de exposición se
                completaron automáticamente; puede ajustarlos si lo necesita.
              </p>
            )}
            {errorArchivoCov && <p className="text-[10px] text-red-600">{errorArchivoCov}</p>}
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio monitoreo</label>
            <input type="time" value={horaMonitoreoInicio} onChange={(e) => setHoraMonitoreoInicio(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin monitoreo</label>
            <input type="time" value={horaMonitoreoFin} onChange={(e) => setHoraMonitoreoFin(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo de exposición</label>
            <input value={tiempoExposicion} onChange={(e) => setTiempoExposicion(e.target.value)} placeholder="Ej. 15 min" className={inputCls} />
          </div>
        </div>
        <div className="overflow-x-auto pt-2">
          <table className="w-full min-w-[480px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08]">Agente evaluado</th>
                <th className="p-2 border border-black/[0.08]">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {filasAgentes.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">{idx + 1}</td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.agenteEvaluado}
                      onChange={(e) => actualizarFilaAgente(idx, 'agenteEvaluado', e.target.value)}
                      placeholder={idx === 0 ? agenteEvaluadoDefault : ''}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.resultado}
                      onChange={(e) => actualizarFilaAgente(idx, 'resultado', e.target.value)}
                      placeholder="Ej. NO: 0.0 ppm"
                      className={inputCls}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Material o compuesto evaluado</label>
            <input value={materialCompuesto} onChange={(e) => setMaterialCompuesto(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia y tiempo de uso</label>
            <input value={frecuenciaTiempoUso} onChange={(e) => setFrecuenciaTiempoUso(e.target.value)} className={inputCls} />
          </div>
        </div>
      </section>

      {esCov && (
        <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">
            Capturas del gráfico de datos (imágenes)
          </h2>
          <p className="text-[11px] text-gray-500">
            Suba capturas de pantalla del gráfico generado por el software del datalogger. Quedarán
            guardadas junto con la ficha y visibles al consultarla.
          </p>
          <div className="rounded-lg border border-dashed border-[#185FA5]/40 bg-[#185FA5]/5 p-3 space-y-2">
            <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
              Subir imagen o captura
            </label>
            <input
              type="file"
              accept="image/png,image/jpeg"
              disabled={subiendoFotoGrafico}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void subirFotoGrafico(file);
                e.target.value = '';
              }}
              className="block w-full text-[11px] text-gray-600 dark:text-gray-300 disabled:opacity-50"
            />
            {subiendoFotoGrafico && (
              <p className="text-[10px] text-gray-400">
                {fichaId ? 'Subiendo imagen…' : 'Guardando ficha y subiendo imagen…'}
              </p>
            )}
            {errorFotoGrafico && <p className="text-[10px] text-red-600">{errorFotoGrafico}</p>}
          </div>
          {fotosGrafico.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
              {fotosGrafico.map((foto) => (
                <div
                  key={foto.id}
                  className="relative group rounded-lg border border-black/[0.08] dark:border-white/10 overflow-hidden bg-gray-50 dark:bg-[#0a1828]/60"
                >
                  <a href={urlFotoGrafico(foto.fotoUrl) ?? '#'} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={urlFotoGrafico(foto.fotoUrl) ?? ''}
                      alt={foto.fotoNombre ?? 'Captura del gráfico'}
                      className="w-full h-28 object-cover"
                    />
                  </a>
                  <button
                    type="button"
                    onClick={() => void eliminarFotoGrafico(foto.id)}
                    className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Eliminar"
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {fichaId && fotosGrafico.length === 0 && !subiendoFotoGrafico && (
            <p className="text-[10px] text-gray-400 flex items-center gap-1">
              <IconPhoto size={13} /> Aún no se subieron capturas.
            </p>
          )}
        </section>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tareas y área de trabajo</h2>
        <div className="overflow-x-auto pt-2">
          <table className="w-full min-w-[700px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08] min-w-[180px]">Ubicación</th>
                <th className="p-2 border border-black/[0.08] min-w-[300px]">Descripción de tareas</th>
                <th className="p-2 border border-black/[0.08] min-w-[150px]">Duración y frecuencia</th>
              </tr>
            </thead>
            <tbody>
              {filaTareas.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">{idx + 1}</td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.ubicacion}
                      onChange={(e) => actualizarFilaTarea(idx, 'ubicacion', e.target.value)}
                      placeholder="Zona de monitoreo"
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <textarea
                      value={fila.descripcion}
                      onChange={(e) => actualizarFilaTarea(idx, 'descripcion', e.target.value)}
                      placeholder="Descripción de tareas del puesto durante monitoreo"
                      rows={1}
                      className={inputCls + ' resize-none'}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.duracion}
                      onChange={(e) => actualizarFilaTarea(idx, 'duracion', e.target.value)}
                      placeholder="Ej. 8 horas diarias"
                      className={inputCls}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción general de actividades del puesto</label>
          <textarea value={descripcionActividadesPuesto} onChange={(e) => setDescripcionActividadesPuesto(e.target.value)} rows={2} className={inputCls} />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción del área o zona de trabajo</label>
          <textarea value={descripcionAreaZona} onChange={(e) => setDescripcionAreaZona(e.target.value)} rows={2} className={inputCls} />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Protección respiratoria</h2>
        <div className="space-y-3 pb-3 border-b border-black/[0.06]">
          <p className="text-[11px] text-gray-600">Cuenta con respirador media cara y/o full face</p>
          <SiNoOpciones groupName="respirador" valor={cuentaRespirador} onChange={setCuentaRespirador} />
          {cuentaRespirador === true && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-1 border-l-2 border-[#185FA5]/30">
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Marca / modelo / N° serie</label>
                <input value={respiradorMarcaModelo} onChange={(e) => setRespiradorMarcaModelo(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de cambio</label>
                <input value={respiradorFrecuencia} onChange={(e) => setRespiradorFrecuencia(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
        </div>
        <div className="space-y-3 pb-3 border-b border-black/[0.06]">
          <p className="text-[11px] text-gray-600">Filtro(s) o cartucho(s)</p>
          <SiNoOpciones groupName="filtro" valor={cuentaFiltro} onChange={setCuentaFiltro} />
          {cuentaFiltro === true && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-1 border-l-2 border-[#185FA5]/30">
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Tipo</label>
                <input value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Código</label>
                <input value={filtroCodigo} onChange={(e) => setFiltroCodigo(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de cambio</label>
                <input value={filtroFrecuencia} onChange={(e) => setFiltroFrecuencia(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
        </div>
        <div className="space-y-3">
          <p className="text-[11px] text-gray-600">Cuenta y usa mascarilla</p>
          <SiNoOpciones groupName="mascarilla" valor={cuentaMascarilla} onChange={setCuentaMascarilla} />
          {cuentaMascarilla === true && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-1 border-l-2 border-[#185FA5]/30">
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Modelo</label>
                <input value={mascarillaModelo} onChange={(e) => setMascarillaModelo(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de cambio</label>
                <input value={mascarillaFrecuencia} onChange={(e) => setMascarillaFrecuencia(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Exposición y controles</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Fuente de exposición</label>
          <textarea value={fuenteExposicion} onChange={(e) => setFuenteExposicion(e.target.value)} rows={2} className={inputCls} />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Medidas de control / observaciones</label>
          <textarea value={medidasControl} onChange={(e) => setMedidasControl(e.target.value)} rows={2} className={inputCls} />
        </div>
      </section>

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará automáticamente cuando haya conexión. Luego complete las firmas en{' '}
            <Link href="/campo/firmas-pendientes" className="underline font-semibold">
              Firmas pendientes
            </Link>
            .
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-3 justify-end pb-8">
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('borrador')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[12px] font-medium border border-black/[0.1] dark:border-white/[0.1] hover:bg-gray-50 dark:hover:bg-white/[0.04] disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[12px] font-medium bg-[#185FA5] text-white hover:bg-[#134a82] disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
          Guardar y firmar
        </button>
      </div>
    </div>
  );
}
