'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconDeviceFloppy, IconLoader2 } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { SerieBuscador, type EquipoCatalogoSerie } from './SerieBuscador';
import { DniTrabajadorBuscador } from './DniTrabajadorBuscador';

const inputCls =
  'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';
const textareaCls = `${inputCls} min-h-[56px] resize-y`;

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';
const CODIGO_DOC = 'GLO-PY-PR-01-F-07';

interface Proyecto {
  id: string;
  codigo: string | null;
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

const ESTADO_CAL_LABEL: Record<string, string> = {
  vigente: 'Vigente',
  vencida: 'Vencida',
  sin_certificado: 'Sin certificado',
  proximo_vencer: 'Próximo a vencer',
};

function esMedidorUv(tipo: string): boolean {
  const n = tipo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    n.includes('uv') ||
    n.includes('radiacion') ||
    n.includes('radiomet') ||
    n.includes('ultraviolet') ||
    n.includes('solar')
  );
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

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const [fechaCampo, setFechaCampo] = useState('');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [horarioTrabajo, setHorarioTrabajo] = useState('07:00 - 19:00');
  const [zonaLabora, setZonaLabora] = useState('');
  const [errorDni, setErrorDni] = useState('');
  const [buscandoTrabajador, setBuscandoTrabajador] = useState(false);

