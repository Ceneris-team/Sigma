'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconLoader2, IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from './EquipoSelector';
import { DniTrabajadorBuscador } from './DniTrabajadorBuscador';
import {
  cachePersonal,
  cargarCatalogosCampo,
  type EquipoProyectoCache,
  getPersonalCached,
  precargarRosterProyecto,
  type RosterPersonalProyecto,
  subscribeConnectivity,
} from '../campo-offline';
import { useGuardadoOfflineConFirmas } from './useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from './ErrorFichaModal';
import { usePreguntaFirmasBorrador } from './usePreguntaFirmasBorrador';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const inputCls =
  'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const textareaCls = `${inputCls} min-h-[64px] resize-y`;
const selectCls = `${inputCls} cursor-pointer`;

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }
interface CatalogoIcl { id: string; descripcion: string; valor: number; }
interface CatalogoTasa { id: string; descripcion: string; valor: number; }

interface MedicionRow {
  item: string;
  actividad: string;
  tasaMetabolicaId: string | null;
  ta: string;
  tg: string;
  v: string;
  hr: string;
}

function medicionesVacias(): MedicionRow[] {
  return [
    { item: '01', actividad: '', tasaMetabolicaId: null, ta: '', tg: '', v: '', hr: '' },
    { item: '02', actividad: '', tasaMetabolicaId: null, ta: '', tg: '', v: '', hr: '' },
    { item: '03', actividad: '', tasaMetabolicaId: null, ta: '', tg: '', v: '', hr: '' },
  ];
}

function CampoLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[9px] font-semibold uppercase tracking-wide text-gray-500 block mb-1">
      {children}
    </span>
  );
}

function RadioGroup({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: Array<{ value: string; label: string }>;
  value: string | null;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      {options.map((opt) => (
        <label key={opt.value} className="flex items-center gap-1 text-[11px] cursor-pointer">
          <input
            type="radio"
            name={name}
            checked={value === opt.value}
            onChange={() => onChange(opt.value)}
            className="shrink-0"
          />{' '}
          {opt.label}
        </label>
      ))}
    </div>
  );
}

