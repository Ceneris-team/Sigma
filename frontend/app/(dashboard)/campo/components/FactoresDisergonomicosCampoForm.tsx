'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconDeviceFloppy, IconLoader2 } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from './NombreTrabajadorBuscador';
import { cachePersonal, cargarCatalogosCampo, construirFichaOfflinePendiente, type EquipoProyectoCache, getPersonalCached, getRosterProyectoCached, guardarFichaPendiente, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';

const inputCls =
  'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const textareaCls = `${inputCls} min-h-[72px] resize-y`;

type RespuestaFactor = 'si' | 'no' | null;

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface GrupoFactor {
  factor: string;
  items: Array<{ id: string; texto: string }>;
}

interface TareaPuestoRow {
  item: string;
  descripcion: string;
  duracion: string;
}

interface PosturaForzadaRow {
  observacion: string;
  tiempo: string;
}

interface MobiliarioRow {
  numero: string;
  descripcion: string;
}

const CAMPOS_MANIPULACION = [
  { key: 'pesoCarga', label: 'Peso de carga' },
  { key: 'fuerzaInicial', label: 'Fuerza inicial (empuje, arrastre)' },
  { key: 'fuerzaSostenida', label: 'Fuerza sostenida (empuje, arrastre)' },
  { key: 'distanciaRecorrido', label: 'Distancia de recorrido' },
  { key: 'distanciaInicialHorizontalHi', label: 'Distancia inicial horizontal Hi' },
  { key: 'distanciaInicialVerticalVi', label: 'Distancia inicial vertical Vi' },
  { key: 'distanciaFinalHorizontalHf', label: 'Distancia final horizontal Hf' },
  { key: 'distanciaFinalVerticalVf', label: 'Distancia final vertical Vf' },
  { key: 'desplazamientoVertical', label: 'Desplazamiento vertical |Vi-Vf|' },
  { key: 'tipoAgarre', label: 'Tipo de agarre (bueno, regular, malo)' },
  { key: 'frecuencia', label: 'Frecuencia (traslado, empuje, arrastre / min)' },
  { key: 'alturaAgarre', label: 'Altura de agarre (cadera, hombros)' },
  { key: 'anguloAsimetria', label: 'Ángulo de asimetría' },
  { key: 'estaturaPersona', label: 'Estatura de la Persona' },
] as const;

const CAMPOS_TAREAS_REPETITIVAS_LABELS: Record<string, string> = {
  extension: 'Extension',
  flexion: 'Flexion',
  torsion: 'Torsión',
  inclinacionLateral: 'Inclinación Lateral',
  supinacionPronacion: 'Supinación / Pronación',
  tareaLigera: 'Tarea Ligera',
  tareaDura: 'Tarea Dura',
  casiMaximo: 'Casi Máximo',
};

function tareasPuestoVacias(): TareaPuestoRow[] {
  return Array.from({ length: 5 }, (_, i) => ({
    item: String(i + 1).padStart(2, '0'),
    descripcion: '',
    duracion: '',
  }));
}

function posturasVacias(): PosturaForzadaRow[] {
  return Array.from({ length: 4 }, () => ({ observacion: '', tiempo: '' }));
}

function mobiliarioVacias(): MobiliarioRow[] {
  return Array.from({ length: 4 }, (_, i) => ({
    numero: String(i + 1).padStart(2, '0'),
    descripcion: '',
  }));
}

function tareasRepetitivasVacias() {
  return {
    cuello: { extension: '', flexion: '', torsion: '', inclinacionLateral: '' },
    brazo: { extension: '', flexion: '' },
    muneca: { extension: '', flexion: '', supinacionPronacion: '' },
    esfuerzoMano: { tareaLigera: '', tareaDura: '', casiMaximo: '' },
  };
}

function FactorRespuesta({
  itemId,
  value,
  onChange,
}: {
  itemId: string;
  value: RespuestaFactor;
  onChange: (v: RespuestaFactor) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-3">
      <label className="flex items-center gap-1 text-[10px] cursor-pointer">
        <input
          type="radio"
          name={`factor-${itemId}`}
          checked={value === 'si'}
          onChange={() => onChange('si')}
          className="shrink-0"
        />
        Sí
      </label>
      <label className="flex items-center gap-1 text-[10px] cursor-pointer">
        <input
          type="radio"
          name={`factor-${itemId}`}
          checked={value === 'no'}
          onChange={() => onChange('no')}
          className="shrink-0"
        />
        No
      </label>
      <button
        type="button"
        onClick={() => onChange(null)}
        className="text-[9px] text-gray-400 hover:text-gray-600 underline"
      >
        Limpiar
      </button>
    </div>
  );
}

export function FactoresDisergonomicosCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [catalogo, setCatalogo] = useState<GrupoFactor[]>([]);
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
  const [zonaLabora, setZonaLabora] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [errorDni, setErrorDni] = useState('');

  const [factoresRiesgo, setFactoresRiesgo] = useState<Record<string, RespuestaFactor>>({});
  const [tareasPuesto, setTareasPuesto] = useState<TareaPuestoRow[]>(() => tareasPuestoVacias());
  const [descripcionAreaTrabajo, setDescripcionAreaTrabajo] = useState('');
  const [posturasForzadas, setPosturasForzadas] = useState<PosturaForzadaRow[]>(() => posturasVacias());
  const [tareasRepetitivas, setTareasRepetitivas] = useState(tareasRepetitivasVacias);
  const [manipulacionCarga, setManipulacionCarga] = useState<Record<string, string>>({});
  const [mobiliarioHerramientas, setMobiliarioHerramientas] = useState<MobiliarioRow[]>(() =>
    mobiliarioVacias(),
  );

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    try {
      const data = await apiFetch<{
        agente: { id: string };
        fechaCampo: string;
        codigoCadena: string;
        catalogo: { factores: GrupoFactor[] };
        datosPorDefecto: {
          factoresRiesgo: Record<string, RespuestaFactor>;
          tareasPuesto: TareaPuestoRow[];
          descripcionAreaTrabajo: string;
          posturasForzadas: PosturaForzadaRow[];
          tareasRepetitivas: ReturnType<typeof tareasRepetitivasVacias>;
          manipulacionCarga: Record<string, string>;
          mobiliarioHerramientas: MobiliarioRow[];
        };
        trabajador: {
          personalId: string;
          dni: string;
          nombre: string;
          puesto: string | null;
          area: string | null;
        } | null;
      }>(`/monitoreo/disergonomicos/prefill?${qs}`);
      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
      setCatalogo(data.catalogo.factores);
      setFactoresRiesgo(data.datosPorDefecto.factoresRiesgo);
      setTareasPuesto(data.datosPorDefecto.tareasPuesto);
      setDescripcionAreaTrabajo(data.datosPorDefecto.descripcionAreaTrabajo);
      setPosturasForzadas(data.datosPorDefecto.posturasForzadas);
      setTareasRepetitivas(data.datosPorDefecto.tareasRepetitivas);
      setManipulacionCarga(data.datosPorDefecto.manipulacionCarga);
      setMobiliarioHerramientas(data.datosPorDefecto.mobiliarioHerramientas);
      if (data.trabajador) {
        setPersonalId(data.trabajador.personalId);
        setDni(data.trabajador.dni);
        setNombre(data.trabajador.nombre);
        setPuesto(data.trabajador.puesto ?? '');
        setArea((prev) => (prev.trim() ? prev : data.trabajador?.area ?? ''));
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
  }, [limpiarTrabajador]);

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
        const fd = agentes.find((a) => a.nombre === 'F. Disergonómicos');
        if (fd) setAgenteId(fd.id);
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
  }, [proyectoIdParam, cargarPrefill]);

  const setFactor = (id: string, valor: RespuestaFactor) => {
    setFactoresRiesgo((prev) => ({ ...prev, [id]: valor }));
  };

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId,
    codigoCadena,
    proyectoId,
    personalId: personalId || undefined,
    agenteId,
    fechaCampo,
    horaInicio,
    horaFin,
    dniEvaluado: dni || undefined,
    nombreEvaluado: nombre || undefined,
    puestoEvaluado: puesto || undefined,
    areaEvaluado: area || undefined,
    puntoMonitoreo: zonaLabora || undefined,
    datosAgente: {
      factoresRiesgo,
      tareasPuesto,
      descripcionAreaTrabajo: descripcionAreaTrabajo || undefined,
      posturasForzadas,
      tareasRepetitivas,
      manipulacionCarga,
      mobiliarioHerramientas,
      zonaLabora: zonaLabora || undefined,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) {
      setError('Seleccione un proyecto.');
      return;
    }
    if (!agenteId) {
      setError('No se pudo cargar el agente. Recargue la página.');
      return;
    }
    if (!fechaCampo) {
      setError('Indique la fecha de campo.');
      return;
    }
    if (accion === 'firmas' && (!dni.trim() || !nombre.trim())) {
      setError('Complete el colaborador evaluado.');
      return;
    }
    if (accion === 'firmas' && !area.trim()) {
      setError('El área del trabajador es obligatoria.');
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
        '/monitoreo/fichas/disergonomicos',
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
    return <div className="p-8 text-center text-gray-400">Cargando ficha de factores disergonómicos...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Factores Disergonómicos
          </h1>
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
        <p className="text-[12px] text-gray-500">
          Código: <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          <span className="ml-3 text-[10px]">GLO-PY-PR-01-F-14</span>
        </p>
        <div className="pt-2 border-t space-y-3">
          <select
            value={proyectoId}
            onChange={(e) => {
              const id = e.target.value;
              setProyectoId(id);
              if (id) {
                void cargarPrefill(id);
                void precargarRosterProyecto(
                  id,
                  () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${id}`),
                  () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${id}`),
                );
              } else {
                setCodigoCadena('');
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
          {proyectoId ? <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura /> : null}
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{error}</div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos generales</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="block">
            <span className="text-[10px] text-gray-500 uppercase">Fecha</span>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="text-[10px] text-gray-500 uppercase">Hora inicio</span>
            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="text-[10px] text-gray-500 uppercase">Hora fin</span>
            <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="text-[10px] text-gray-500 uppercase">Zona donde labora</span>
            <input value={zonaLabora} onChange={(e) => setZonaLabora(e.target.value)} className={inputCls} />
          </label>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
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
          <input readOnly value={dni} placeholder="DNI" className={inputReadonly} />
          <input readOnly value={puesto} placeholder="Puesto" className={inputReadonly} />
          <input readOnly value={area} placeholder="Área" className={inputReadonly} />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Identificación de factor de riesgo disergonómico
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[10px] border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
                <th className="p-2 border w-28">Factor</th>
                <th className="p-2 border">Consideración</th>
                <th className="p-2 border w-28 text-center">SÍ / NO</th>
              </tr>
            </thead>
            <tbody>
              {catalogo.map((grupo) =>
                grupo.items.map((item, idx) => (
                  <tr key={item.id}>
                    {idx === 0 ? (
                      <td className="p-2 border align-top font-semibold" rowSpan={grupo.items.length}>
                        {grupo.factor}
                      </td>
                    ) : null}
                    <td className="p-2 border align-top leading-snug">{item.texto}</td>
                    <td className="p-2 border align-middle">
                      <FactorRespuesta
                        itemId={item.id}
                        value={factoresRiesgo[item.id] ?? null}
                        onChange={(v) => setFactor(item.id, v)}
                      />
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Principales tareas del puesto
        </h2>
        <table className="w-full text-[10px] border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
              <th className="p-1.5 border w-12">Item</th>
              <th className="p-1.5 border">Descripción</th>
              <th className="p-1.5 border w-24">Duración</th>
            </tr>
          </thead>
          <tbody>
            {tareasPuesto.map((row, idx) => (
              <tr key={idx}>
                <td className="p-1 border text-center font-mono">{row.item}</td>
                <td className="p-0.5 border">
                  <input
                    value={row.descripcion}
                    onChange={(e) =>
                      setTareasPuesto((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, descripcion: e.target.value } : r)),
                      )
                    }
                    className={inputCls}
                  />
                </td>
                <td className="p-0.5 border">
                  <input
                    value={row.duracion}
                    onChange={(e) =>
                      setTareasPuesto((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, duracion: e.target.value } : r)),
                      )
                    }
                    className={inputCls}
                    placeholder="2h"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <label className="block">
          <span className="text-[10px] text-gray-500 uppercase">
            Descripción del área de trabajo / observaciones / incidencias / controles
          </span>
          <textarea
            value={descripcionAreaTrabajo}
            onChange={(e) => setDescripcionAreaTrabajo(e.target.value)}
            className={textareaCls}
          />
        </label>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">1. Posturas forzadas</h2>
        <table className="w-full text-[10px] border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
              <th className="p-1.5 border">Observaciones de las tareas</th>
              <th className="p-1.5 border w-24">Tiempo</th>
            </tr>
          </thead>
          <tbody>
            {posturasForzadas.map((row, idx) => (
              <tr key={idx}>
                <td className="p-0.5 border">
                  <input
                    value={row.observacion}
                    onChange={(e) =>
                      setPosturasForzadas((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, observacion: e.target.value } : r)),
                      )
                    }
                    className={inputCls}
                  />
                </td>
                <td className="p-0.5 border">
                  <input
                    value={row.tiempo}
                    onChange={(e) =>
                      setPosturasForzadas((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, tiempo: e.target.value } : r)),
                      )
                    }
                    className={inputCls}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">2. Tareas repetitivas</h2>
        <div className="grid md:grid-cols-2 gap-4">
          {(
            [
              ['cuello', 'CUELLO', ['extension', 'flexion', 'torsion', 'inclinacionLateral']],
              ['brazo', 'BRAZO', ['extension', 'flexion']],
              ['muneca', 'MUÑECA', ['extension', 'flexion', 'supinacionPronacion']],
              ['esfuerzoMano', 'ESFUERZO DE MANO', ['tareaLigera', 'tareaDura', 'casiMaximo']],
            ] as const
          ).map(([key, titulo, campos]) => (
            <div key={key} className="border rounded-lg overflow-hidden">
              <div className="px-2 py-1 bg-gray-50 dark:bg-[#0a1828]/80 text-[10px] font-bold uppercase">
                {titulo}
              </div>
              <div className="p-2 space-y-1">
                {campos.map((campo) => (
                  <label key={campo} className="flex items-center gap-2 text-[10px]">
                    <span className="w-32 shrink-0 uppercase text-gray-500">{CAMPOS_TAREAS_REPETITIVAS_LABELS[campo] || campo}</span>
                    <input
                      value={(tareasRepetitivas[key] as Record<string, string>)[campo] ?? ''}
                      onChange={(e) =>
                        setTareasRepetitivas((prev) => ({
                          ...prev,
                          [key]: { ...prev[key], [campo]: e.target.value },
                        }))
                      }
                      className={inputCls}
                      placeholder="rep/min"
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">3. Manipulación manual de carga</h2>
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-2">
            {CAMPOS_MANIPULACION.map((c) => (
              <label key={c.key} className="block">
                <span className="text-[9px] text-gray-500 uppercase">{c.label}</span>
                <input
                  value={manipulacionCarga[c.key] ?? ''}
                  onChange={(e) =>
                    setManipulacionCarga((prev) => ({ ...prev, [c.key]: e.target.value }))
                  }
                  className={inputCls}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-col items-center justify-center">
            <Image
              src="/images/imagen_ficha_factores_disergonomicos.jpeg"
              alt="Croquis biomecánico de manipulación manual de carga"
              width={500}
              height={320}
              className="max-h-[320px] w-auto object-contain border rounded-lg"
            />
            <span className="text-[9px] text-gray-400 mt-1 text-center">
              Referencia biomecánica: Hi, Vi, Hf, Vf
            </span>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Mobiliario / herramientas</h2>
        <table className="w-full text-[10px] border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
              <th className="p-1.5 border w-12">N°</th>
              <th className="p-1.5 border">Descripción</th>
            </tr>
          </thead>
          <tbody>
            {mobiliarioHerramientas.map((row, idx) => (
              <tr key={idx}>
                <td className="p-1 border text-center font-mono">{row.numero}</td>
                <td className="p-0.5 border">
                  <input
                    value={row.descripcion}
                    onChange={(e) =>
                      setMobiliarioHerramientas((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, descripcion: e.target.value } : r)),
                      )
                    }
                    className={inputCls}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
          className="flex items-center gap-2 px-4 py-2 rounded-lg border text-[12px] hover:bg-gray-50 disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] hover:bg-[#134a82] disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
          Guardar y firmar
        </button>
      </div>
    </div>
  );
}
