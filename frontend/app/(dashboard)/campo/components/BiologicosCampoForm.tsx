'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconDeviceFloppy, IconLoader2 } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from './NombreTrabajadorBuscador';
import { cargarCatalogosCampo, construirFichaOfflinePendiente, type EquipoProyectoCache, getRosterProyectoCached, guardarFichaPendiente, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const textareaCls = `${inputCls} min-h-[72px] resize-y`;

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';
const MAX_MUESTRAS = 4;
const CAMPO_VACIO = '---';

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface MuestraRow {
  cantidad: string;
  hora: string;
  tipoMuestreo: string;
  codigoMuestra: string;
  eColi: boolean;
  salmonella: boolean;
}

interface MuestraAireRow {
  cantidad: string;
  hora: string;
  tipoMuestreo: string;
  codigoMuestra: string;
  mohos: boolean;
  levaduras: boolean;
  aerobiosMesofilos: boolean;
}

type TipoBiologico = 'superficie' | 'aire';

function filasMuestraVacias(): MuestraRow[] {
  return Array.from({ length: MAX_MUESTRAS }, () => ({
    cantidad: '',
    hora: '',
    tipoMuestreo: '',
    codigoMuestra: '',
    eColi: false,
    salmonella: false,
  }));
}

function filasMuestraAireVacias(): MuestraAireRow[] {
  return Array.from({ length: MAX_MUESTRAS }, () => ({
    cantidad: '',
    hora: '',
    tipoMuestreo: '',
    codigoMuestra: '',
    mohos: false,
    levaduras: false,
    aerobiosMesofilos: false,
  }));
}

function textoOpcional(v: string): string {
  return v.trim() || CAMPO_VACIO;
}

export function BiologicosCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);

  const [fechaCampo, setFechaCampo] = useState('');
  const [area, setArea] = useState('');
  const [zonaEvaluada, setZonaEvaluada] = useState('');
  const [horarioTrabajo, setHorarioTrabajo] = useState('');
  const [colaboradorNoAplica, setColaboradorNoAplica] = useState(true);
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [tipoBiologico, setTipoBiologico] = useState<TipoBiologico>('superficie');
  const [muestras, setMuestras] = useState<MuestraRow[]>(() => filasMuestraVacias());
  const [muestrasAire, setMuestrasAire] = useState<MuestraAireRow[]>(() => filasMuestraAireVacias());
  const [ventilacion, setVentilacion] = useState('');
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [detallesDesinfeccion, setDetallesDesinfeccion] = useState('');
  const [observaciones, setObservaciones] = useState('');

  const actualizarMuestra = (idx: number, campo: keyof MuestraRow, valor: string | boolean) => {
    setMuestras((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const actualizarMuestraAire = (idx: number, campo: keyof MuestraAireRow, valor: string | boolean) => {
    setMuestrasAire((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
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
    }>(`/monitoreo/biologicos/prefill?${qs}`);
    setAgenteId(data.agente.id);
    setCodigoCadena(data.codigoCadena);
    setFechaCampo(data.fechaCampo);
    if (data.trabajador) {
      setPersonalId(data.trabajador.personalId);
      setDni(data.trabajador.dni);
      setNombre(data.trabajador.nombre);
      setPuesto(data.trabajador.puesto ?? '');
      setArea((prev) => (prev.trim() ? prev : data.trabajador?.area ?? ''));
    }
  }, []);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const bio = agentes.find((a) => a.nombre === 'Biológicos');
        if (bio) setAgenteId(bio.id);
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

  const buildPayload = (accion: 'borrador' | 'firmas') => {
    const horaInicio = '07:00';
    const horaFin = '19:00';
    return {
      accion,
      fichaId,
      codigoCadena,
      proyectoId,
      personalId: colaboradorNoAplica ? undefined : personalId || undefined,
      agenteId,
      fechaCampo,
      horaInicio,
      horaFin,
      dniEvaluado: colaboradorNoAplica ? undefined : dni || undefined,
      nombreEvaluado: colaboradorNoAplica ? undefined : nombre || undefined,
      puestoEvaluado: colaboradorNoAplica ? undefined : puesto || undefined,
      areaEvaluado: area || undefined,
      puntoMonitoreo: zonaEvaluada || undefined,
      notasCampo: observaciones || undefined,
      datosAgente: {
        empresa: EMPRESA_DEFAULT,
        tipoBiologico,
        colaboradorNoAplica,
        area: area || undefined,
        zonaEvaluada: zonaEvaluada || undefined,
        horarioTrabajo: horarioTrabajo.trim() || '—',
        muestras:
          tipoBiologico === 'superficie'
            ? muestras.map((m, i) => ({
                numero: i + 1,
                cantidad: textoOpcional(m.cantidad),
                hora: m.hora.trim() ? m.hora.slice(0, 5) : CAMPO_VACIO,
                tipoMuestreo: textoOpcional(m.tipoMuestreo),
                codigoMuestra: textoOpcional(m.codigoMuestra),
                eColi: m.eColi,
                salmonella: m.salmonella,
              }))
            : [],
        muestrasAire:
          tipoBiologico === 'aire'
            ? muestrasAire.map((m, i) => ({
                numero: i + 1,
                cantidad: textoOpcional(m.cantidad),
                hora: m.hora.trim() ? m.hora.slice(0, 5) : CAMPO_VACIO,
                tipoMuestreo: textoOpcional(m.tipoMuestreo),
                codigoMuestra: textoOpcional(m.codigoMuestra),
                mohos: m.mohos,
                levaduras: m.levaduras,
                aerobiosMesofilos: m.aerobiosMesofilos,
              }))
            : [],
        ventilacion: ventilacion || undefined,
        descripcionAmbiente: descripcionAmbiente || undefined,
        detallesDesinfeccion: detallesDesinfeccion || undefined,
        observaciones: observaciones || undefined,
      },
    };
  };

  const validar = (accion: 'borrador' | 'firmas'): string | null => {
    if (!proyectoId) return 'Seleccione un proyecto.';
    if (!agenteId) return 'No se pudo cargar el agente Biológicos.';
    if (!fechaCampo) return 'Indique la fecha de campo.';
    if (!area.trim()) return 'El área es obligatoria.';
    if (!zonaEvaluada.trim()) return 'La zona evaluada es obligatoria.';
    if (accion === 'firmas' && !colaboradorNoAplica) {
      if (!dni.trim() || !nombre.trim()) return 'Complete colaborador o marque No aplica.';
    }
    return null;
  };

  const guardar = async (accion: 'borrador' | 'firmas') => {
    const msg = validar(accion);
    if (msg) {
      setError(msg);
      return;
    }
    setError('');

    if (!apiOnline) {
      guardarFichaPendiente(construirFichaOfflinePendiente(buildPayload(accion)));
      setGuardadoOffline(true);
      setTimeout(() => setGuardadoOffline(false), 8000);
      return;
    }

    setGuardando(true);
    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/biologicos',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'firmas') {
        router.push(`/campo/firmas/${res.fichaId}`);
      }
    } catch (e) {
      setError(getErrorMessage(e, 'Error al guardar la ficha.'));
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-400">Cargando ficha de biológicos...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/campo" className="text-gray-400 hover:text-gray-600">
            <IconArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-[#0B2341] dark:text-white">
              Biológicos ({tipoBiologico === 'aire' ? 'Aire' : 'Superficie'})
            </h1>
            <p className="text-[11px] text-gray-500">
              Ficha de campo {tipoBiologico === 'aire' ? 'GLO-PY-PR-01-F-13' : 'GLO-PY-PR-01-F-12'}
            </p>
          </div>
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

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tipo de biológico</h2>
        <div className="flex flex-wrap gap-4">
          {(['superficie', 'aire'] as const).map((tipo) => (
            <label
              key={tipo}
              className={`flex items-center gap-2 text-[12px] rounded-lg border px-3 py-2 ${
                fichaId ? 'cursor-default opacity-70' : 'cursor-pointer'
              } ${
                tipoBiologico === tipo
                  ? 'border-[#0B2341] bg-[#0B2341]/5 dark:bg-white/5'
                  : 'border-black/[0.1] dark:border-white/[0.08]'
              }`}
            >
              <input
                type="radio"
                name="tipoBiologico"
                value={tipo}
                checked={tipoBiologico === tipo}
                disabled={Boolean(fichaId)}
                onChange={() => setTipoBiologico(tipo)}
              />
              Biológico ({tipo === 'aire' ? 'Aire' : 'Superficie'})
            </label>
          ))}
        </div>
      </section>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 border border-red-200 rounded-lg px-4 py-2">
          {error}
        </div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <div className="space-y-3 pb-3 border-b border-black/[0.06]">
          <div>
            <label className="text-[10.5px] font-semibold uppercase text-gray-500 block mb-1">Proyecto</label>
            <select
              value={proyectoId}
              onChange={(e) => {
                const nextId = e.target.value;
                setProyectoId(nextId);
                if (nextId) {
                  void cargarPrefill(nextId);
                  void precargarRosterProyecto(
                    nextId,
                    () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${nextId}`),
                    () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${nextId}`),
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
          </div>
          {proyectoId ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura />
          ) : null}
        </div>
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos generales</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Código de evaluación</label>
            <input readOnly value={codigoCadena} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Empresa</label>
            <input readOnly value={EMPRESA_DEFAULT} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área *</label>
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Ej. SS.HH" className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona evaluada *</label>
            <input
              value={zonaEvaluada}
              onChange={(e) => setZonaEvaluada(e.target.value)}
              placeholder="Ej. SS.HH (manija de lavamanos)"
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-3">
            <label className="text-[10.5px] text-gray-500 block mb-1">Horario de trabajo</label>
            <input
              value={horarioTrabajo}
              onChange={(e) => setHorarioTrabajo(e.target.value)}
              placeholder="— si no aplica"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Colaborador (opcional)</h2>
        <label className="flex items-center gap-2 text-[12px] cursor-pointer">
          <input
            type="checkbox"
            checked={colaboradorNoAplica}
            onChange={(e) => setColaboradorNoAplica(e.target.checked)}
          />
          No aplica (muestreo por fuente / superficie)
        </label>
        {!colaboradorNoAplica && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <NombreTrabajadorBuscador
              proyectoId={proyectoId}
              nombre={nombre}
              onNombreChange={setNombre}
              onSeleccionar={(t: DniTrabajadorResult) => {
                setPersonalId(t.id);
                setDni(t.dni);
                setNombre(`${t.apellidos} ${t.nombres}`.trim());
                setPuesto(t.cargo ?? '');
                setArea((prev) => (prev.trim() ? prev : t.area ?? ''));
              }}
              onLimpiar={() => {
                setPersonalId('');
                setDni('');
                setNombre('');
                setPuesto('');
              }}
              requerido={false}
              roster={getRosterProyectoCached(proyectoId)}
            />
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">DNI</label>
              <input readOnly value={dni} className={inputReadonly} />
            </div>
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Puesto de trabajo</label>
              <input value={puesto} onChange={(e) => setPuesto(e.target.value)} className={inputCls} />
            </div>
          </div>
        )}
      </section>

      {tipoBiologico === 'superficie' ? (
        <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">
            Identificación de muestra / Biológicos superficie
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-[11px] border-collapse">
              <thead>
                <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                  <th className="p-2 border w-10">N°</th>
                  <th className="p-2 border w-20">Cantidad</th>
                  <th className="p-2 border w-24">Hora</th>
                  <th className="p-2 border">Tipo de muestreo</th>
                  <th className="p-2 border">Código de la muestra</th>
                  <th className="p-2 border w-16 text-center">E. Coli</th>
                  <th className="p-2 border w-20 text-center">Salmonella</th>
                </tr>
              </thead>
              <tbody>
                {muestras.map((m, idx) => (
                  <tr key={idx}>
                    <td className="p-2 border text-center font-semibold">{String(idx + 1).padStart(2, '0')}</td>
                    <td className="p-1 border">
                      <input value={m.cantidad} onChange={(e) => actualizarMuestra(idx, 'cantidad', e.target.value)} placeholder="01" className={inputCls} />
                    </td>
                    <td className="p-1 border">
                      <input type="time" value={m.hora} onChange={(e) => actualizarMuestra(idx, 'hora', e.target.value)} className={inputCls} />
                    </td>
                    <td className="p-1 border">
                      <input value={m.tipoMuestreo} onChange={(e) => actualizarMuestra(idx, 'tipoMuestreo', e.target.value)} placeholder="superficie inerte irregular" className={inputCls} />
                    </td>
                    <td className="p-1 border">
                      <input value={m.codigoMuestra} onChange={(e) => actualizarMuestra(idx, 'codigoMuestra', e.target.value)} className={inputCls} />
                    </td>
                    <td className="p-1 border text-center">
                      <input type="checkbox" checked={m.eColi} onChange={(e) => actualizarMuestra(idx, 'eColi', e.target.checked)} className="h-4 w-4" />
                    </td>
                    <td className="p-1 border text-center">
                      <input type="checkbox" checked={m.salmonella} onChange={(e) => actualizarMuestra(idx, 'salmonella', e.target.checked)} className="h-4 w-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">
            Identificación de muestra / Biológicos aire
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[11px] border-collapse">
              <thead>
                <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                  <th className="p-2 border w-10">N°</th>
                  <th className="p-2 border w-20">Cantidad</th>
                  <th className="p-2 border w-24">Hora</th>
                  <th className="p-2 border">Tipo de muestreo</th>
                  <th className="p-2 border">Código de la muestra</th>
                  <th className="p-2 border w-20 text-center">Mohos</th>
                  <th className="p-2 border w-20 text-center">Levaduras</th>
                  <th className="p-2 border w-24 text-center">Aerobios Mesófilos</th>
                </tr>
              </thead>
              <tbody>
                {muestrasAire.map((m, idx) => (
                  <tr key={idx}>
                    <td className="p-2 border text-center font-semibold">{String(idx + 1).padStart(2, '0')}</td>
                    <td className="p-1 border">
                      <input value={m.cantidad} onChange={(e) => actualizarMuestraAire(idx, 'cantidad', e.target.value)} placeholder="01" className={inputCls} />
                    </td>
                    <td className="p-1 border">
                      <input type="time" value={m.hora} onChange={(e) => actualizarMuestraAire(idx, 'hora', e.target.value)} className={inputCls} />
                    </td>
                    <td className="p-1 border">
                      <input value={m.tipoMuestreo} onChange={(e) => actualizarMuestraAire(idx, 'tipoMuestreo', e.target.value)} placeholder="ambiental" className={inputCls} />
                    </td>
                    <td className="p-1 border">
                      <input value={m.codigoMuestra} onChange={(e) => actualizarMuestraAire(idx, 'codigoMuestra', e.target.value)} className={inputCls} />
                    </td>
                    <td className="p-1 border text-center">
                      <input type="checkbox" checked={m.mohos} onChange={(e) => actualizarMuestraAire(idx, 'mohos', e.target.checked)} className="h-4 w-4" />
                    </td>
                    <td className="p-1 border text-center">
                      <input type="checkbox" checked={m.levaduras} onChange={(e) => actualizarMuestraAire(idx, 'levaduras', e.target.checked)} className="h-4 w-4" />
                    </td>
                    <td className="p-1 border text-center">
                      <input type="checkbox" checked={m.aerobiosMesofilos} onChange={(e) => actualizarMuestraAire(idx, 'aerobiosMesofilos', e.target.checked)} className="h-4 w-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Ambiente y desinfección</h2>
        <div className="space-y-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Ventilación</label>
            <textarea value={ventilacion} onChange={(e) => setVentilacion(e.target.value)} className={textareaCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">
              Descripción del ambiente / Fuentes de exposición
            </label>
            <textarea value={descripcionAmbiente} onChange={(e) => setDescripcionAmbiente(e.target.value)} className={textareaCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">
              Detalles de desinfección (horario, frecuencia, insumos)
            </label>
            <textarea value={detallesDesinfeccion} onChange={(e) => setDetallesDesinfeccion(e.target.value)} className={textareaCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Observaciones</label>
            <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className={textareaCls} />
          </div>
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

      <div className="flex flex-wrap gap-3 justify-end">
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('borrador')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm"
        >
          {guardando ? <IconLoader2 size={16} className="animate-spin" /> : <IconDeviceFloppy size={16} />}
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B2341] text-white text-sm"
        >
          Guardar y firmas
        </button>
      </div>
    </div>
  );
}