  const [serieEquipo, setSerieEquipo] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [marcaEquipo, setMarcaEquipo] = useState('');
  const [modeloEquipo, setModeloEquipo] = useState('');
  const [estadoCalEquipo, setEstadoCalEquipo] = useState('');
  const [errorEquipo, setErrorEquipo] = useState('');
  const [buscandoEquipo, setBuscandoEquipo] = useState(false);
  const [listaEquipoAbierta, setListaEquipoAbierta] = useState(false);
  const [sugerenciasEquipo, setSugerenciasEquipo] = useState<EquipoCatalogoSerie[]>([]);
  const [cargandoSugerenciasEquipo, setCargandoSugerenciasEquipo] = useState(false);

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
    } else if (dniParam?.trim()) {
      limpiarTrabajador();
      setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
    }
  }, [limpiarTrabajador]);

  useEffect(() => {
    void (async () => {
      try {
        const proys = await apiFetch<Proyecto[]>('/monitoreo/proyectos');
        setProyectos(proys);
        if (proyectoIdParam) await cargarPrefill(proyectoIdParam);
      } catch (e) {
        setError(getErrorMessage(e, 'Error al cargar datos.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

  const buscarTrabajador = useCallback(
    async (dniVal?: string) => {
      const d = (dniVal ?? dni).trim();
      if (!d) {
        limpiarTrabajador();
        return;
      }
      setBuscandoTrabajador(true);
      setErrorDni('');
      try {
        if (!proyectoId) {
          setErrorDni('Seleccione el proyecto antes de buscar al trabajador.');
          return;
        }
        await cargarPrefill(proyectoId, d);
      } catch {
        limpiarTrabajador();
        setDni(d);
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      } finally {
        setBuscandoTrabajador(false);
      }
    },
    [dni, proyectoId, cargarPrefill, limpiarTrabajador],
  );

  const limpiarEquipo = useCallback(() => {
    setEquipoId('');
    setMarcaEquipo('');
    setModeloEquipo('');
    setEstadoCalEquipo('');
  }, []);

  const buscarEquipo = useCallback(
    async (serie: string) => {
      const s = serie.trim();
      if (!s) {
        setErrorEquipo('');
        limpiarEquipo();
        return;
      }
      if (!proyectoId) {
        setErrorEquipo('Seleccione el proyecto.');
        return;
      }
      setBuscandoEquipo(true);
      setErrorEquipo('');
      try {
        const eq = await apiFetch<{
          id: string;
          marca: string | null;
          modelo: string | null;
          tipo: string;
          estadoCalibracion: string;
          asignadoAlProyecto?: boolean;
        }>(`/equipos/serie/${encodeURIComponent(s)}?proyecto_id=${proyectoId}`);
        if (!esMedidorUv(eq.tipo)) {
          setErrorEquipo('El equipo no es un medidor de radiación UV.');
          limpiarEquipo();
          return;
        }
        const avisos: string[] = [];
        if (eq.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
        if (eq.asignadoAlProyecto === false) avisos.push('No asignado al proyecto.');
        setErrorEquipo(avisos.join(' ') || '');
        setEquipoId(eq.id);
        setMarcaEquipo(eq.marca ?? '');
        setModeloEquipo(eq.modelo ?? '');
        setEstadoCalEquipo(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
      } catch (e) {
        setErrorEquipo(getErrorMessage(e, 'Equipo no encontrado.'));
        limpiarEquipo();
      } finally {
        setBuscandoEquipo(false);
      }
    },
    [proyectoId, limpiarEquipo],
  );

  const cargarSugerenciasEquipo = useCallback(
    async (q: string) => {
      if (!q.trim() || !proyectoId) {
        setSugerenciasEquipo([]);
        if (!proyectoId && q.trim()) {
          setErrorEquipo('Seleccione el proyecto antes de buscar equipos.');
        }
        return;
      }
      setCargandoSugerenciasEquipo(true);
      try {
        const qs = new URLSearchParams({
          proyecto_id: proyectoId,
          q: q.trim(),
        });
        const rows = await apiFetch<EquipoCatalogoSerie[]>(`/monitoreo/radiacion-uv/equipos?${qs}`);
        setSugerenciasEquipo(rows.slice(0, 20));
      } catch {
        setSugerenciasEquipo([]);
      } finally {
        setCargandoSugerenciasEquipo(false);
      }
    },
    [proyectoId],
  );

  useEffect(() => {
    if (!listaEquipoAbierta || !serieEquipo.trim()) return;
    const timer = window.setTimeout(() => void cargarSugerenciasEquipo(serieEquipo), 250);
    return () => window.clearTimeout(timer);
  }, [serieEquipo, listaEquipoAbierta, cargarSugerenciasEquipo]);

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
      medidasProteccion: { filtroSolar, prendas },
      monitorista: monitoristaNombre || undefined,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) {
      setError('Seleccione un proyecto.');
      return;
    }
    if (!agenteId) {
      setError('No se pudo cargar el agente.');
      return;
    }
    if (accion === 'firmas' && !equipoId) {
      setError('Registre el equipo UV por número de serie.');
      return;
    }
    setError('');
    setGuardando(true);
    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/radiacion-uv',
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
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">Radiación UV</h1>
        <p className="text-[12px] text-gray-500">
          Código: <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          <span className="ml-3 text-[10px]">{CODIGO_DOC}</span>
        </p>
        <select
          value={proyectoId}
          onChange={(e) => {
            const id = e.target.value;
            setProyectoId(id);
            limpiarEquipo();
            setSerieEquipo('');
            setSugerenciasEquipo([]);
            setErrorEquipo('');
            if (id) void cargarPrefill(id, dni || undefined);
            else setCodigoCadena('');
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
        {proyectoId ? <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura /> : null}
      </div>

      {error && (
        <div className="text-[12px] text-red-600 bg-red-50 dark:bg-red-900/20 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 grid md:grid-cols-2 gap-4">
        <label className="block text-[10px] text-gray-500">
          Fecha
          <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Horario de trabajo
          <input value={horarioTrabajo} onChange={(e) => setHorarioTrabajo(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <div className="md:col-span-2">
          <DniTrabajadorBuscador
            proyectoId={proyectoId}
            dni={dni}
            onDniChange={setDni}
            onLimpiar={limpiarTrabajador}
            onSeleccionar={(p) => void buscarTrabajador(p.dni)}
            errorDni={errorDni}
            buscando={buscandoTrabajador}
          />
        </div>
        <label className="block text-[10px] text-gray-500">
          Apellidos y nombres
          <input value={nombre} readOnly className={`${inputCls} mt-1 bg-gray-50`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Puesto de trabajo
          <input value={puesto} onChange={(e) => setPuesto(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Área a la que pertenece
          <input value={area} onChange={(e) => setArea(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Zona donde labora
          <input value={zonaLabora} onChange={(e) => setZonaLabora(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo de medición</h2>
        <SerieBuscador
          titulo="Equipo (marca / modelo) — N° de serie"
          requerido
          serie={serieEquipo}
          marca={marcaEquipo}
          modelo={modeloEquipo}
          estadoCal={estadoCalEquipo}
          listaAbierta={listaEquipoAbierta}
          sugerencias={sugerenciasEquipo}
          cargandoLista={cargandoSugerenciasEquipo}
          validando={buscandoEquipo}
          error={errorEquipo}
          onSerieChange={(v) => {
            setSerieEquipo(v);
            setListaEquipoAbierta(true);
            limpiarEquipo();
            void cargarSugerenciasEquipo(v);
          }}
          onFocus={() => {
            if (!proyectoId) {
              setErrorEquipo('Seleccione el proyecto antes de buscar equipos.');
              return;
            }
            setListaEquipoAbierta(true);
            if (serieEquipo.trim()) void cargarSugerenciasEquipo(serieEquipo);
          }}
          onBlur={() => {
            window.setTimeout(() => setListaEquipoAbierta(false), 200);
            if (serieEquipo.trim() && !equipoId) void buscarEquipo(serieEquipo);
          }}
          onSeleccionar={(s) => {
            setSerieEquipo(s);
            setListaEquipoAbierta(false);
            void buscarEquipo(s);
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

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-2">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Medidas de protección</h2>
        <label className="block text-[10px] text-gray-500">
          Filtro solar (marca / SPF / aplicación)
          <input value={filtroSolar} onChange={(e) => setFiltroSolar(e.target.value)} className={`${inputCls} mt-1`} />
        </label>
        <label className="block text-[10px] text-gray-500">
          Prendas
          <textarea value={prendas} onChange={(e) => setPrendas(e.target.value)} className={`${textareaCls} mt-1`} />
        </label>
      </section>

      <div className="flex flex-wrap gap-3 justify-end pb-8">
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('borrador')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] border hover:bg-gray-50 disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#134a84] disabled:opacity-50"
        >
          Continuar a firmas
        </button>
      </div>
    </div>
  );
}
