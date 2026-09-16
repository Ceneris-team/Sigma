'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconLoader2, IconPhoto, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { notificarFichaRegistrada } from '@/modules/espacios/notificar-ficha';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from './EquipoSelector';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from './NombreTrabajadorBuscador';
import { cachePersonal, cargarCatalogosCampo, type EquipoProyectoCache, fileABase64, getPersonalCached, getRosterProyectoCached, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from './useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from './ErrorFichaModal';
import { usePreguntaFirmasBorrador } from './usePreguntaFirmasBorrador';
import { EppDinamico, eppInicial } from './EppDinamico';
import {
  derivarProteccionRespiratoria,
  migrarSeleccionRespiratoriaLegacy,
  normalizarOtrosEpp,
  normalizarSeleccionEpp,
  resolverLabelsEpp,
  type DetalleProteccionResp,
  type EppFichaValor,
} from '../epp-dinamico.config';
import { parsearCsvCov, type PuntoSerieTemporal } from '../cov-data.parser';
import { parsearCsvGases, type GasesDatosExtraidos, type SerieGas } from '../gases-data.parser';
import { GraficaGasCard } from './GraficaGasCard';
import { ComparativaJornadasGases } from './ComparativaJornadasGases';
import {
  fechasDeDispositivo,
  parsearXlsxGases,
  resumirLecturasGases,
  TODOS_LOS_DISPOSITIVOS,
  type GasesXlsxLecturas,
} from '../gases-xlsx.parser';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';
import { nuevoId } from '@/lib/uuid';

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';

// Campos completados desde el archivo del equipo: en verde y bloqueados, para
// que el dato del instrumento no se altere a mano.
const inputImportado =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-green-500/40 bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-200 font-medium outline-none cursor-default';

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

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

export function GasesCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const editandoBorrador = !!searchParams.get('ficha_id');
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
  const guardandoRef = useRef(false); // guard síncrono anti doble-envío (evita fichas duplicadas)
  const { mostrarErrorValidacion, mostrarError, cerrarError, modalError } = useErrorFichaModal();
  const [fichaId, _setFichaId] = useState<string | undefined>();
  const fichaIdRef = useRef<string | undefined>(undefined);
  const setFichaId = (id: string | undefined) => {
    fichaIdRef.current = id;
    _setFichaId(id);
  };
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);
  const { preguntarFirmasBorrador, modalFirmasBorrador } = usePreguntaFirmasBorrador();
  const { iniciarGuardadoOffline, modalOffline } = useGuardadoOfflineConFirmas();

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

  // EPP dinámico (mismo componente/estructura que el resto de agentes químicos).
  const agenteNombreEpp = esCov ? 'COV' : 'Gases';
  const [epp, setEpp] = useState<EppFichaValor | null>(() =>
    eppInicial(agenteNombreEpp, 'trabajador'),
  );

  const [fuenteExposicion, setFuenteExposicion] = useState('');
  const [medidasControl, setMedidasControl] = useState('');

  const [archivoCovNombre, setArchivoCovNombre] = useState('');
  const [cargandoArchivoCov, setCargandoArchivoCov] = useState(false);
  const [errorArchivoCov, setErrorArchivoCov] = useState('');

  const [archivoGasesNombre, setArchivoGasesNombre] = useState('');
  const [cargandoArchivoGases, setCargandoArchivoGases] = useState(false);
  const [errorArchivoGases, setErrorArchivoGases] = useState('');
  // El Excel de la plataforma del multigas trae varios equipos y días en un
  // mismo archivo; se guardan las lecturas para que el usuario pueda cambiar
  // el equipo/fecha sin volver a cargar el archivo.
  const [lecturasXlsx, setLecturasXlsx] = useState<GasesXlsxLecturas | null>(null);
  const [xlsxDispositivo, setXlsxDispositivo] = useState('');
  const [xlsxFecha, setXlsxFecha] = useState('');

  // Nombre del archivo del equipo del que salieron los datos (CSV/Excel de
  // gases o CSV de COV). Mientras exista, horario, tiempo de exposición y la
  // tabla de agentes quedan en verde y bloqueados.
  const archivoDatosNombre = esCov ? archivoCovNombre : archivoGasesNombre;
  const datosImportados = archivoDatosNombre !== '';
  const quitarArchivoDatos = () => {
    if (esCov) {
      setArchivoCovNombre('');
    } else {
      setArchivoGasesNombre('');
      setLecturasXlsx(null);
      setXlsxDispositivo('');
      setXlsxFecha('');
    }
  };

  const [serieTemporal, setSerieTemporal] = useState<PuntoSerieTemporal[]>([]);
  const [serieTemporalUnidad, setSerieTemporalUnidad] = useState('ppm');
  const [serieTemporalNombre, setSerieTemporalNombre] = useState('TVOC');
  // Series de todos los gases del archivo (una gráfica por gas). `serieTemporal`
  // sigue siendo la del gas principal, que es la que se guarda para el PDF.
  const [seriesGases, setSeriesGases] = useState<SerieGas[]>([]);
  const [incluirGraficaPdf, setIncluirGraficaPdf] = useState(false);
  const graficaRef = useRef<HTMLDivElement>(null);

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
          // Al editar un borrador, `useCargarBorrador` rehidrata la ficha; no
          // ejecutamos prefill para no pisar fecha/código/trabajador guardados.
          if (offline || editandoBorrador) setProyectoId(proyectoIdParam);
          else await cargarPrefill(proyectoIdParam);
          void precargarRosterProyecto(
            proyectoIdParam,
            () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
            () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoIdParam}`),
          );
        }
      } catch (e) {
        mostrarError(getErrorMessage(e, 'Error al cargar datos.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill, esCov, editandoBorrador]);

  // Edición de borrador: rehidrata el formulario con la ficha guardada y fija
  // `fichaId` para que "Guardar borrador" actualice en vez de crear otra.
  useCargarBorrador((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const d = f.datosAgente ?? {};
    setFichaId(f.id);
    if (f.codigoCadena) setCodigoCadena(f.codigoCadena);
    if (f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio) || '07:00');
    setHoraFin(hhmm(f.horaFin) || '19:00');
    setDni(f.dniEvaluado ?? '');
    setNombre(f.nombreEvaluado ?? '');
    setPuesto(f.puestoEvaluado ?? '');
    setArea(f.areaEvaluado ?? '');
    setPersonalId(f.personalId ?? '');
    setEquipoId(f.equipoId ?? '');
    setSerieEquipo(str(d.serieEquipo));
    if (str(d.monitorista)) setMonitoristaPrefill(str(d.monitorista));
    setUbicacion(str(d.ubicacion) || (f.puntoMonitoreo ?? ''));
    setHoraMonitoreoInicio(str(d.horaMonitoreoInicio));
    setHoraMonitoreoFin(str(d.horaMonitoreoFin));
    setTiempoExposicion(str(d.tiempoExposicion));
    // Si el borrador se llenó desde un archivo, se conserva el bloqueo en verde.
    if (str(d.archivoDatosNombre)) {
      if (esCov) setArchivoCovNombre(str(d.archivoDatosNombre));
      else setArchivoGasesNombre(str(d.archivoDatosNombre));
    }
    setMaterialCompuesto(str(d.materialCompuesto));
    setFrecuenciaTiempoUso(str(d.frecuenciaTiempoUso));
    setDescripcionActividadesPuesto(str(d.descripcionActividadesPuesto));
    setDescripcionAreaZona(str(d.descripcionAreaZona));
    setFuenteExposicion(str(d.fuenteExposicion));
    setMedidasControl(str(d.medidasControl) || (f.notasCampo ?? ''));

    const agentesGuardados = Array.isArray(d.filasAgentes) ? (d.filasAgentes as Array<Record<string, unknown>>) : [];
    if (agentesGuardados.length) {
      const base = filasAgenteVacias();
      agentesGuardados.forEach((row, i) => {
        if (i < base.length) base[i] = { agenteEvaluado: str(row.agenteEvaluado), resultado: str(row.resultado) };
      });
      setFilasAgentes(base);
    }

    const tareasGuardadas = Array.isArray(d.filasCaracterizacion) ? (d.filasCaracterizacion as Array<Record<string, unknown>>) : [];
    if (tareasGuardadas.length) {
      const base = filasTareasVacias();
      tareasGuardadas.forEach((row, i) => {
        if (i < base.length) base[i] = { ubicacion: str(row.ubicacion), descripcion: str(row.descripcion), duracion: str(row.duracion) };
      });
      setFilaTareas(base);
    }

    const eppGuardado = d.epp as { seleccion?: unknown; otros?: unknown; detalles?: unknown; otrosDetalles?: unknown } | undefined;
    if (eppGuardado?.seleccion && typeof eppGuardado.seleccion === 'object') {
      const selNorm = normalizarSeleccionEpp(eppGuardado.seleccion);
      const detallesRaw = (eppGuardado.detalles && typeof eppGuardado.detalles === 'object'
        ? eppGuardado.detalles
        : {}) as Record<string, DetalleProteccionResp>;
      const respItems = selNorm.respiratoria ?? [];
      const { seleccion: respMigrado, detalles: detMigrado } =
        migrarSeleccionRespiratoriaLegacy(respItems, detallesRaw);
      const otrosDetRaw = (eppGuardado.otrosDetalles && typeof eppGuardado.otrosDetalles === 'object'
        ? eppGuardado.otrosDetalles
        : undefined) as Record<string, DetalleProteccionResp> | undefined;
      setEpp({
        seleccion: { ...selNorm, ...(respMigrado.length ? { respiratoria: respMigrado } : {}) },
        otros: normalizarOtrosEpp(eppGuardado.otros),
        detalles: Object.keys(detMigrado).length ? detMigrado : undefined,
        otrosDetalles: otrosDetRaw,
      });
    }

    if (Array.isArray(d.serieTemporal)) setSerieTemporal(d.serieTemporal as PuntoSerieTemporal[]);
    if (str(d.serieTemporalUnidad)) setSerieTemporalUnidad(str(d.serieTemporalUnidad));
    if (str(d.serieTemporalNombre)) setSerieTemporalNombre(str(d.serieTemporalNombre));
    if (Array.isArray(d.seriesGases) && d.seriesGases.length > 0) {
      setSeriesGases(d.seriesGases as SerieGas[]);
    } else if (Array.isArray(d.serieTemporal) && d.serieTemporal.length > 0) {
      // Borradores anteriores solo guardaban la serie del gas principal.
      setSeriesGases([
        {
          nombre: str(d.serieTemporalNombre) || 'Gas',
          unidad: str(d.serieTemporalUnidad) || 'ppm',
          puntos: d.serieTemporal as PuntoSerieTemporal[],
        },
      ]);
    }
    if (typeof d.incluirGraficaPdf === 'boolean') setIncluirGraficaPdf(d.incluirGraficaPdf);
  });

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
      setSerieTemporal(datos.serieTemporal);
      setSerieTemporalUnidad('ppm');
      setSerieTemporalNombre('TVOC');
      setSeriesGases(
        datos.serieTemporal.length > 0 ? [{ nombre: 'TVOC', unidad: 'ppm', puntos: datos.serieTemporal }] : [],
      );
      setArchivoCovNombre(file.name);
    } catch (e) {
      setErrorArchivoCov(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally {
      setCargandoArchivoCov(false);
    }
  };

  const aplicarDatosGases = (datos: GasesDatosExtraidos) => {
    // Convención de la tabla: agente = "Gases" y el gas va en el resultado
    // (mismo formato que el placeholder "Ej. NO: 0.0 ppm"). Para O2 el dato
    // crítico es la deficiencia, así que se agrega el mínimo registrado.
    setFilasAgentes(
      datos.gases.map((g) => ({
        agenteEvaluado: agenteEvaluadoDefault,
        resultado:
          g.nombre === 'O2'
            ? `${g.nombre}: ${g.promedio.toFixed(2)} ${g.unidad} (mín ${g.minimo.toFixed(2)})`
            : `${g.nombre}: ${g.promedio.toFixed(2)} ${g.unidad}`,
      })),
    );
    if (datos.horaInicio) setHoraMonitoreoInicio(datos.horaInicio);
    if (datos.horaFin) setHoraMonitoreoFin(datos.horaFin);
    if (datos.tiempoExposicion) setTiempoExposicion(datos.tiempoExposicion);
    setSerieTemporal(datos.serieTemporal);
    setSerieTemporalUnidad(datos.gases.find((g) => g.nombre === datos.serieTemporalNombre)?.unidad ?? 'ppm');
    setSerieTemporalNombre(datos.serieTemporalNombre ?? 'Gas');
    setSeriesGases(datos.series.filter((s) => s.puntos.length > 0));
  };

  /** Resume las lecturas del Excel para un equipo/fecha y las vuelca en la ficha. */
  const aplicarLecturasXlsx = (lecturas: GasesXlsxLecturas, dispositivo: string, fecha: string) => {
    setErrorArchivoGases('');
    try {
      aplicarDatosGases(resumirLecturasGases(lecturas.lecturas, dispositivo, fecha));
      setXlsxDispositivo(dispositivo);
      setXlsxFecha(fecha);
      if (!fechaCampo) setFechaCampo(fecha);
    } catch (e) {
      setErrorArchivoGases(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    }
  };

  const cargarDatosEquipoGases = async (file: File) => {
    setErrorArchivoGases('');
    setCargandoArchivoGases(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (ext === 'xlsx' || ext === 'xls') {
        const lecturas = parsearXlsxGases(await file.arrayBuffer());
        // Equipo: el que coincide con la serie del equipo elegido en la ficha; si
        // no, todos los del archivo. Fecha: la de la ficha si tiene lecturas; si
        // no, el día con más lecturas.
        const dispositivo =
          lecturas.dispositivos.find((d) => serieEquipo && d.id === serieEquipo.trim())?.id ??
          TODOS_LOS_DISPOSITIVOS;
        const fechas = fechasDeDispositivo(lecturas.lecturas, dispositivo);
        const fecha =
          fechas.find((f) => f.fecha === fechaCampo)?.fecha ??
          fechas.reduce((mejor, f) => (f.total > mejor.total ? f : mejor)).fecha;
        setLecturasXlsx(lecturas);
        aplicarLecturasXlsx(lecturas, dispositivo, fecha);
      } else {
        setLecturasXlsx(null);
        setXlsxDispositivo('');
        setXlsxFecha('');
        aplicarDatosGases(parsearCsvGases(await file.text()));
      }
      setArchivoGasesNombre(file.name);
    } catch (e) {
      setErrorArchivoGases(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally {
      setCargandoArchivoGases(false);
    }
  };

  const fechasXlsx = useMemo(
    () => (lecturasXlsx ? fechasDeDispositivo(lecturasXlsx.lecturas, xlsxDispositivo) : []),
    [lecturasXlsx, xlsxDispositivo],
  );

  const capturarGraficaBase64 = async (): Promise<string | undefined> => {
    const container = graficaRef.current;
    if (!container) return undefined;
    const svgEl = container.querySelector('svg');
    if (!svgEl) return undefined;
    const clone = svgEl.cloneNode(true) as SVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const { width, height } = svgEl.getBoundingClientRect();
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.width = width * 2;
      img.height = height * 2;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.fillStyle = '#0e1c2f';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').split(',')[1];
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId: fichaIdRef.current,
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
      archivoDatosNombre: archivoDatosNombre || undefined,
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
      // EPP dinámico (catálogo con checkboxes + subcampos). `labels` permite al PDF
      // mostrar el nombre del producto sin depender del catálogo del frontend.
      epp: epp
        ? { seleccion: epp.seleccion, otros: epp.otros, detalles: epp.detalles, otrosDetalles: epp.otrosDetalles, labels: resolverLabelsEpp(epp.seleccion, epp.otros) }
        : undefined,
      // Compatibilidad hacia atrás: el PDF actual lee `proteccionRespiratoria`.
      proteccionRespiratoria: derivarProteccionRespiratoria(epp),
      fuenteExposicion: fuenteExposicion || undefined,
      medidasControl: medidasControl || undefined,
      serieEquipo,
      serieTemporal: serieTemporal.length > 0 ? serieTemporal : undefined,
      serieTemporalUnidad,
      serieTemporalNombre,
      seriesGases: seriesGases.length > 0 ? seriesGases : undefined,
      incluirGraficaPdf,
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

  // --- Prueba de evidencia de software de Blaze ---
  const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
  interface ImagenLocal { id: string; file: File; previewUrl: string }
  interface FotoServidor { id: string; fotoUrl: string; fotoNombre: string | null; orden: number; createdAt: string }
  const [imagenesLocales, setImagenesLocales] = useState<ImagenLocal[]>([]);
  const [fotosServidor, setFotosServidor] = useState<FotoServidor[]>([]);
  const [subiendoBlaze, setSubiendoBlaze] = useState(false);
  const [errorBlaze, setErrorBlaze] = useState('');
  const imagenesLocalesRef = useRef<ImagenLocal[]>([]);

  const urlFoto = (path: string | null | undefined) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return `${API_URL}${path}`;
  };

  const agregarImagenesBlaze = (files: FileList) => {
    const nuevas: ImagenLocal[] = Array.from(files).map((file) => ({
      id: nuevoId(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImagenesLocales((prev) => {
      const next = [...prev, ...nuevas];
      imagenesLocalesRef.current = next;
      return next;
    });
  };

  const eliminarImagenLocal = (id: string) => {
    setImagenesLocales((prev) => {
      const img = prev.find((i) => i.id === id);
      if (img) URL.revokeObjectURL(img.previewUrl);
      const next = prev.filter((i) => i.id !== id);
      imagenesLocalesRef.current = next;
      return next;
    });
  };

  const eliminarFotoServidor = async (fotoId: string) => {
    if (!fichaId) return;
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos/${fotoId}`, { method: 'DELETE' });
      setFotosServidor((prev) => prev.filter((f) => f.id !== fotoId));
    } catch (e) {
      setErrorBlaze(getErrorMessage(e, 'No se pudo eliminar la imagen.'));
    }
  };

  const subirImagenesPendientes = async (id: string) => {
    const pendientes = imagenesLocalesRef.current;
    if (pendientes.length === 0) return;
    for (const img of pendientes) {
      const form = new FormData();
      form.append('foto', img.file);
      await apiFetch(`/monitoreo/fichas/${id}/fotos`, {
        method: 'POST',
        body: form,
        isFormData: true,
      });
      URL.revokeObjectURL(img.previewUrl);
    }
    setImagenesLocales([]);
    imagenesLocalesRef.current = [];
    const lista = await apiFetch<FotoServidor[]>(`/monitoreo/fichas/${id}/fotos`);
    setFotosServidor(lista);
  };

  useEffect(() => {
    if (!fichaId) return;
    void (async () => {
      try {
        const lista = await apiFetch<FotoServidor[]>(`/monitoreo/fichas/${fichaId}/fotos`);
        setFotosServidor(lista);
      } catch { /* ignore */ }
      if (imagenesLocalesRef.current.length > 0) {
        setSubiendoBlaze(true);
        try {
          await subirImagenesPendientes(fichaId);
        } catch (e) {
          setErrorBlaze(getErrorMessage(e, 'Error al subir imágenes pendientes.'));
        } finally {
          setSubiendoBlaze(false);
        }
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaId]);

  const guardar = async (accion: 'borrador' | 'firmas') => {
    const validacion = validarAntesDeGuardar(accion);
    if (validacion) {
      mostrarErrorValidacion(validacion);
      return;
    }
    cerrarError();
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    setGuardando(true);

    if (!apiOnline) {
      if (!dni.trim()) {
        mostrarErrorValidacion('Ingrese el DNI del trabajador antes de guardar sin conexión.');
        setGuardando(false); guardandoRef.current = false;
        return;
      }
      const fotos = await Promise.all(
        imagenesLocalesRef.current.map(async (img) => ({
          nombre: img.file.name,
          base64: await fileABase64(img.file),
        })),
      );
      const payloadOffline = buildPayload(accion);
      if (incluirGraficaPdf && serieTemporal.length > 0) {
        const b64 = await capturarGraficaBase64();
        if (b64) (payloadOffline.datosAgente as Record<string, unknown>).graficaBase64 = b64;
      }
      setGuardadoOffline(true);
      setGuardando(false); guardandoRef.current = false;
      iniciarGuardadoOffline(payloadOffline, '/monitoreo/fichas/gases', fotos);
      return;
    }

    try {
      const payload = buildPayload(accion);
      if (incluirGraficaPdf && serieTemporal.length > 0) {
        const b64 = await capturarGraficaBase64();
        if (b64) (payload.datosAgente as Record<string, unknown>).graficaBase64 = b64;
      }
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/gases',
        { method: 'POST', body: payload },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      void notificarFichaRegistrada('Gases');
      if (imagenesLocalesRef.current.length > 0) {
        subirImagenesPendientes(res.fichaId).catch(() => { /* se maneja en errorBlaze */ });
      }
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false); guardandoRef.current = false;
    }
  };

  // Gráficas: el gas principal (el que se guarda para el PDF) va primero.
  const seriesOrdenadas = useMemo(() => {
    const idx = seriesGases.findIndex((s) => s.nombre === serieTemporalNombre);
    if (idx <= 0) return seriesGases;
    return [seriesGases[idx], ...seriesGases.slice(0, idx), ...seriesGases.slice(idx + 1)];
  }, [seriesGases, serieTemporalNombre]);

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

      {modalError}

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
                completaron automáticamente y quedan bloqueados (en verde).{' '}
                <button type="button" onClick={quitarArchivoDatos} className="underline text-gray-500 hover:text-gray-700">
                  Quitar archivo y editar manualmente
                </button>
              </p>
            )}
            {errorArchivoCov && <p className="text-[10px] text-red-600">{errorArchivoCov}</p>}
          </div>
        )}
        {!esCov && (
          <div className="rounded-lg border border-dashed border-[#185FA5]/40 bg-[#185FA5]/5 p-3 space-y-2">
            <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
              Cargar datos de equipo (CSV o Excel del detector multigas)
            </label>
            <input
              type="file"
              accept=".csv,.txt,.xlsx,.xls"
              disabled={cargandoArchivoGases}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void cargarDatosEquipoGases(file);
                e.target.value = '';
              }}
              className="block w-full text-[11px] text-gray-600 dark:text-gray-300"
            />
            {cargandoArchivoGases && <p className="text-[10px] text-gray-400">Leyendo archivo…</p>}
            {lecturasXlsx && (lecturasXlsx.dispositivos.length > 1 || fechasXlsx.length > 1) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10.5px] text-gray-500 block mb-1">Equipo (Device ID) del archivo</label>
                  <select
                    value={xlsxDispositivo}
                    onChange={(e) => {
                      const dispositivo = e.target.value;
                      const fechas = fechasDeDispositivo(lecturasXlsx.lecturas, dispositivo);
                      const fecha =
                        fechas.find((f) => f.fecha === xlsxFecha)?.fecha ??
                        fechas.reduce((mejor, f) => (f.total > mejor.total ? f : mejor)).fecha;
                      aplicarLecturasXlsx(lecturasXlsx, dispositivo, fecha);
                    }}
                    className={inputCls}
                  >
                    <option value={TODOS_LOS_DISPOSITIVOS}>
                      Todos los equipos ({lecturasXlsx.lecturas.length} lecturas)
                    </option>
                    {lecturasXlsx.dispositivos.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.id}
                        {d.usuario ? ` · ${d.usuario}` : ''} ({d.total} lecturas)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de las lecturas</label>
                  <select
                    value={xlsxFecha}
                    onChange={(e) => aplicarLecturasXlsx(lecturasXlsx, xlsxDispositivo, e.target.value)}
                    className={inputCls}
                  >
                    {fechasXlsx.map((f) => (
                      <option key={f.fecha} value={f.fecha}>
                        {f.fecha} ({f.total} lecturas)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            {archivoGasesNombre && !errorArchivoGases && (
              <p className="text-[10px] text-green-600">
                ✓ Datos cargados desde {archivoGasesNombre}. La tabla de agentes evaluados, el horario
                y el tiempo de exposición se completaron automáticamente y quedan bloqueados (en verde).{' '}
                <button type="button" onClick={quitarArchivoDatos} className="underline text-gray-500 hover:text-gray-700">
                  Quitar archivo y editar manualmente
                </button>
              </p>
            )}
            {errorArchivoGases && <p className="text-[10px] text-red-600">{errorArchivoGases}</p>}
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio monitoreo</label>
            <input
              type="time"
              value={horaMonitoreoInicio}
              onChange={(e) => setHoraMonitoreoInicio(e.target.value)}
              readOnly={datosImportados}
              className={datosImportados ? inputImportado : inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin monitoreo</label>
            <input
              type="time"
              value={horaMonitoreoFin}
              onChange={(e) => setHoraMonitoreoFin(e.target.value)}
              readOnly={datosImportados}
              className={datosImportados ? inputImportado : inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo de exposición</label>
            <input
              value={tiempoExposicion}
              onChange={(e) => setTiempoExposicion(e.target.value)}
              placeholder="Ej. 15 min"
              readOnly={datosImportados}
              className={datosImportados ? inputImportado : inputCls}
            />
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
              {filasAgentes.map((fila, idx) => {
                // Gases: el archivo genera todas las filas. COV: solo el
                // resultado de la primera fila (TVOC promedio).
                const agenteImportado = datosImportados && !esCov;
                const resultadoImportado = datosImportados && (!esCov || idx === 0);
                return (
                  <tr key={idx}>
                    <td className="p-2 border border-black/[0.08] text-center font-semibold">{idx + 1}</td>
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        value={fila.agenteEvaluado}
                        onChange={(e) => actualizarFilaAgente(idx, 'agenteEvaluado', e.target.value)}
                        placeholder={idx === 0 ? agenteEvaluadoDefault : ''}
                        readOnly={agenteImportado}
                        className={agenteImportado ? inputImportado : inputCls}
                      />
                    </td>
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        value={fila.resultado}
                        onChange={(e) => actualizarFilaAgente(idx, 'resultado', e.target.value)}
                        placeholder="Ej. NO: 0.0 ppm"
                        readOnly={resultadoImportado}
                        className={resultadoImportado ? inputImportado : inputCls}
                      />
                    </td>
                  </tr>
                );
              })}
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

      <EppDinamico
        agenteNombre={agenteNombreEpp}
        vinculacionEfectiva="trabajador"
        valor={epp}
        onChange={setEpp}
      />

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

      {seriesOrdenadas.length > 0 && (
        <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-5">
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">Análisis gráfico</h2>
          <p className="text-[11px] text-gray-500">
            Evolución de cada gas registrado por el equipo
            {horaMonitoreoInicio && horaMonitoreoFin ? ` entre las ${horaMonitoreoInicio} y las ${horaMonitoreoFin}` : ''}
            , comparada con su límite de referencia (zona roja = fuera de límite). Marque la casilla
            si desea que la gráfica de {serieTemporalNombre} se incluya también en el PDF exportado.
          </p>

          {lecturasXlsx && fechasXlsx.length > 1 && (
            <ComparativaJornadasGases
              lecturas={lecturasXlsx.lecturas}
              dispositivo={xlsxDispositivo}
              fechas={fechasXlsx}
              fechaSeleccionada={xlsxFecha}
              onSeleccionarFecha={(fecha) => aplicarLecturasXlsx(lecturasXlsx, xlsxDispositivo, fecha)}
            />
          )}

          {seriesOrdenadas.map((s) => (
            <GraficaGasCard
              key={s.nombre}
              serie={s}
              horaInicio={horaMonitoreoInicio || null}
              graficaRef={s.nombre === serieTemporalNombre ? graficaRef : undefined}
            />
          ))}

          <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer w-fit">
            <input
              type="checkbox"
              checked={incluirGraficaPdf}
              onChange={(e) => setIncluirGraficaPdf(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-gray-300"
            />
            Incluir gráfico de evolución temporal en el PDF exportado
          </label>
        </section>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Prueba de evidencia de software de Blaze</h2>
        <p className="text-[11px] text-gray-500">
          Adjunte una o varias imágenes o capturas relacionadas con esta ficha. Se
          incluirán en el PDF exportado. Las imágenes se subirán al servidor
          automáticamente al guardar la ficha.
        </p>
        <div className="rounded-lg border border-dashed border-[#185FA5]/40 bg-[#185FA5]/5 p-3 space-y-2">
          <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
            Subir imagen(es)
          </label>
          <input
            type="file"
            accept="image/png,image/jpeg"
            multiple
            disabled={subiendoBlaze}
            onChange={(e) => {
              const files = e.target.files;
              if (files && files.length > 0) agregarImagenesBlaze(files);
              e.target.value = '';
            }}
            className="block w-full text-[11px] text-gray-600 dark:text-gray-300 disabled:opacity-50"
          />
          {subiendoBlaze && (
            <p className="text-[10px] text-gray-400">Subiendo imagen(es) al servidor…</p>
          )}
          {errorBlaze && <p className="text-[10px] text-red-600">{errorBlaze}</p>}
        </div>
        {(imagenesLocales.length > 0 || fotosServidor.length > 0) && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            {fotosServidor.map((foto) => (
              <div
                key={foto.id}
                className="relative group rounded-lg border border-black/[0.08] dark:border-white/10 overflow-hidden bg-gray-50 dark:bg-[#0a1828]/60"
              >
                <a href={urlFoto(foto.fotoUrl)} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlFoto(foto.fotoUrl)} alt={foto.fotoNombre ?? 'Evidencia'} className="w-full h-28 object-cover" />
                </a>
                <button
                  type="button"
                  onClick={() => void eliminarFotoServidor(foto.id)}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Eliminar"
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
            {imagenesLocales.map((img) => (
              <div
                key={img.id}
                className="relative group rounded-lg border-2 border-dashed border-amber-400 overflow-hidden bg-gray-50 dark:bg-[#0a1828]/60"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.previewUrl} alt={img.file.name} className="w-full h-28 object-cover" />
                <span className="absolute bottom-0 left-0 right-0 bg-amber-500/80 text-white text-[9px] text-center py-0.5">
                  Pendiente de subir
                </span>
                <button
                  type="button"
                  onClick={() => eliminarImagenLocal(img.id)}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Quitar"
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
        {imagenesLocales.length === 0 && fotosServidor.length === 0 && !subiendoBlaze && (
          <p className="text-[10px] text-gray-400 flex items-center gap-1">
            <IconPhoto size={13} /> Aún no se adjuntó evidencia.
          </p>
        )}
      </section>

      {modalOffline}
      {modalFirmasBorrador}

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará automáticamente cuando haya conexión. También puede sincronizarla desde{' '}
            <Link href="/campo/sincronizacion" className="underline font-semibold">
              Sincronización Offline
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
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[12px] font-medium border border-[#185FA5] text-[#185FA5] hover:bg-[#185FA5]/5 disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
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
