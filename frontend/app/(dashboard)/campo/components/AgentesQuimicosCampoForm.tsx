'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconArrowLeft,
  IconLoader2,
  IconX,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { notificarFichaRegistrada } from '@/modules/espacios/notificar-ficha';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from './EquipoSelector';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from './NombreTrabajadorBuscador';
import type { AgentesQuimicosCampoConfig } from '../agentes-quimicos-campo.config';
import { cachePersonal, cargarCatalogosCampo, type EquipoProyectoCache, getPersonalCached, getRosterProyectoCached, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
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
import { useCargarBorrador, hhmm } from '../useCargarBorrador';

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';
const MAX_CASSETTES = 5;
const MAX_TAREAS = 4;

interface CassetteRow {
  codigo: string;
  horaInicio: string;
  horaFin: string;
}

interface TareaRow {
  horaInicio: string;
  horaFin: string;
  descripcion: string;
  ubicacion: string;
  fuente: string;
}

const CAMPO_TAREA_VACIO = '---';

function formatoHoraTarea(horaInicio: string, horaFin: string): string {
  const hi = horaInicio.trim();
  const hf = horaFin.trim();
  if (hi && hf) return `${hi} - ${hf}`;
  return CAMPO_TAREA_VACIO;
}

function textoTareaOpcional(valor: string): string {
  const v = valor.trim();
  return v || CAMPO_TAREA_VACIO;
}

function filasCassetteVacias(cantidad = 1): CassetteRow[] {
  return Array.from({ length: cantidad }, () => ({
    codigo: '',
    horaInicio: '',
    horaFin: '',
  }));
}

function filasTareaVacias(): TareaRow[] {
  return Array.from({ length: MAX_TAREAS }, () => ({
    horaInicio: '',
    horaFin: '',
    descripcion: '',
    ubicacion: '',
    fuente: '',
  }));
}

function promedioFlujo(...vals: string[]): string | undefined {
  const nums = vals
    .filter((val) => val.trim())
    .map((val) => Number(val.replace(',', '.')))
    .filter((n) => !Number.isNaN(n));
  if (!nums.length) return undefined;
  return (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(3);
}

export function AgentesQuimicosCampoForm({ config }: { config: AgentesQuimicosCampoConfig }) {
  const esHumos = config.variant === 'humos_metalicos';
  const requiereLmp = config.requiereLmp !== false;
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const editandoBorrador = !!searchParams.get('ficha_id');

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');

  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false); // guard síncrono anti doble-envío (evita fichas duplicadas)
  const { mostrarErrorValidacion, mostrarError, cerrarError, modalError } = useErrorFichaModal();
  const [fichaId, setFichaId] = useState<string | undefined>();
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

  const [serieBomba, setSerieBomba] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [errorBomba, setErrorBomba] = useState('');

  const [serieCalibrador, setSerieCalibrador] = useState('');
  const [calibradorId, setCalibradorId] = useState('');
  const [errorCalibrador, setErrorCalibrador] = useState('');

  const [lmp, setLmp] = useState(config.defaultLmp);
  const [flujoEvaluacion, setFlujoEvaluacion] = useState(config.defaultFlujo ?? '2.5');
  const [tiempoExposicion, setTiempoExposicion] = useState(config.defaultTiempoExposicion ?? '12h');
  const [cassettes, setCassettes] = useState<CassetteRow[]>(() => filasCassetteVacias());
  const [flujoPre1, setFlujoPre1] = useState('');
  const [flujoPre2, setFlujoPre2] = useState('');
  const [flujoPre3, setFlujoPre3] = useState('');
  const [flujoPost1, setFlujoPost1] = useState('');
  const [flujoPost2, setFlujoPost2] = useState('');
  const [flujoPost3, setFlujoPost3] = useState('');
  const [tareas, setTareas] = useState<TareaRow[]>(() => filasTareaVacias());
  const [filaMayorGeneracion, setFilaMayorGeneracion] = useState<number | null>(null);

  const [materialAporte, setMaterialAporte] = useState('');
  const [metalBase, setMetalBase] = useState('');
  const [tareaMonitoreo, setTareaMonitoreo] = useState('');
  const [tipoSoldadura, setTipoSoldadura] = useState('');

  // EPP dinámico según el agente (respiratoria para agentes químicos).
  const [epp, setEpp] = useState<EppFichaValor | null>(() =>
    eppInicial(config.agenteNombre, 'trabajador'),
  );

  const [fuenteExposicion, setFuenteExposicion] = useState('');
  const [medidasControl, setMedidasControl] = useState('');

  const horario = `${horaInicio} - ${horaFin}`;

  const cassettesValidos = useMemo(
    () => cassettes.filter((c) => c.codigo.trim() || c.horaInicio.trim() || c.horaFin.trim()),
    [cassettes],
  );

  const actualizarCassette = (idx: number, campo: keyof CassetteRow, valor: string) => {
    setCassettes((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const agregarCassette = () => {
    setCassettes((prev) => (prev.length >= MAX_CASSETTES ? prev : [...prev, ...filasCassetteVacias()]));
  };

  const quitarCassette = (idx: number) => {
    setCassettes((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const actualizarTarea = (idx: number, campo: keyof TareaRow, valor: string) => {
    setTareas((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const armarTareasPayload = () =>
    tareas.map((t, i) => {
      const numero = i + 1;
      const horaRango = formatoHoraTarea(t.horaInicio, t.horaFin);
      const esMayor = !esHumos && filaMayorGeneracion === numero;
      return {
        numero,
        hora: horaRango,
        horaInicio: t.horaInicio.trim() || undefined,
        horaFin: t.horaFin.trim() || undefined,
        descripcion: textoTareaOpcional(t.descripcion),
        esMayorGeneracion: esMayor,
        mayorGeneracion: esMayor ? 'SI' : CAMPO_TAREA_VACIO,
        ubicacion: textoTareaOpcional(t.ubicacion),
        fuente: textoTareaOpcional(t.fuente),
      };
    });

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    try {
      const data = await apiFetch<{
        agente: Agente;
        fechaCampo: string;
        codigoCadena: string;
        trabajador: {
          personalId: string;
          dni: string;
          nombre: string;
          puesto: string | null;
          area: string | null;
        } | null;
      }>(`${config.prefillEndpoint}?${qs}`);
      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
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
        setPersonalId('');
        setNombre('');
        setPuesto('');
        setArea('');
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
        setPersonalId('');
        setNombre('');
        setPuesto('');
        setArea('');
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    }
  }, [config.prefillEndpoint]);

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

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
        const ag = agentes.find((a) => a.nombre === config.agenteNombre);
        if (ag) setAgenteId(ag.id);
        if (proyectoIdParam) {
          // Al editar un borrador, `useCargarBorrador` rehidrata la ficha; no
          // ejecutamos prefill para no pisar los datos guardados.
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
  }, [proyectoIdParam, cargarPrefill, config.agenteNombre, editandoBorrador]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar.
  useCargarBorrador((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    // Convierte sentinelas de "sin dato" (— / ---) de vuelta a cadena vacía.
    const limpio = (v: unknown): string => {
      const s = str(v);
      return s === '---' || s === '—' ? '' : s;
    };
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
    setUbicacion(str(d.ubicacion) || (f.puntoMonitoreo ?? ''));
    if (f.limitePermisible != null) setLmp(String(f.limitePermisible));
    else if (d.lmp != null) setLmp(String(d.lmp));
    setMedidasControl(str(d.medidasControl) || (f.notasCampo ?? ''));
    setFuenteExposicion(str(d.fuenteExposicion));
    setSerieBomba(str(d.serieBomba));
    setSerieCalibrador(str(d.serieCalibrador));
    if (str(d.flujoMuestreo)) setFlujoEvaluacion(str(d.flujoMuestreo));
    if (str(d.tiempoExposicion)) setTiempoExposicion(str(d.tiempoExposicion));
    if (esHumos) {
      setMaterialAporte(str(d.materialAporte));
      setMetalBase(str(d.metalBase));
      setTareaMonitoreo(str(d.tareaMonitoreo));
      setTipoSoldadura(str(d.tipoSoldadura));
    }

    const cs = Array.isArray(d.cassettes) ? (d.cassettes as Array<Record<string, unknown>>) : [];
    if (cs.length) {
      setCassettes(cs.map((c) => ({ codigo: str(c.codigo), horaInicio: str(c.horaInicio), horaFin: str(c.horaFin) })));
    }

    const pre = (d.flujoPre ?? {}) as Record<string, unknown>;
    setFlujoPre1(limpio(pre.f1));
    setFlujoPre2(limpio(pre.f2));
    setFlujoPre3(limpio(pre.f3));
    const post = (d.flujoPost ?? {}) as Record<string, unknown>;
    setFlujoPost1(limpio(post.f1));
    setFlujoPost2(limpio(post.f2));
    setFlujoPost3(limpio(post.f3));

    const ts = Array.isArray(d.tareasMonitoreo) ? (d.tareasMonitoreo as Array<Record<string, unknown>>) : [];
    if (ts.length) {
      const base = filasTareaVacias();
      ts.forEach((t, i) => {
        if (i < base.length) {
          base[i] = {
            horaInicio: str(t.horaInicio),
            horaFin: str(t.horaFin),
            descripcion: limpio(t.descripcion),
            ubicacion: limpio(t.ubicacion),
            fuente: limpio(t.fuente),
          };
        }
      });
      setTareas(base);
      const mayor = ts.find((t) => t.esMayorGeneracion === true);
      if (mayor && typeof mayor.numero === 'number') setFilaMayorGeneracion(mayor.numero);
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
  });

  const buildPayload = (accion: 'borrador' | 'firmas') => {
    const preProm = promedioFlujo(flujoPre1, flujoPre2, flujoPre3);
    const postProm = promedioFlujo(flujoPost1, flujoPost2, flujoPost3);
    const flujoPromedio =
      preProm && postProm
        ? ((Number(preProm) + Number(postProm)) / 2).toFixed(3)
        : preProm ?? postProm;

    return {
      accion,
      fichaId,
      codigoCadena,
      proyectoId,
      personalId: personalId || undefined,
      equipoId,
      calibradorEquipoId: calibradorId || undefined,
      agenteId,
      fechaCampo,
      horaInicio,
      horaFin,
      dniEvaluado: dni,
      nombreEvaluado: nombre,
      puestoEvaluado: puesto,
      areaEvaluado: area,
      puntoMonitoreo: ubicacion || undefined,
      limitePermisible: lmp ? Number(lmp) : undefined,
      notasCampo: medidasControl || undefined,
      datosAgente: {
        empresa: EMPRESA_DEFAULT,
        ubicacion: ubicacion || undefined,
        variant: config.variant ?? 'standard',
        agenteEvaluadoCorto: config.agenteEvaluadoCorto,
        horarioTrabajo: horario,
        ...(requiereLmp && lmp ? { lmp: Number(lmp) } : {}),
        ...(esHumos
          ? {
              materialAporte: materialAporte || undefined,
              metalBase: metalBase || undefined,
              tareaMonitoreo: tareaMonitoreo || undefined,
              tipoSoldadura: tipoSoldadura || undefined,
            }
          : {}),
        flujoEvaluacion: `${flujoEvaluacion} L/min`,
        flujoMuestreo: flujoEvaluacion,
        tiempoExposicion,
        cassettes: cassettesValidos.map((c) => ({
          codigo: c.codigo.trim(),
          horaInicio: c.horaInicio,
          horaFin: c.horaFin,
        })),
        codigoCassette: cassettesValidos[0]?.codigo.trim() || undefined,
        flujoPre: {
          f1: flujoPre1 || '—',
          f2: flujoPre2 || '—',
          f3: flujoPre3 || '—',
          promedio: preProm ?? '—',
        },
        flujoPost: {
          f1: flujoPost1 || '—',
          f2: flujoPost2 || '—',
          f3: flujoPost3 || '—',
          promedio: postProm ?? '—',
        },
        flujoPromedio: flujoPromedio ?? '—',
        tareasMonitoreo: armarTareasPayload(),
        // EPP dinámico (catálogo, selección única por grupo). `labels` permite que
        // el PDF muestre el nombre del producto sin depender del catálogo del frontend.
        epp: epp
          ? { seleccion: epp.seleccion, otros: epp.otros, detalles: epp.detalles, otrosDetalles: epp.otrosDetalles, labels: resolverLabelsEpp(epp.seleccion, epp.otros) }
          : undefined,
        // Compatibilidad hacia atrás: el PDF actual lee `proteccionRespiratoria`.
        proteccionRespiratoria: derivarProteccionRespiratoria(epp),
        fuenteExposicion: fuenteExposicion || undefined,
        medidasControl: medidasControl || undefined,
        serieBomba,
        serieCalibrador,
      },
    };
  };

  const validarAntesDeGuardar = (accion: 'borrador' | 'firmas'): string | null => {
    if (!proyectoId) return 'Seleccione un proyecto.';
    if (!agenteId) return `No se pudo cargar el agente ${config.agenteNombre}. Recargue la página.`;
    if (!fechaCampo) return 'Indique la fecha de campo.';
    if (!equipoId) return 'Registre la bomba de muestreo por número de serie.';
    if (accion === 'firmas') {
      if (!dni.trim()) return 'Ingrese el DNI del trabajador.';
      if (!nombre.trim()) return 'Busque y seleccione un trabajador válido por DNI.';
      if (requiereLmp && !lmp.trim()) return 'L.M.P. (mg/m³) es obligatorio.';
    }
    return null;
  };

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
      setGuardadoOffline(true);
      setGuardando(false); guardandoRef.current = false;
      iniciarGuardadoOffline(buildPayload(accion), config.saveEndpoint);
      return;
    }

    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string; siguientePaso: string }>(
        config.saveEndpoint,
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      void notificarFichaRegistrada(config.titulo);
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false); guardandoRef.current = false;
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

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              {config.titulo}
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
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] space-y-3">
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
              <option value="">Seleccionar proyecto...</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} — {p.nombre}
                </option>
              ))}
            </select>
          </div>
          {proyectoId ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura />
          ) : (
            <p className="text-[11px] text-gray-400">Seleccione un proyecto para ver la sede asignada.</p>
          )}
        </div>
      </div>

      {modalError}

      {/* Trabajador */}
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
            <label className="text-[10.5px] text-gray-500 block mb-1">Área a la que pertenece (rol)</label>
            <input readOnly value={area} className={inputReadonly} />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona donde labora</label>
            <input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio (jornada)</label>
            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin (jornada)</label>
            <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <p className="text-[10px] text-gray-400">
              Horario de trabajo: <span className="font-medium text-gray-600 dark:text-gray-300">{horario}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Equipos */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <EquipoSelector
            titulo="Bomba de muestreo"
            requerido
            proyectoId={proyectoId}
            filtroTipo="bomb"
            value={equipoId}
            error={errorBomba}
            onChange={(eq) => {
              setEquipoId(eq?.id ?? '');
              setSerieBomba(eq?.numeroSerie ?? '');
              setErrorBomba('');
            }}
          />
          <EquipoSelector
            titulo="Calibrador"
            proyectoId={proyectoId}
            filtroTipo="calibr"
            value={calibradorId}
            error={errorCalibrador}
            onChange={(eq) => {
              setCalibradorId(eq?.id ?? '');
              setSerieCalibrador(eq?.numeroSerie ?? '');
              setErrorCalibrador('');
            }}
          />
        </div>
      </section>

      {/* Muestreo */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Muestreo — {config.agenteNombre}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {esHumos && (
            <>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Agente evaluado</label>
                <input readOnly value="Humos metálicos" className={inputReadonly} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Material de aporte</label>
                <input value={materialAporte} onChange={(e) => setMaterialAporte(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Metal base</label>
                <input value={metalBase} onChange={(e) => setMetalBase(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Tipo de soldadura</label>
                <input value={tipoSoldadura} onChange={(e) => setTipoSoldadura(e.target.value)} className={inputCls} />
              </div>
            </>
          )}
          {config.agenteEvaluadoCorto && (
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Agente evaluado</label>
              <input readOnly value={config.agenteEvaluadoCorto} className={inputReadonly} />
            </div>
          )}
          {requiereLmp && (
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">L.M.P. (mg/m³) *</label>
              <input type="number" step="0.001" value={lmp} onChange={(e) => setLmp(e.target.value)} className={inputCls} />
            </div>
          )}
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Flujo de evaluación</label>
            <div className="flex rounded-lg border border-black/[0.1] dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0a1828]">
              <input
                type="number"
                step="0.1"
                value={flujoEvaluacion}
                onChange={(e) => setFlujoEvaluacion(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 text-[12px] border-0 bg-transparent focus:outline-none focus:ring-1 focus:ring-[#185FA5] text-gray-900 dark:text-gray-100"
              />
              <span className="px-3 py-2 text-[11px] font-medium text-gray-500 bg-gray-50 dark:bg-[#0e1c2f] border-l border-black/[0.08] dark:border-white/[0.08] shrink-0">
                L/min
              </span>
            </div>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">
              {esHumos ? 'Tiempo de exposición/día' : 'Tiempo de exposición'}
            </label>
            <input value={tiempoExposicion} onChange={(e) => setTiempoExposicion(e.target.value)} className={inputCls} />
          </div>
          {esHumos && (
            <div className="sm:col-span-2">
              <label className="text-[10.5px] text-gray-500 block mb-1">Tarea</label>
              <input value={tareaMonitoreo} onChange={(e) => setTareaMonitoreo(e.target.value)} className={inputCls} />
            </div>
          )}
        </div>
        <div className="space-y-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-gray-500 uppercase">Códigos de cassette y horarios (máx. {MAX_CASSETTES})</p>
            {cassettes.length < MAX_CASSETTES && (
              <button
                type="button"
                onClick={agregarCassette}
                className="text-[11px] text-[#185FA5] hover:underline cursor-pointer"
              >
                + Agregar cassette
              </button>
            )}
          </div>
          {cassettes.map((cassette, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_120px_120px_auto] gap-2 items-end">
              <div>
                <label className="text-[10px] text-gray-500 block mb-1">Código de cassette {idx + 1}</label>
                <input
                  value={cassette.codigo}
                  onChange={(e) => actualizarCassette(idx, 'codigo', e.target.value)}
                  placeholder="Ej. SI-8"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-500 block mb-1">Hora inicio</label>
                <input
                  type="time"
                  value={cassette.horaInicio}
                  onChange={(e) => actualizarCassette(idx, 'horaInicio', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-500 block mb-1">Hora fin</label>
                <input
                  type="time"
                  value={cassette.horaFin}
                  onChange={(e) => actualizarCassette(idx, 'horaFin', e.target.value)}
                  className={inputCls}
                />
              </div>
              {cassettes.length > 1 && (
                <button
                  type="button"
                  onClick={() => quitarCassette(idx)}
                  className="px-2 py-2 text-[11px] text-red-500 hover:underline cursor-pointer"
                >
                  Quitar
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Calibración flujo */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Calibración de flujo (L/min)</h2>
        <p className="text-[10px] text-gray-400">Pre-calibración (F1–F3) y post-calibración (F4–F6).</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {[
            ['F1', flujoPre1, setFlujoPre1],
            ['F2', flujoPre2, setFlujoPre2],
            ['F3', flujoPre3, setFlujoPre3],
            ['F4', flujoPost1, setFlujoPost1],
            ['F5', flujoPost2, setFlujoPost2],
            ['F6', flujoPost3, setFlujoPost3],
          ].map(([label, val, set]) => (
            <div key={label as string}>
              <label className="text-[10px] text-gray-500 block mb-0.5">{label as string}</label>
              <input
                type="number"
                step="0.001"
                value={val as string}
                onChange={(e) => (set as (v: string) => void)(e.target.value)}
                className={inputCls}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Tareas */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tareas del puesto monitoreado</h2>
        <p className="text-[10px] text-gray-400">
          Complete las 4 tareas con hora de inicio y fin. Marque con ✓ la fila de mayor generación.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08] w-24">Hora inicio</th>
                <th className="p-2 border border-black/[0.08] w-24">Hora fin</th>
                <th className="p-2 border border-black/[0.08]">{config.columnaTareaLabel ?? 'Descripción'}</th>
                {!esHumos && (
                  <th className="p-2 border border-black/[0.08] w-28 text-center">Mayor generación</th>
                )}
                <th className="p-2 border border-black/[0.08] w-36">Zona / ubicación</th>
                {config.incluirColumnaFuente && (
                  <th className="p-2 border border-black/[0.08] w-36">Fuentes</th>
                )}
              </tr>
            </thead>
            <tbody>
              {tareas.map((tarea, idx) => {
                const numero = idx + 1;
                return (
                  <tr key={numero}>
                    <td className="p-2 border border-black/[0.08] text-center font-semibold">{String(numero).padStart(2, '0')}</td>
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        type="time"
                        value={tarea.horaInicio}
                        onChange={(e) => actualizarTarea(idx, 'horaInicio', e.target.value)}
                        className={inputCls}
                      />
                    </td>
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        type="time"
                        value={tarea.horaFin}
                        onChange={(e) => actualizarTarea(idx, 'horaFin', e.target.value)}
                        className={inputCls}
                      />
                    </td>
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        value={tarea.descripcion}
                        onChange={(e) => actualizarTarea(idx, 'descripcion', e.target.value)}
                        placeholder="Descripción de la tarea"
                        className={inputCls}
                      />
                    </td>
                    {!esHumos && (
                      <td className="p-1 border border-black/[0.08] text-center">
                        <input
                          type="checkbox"
                          checked={filaMayorGeneracion === numero}
                          onChange={() =>
                            setFilaMayorGeneracion((prev) => (prev === numero ? null : numero))
                          }
                          className="h-4 w-4 cursor-pointer"
                          title={`Marcar fila ${numero} como mayor generación`}
                        />
                      </td>
                    )}
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        value={tarea.ubicacion}
                        onChange={(e) => actualizarTarea(idx, 'ubicacion', e.target.value)}
                        placeholder={ubicacion || 'Zona'}
                        className={inputCls}
                      />
                    </td>
                    {config.incluirColumnaFuente && (
                      <td className="p-1 border border-black/[0.08]">
                        <input
                          value={tarea.fuente}
                          onChange={(e) => actualizarTarea(idx, 'fuente', e.target.value)}
                          placeholder="Fuente"
                          className={inputCls}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* EPP dinámico según el agente de higiene */}
      <EppDinamico
        agenteNombre={config.agenteNombre}
        vinculacionEfectiva="trabajador"
        valor={epp}
        onChange={setEpp}
      />

      {/* Exposición */}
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
        <p className="text-[10px] text-gray-400">
          Tras guardar, capture las firmas (colaborador, monitorista y SOMA). La{' '}
          <strong>FICHA DE CAMPO PDF</strong> se descarga en{' '}
          <Link href="/informes" className="text-[#185FA5] hover:underline">Informes</Link> → {config.informesAgenteLabel} → Fichas de campo PDF.
        </p>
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

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button
          type="button"
          onClick={() => router.push('/campo')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] cursor-pointer"
        >
          <IconX size={14} /> Cancelar
        </button>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('borrador')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#185FA5] text-[#185FA5] text-[12px] font-medium hover:bg-[#185FA5]/5 disabled:opacity-50 cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('firmas')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar y firmar
          </button>
        </div>
      </div>
    </div>
  );
}