export function EstresTermicoFrioCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';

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

  // Datos del trabajador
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
  const [buscandoTrabajador, setBuscandoTrabajador] = useState(false);

  // Equipos (ahora usando EquipoSelector)
  const [equipo, setEquipo] = useState<EquipoProyectoCache | null>(null);
  const [equipo2, setEquipo2] = useState<EquipoProyectoCache | null>(null);

  const [horaInicioMonitoreo, setHoraInicioMonitoreo] = useState('');
  const [horaFinMonitoreo, setHoraFinMonitoreo] = useState('');

  // Catálogos
  const [catalogoIcl, setCatalogoIcl] = useState<CatalogoIcl[]>([]);
  const [catalogoTasa, setCatalogoTasa] = useState<CatalogoTasa[]>([]);

  // Datos del lugar y ropa
  const [condicionesAtmosfericas, setCondicionesAtmosfericas] = useState('');
  const [lugarActividad, setLugarActividad] = useState('');
  const [condicionTecho, setCondicionTecho] = useState<'bajo_techo' | 'al_aire_libre' | null>(null);
  const [calefaccionTipo, setCalefaccionTipo] = useState('');
  const [calefaccionFrecuencia, setCalefaccionFrecuencia] = useState('');
  const [descripcionPrenda, setDescripcionPrenda] = useState('');
  const [iclId, setIclId] = useState<string | null>(null);
  const [partesNoCubiertas, setPartesNoCubiertas] = useState('');
  const [prendaExteriorExterior, setPrendaExteriorExterior] = useState<'si' | 'no' | null>(null);

  // Actividades y mediciones
  const [actividadesRealizadas, setActividadesRealizadas] = useState('');
  const [mediciones, setMediciones] = useState<MedicionRow[]>(() => medicionesVacias());
  const [observaciones, setObservaciones] = useState('');

  // Derivados
  const iclValor = catalogoIcl.find((c) => c.id === iclId)?.valor ?? '';
  const tasaMetabolicaWm2 = (() => {
    const row = mediciones.find((m) => m.tasaMetabolicaId);
    if (!row) return '';
    return String(catalogoTasa.find((c) => c.id === row.tasaMetabolicaId)?.valor ?? '');
  })();

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const cargarPrefill = useCallback(
    async (pid: string, dniVal?: string) => {
      if (!pid) return;
      const qs = new URLSearchParams({ proyecto_id: pid });
      if (dniVal?.trim()) qs.set('dni', dniVal.trim());
      try {
        const data = await apiFetch<{
          agente: { id: string };
          fechaCampo: string;
          codigoCadena: string;
          datosPorDefecto: Record<string, unknown>;
          trabajador: {
            personalId: string;
            dni: string;
            nombre: string;
            puesto: string | null;
            area: string | null;
          } | null;
          catalogos: { iclRopa: CatalogoIcl[]; tasaMetabolica: CatalogoTasa[] };
        }>(`/monitoreo/estres-termico-frio/prefill?${qs}`);
        setAgenteId(data.agente.id);
        setCodigoCadena(data.codigoCadena);
        setFechaCampo(data.fechaCampo);
        if (data.catalogos?.iclRopa) setCatalogoIcl(data.catalogos.iclRopa);
        if (data.catalogos?.tasaMetabolica) setCatalogoTasa(data.catalogos.tasaMetabolica);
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

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const agente = agentes.find((a) => a.nombre === 'Estrés Térmico por Frío (<+10 °C)');
        if (!agente && !offline) console.warn('Agente Estrés Térmico por Frío no encontrado');
        if (proyectoIdParam) {
          setProyectoId(proyectoIdParam);
          await cargarPrefill(proyectoIdParam);
          await precargarRosterProyecto(
            proyectoIdParam,
            () =>
              apiFetch<RosterPersonalProyecto[]>(
                `/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`,
              ),
            () =>
              apiFetch<EquipoProyectoCache[]>(
                `/monitoreo/equipos?proyecto_id=${proyectoIdParam}`,
              ),
          );
        }
      } catch {
        /* ignora */
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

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
    notasCampo: observaciones || undefined,
    equipoId: equipo?.id || undefined,
    equipoId2: equipo2?.id || undefined,
    datosAgente: {
      horaInicioMonitoreo,
      horaFinMonitoreo,
      tasaMetabolicaWm2,
      // icl se envía como valor numérico para que el PDF lo muestre directamente
      icl: String(iclValor),
      iclId,
      condicionesAtmosfericas,
      lugarActividad,
      condicionTecho,
      calefaccionTipo,
      calefaccionFrecuencia,
      descripcionPrenda,
      partesNoCubiertas,
      prendaExteriorExterior,
      actividadesRealizadas,
      // Cada fila incluye el valor numérico de tasa metabólica resuelto
      mediciones: mediciones.map((m) => ({
        item: m.item,
        actividad: m.actividad,
        tasaMetabolicaId: m.tasaMetabolicaId,
        tasaMetabolica: m.tasaMetabolicaId
          ? String(catalogoTasa.find((c) => c.id === m.tasaMetabolicaId)?.valor ?? '')
          : '',
        ta: m.ta,
        tg: m.tg,
        v: m.v,
        hr: m.hr,
      })),
      observaciones,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) {
      mostrarErrorValidacion('Seleccione un proyecto.');
      return;
    }
    if (!agenteId) {
      mostrarErrorValidacion('Agente no resuelto. Recargue la página.');
      return;
    }
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    setGuardando(true);
    cerrarError();
    setGuardadoOffline(false);
    try {
      if (!apiOnline) {
        setGuardadoOffline(true);
        setGuardando(false); guardandoRef.current = false;
        iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/estres-termico-frio');
        return;
      }
      const res = await apiFetch<{ fichaId: string; codigoCadena: string; siguientePaso: string }>(
        '/monitoreo/fichas/estres-termico-frio',
        { method: 'POST', body: JSON.stringify(buildPayload(accion)) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false); guardandoRef.current = false;
    }
  };

  const agregarFilaMedicion = () =>
    setMediciones((prev) => [
      ...prev,
      {
        item: String(prev.length + 1).padStart(2, '0'),
        actividad: '',
        tasaMetabolicaId: null,
        ta: '',
        tg: '',
        v: '',
        hr: '',
      },
    ]);
  const eliminarFilaMedicion = (idx: number) =>
    setMediciones((prev) => prev.filter((_, i) => i !== idx));

  const handleProyectoChange = (id: string) => {
    setProyectoId(id);
    setEquipo(null);
    setEquipo2(null);
    if (id) {
      void cargarPrefill(id);
      void precargarRosterProyecto(
        id,
        () =>
          apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${id}`),
        () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${id}`),
      );
    } else {
      setCodigoCadena('');
    }
  };

  if (loading)
    return (
      <div className="p-8 text-center text-gray-400">
        Cargando ficha de estrés térmico por frío...
      </div>
    );

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      {/* Navegación */}
      <Link
        href="/campo"
        className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600"
      >
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      {/* Cabecera */}
      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Estrés Térmico por Frío (&lt;+10 °C)
            </h1>
            <p className="text-[12px] text-gray-500 mt-0.5">FICHA DE CAMPO</p>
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
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-gray-500">
          <span>
            Código:{' '}
            <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          </span>
          <span>
            Versión: <span className="font-mono">01</span>
          </span>
          <span>
            Fecha versión: <span className="font-mono">15/01/2024</span>
          </span>
          <span>
            Código doc: <span className="font-mono">GLO-PY-PR-01-F-05</span>
          </span>
        </div>
        <div className="pt-2 border-t space-y-3">
          <select
            value={proyectoId}
            onChange={(e) => handleProyectoChange(e.target.value)}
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

      {/* SECCIÓN 1: Datos generales del trabajador */}
      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Datos generales y del trabajador
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="block">
            <CampoLabel>Fecha</CampoLabel>
            <input
              type="date"
              value={fechaCampo}
              onChange={(e) => setFechaCampo(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <CampoLabel>Hora inicio (horario trabajo)</CampoLabel>
            <input
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <CampoLabel>Hora fin (horario trabajo)</CampoLabel>
            <input
              type="time"
              value={horaFin}
              onChange={(e) => setHoraFin(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <CampoLabel>Zona donde labora</CampoLabel>
            <input
              value={zonaLabora}
              onChange={(e) => setZonaLabora(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <DniTrabajadorBuscador
              proyectoId={proyectoId}
              dni={dni}
              onDniChange={setDni}
              onLimpiar={limpiarTrabajador}
              onBuscar={(d) => void buscarTrabajador(d)}
              errorDni={errorDni}
              buscando={buscandoTrabajador}
            />
          </div>
          <input readOnly value={nombre} placeholder="Nombre" className={inputReadonly} />
          <input readOnly value={puesto} placeholder="Puesto" className={inputReadonly} />
          <input readOnly value={area} placeholder="Área" className={inputReadonly} />
        </div>
      </section>

      {/* SECCIÓN 2: Equipos */}
      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <EquipoSelector
            titulo="Equipo 1 (Marca / Modelo)"
            requerido
            proyectoId={proyectoId}
            value={equipo?.id ?? ''}
            onChange={setEquipo}
          />
          <EquipoSelector
            titulo="Equipo 2 (Marca / Modelo) — Opcional"
            proyectoId={proyectoId}
            value={equipo2?.id ?? ''}
            onChange={(e) => setEquipo2(e?.id !== equipo?.id ? e : null)}
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t">
          <label className="block">
            <CampoLabel>Hora de inicio monitoreo</CampoLabel>
            <input
              type="time"
              value={horaInicioMonitoreo}
              onChange={(e) => setHoraInicioMonitoreo(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <CampoLabel>Hora de finalización monitoreo</CampoLabel>
            <input
              type="time"
              value={horaFinMonitoreo}
              onChange={(e) => setHoraFinMonitoreo(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <CampoLabel>Tasa metabólica (W/m²) — CONSIDERACIÓN</CampoLabel>
            <input
              readOnly
              value={tasaMetabolicaWm2}
              className={inputReadonly}
              placeholder="Autocompletado desde tabla de mediciones"
            />
          </label>
          <label className="block">
            <CampoLabel>Icl (clo) — CONSIDERACIÓN</CampoLabel>
            <input
              readOnly
              value={iclValor}
              className={inputReadonly}
              placeholder="Autocompletado desde selección de prenda"
            />
          </label>
        </div>
      </section>

      {/* SECCIÓN 3: Descripción del lugar de trabajo */}
      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Descripción del lugar de trabajo
        </h2>
        <p className="text-[10px] text-gray-400 -mt-2">
          Si es necesario, use el reverso para hacer un dibujo del lugar.
        </p>
        <label className="block">
          <CampoLabel>Condiciones atmosféricas externas</CampoLabel>
          <textarea
            value={condicionesAtmosfericas}
            onChange={(e) => setCondicionesAtmosfericas(e.target.value)}
            className={textareaCls}
            placeholder="El personal realiza labores al aire libre..."
          />
        </label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <CampoLabel>Lugar donde realiza la actividad</CampoLabel>
            <input
              value={lugarActividad}
              onChange={(e) => setLugarActividad(e.target.value)}
              className={inputCls}
            />
          </label>
          <div>
            <CampoLabel>Condición de techo</CampoLabel>
            <RadioGroup
              name="condicionTecho"
              options={[
                { value: 'bajo_techo', label: 'BAJO TECHO' },
                { value: 'al_aire_libre', label: 'AL AIRE LIBRE' },
              ]}
              value={condicionTecho}
              onChange={(v) => setCondicionTecho(v as 'bajo_techo' | 'al_aire_libre')}
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <CampoLabel>Calefacción — Tipo</CampoLabel>
            <input
              value={calefaccionTipo}
              onChange={(e) => setCalefaccionTipo(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <CampoLabel>Calefacción — Frecuencia</CampoLabel>
            <input
              value={calefaccionFrecuencia}
              onChange={(e) => setCalefaccionFrecuencia(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>
      </section>

      {/* SECCIÓN 4: Tipo de prenda (Ver Tabla N° 07 de CEN-PY-PR-06-I-01) */}
      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Tipo de prenda de traje utilizada durante evaluación
        </h2>
        <p className="text-[10px] text-gray-400 -mt-2">Ver Tabla N° 07 de CEN-PY-PR-06-I-01</p>
        <label className="block">
          <CampoLabel>Descripción detallada (indicar material)</CampoLabel>
          <textarea
            value={descripcionPrenda}
            onChange={(e) => setDescripcionPrenda(e.target.value)}
            className={textareaCls}
            placeholder="Medias delgadas, polo manga larga, paso montaña, calentador grueso, cota malla, pantalón térmico..."
          />
        </label>
        <label className="block">
          <CampoLabel>Código para Icl (Tabla 07)</CampoLabel>
          <select
            value={iclId ?? ''}
            onChange={(e) => setIclId(e.target.value || null)}
            className={selectCls}
          >
            <option value="">Seleccionar conjunto de ropa...</option>
            {catalogoIcl.map((c) => (
              <option key={c.id} value={c.id}>
                {c.descripcion} — {c.valor} clo
              </option>
            ))}
          </select>
        </label>
        {iclValor !== '' && (
          <p className="text-[11px] text-[#185FA5] font-medium">
            Icl seleccionado: <strong>{iclValor} clo</strong>
          </p>
        )}
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <CampoLabel>Partes del cuerpo no cubiertas por prendas</CampoLabel>
            <input
              value={partesNoCubiertas}
              onChange={(e) => setPartesNoCubiertas(e.target.value)}
              className={inputCls}
              placeholder="Rostro (medio)"
            />
          </label>
          <div>
            <CampoLabel>¿Prenda externa diseñada para uso en exterior?</CampoLabel>
            <RadioGroup
              name="prendaExterior"
              options={[
                { value: 'si', label: 'SÍ' },
                { value: 'no', label: 'NO' },
              ]}
              value={prendaExteriorExterior}
              onChange={(v) => setPrendaExteriorExterior(v as 'si' | 'no')}
            />
          </div>
        </div>
      </section>

      {/* SECCIÓN 5: Tipo de actividades realizadas (Ver Tabla N° 06 de CEN-PY-PR-06-I-01) */}
      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Tipo de actividades realizadas
        </h2>
        <p className="text-[10px] text-gray-400 -mt-2">Ver Tabla N° 06 de CEN-PY-PR-06-I-01</p>
        <label className="block">
          <CampoLabel>
            Descripción detallada (indicar todas las actividades y su tiempo de exposición)
          </CampoLabel>
          <textarea
            value={actividadesRealizadas}
            onChange={(e) => setActividadesRealizadas(e.target.value)}
            className={textareaCls}
          />
        </label>
      </section>

      {/* SECCIÓN 6: Resultados de mediciones */}
      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Resultados de mediciones
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[10px] border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
                <th className="p-2 border w-10">N°</th>
                <th className="p-2 border">Actividades</th>
                <th className="p-2 border w-52">Código Tasa Metabólica (ver tabla 6)</th>
                <th className="p-2 border w-20">TA (°C)</th>
                <th className="p-2 border w-20">TG (°C)</th>
                <th className="p-2 border w-20">V (m/s)</th>
                <th className="p-2 border w-20">HR (%)</th>
                <th className="p-2 border w-10"></th>
              </tr>
            </thead>
            <tbody>
              {mediciones.map((row, idx) => (
                <tr key={idx}>
                  <td className="p-2 border text-center font-mono">{row.item}</td>
                  <td className="p-0.5 border">
                    <input
                      value={row.actividad}
                      onChange={(e) =>
                        setMediciones((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, actividad: e.target.value } : r,
                          ),
                        )
                      }
                      className={inputCls}
                    />
                  </td>
                  <td className="p-0.5 border">
                    <select
                      value={row.tasaMetabolicaId ?? ''}
                      onChange={(e) =>
                        setMediciones((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, tasaMetabolicaId: e.target.value || null }
                              : r,
                          ),
                        )
                      }
                      className={selectCls}
                    >
                      <option value="">—</option>
                      {catalogoTasa.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.valor} — {c.descripcion}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-0.5 border">
                    <input
                      value={row.ta}
                      onChange={(e) =>
                        setMediciones((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, ta: e.target.value } : r))
                        )
                      }
                      className={inputCls}
                    />
                  </td>
                  <td className="p-0.5 border">
                    <input
                      value={row.tg}
                      onChange={(e) =>
                        setMediciones((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, tg: e.target.value } : r))
                        )
                      }
                      className={inputCls}
                    />
                  </td>
                  <td className="p-0.5 border">
                    <input
                      value={row.v}
                      onChange={(e) =>
                        setMediciones((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, v: e.target.value } : r))
                        )
                      }
                      className={inputCls}
                    />
                  </td>
                  <td className="p-0.5 border">
                    <input
                      value={row.hr}
                      onChange={(e) =>
                        setMediciones((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, hr: e.target.value } : r))
                        )
                      }
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border text-center">
                    <button
                      type="button"
                      onClick={() => eliminarFilaMedicion(idx)}
                      className="text-red-500 hover:text-red-700"
                      title="Eliminar fila"
                    >
                      <IconTrash size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={agregarFilaMedicion}
          className="flex items-center gap-1 text-[11px] text-[#185FA5] hover:underline"
        >
          <IconPlus size={13} /> Agregar fila
        </button>
        <div className="pt-3 border-t">
          <label className="block">
            <CampoLabel>Observaciones y/o comentarios</CampoLabel>
            <textarea
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              className={textareaCls}
            />
          </label>
        </div>
      </section>

      {modalOffline}
      {modalFirmasBorrador}

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará automáticamente cuando haya conexión. También puede sincronizarla desde{' '}
            <Link href={enEspacio('/campo/sincronizacion')} className="underline font-semibold">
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
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null} Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] hover:bg-[#134a82] disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null} Guardar y firmar
        </button>
      </div>
    </div>
  );
}
