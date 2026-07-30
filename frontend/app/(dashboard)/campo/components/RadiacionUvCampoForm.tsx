'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { notificarFichaRegistrada } from '@/modules/espacios/notificar-ficha';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from './EquipoSelector';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from './NombreTrabajadorBuscador';
import { cachePersonal, cargarCatalogosCampo, type EquipoProyectoCache, getPersonalCached, getRosterProyectoCached, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from './useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from './ErrorFichaModal';
import { usePreguntaFirmasBorrador } from './usePreguntaFirmasBorrador';
import { useCargarBorrador } from '../useCargarBorrador';

const inputCls =
  'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';
const textareaCls = `${inputCls} min-h-[56px] resize-y`;

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';
const CODIGO_DOC = 'GLO.SM.06-07-26';
const VERSION_DOC = '01';
const FECHA_DOC = '30/07/2026';

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface MedicionesUva {
  n1: string;
  n2: string;
  n3: string;
  n4: string;
  n5: string;
  n6: string;
  promedio: string;
}

function calcPromedio(m: MedicionesUva): string {
  const vals = [m.n1, m.n2, m.n3, m.n4, m.n5, m.n6]
    .map((v) => parseFloat(v.replace(',', '.')))
    .filter((n) => !Number.isNaN(n));
  if (!vals.length) return '';
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return String(Math.round(avg * 1000) / 1000);
}

export function RadiacionUvCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const editandoBorrador = !!searchParams.get('ficha_id');

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);
  const { preguntarFirmasBorrador, modalFirmasBorrador } = usePreguntaFirmasBorrador();
  const { iniciarGuardadoOffline, modalOffline } = useGuardadoOfflineConFirmas();
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false); // guard síncrono anti doble-envío (evita fichas duplicadas)
  const { mostrarErrorValidacion, mostrarError, cerrarError, modalError } = useErrorFichaModal();

  const [fechaCampo, setFechaCampo] = useState('');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [horarioTrabajo, setHorarioTrabajo] = useState('07:00 - 19:00');
  const [zonaLabora, setZonaLabora] = useState('');
  const [errorDni, setErrorDni] = useState('');

  const [equipoId, setEquipoId] = useState('');
  const [errorEquipo, setErrorEquipo] = useState('');

  const [mediciones, setMediciones] = useState<MedicionesUva>({
    n1: '',
    n2: '',
    n3: '',
    n4: '',
    n5: '',
    n6: '',
    promedio: '',
  });
  const [antiguedadPuesto, setAntiguedadPuesto] = useState('');
  const [tiempoExpDiaria, setTiempoExpDiaria] = useState('');
  const [horaEvaluacion, setHoraEvaluacion] = useState('');

  const [ubicacion, setUbicacion] = useState('');
  const [superficie, setSuperficie] = useState('');
  const [nubosidad, setNubosidad] = useState('');

  const [tareas, setTareas] = useState('');
  const [partesExpuestas, setPartesExpuestas] = useState('');
  const [zonaDescanso, setZonaDescanso] = useState('');
  const [zonaIngesta, setZonaIngesta] = useState('');

  // Medidas de protección (formato oficial de campo): filtro solar + prendas.
  const [filtroSolar, setFiltroSolar] = useState('');
  const [prendas, setPrendas] = useState('');

  const monitoristaNombre = useMemo(() => {
    if (usuario) return `${usuario.nombres} ${usuario.apellidos}`.trim();
    return '';
  }, [usuario]);

  const promedioCalculado = useMemo(() => calcPromedio(mediciones), [mediciones]);

  const limpiarTrabajador = useCallback(() => {
    setNombre('');
    setPuesto('');
    setArea('');
    setPersonalId('');
    setErrorDni('');
  }, []);

  const cargarPrefill = useCallback(async (pid: string, dniParam?: string) => {
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniParam?.trim()) qs.set('dni', dniParam.trim());
    try {
      const data = await apiFetch<{
        agente: { id: string };
        fechaCampo: string;
        codigoCadena: string;
        datosPorDefecto: {
          horarioTrabajo: string;
          medicionesUva: MedicionesUva;
          antiguedadPuesto: string;
          tiempoExpDiaria: string;
          horaEvaluacion: string;
          descripcionAmbiente: { ubicacion: string; superficie: string; nubosidad: string };
          exposicion: {
            tareas: string;
            partesExpuestas: string;
            zonaDescanso: string;
            zonaIngesta: string;
          };
          medidasProteccion: { filtroSolar: string; prendas: string };
        };
        trabajador?: {
          personalId: string;
          dni: string;
          nombreCompleto: string;
          puesto: string | null;
          area: string | null;
        };
      }>(`/monitoreo/radiacion-uv/prefill?${qs}`);

      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
      setHorarioTrabajo(data.datosPorDefecto.horarioTrabajo);
      setMediciones(data.datosPorDefecto.medicionesUva);
      setAntiguedadPuesto(data.datosPorDefecto.antiguedadPuesto);
      setTiempoExpDiaria(data.datosPorDefecto.tiempoExpDiaria);
      setHoraEvaluacion(data.datosPorDefecto.horaEvaluacion);
      setUbicacion(data.datosPorDefecto.descripcionAmbiente.ubicacion);
      setSuperficie(data.datosPorDefecto.descripcionAmbiente.superficie);
      setNubosidad(data.datosPorDefecto.descripcionAmbiente.nubosidad);
      setTareas(data.datosPorDefecto.exposicion.tareas);
      setPartesExpuestas(data.datosPorDefecto.exposicion.partesExpuestas);
      setZonaDescanso(data.datosPorDefecto.exposicion.zonaDescanso);
      setZonaIngesta(data.datosPorDefecto.exposicion.zonaIngesta);
      setFiltroSolar(data.datosPorDefecto.medidasProteccion.filtroSolar);
      setPrendas(data.datosPorDefecto.medidasProteccion.prendas);

      if (data.trabajador) {
        setDni(data.trabajador.dni);
        setNombre(data.trabajador.nombreCompleto);
        setPuesto(data.trabajador.puesto ?? '');
        setArea(data.trabajador.area ?? '');
        setPersonalId(data.trabajador.personalId);
        setErrorDni('');
        cachePersonal({
          id: data.trabajador.personalId,
          dni: data.trabajador.dni,
          nombres: data.trabajador.nombreCompleto,
          apellidos: '',
          cargo: data.trabajador.puesto,
          nombreCompleto: data.trabajador.nombreCompleto,
          puestoReal: data.trabajador.puesto,
          area: data.trabajador.area,
          proyectoId: pid,
        });
      } else if (dniParam?.trim()) {
        limpiarTrabajador();
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    } catch {
      if (!dniParam?.trim()) return;
      const cached = getPersonalCached(dniParam.trim());
      if (cached && cached.proyectoId === pid) {
        setDni(cached.dni);
        setNombre(cached.nombreCompleto ?? `${cached.nombres} ${cached.apellidos}`.trim());
        setPuesto(cached.puestoReal ?? cached.cargo ?? '');
        setArea(cached.area ?? '');
        setPersonalId(cached.id);
        setErrorDni('');
      } else {
        limpiarTrabajador();
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    }
  }, [limpiarTrabajador]);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const ruv = agentes.find((a) => a.nombre === 'Radiación UV');
        if (ruv) setAgenteId(ruv.id);
        if (proyectoIdParam) {
          // Al editar un borrador, `useCargarBorrador` rehidrata la ficha.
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
  }, [proyectoIdParam, cargarPrefill, editandoBorrador]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar.
  useCargarBorrador((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
    const d = f.datosAgente ?? {};
    setFichaId(f.id);
    if (f.codigoCadena) setCodigoCadena(f.codigoCadena);
    if (f.fechaCampo) setFechaCampo(f.fechaCampo);
    setDni(f.dniEvaluado ?? '');
    setNombre(f.nombreEvaluado ?? '');
    setPuesto(f.puestoEvaluado ?? '');
    setArea(f.areaEvaluado ?? '');
    setPersonalId(f.personalId ?? '');
    setEquipoId(f.equipoId ?? '');
    setZonaLabora(f.puntoMonitoreo ?? str(d.zonaLabora));
    if (str(d.horarioTrabajo)) setHorarioTrabajo(str(d.horarioTrabajo));
    if (d.medicionesUva && typeof d.medicionesUva === 'object') setMediciones(d.medicionesUva as MedicionesUva);
    setAntiguedadPuesto(str(d.antiguedadPuesto));
    setTiempoExpDiaria(str(d.tiempoExpDiaria));
    setHoraEvaluacion(str(d.horaEvaluacion));
    const da = obj(d.descripcionAmbiente);
    setUbicacion(str(da.ubicacion));
    setSuperficie(str(da.superficie));
    setNubosidad(str(da.nubosidad));
    const ex = obj(d.exposicion);
    setTareas(str(ex.tareas));
    setPartesExpuestas(str(ex.partesExpuestas));
    setZonaDescanso(str(ex.zonaDescanso));
    setZonaIngesta(str(ex.zonaIngesta));
    const mp = obj(d.medidasProteccion);
    setFiltroSolar(str(mp.filtroSolar));
    setPrendas(str(mp.prendas));
  });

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

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId,
    codigoCadena,
    proyectoId,
    personalId: personalId || undefined,
    equipoId: equipoId || undefined,
    agenteId,
    fechaCampo,
    horaInicio: '07:00',
    horaFin: '19:00',
    dniEvaluado: dni || undefined,
    nombreEvaluado: nombre || undefined,
    puestoEvaluado: puesto || undefined,
    areaEvaluado: area || undefined,
    puntoMonitoreo: zonaLabora || undefined,
    datosAgente: {
      empresa: EMPRESA_DEFAULT,
      horarioTrabajo,
      zonaLabora,
      medicionesUva: { ...mediciones, promedio: promedioCalculado || mediciones.promedio },
      antiguedadPuesto: antiguedadPuesto || undefined,
      tiempoExpDiaria: tiempoExpDiaria || undefined,
      horaEvaluacion: horaEvaluacion || undefined,
      descripcionAmbiente: { ubicacion, superficie, nubosidad },
      exposicion: { tareas, partesExpuestas, zonaDescanso, zonaIngesta },
      // El PDF de campo lee `medidasProteccion.filtroSolar/prendas` (bloque
      // "MEDIDAS DE PROTECCIÓN" del formato oficial).
      medidasProteccion: { filtroSolar, prendas },
      monitorista: monitoristaNombre || undefined,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) {
      mostrarErrorValidacion('Seleccione un proyecto.');
      return;
    }
    if (!agenteId) {
      mostrarErrorValidacion('No se pudo cargar el agente.');
      return;
    }
    if (accion === 'firmas' && !equipoId) {
      mostrarErrorValidacion('Registre el equipo UV por número de serie.');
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
      iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/radiacion-uv');
      return;
    }

    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/radiacion-uv',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      void notificarFichaRegistrada('Radiación UV');
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false); guardandoRef.current = false;
    }
  };

  const setMedicion = (key: keyof MedicionesUva, val: string) => {
    setMediciones((prev) => ({ ...prev, [key]: val }));
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-400">Cargando ficha de radiación UV...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">Radiación UV</h1>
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
        <select
          value={proyectoId}
          onChange={(e) => {
            const id = e.target.value;
            setProyectoId(id);
            setEquipoId('');
            setErrorEquipo('');
            if (id) void cargarPrefill(id, dni || undefined);
            else setCodigoCadena('');
            if (id) {
              void precargarRosterProyecto(
                id,
                () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${id}`),
                () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${id}`),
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

      {modalError}

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-6 border-t border-l border-black/[0.15] dark:border-white/[0.15]">
          <div className="md:col-span-2 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Empresa</div>
            <input value={EMPRESA_DEFAULT} readOnly className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
          </div>
          <div className="md:col-span-2 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Sede</div>
            {proyectoId ? (
              <div className="px-2 py-1.5"><ProyectoSedeHeaderBar proyectoId={proyectoId} label="" soloLectura /></div>
            ) : (
              <input value="" readOnly className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
            )}
          </div>
          <div className="md:col-span-2 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Fecha</div>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
          </div>

          <div className="md:col-span-4 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Puesto de trabajo</div>
            <input value={puesto} onChange={(e) => setPuesto(e.target.value)} className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
          </div>
          <div className="md:col-span-2 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Registro / DNI</div>
            <input value={dni} readOnly className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
          </div>

          <div className="md:col-span-6 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Apellidos y nombres del colaborador</div>
            <div className="px-2 py-1.5">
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
          </div>

          <div className="md:col-span-4 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Área a la que pertenece</div>
            <input value={area} onChange={(e) => setArea(e.target.value)} className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
          </div>
          <div className="md:col-span-2 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Horario de trabajo</div>
            <input value={horarioTrabajo} onChange={(e) => setHorarioTrabajo(e.target.value)} className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
          </div>

          <div className="md:col-span-6 border-b border-r border-black/[0.15] dark:border-white/[0.15]">
            <div className="px-2 pt-1.5 pb-0.5 bg-gray-50 dark:bg-[#0a1828] text-[10px] font-semibold uppercase text-gray-600 dark:text-gray-300">Zona donde labora</div>
            <input value={zonaLabora} onChange={(e) => setZonaLabora(e.target.value)} className="w-full px-2 py-1.5 text-[11px] bg-transparent text-gray-900 dark:text-gray-100 border-0 outline-none" />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo de medición</h2>
        <EquipoSelector
          titulo="Equipo de medición UV"
          requerido
          proyectoId={proyectoId}
          filtroTipo="uv"
          value={equipoId}
          error={errorEquipo}
          onChange={(eq) => {
            setEquipoId(eq?.id ?? '');
            setErrorEquipo('');
          }}
        />
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">UVA (mW/cm²)</h2>
        <div className="grid grid-cols-3 md:grid-cols-7 gap-2">
          {(['n1', 'n2', 'n3', 'n4', 'n5', 'n6'] as const).map((k, i) => (
            <label key={k} className="block text-[10px] text-gray-500">
              N°{i + 1}
              <input
                value={mediciones[k]}
                onChange={(e) => setMedicion(k, e.target.value)}
                className={`${inputCls} mt-1`}
                inputMode="decimal"
              />
            </label>
          ))}
          <label className="block text-[10px] text-gray-500">
            Promedio
            <input value={promedioCalculado || mediciones.promedio} readOnly className={`${inputCls} mt-1 bg-gray-50`} />
          </label>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          <label className="block text-[10px] text-gray-500">
            Antigüedad en puesto
            <input value={antiguedadPuesto} onChange={(e) => setAntiguedadPuesto(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="block text-[10px] text-gray-500">
            Tiempo de exp. diaria
            <input value={tiempoExpDiaria} onChange={(e) => setTiempoExpDiaria(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="block text-[10px] text-gray-500">
            Hora de evaluación
            <input type="time" value={horaEvaluacion} onChange={(e) => setHoraEvaluacion(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-2">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Descripción del ambiente</h2>
        <label className="block text-[10px] text-gray-500">
          Ubicación (lugar/altitud)
          <input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Superficie
          <input value={superficie} onChange={(e) => setSuperficie(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Nubosidad (clima)
          <input value={nubosidad} onChange={(e) => setNubosidad(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-2">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Exposición</h2>
        <label className="block text-[10px] text-gray-500">
          Tareas que desarrolla el puesto
          <textarea value={tareas} onChange={(e) => setTareas(e.target.value)} className={`${textareaCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Partes expuestos del cuerpo
          <textarea value={partesExpuestas} onChange={(e) => setPartesExpuestas(e.target.value)} className={`${textareaCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Zona de descanso
          <input value={zonaDescanso} onChange={(e) => setZonaDescanso(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Zona de ingesta de alimentos
          <input value={zonaIngesta} onChange={(e) => setZonaIngesta(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Descripción del equipo de protección
        </h2>
        <label className="block text-[10px] text-gray-500">
          Filtro solar (marca / SPF / aplicación)
          <input
            value={filtroSolar}
            onChange={(e) => setFiltroSolar(e.target.value)}
            placeholder="Ej. SunWork FPS 50+ / 2 veces por jornada"
            className={`${inputCls} mt-1`}
          />
        </label>
        <label className="block text-[10px] text-gray-500">
          Prendas
          <textarea
            value={prendas}
            onChange={(e) => setPrendas(e.target.value)}
            placeholder="Ej. Polo manga larga, pantalón, traje de cuero, careta para soldar y mascarilla de media cara."
            className={`${textareaCls} mt-1`}
          />
        </label>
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

      <div className="flex justify-end">
        <table className="text-[10px] border border-black/[0.15] dark:border-white/[0.15] border-collapse">
          <tbody>
            <tr>
              <th className="border border-black/[0.15] dark:border-white/[0.15] bg-gray-50 dark:bg-[#0a1828] px-3 py-1 text-left font-semibold text-gray-600 dark:text-gray-300">
                CÓDIGO
              </th>
              <td className="border border-black/[0.15] dark:border-white/[0.15] px-3 py-1 text-gray-700 dark:text-gray-200">
                {CODIGO_DOC}
              </td>
            </tr>
            <tr>
              <th className="border border-black/[0.15] dark:border-white/[0.15] bg-gray-50 dark:bg-[#0a1828] px-3 py-1 text-left font-semibold text-gray-600 dark:text-gray-300">
                VERSIÓN
              </th>
              <td className="border border-black/[0.15] dark:border-white/[0.15] px-3 py-1 text-gray-700 dark:text-gray-200">
                {VERSION_DOC}
              </td>
            </tr>
            <tr>
              <th className="border border-black/[0.15] dark:border-white/[0.15] bg-gray-50 dark:bg-[#0a1828] px-3 py-1 text-left font-semibold text-gray-600 dark:text-gray-300">
                FECHA
              </th>
              <td className="border border-black/[0.15] dark:border-white/[0.15] px-3 py-1 text-gray-700 dark:text-gray-200">
                {FECHA_DOC}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-3 justify-end pb-8">
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('borrador')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] border border-[#185FA5] text-[#185FA5] hover:bg-[#185FA5]/5 disabled:opacity-50"
        >
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#134a84] disabled:opacity-50"
        >
          Guardar y firmar
        </button>
      </div>
    </div>
  );
}
