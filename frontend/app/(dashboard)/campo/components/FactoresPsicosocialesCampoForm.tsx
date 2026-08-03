'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconLoader2 } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { notificarFichaRegistrada } from '@/modules/espacios/notificar-ficha';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from './NombreTrabajadorBuscador';
import { cachePersonal, cargarCatalogosCampo, type EquipoProyectoCache, getPersonalCached, getRosterProyectoCached, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from './useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from './ErrorFichaModal';
import { usePreguntaFirmasBorrador } from './usePreguntaFirmasBorrador';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';

const inputCls =
  'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const textareaCls = `${inputCls} min-h-[72px] resize-y`;

type EscalaFrecuencia =
  | 'siempre'
  | 'muchas_veces'
  | 'algunas_veces'
  | 'solo_alguna_vez'
  | 'nunca'
  | null;

type EscalaPreocupacion =
  | 'muy_preocupado'
  | 'bastante_preocup'
  | 'mas_o_menos_preocup'
  | 'poco_preocup'
  | 'nada_preocup'
  | null;

type OpcionTrabajoDomestico =
  | 'casi_todo'
  | 'mas_mitad'
  | 'aprox_mitad'
  | 'menos_mitad'
  | 'tareas_puntuales'
  | 'nada'
  | null;

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface Pregunta {
  id: string;
  texto: string;
}

interface EscalaLabel {
  key: string;
  label: string;
  short: string;
}

interface TareaPuestoRow {
  item: string;
  descripcion: string;
  duracionPct: string;
}

interface CatalogoPsicosocial {
  escalaFrecuencia: EscalaLabel[];
  escalaPreocupacion: EscalaLabel[];
  opcionesTrabajoDomestico: Array<{ key: string; label: string }>;
  apartado1: Pregunta[];
  apartado2: Pregunta[];
  apartado3: Pregunta[];
  apartado4: Pregunta[];
  apartado5Domestico: Pregunta[];
  apartado6: Pregunta[];
}

function tareasPuestoVacias(): TareaPuestoRow[] {
  return Array.from({ length: 8 }, (_, i) => ({
    item: String(i + 1).padStart(2, '0'),
    descripcion: '',
    duracionPct: '',
  }));
}

function TablaLikertFrecuencia({
  titulo,
  preguntas,
  respuestas,
  escala,
  onChange,
  instruccionExtra,
}: {
  titulo: string;
  preguntas: Pregunta[];
  respuestas: Record<string, EscalaFrecuencia>;
  escala: EscalaLabel[];
  onChange: (id: string, valor: EscalaFrecuencia) => void;
  instruccionExtra?: string;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-[12px] font-semibold text-[#185FA5] uppercase">{titulo}</h3>
      <p className="text-[10px] text-gray-500 italic">
        Elige una sola respuesta para cada una de las siguientes preguntas:
      </p>
      {instruccionExtra ? (
        <p className="text-[10px] font-medium text-gray-700 dark:text-gray-300">{instruccionExtra}</p>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[9px] border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[8px] uppercase text-gray-500">
              <th className="p-2 border w-[38%]">Preguntas</th>
              <th className="p-2 border text-center" colSpan={escala.length}>
                Respuestas
              </th>
            </tr>
            <tr className="bg-gray-50/80 dark:bg-[#0a1828]/40 text-[7px] uppercase text-gray-500">
              <th className="p-1 border" />
              {escala.map((e) => (
                <th key={e.key} className="p-1 border text-center leading-tight">
                  {e.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preguntas.map((p, idx) => (
              <tr key={p.id}>
                <td className="p-2 border align-top leading-snug text-gray-900 dark:text-gray-100">
                  {idx + 1}. {p.texto}
                </td>
                {escala.map((e) => (
                  <td key={e.key} className="p-1 border text-center align-middle">
                    <input
                      type="radio"
                      name={p.id}
                      checked={respuestas[p.id] === e.key}
                      onChange={() => onChange(p.id, e.key as EscalaFrecuencia)}
                      className="cursor-pointer"
                      title={e.label}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TablaLikertPreocupacion({
  titulo,
  preguntas,
  respuestas,
  escala,
  onChange,
}: {
  titulo: string;
  preguntas: Pregunta[];
  respuestas: Record<string, EscalaPreocupacion>;
  escala: EscalaLabel[];
  onChange: (id: string, valor: EscalaPreocupacion) => void;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-[12px] font-semibold text-[#185FA5] uppercase">{titulo}</h3>
      <p className="text-[10px] text-gray-500 italic">
        Elige una sola respuesta para cada una de las siguientes preguntas:
      </p>
      <p className="text-[10px] font-medium text-gray-700 dark:text-gray-300">
        En estos momentos, ¿Estás preocupado/a...
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[9px] border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[8px] uppercase text-gray-500">
              <th className="p-2 border w-[38%]">Preguntas</th>
              <th className="p-2 border text-center" colSpan={escala.length}>
                Respuestas
              </th>
            </tr>
            <tr className="bg-gray-50/80 dark:bg-[#0a1828]/40 text-[7px] uppercase text-gray-500">
              <th className="p-1 border" />
              {escala.map((e) => (
                <th key={e.key} className="p-1 border text-center leading-tight">
                  {e.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preguntas.map((p, idx) => (
              <tr key={p.id}>
                <td className="p-2 border align-top leading-snug text-gray-900 dark:text-gray-100">
                  {idx + 1}. {p.texto}
                </td>
                {escala.map((e) => (
                  <td key={e.key} className="p-1 border text-center align-middle">
                    <input
                      type="radio"
                      name={p.id}
                      checked={respuestas[p.id] === e.key}
                      onChange={() => onChange(p.id, e.key as EscalaPreocupacion)}
                      className="cursor-pointer"
                      title={e.label}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FactoresPsicosocialesCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const editandoBorrador = !!searchParams.get('ficha_id');

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [catalogo, setCatalogo] = useState<CatalogoPsicosocial | null>(null);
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
  const [horaInicio, setHoraInicio] = useState('06:30');
  const [horaFin, setHoraFin] = useState('18:30');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [errorDni, setErrorDni] = useState('');

  const [tareasPuesto, setTareasPuesto] = useState<TareaPuestoRow[]>(() => tareasPuestoVacias());
  const [apartado1, setApartado1] = useState<Record<string, EscalaFrecuencia>>({});
  const [apartado2, setApartado2] = useState<Record<string, EscalaFrecuencia>>({});
  const [apartado3, setApartado3] = useState<Record<string, EscalaPreocupacion>>({});
  const [apartado4, setApartado4] = useState<Record<string, EscalaFrecuencia>>({});
  const [apartado5TrabajoDomestico, setApartado5TrabajoDomestico] = useState<OpcionTrabajoDomestico>(null);
  const [apartado5, setApartado5] = useState<Record<string, EscalaFrecuencia>>({});
  const [apartado6, setApartado6] = useState<Record<string, EscalaFrecuencia>>({});
  const [cambiosPuesto, setCambiosPuesto] = useState('');
  const [observacionesCuestionario, setObservacionesCuestionario] = useState('');

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const cargarPrefill = useCallback(
    async (pid: string, dniVal?: string, editando = false) => {
      if (!pid) return;
      const qs = new URLSearchParams({ proyecto_id: pid });
      if (dniVal?.trim()) qs.set('dni', dniVal.trim());
      try {
        const data = await apiFetch<{
          agente: { id: string };
          fechaCampo: string;
          codigoCadena: string;
          catalogo: CatalogoPsicosocial;
          datosPorDefecto: {
            tareasPuesto: TareaPuestoRow[];
            apartado1: Record<string, EscalaFrecuencia>;
            apartado2: Record<string, EscalaFrecuencia>;
            apartado3: Record<string, EscalaPreocupacion>;
            apartado4: Record<string, EscalaFrecuencia>;
            apartado5TrabajoDomestico: OpcionTrabajoDomestico;
            apartado5: Record<string, EscalaFrecuencia>;
            apartado6: Record<string, EscalaFrecuencia>;
            cambiosPuesto: string;
            observacionesCuestionario: string;
          };
          trabajador: {
            personalId: string;
            dni: string;
            nombre: string;
            puesto: string | null;
            area: string | null;
          } | null;
        }>(`/monitoreo/psicosocial/prefill?${qs}`);

        setAgenteId(data.agente.id);
        setCatalogo(data.catalogo);
        // Al editar un borrador solo necesitamos el catálogo de preguntas; el
        // resto lo provee `useCargarBorrador` con los datos guardados.
        if (editando) return;
        setCodigoCadena(data.codigoCadena);
        setFechaCampo(data.fechaCampo);
        setTareasPuesto(data.datosPorDefecto.tareasPuesto);
        setApartado1(data.datosPorDefecto.apartado1);
        setApartado2(data.datosPorDefecto.apartado2);
        setApartado3(data.datosPorDefecto.apartado3);
        setApartado4(data.datosPorDefecto.apartado4);
        setApartado5TrabajoDomestico(data.datosPorDefecto.apartado5TrabajoDomestico);
        setApartado5(data.datosPorDefecto.apartado5);
        setApartado6(data.datosPorDefecto.apartado6);
        setCambiosPuesto(data.datosPorDefecto.cambiosPuesto);
        setObservacionesCuestionario(data.datosPorDefecto.observacionesCuestionario);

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
    },
    [limpiarTrabajador],
  );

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
        const fp = agentes.find((a) => a.nombre === 'F. Psicosociales');
        if (fp) setAgenteId(fp.id);
        if (proyectoIdParam) {
          // Al editar mantenemos el prefill para el catálogo, sin pisar lo guardado.
          if (offline) setProyectoId(proyectoIdParam);
          else await cargarPrefill(proyectoIdParam, undefined, editandoBorrador);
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
    const rec = <T,>(v: unknown): Record<string, T> => (v && typeof v === 'object' ? (v as Record<string, T>) : {});
    const d = f.datosAgente ?? {};
    setFichaId(f.id);
    if (f.codigoCadena) setCodigoCadena(f.codigoCadena);
    if (f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio) || '06:30');
    setHoraFin(hhmm(f.horaFin) || '18:30');
    setDni(f.dniEvaluado ?? '');
    setNombre(f.nombreEvaluado ?? '');
    setPuesto(f.puestoEvaluado ?? '');
    setArea(f.areaEvaluado ?? '');
    setPersonalId(f.personalId ?? '');
    if (Array.isArray(d.tareasPuesto)) setTareasPuesto(d.tareasPuesto as TareaPuestoRow[]);
    setApartado1(rec<EscalaFrecuencia>(d.apartado1));
    setApartado2(rec<EscalaFrecuencia>(d.apartado2));
    setApartado3(rec<EscalaPreocupacion>(d.apartado3));
    setApartado4(rec<EscalaFrecuencia>(d.apartado4));
    if (d.apartado5TrabajoDomestico != null) setApartado5TrabajoDomestico(d.apartado5TrabajoDomestico as OpcionTrabajoDomestico);
    setApartado5(rec<EscalaFrecuencia>(d.apartado5));
    setApartado6(rec<EscalaFrecuencia>(d.apartado6));
    setCambiosPuesto(str(d.cambiosPuesto));
    setObservacionesCuestionario(str(d.observacionesCuestionario));
  });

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
    datosAgente: {
      tareasPuesto,
      apartado1,
      apartado2,
      apartado3,
      apartado4,
      apartado5TrabajoDomestico,
      apartado5,
      apartado6,
      cambiosPuesto: cambiosPuesto || undefined,
      observacionesCuestionario: observacionesCuestionario || undefined,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) {
      mostrarErrorValidacion('Seleccione un proyecto.');
      return;
    }
    if (!agenteId) {
      mostrarErrorValidacion('No se pudo cargar el agente. Recargue la página.');
      return;
    }
    if (!fechaCampo) {
      mostrarErrorValidacion('Indique la fecha de campo.');
      return;
    }
    if (accion === 'firmas' && (!dni.trim() || !nombre.trim())) {
      mostrarErrorValidacion('Complete el colaborador evaluado.');
      return;
    }
    if (accion === 'firmas' && !area.trim()) {
      mostrarErrorValidacion('El área del trabajador es obligatoria.');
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
      iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/psicosocial');
      return;
    }

    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/psicosocial',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      void notificarFichaRegistrada('Factores Psicosociales');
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
      <div className="p-8 text-center text-gray-400">Cargando ficha de factores psicosociales...</div>
    );
  }

  const escalaFrecuencia = catalogo?.escalaFrecuencia ?? [];
  const escalaPreocupacion = catalogo?.escalaPreocupacion ?? [];

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Factores Psicosociales (versión corta)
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
          <span className="ml-3 text-[10px]">GLO-PY-PR-01-F-16</span>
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

      {modalError}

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
          <input readOnly value={puesto} placeholder="Puesto de trabajo" className={inputReadonly} />
          <input readOnly value={area} placeholder="Área a la que pertenece" className={inputReadonly} />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Principales tareas del puesto</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-[10px] border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
                <th className="p-2 border w-12">N°</th>
                <th className="p-2 border">Principales tareas del puesto</th>
                <th className="p-2 border w-28">Duración (%)</th>
              </tr>
            </thead>
            <tbody>
              {tareasPuesto.map((row, idx) => (
                <tr key={row.item}>
                  <td className="p-2 border text-center font-mono text-gray-900 dark:text-gray-100">{row.item}</td>
                  <td className="p-1 border">
                    <input
                      value={row.descripcion}
                      onChange={(e) => {
                        const next = [...tareasPuesto];
                        next[idx] = { ...next[idx], descripcion: e.target.value };
                        setTareasPuesto(next);
                      }}
                      className={inputCls}
                      placeholder="Descripción de la tarea"
                    />
                  </td>
                  <td className="p-1 border">
                    <input
                      value={row.duracionPct}
                      onChange={(e) => {
                        const next = [...tareasPuesto];
                        next[idx] = { ...next[idx], duracionPct: e.target.value };
                        setTareasPuesto(next);
                      }}
                      className={`${inputCls} text-center`}
                      placeholder="%"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {catalogo ? (
        <>
          <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5">
            <TablaLikertFrecuencia
              titulo="Apartado 1"
              preguntas={catalogo.apartado1}
              respuestas={apartado1}
              escala={escalaFrecuencia}
              onChange={(id, v) => setApartado1((prev) => ({ ...prev, [id]: v }))}
            />
          </section>

          <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5">
            <TablaLikertFrecuencia
              titulo="Apartado 2"
              preguntas={catalogo.apartado2}
              respuestas={apartado2}
              escala={escalaFrecuencia}
              onChange={(id, v) => setApartado2((prev) => ({ ...prev, [id]: v }))}
            />
          </section>

          <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5">
            <TablaLikertPreocupacion
              titulo="Apartado 3"
              preguntas={catalogo.apartado3}
              respuestas={apartado3}
              escala={escalaPreocupacion}
              onChange={(id, v) => setApartado3((prev) => ({ ...prev, [id]: v }))}
            />
          </section>

          <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5">
            <TablaLikertFrecuencia
              titulo="Apartado 4"
              preguntas={catalogo.apartado4}
              respuestas={apartado4}
              escala={escalaFrecuencia}
              onChange={(id, v) => setApartado4((prev) => ({ ...prev, [id]: v }))}
            />
          </section>

          <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
            <h2 className="text-[12px] font-semibold text-[#185FA5] uppercase">Apartado 5</h2>
            <p className="text-[10px] text-gray-600 dark:text-gray-400">
              Estas preguntas son para trabajadores/as que viven con otras personas (pareja, hijos/as, padres,
              etc.). Si vives solo/a, pasa al apartado 6.
            </p>
            <div className="space-y-2">
              <p className="text-[10px] font-semibold text-gray-900 dark:text-gray-100">
                1. ¿Qué parte del trabajo familiar y doméstico haces tú?
              </p>
              <div className="space-y-1">
                {catalogo.opcionesTrabajoDomestico.map((op) => (
                  <label
                    key={op.key}
                    className="flex items-center gap-2 text-[10px] cursor-pointer text-gray-900 dark:text-gray-100"
                  >
                    <input
                      type="radio"
                      name="trabajo-domestico"
                      checked={apartado5TrabajoDomestico === op.key}
                      onChange={() => setApartado5TrabajoDomestico(op.key as OpcionTrabajoDomestico)}
                    />
                    {op.label}
                  </label>
                ))}
              </div>
            </div>
            <TablaLikertFrecuencia
              titulo="Apartado 5 — Preguntas 2 a 4"
              preguntas={catalogo.apartado5Domestico}
              respuestas={apartado5}
              escala={escalaFrecuencia}
              onChange={(id, v) => setApartado5((prev) => ({ ...prev, [id]: v }))}
            />
          </section>

          <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5">
            <TablaLikertFrecuencia
              titulo="Apartado 6"
              preguntas={catalogo.apartado6}
              respuestas={apartado6}
              escala={escalaFrecuencia}
              onChange={(id, v) => setApartado6((prev) => ({ ...prev, [id]: v }))}
            />
          </section>
        </>
      ) : null}

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Observaciones</h2>
        <label className="block">
          <span className="text-[10px] text-gray-500 uppercase">
            Cambios en tu puesto de trabajo (jornada, actividades, COVID-19, etc.)
          </span>
          <textarea
            value={cambiosPuesto}
            onChange={(e) => setCambiosPuesto(e.target.value)}
            className={textareaCls}
          />
        </label>
        <label className="block">
          <span className="text-[10px] text-gray-500 uppercase">Observaciones (cuestionario)</span>
          <textarea
            value={observacionesCuestionario}
            onChange={(e) => setObservacionesCuestionario(e.target.value)}
            className={textareaCls}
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

      <div className="flex flex-wrap gap-3 justify-end pb-8">
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('borrador')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[#185FA5] text-[#185FA5] text-[12px] hover:bg-[#185FA5]/5 disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#134a84] disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
          Guardar y firmar
        </button>
      </div>
    </div>
  );
}
