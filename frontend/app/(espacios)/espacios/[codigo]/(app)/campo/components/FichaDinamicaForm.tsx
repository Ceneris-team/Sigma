'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconLoader2 } from '@tabler/icons-react';
import { ApiError, apiFetch, getErrorMessage } from '@/lib/api';
import {
  erroresCabecera,
  erroresDeRespuesta,
  erroresPorClave,
  validarDatosFicha,
  type ErrorDatoFicha,
} from '@/modules/campo/validar-datos-ficha';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { RenderizadorFicha } from '@/components/campo/RenderizadorFicha';
import { useOpcionesCatalogo } from '@/modules/catalogos/useOpcionesCatalogo';
import { CAT_GENERAL } from '@/modules/catalogos/campos-catalogo';
import {
  aDatosAgente,
  cabeceraOtraCadena,
  desdeDatosAgente,
  formularioDeFicha,
  registrarCadena,
  rutaFichaDinamica,
  valoresIniciales,
  type CadenaRegistrada,
  type DefinicionFicha,
  type FormularioEsquema,
  type ValoresFicha,
} from '@/modules/campo/ficha-dinamica';
import { DniTrabajadorBuscador } from './DniTrabajadorBuscador';
import { FotosFichaDinamica } from './FotosFichaDinamica';
import { RevisionPdfEquipo } from './RevisionPdfEquipo';
import { useErrorFichaModal } from './ErrorFichaModal';
import { usePreguntaFirmasBorrador } from './usePreguntaFirmasBorrador';
import { hhmm, type FichaGuardada } from '../useCargarBorrador';
import {
  construirFichaOfflinePendiente,
  EVENTO_EDICION_DINAMICA_ENVIADA,
  guardarFichaPendiente,
  type EdicionDinamicaEnviada,
} from '../campo-offline';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_SUPERVISOR } from '@/modules/auth/roles.generated';

function crearIntentoEdicion(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

type ResultadoEdicion = { fichaId: string; codigoCadena: string; versionEdicion: number } | { conflictoId: string };

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';
const labelCls = 'text-[12px] font-medium text-gray-700 dark:text-gray-300';
const tarjetaCls =
  'bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-4';

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}
interface Equipo {
  id: string;
  numeroSerie: string;
  marca?: string | null;
  modelo?: string | null;
  tipoNombre?: string | null;
}
interface Trabajador {
  id: string;
  dni: string;
  nombreCompleto?: string;
  nombres: string;
  apellidos: string;
  puestoReal?: string | null;
  cargo: string | null;
  area?: string | null;
}

/** Cabecera común a todas las fichas (no depende del agente). */
type Cabecera = {
  proyectoId: string;
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  equipoId: string;
  personalId: string;
  dni: string;
  nombre: string;
  puesto: string;
  area: string;
  punto: string;
  notas: string;
};

const hoy = () => new Date().toISOString().slice(0, 10);

const cabeceraVacia = (proyectoId: string): Cabecera => ({
  proyectoId,
  fechaCampo: hoy(),
  horaInicio: '07:00',
  horaFin: '15:00',
  equipoId: '',
  personalId: '',
  dni: '',
  nombre: '',
  puesto: '',
  area: '',
  punto: '',
  notas: '',
});

type Accion = 'borrador' | 'firmas';

function ErrorCampo({ id, mensaje }: { id: string; mensaje?: string }) {
  if (!mensaje) return null;
  return (
    <p id={`${id}-error`} role="alert" className="mt-1 text-[11px] text-red-600">
      {mensaje}
    </p>
  );
}

/**
 * HT-43 (SIG-342): ficha ÚNICA de campo para los agentes con formulario
 * diseñado. La cabecera (proyecto, fecha, horas, equipo y a quién/qué se
 * evalúa según el tipo de referencia del agente) es la de todas las fichas; el
 * cuerpo lo genera `RenderizadorFicha` desde la definición publicada.
 *
 * Un borrador se reabre con la definición congelada en la propia ficha
 * (HU-26), no con la vigente: si el agente publicó otra versión después, la
 * ficha sigue viéndose y validándose como se creó.
 */
export function FichaDinamicaForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const agenteIdParam = sp.get('agente_id') ?? '';
  const proyectoIdParam = sp.get('proyecto_id') ?? sp.get('proyectoId') ?? '';
  const fichaIdParam = sp.get('ficha_id') ?? '';

  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [definicion, setDefinicion] = useState<DefinicionFicha | null>(null);
  const [formulario, setFormulario] = useState<FormularioEsquema | null>(null);
  const [versionFicha, setVersionFicha] = useState<number | null>(null);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);

  const [fichaId, setFichaId] = useState<string | undefined>();
  const [versionEdicion, setVersionEdicion] = useState<number>();
  const [envioEdicion, setEnvioEdicion] = useState<{ conflictoId?: string; sincronizada?: boolean } | null>(null);
  const intentoOffline = useRef<string | undefined>(undefined);
  const { usuario } = useAuth();

  useEffect(() => {
    const alEnviar = (evento: Event) => {
      const { intentoId, conflictoId } = (evento as CustomEvent<EdicionDinamicaEnviada>).detail;
      if (intentoId === intentoOffline.current) setEnvioEdicion({ conflictoId, sincronizada: !conflictoId });
    };
    window.addEventListener(EVENTO_EDICION_DINAMICA_ENVIADA, alEnviar);
    return () => window.removeEventListener(EVENTO_EDICION_DINAMICA_ENVIADA, alEnviar);
  }, []);
  const [codigoCadena, setCodigoCadena] = useState('');
  // HT-43-T04: en Cerro Verde la ficha llega tras las condiciones ambientales
  // del día; su fecha es la fecha de campo.
  const caFecha = sp.get('caFecha') ?? '';
  const [cab, setCab] = useState<Cabecera>(() => ({
    ...cabeceraVacia(proyectoIdParam),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(caFecha) ? { fechaCampo: caFecha } : {}),
  }));
  const [valores, setValores] = useState<ValoresFicha>({});
  const areasMaestras = useOpcionesCatalogo(CAT_GENERAL.AREA);
  const [vistaExtraccion, setVistaExtraccion] = useState(0);
  /** HT-43-T02: mensaje por clave (campos del esquema y `cabecera.*`). */
  const [errores, setErrores] = useState<Record<string, string>>({});
  /** HT-43-T03: cadenas guardadas en esta jornada (multicadena). */
  const [cadenas, setCadenas] = useState<CadenaRegistrada[]>([]);

  const [buscandoDni, setBuscandoDni] = useState(false);
  const [errorDni, setErrorDni] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false); // anti doble envío: evita fichas duplicadas
  /** Última combinación agente|ficha cargada o puesta en la URL por un guardado. */
  const urlSincronizadaRef = useRef<string | null>(null);

  /**
   * HT-43-T03: la URL sigue a la cadena en pantalla, para que recargar (o
   * volver desde firmas) abra la misma ficha y no la anterior de la jornada.
   */
  const sincronizarUrl = useCallback(
    (agenteId: string, proyectoId: string, id?: string) => {
      urlSincronizadaRef.current = `${agenteId}|${id ?? ''}`;
      router.replace(enEspacio(rutaFichaDinamica({ agenteId, proyectoId, fichaId: id })), {
        scroll: false,
      });
    },
    [router],
  );

  const { mostrarErrorValidacion, mostrarError, cerrarError, modalError } = useErrorFichaModal();
  const { preguntarFirmasBorrador, modalFirmasBorrador } = usePreguntaFirmasBorrador();

  /** Quita el error de una clave en cuanto el usuario la corrige. */
  const limpiarError = useCallback((clave: string) => {
    setErrores((prev) => {
      if (!(clave in prev)) return prev;
      const resto = { ...prev };
      delete resto[clave];
      return resto;
    });
  }, []);

  const fijar = useCallback(
    <K extends keyof Cabecera>(k: K, v: Cabecera[K]) => {
      setCab((prev) => ({ ...prev, [k]: v }));
      const errorDe: Partial<Record<keyof Cabecera, string>> = {
        dni: 'cabecera.dniEvaluado',
        nombre: 'cabecera.nombreEvaluado',
        area: 'cabecera.areaEvaluado',
        punto: 'cabecera.puntoMonitoreo',
      };
      const clave = errorDe[k];
      if (clave) limpiarError(clave);
    },
    [limpiarError],
  );

  const cambiarValor = useCallback(
    (clave: string, v: string) => {
      setValores((prev) => ({ ...prev, [clave]: v }));
      limpiarError(clave);
    },
    [limpiarError],
  );

  /** Pinta los errores en sus campos y lleva la vista al primero. */
  const mostrarErroresCampos = useCallback(
    (lista: ErrorDatoFicha[], titulo: string) => {
      setErrores(erroresPorClave(lista));
      mostrarErrorValidacion(
        lista.length === 1
          ? `${titulo}: ${lista[0].mensaje}`
          : `${titulo}: hay ${lista.length} campos por corregir (marcados en rojo).`,
      );
      requestAnimationFrame(() => {
        document
          .querySelector('[aria-invalid="true"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
    [mostrarErrorValidacion],
  );

  // Carga: ficha (si se edita un borrador) → definición del agente → catálogos.
  useEffect(() => {
    // Tras guardar, la URL pasa a la cadena en pantalla (`sincronizarUrl`):
    // ese cambio no debe recargar lo que ya está en pantalla.
    const clave = `${agenteIdParam}|${fichaIdParam}`;
    if (urlSincronizadaRef.current === clave) return;
    urlSincronizadaRef.current = clave;
    intentoOffline.current = undefined;
    void (async () => {
      try {
        let agenteId = agenteIdParam;
        let ficha: FichaGuardada | null = null;
        if (fichaIdParam) {
          ficha = await apiFetch<FichaGuardada>(`/monitoreo/fichas/${fichaIdParam}`);
          agenteId = ficha.agenteId;
        }
        if (!agenteId) throw new Error('Falta el agente de la ficha.');

        const [def, proys] = await Promise.all([
          apiFetch<DefinicionFicha>(`/monitoreo/agentes/${agenteId}/definicion`),
          apiFetch<Proyecto[]>('/monitoreo/proyectos'),
        ]);
        setEnvioEdicion(null);
        setDefinicion(def);
        setProyectos(proys);

        if (ficha) {
          const congelada = formularioDeFicha(ficha.agenteDefinicion);
          const form = congelada ?? def.formulario;
          const ver = (ficha.agenteDefinicion as { version?: number } | null)?.version;
          setFormulario(form);
          setVersionFicha(typeof ver === 'number' ? ver : null);
          setFichaId(ficha.id);
          setVersionEdicion(ficha.versionEdicion);
          setCodigoCadena(ficha.codigoCadena ?? '');
          setValores(desdeDatosAgente(form, ficha.datosAgente));
          setCab({
            proyectoId: ficha.proyectoId,
            fechaCampo: String(ficha.fechaCampo ?? '').slice(0, 10) || hoy(),
            horaInicio: hhmm(ficha.horaInicio) || '07:00',
            horaFin: hhmm(ficha.horaFin) || '15:00',
            equipoId: ficha.equipoId ?? '',
            personalId: ficha.personalId ?? '',
            dni: ficha.dniEvaluado ?? '',
            nombre: ficha.nombreEvaluado ?? '',
            puesto: ficha.puestoEvaluado ?? '',
            area: ficha.areaEvaluado ?? '',
            punto: ficha.puntoMonitoreo ?? '',
            notas: ficha.notasCampo ?? '',
          });
        } else {
          setFormulario(def.formulario);
          setVersionFicha(def.version);
          setValores(valoresIniciales(def.formulario));
        }
      } catch (e) {
        setErrorCarga(getErrorMessage(e, 'No se pudo cargar la ficha.'));
      } finally {
        setCargando(false);
      }
    })();
  }, [agenteIdParam, fichaIdParam]);

  // Equipos del proyecto elegido.
  useEffect(() => {
    if (!cab.proyectoId) return;
    void (async () => {
      try {
        setEquipos(await apiFetch<Equipo[]>(`/monitoreo/equipos?proyecto_id=${cab.proyectoId}`));
      } catch {
        setEquipos([]);
      }
    })();
  }, [cab.proyectoId]);

  const limpiarTrabajador = useCallback(() => {
    setCab((p) => ({ ...p, personalId: '', nombre: '', puesto: '', area: '' }));
    setErrorDni('');
  }, []);

  const buscarTrabajador = useCallback(
    async (dni: string) => {
      const d = dni.trim();
      if (!d) return limpiarTrabajador();
      if (!cab.proyectoId) {
        setErrorDni('Seleccione el proyecto antes de buscar al trabajador.');
        return;
      }
      setBuscandoDni(true);
      setErrorDni('');
      try {
        const qs = new URLSearchParams({ proyecto_id: cab.proyectoId, fecha_campo: cab.fechaCampo });
        const t = await apiFetch<Trabajador | null>(`/monitoreo/personal/${encodeURIComponent(d)}?${qs}`);
        if (!t) throw new Error();
        setCab((p) => ({
          ...p,
          personalId: t.id,
          dni: t.dni,
          nombre: t.nombreCompleto ?? `${t.nombres} ${t.apellidos}`.trim(),
          puesto: t.puestoReal ?? t.cargo ?? '',
          area: p.area.trim() ? p.area : (t.area ?? ''),
        }));
      } catch {
        limpiarTrabajador();
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      } finally {
        setBuscandoDni(false);
      }
    },
    [cab.proyectoId, cab.fechaCampo, limpiarTrabajador],
  );

  const payload = (accion: Accion, datosAgente: Record<string, unknown>) => {
    if (!definicion || !formulario) return null;
    return {
      accion,
      fichaId,
      codigoCadena: codigoCadena || undefined,
      proyectoId: cab.proyectoId,
      agenteId: definicion.agente.id,
      personalId: cab.personalId || undefined,
      equipoId: cab.equipoId || undefined,
      fechaCampo: cab.fechaCampo,
      horaInicio: cab.horaInicio,
      horaFin: cab.horaFin,
      dniEvaluado: cab.dni || undefined,
      nombreEvaluado: cab.nombre || undefined,
      puestoEvaluado: cab.puesto || undefined,
      areaEvaluado: cab.area || undefined,
      puntoMonitoreo: cab.punto || undefined,
      notasCampo: cab.notas || undefined,
      datosAgente,
    };
  };

  /**
   * Guarda la ficha y devuelve su id (o null si no se guardó).
   * - `otraCadena`: tras guardar el borrador deja la pantalla lista para la
   *   siguiente cadena de la jornada (HT-43-T03, multicadena).
   * - `silencioso`: guardado previo a subir fotos; no abre el aviso de firmas.
   */
  const guardar = async (
    accion: Accion,
    opciones: { otraCadena?: boolean; silencioso?: boolean } = {},
  ): Promise<string | null> => {
    if (!definicion || !formulario || envioEdicion) return null;
    if (!cab.proyectoId) {
      mostrarErrorValidacion('Seleccione un proyecto.');
      return null;
    }
    if (cab.horaFin <= cab.horaInicio) {
      mostrarErrorValidacion('La hora de fin debe ser posterior a la de inicio.');
      return null;
    }

    // HT-43-T02: misma validación que el servidor, antes de enviar. Borrador:
    // solo valores mal formados; firmas: también los obligatorios.
    const modo = accion === 'firmas' ? 'envio' : 'borrador';
    const r = validarDatosFicha(formulario, aDatosAgente(formulario, valores), modo);
    const errCab =
      modo === 'envio'
        ? erroresCabecera(definicion.agente.tipoReferencia, {
            dniEvaluado: cab.dni,
            nombreEvaluado: cab.nombre,
            areaEvaluado: cab.area,
            puntoMonitoreo: cab.punto,
          })
        : [];
    if (!r.valido || errCab.length) {
      mostrarErroresCampos([...errCab, ...r.errores], 'Revisa la ficha');
      return null;
    }
    setErrores({});

    const body = payload(accion, r.datos);
    if (!body) return null;
    if (fichaId && !versionEdicion) {
      mostrarError('Vuelve a abrir la ficha para cargar la versión de edición.');
      return null;
    }
    if (guardandoRef.current) return null;
    const intentoEdicionId = fichaId ? crearIntentoEdicion() : undefined;
    const datosEnvio = { ...body, versionEdicion, intentoEdicionId };
    guardandoRef.current = true;
    setGuardando(true);
    cerrarError();
    try {
      const res = await apiFetch<ResultadoEdicion>(
        '/monitoreo/fichas/dinamica',
        {
          method: 'POST',
          body: datosEnvio,
          headers: intentoEdicionId ? { 'Idempotency-Key': intentoEdicionId } : undefined,
        },
      );
      if ('conflictoId' in res) {
        setEnvioEdicion({ conflictoId: res.conflictoId });
        return null;
      }
      const ref = definicion.agente.tipoReferencia;
      setCadenas((prev) =>
        registrarCadena(prev, {
          fichaId: res.fichaId,
          codigoCadena: res.codigoCadena,
          etiqueta:
            (ref === 'puesto' ? cab.nombre || cab.dni : ref === 'area' ? cab.area : cab.punto) ||
            'Sin identificar',
          estado: accion,
        }),
      );
      if (accion === 'firmas') {
        router.push(enEspacio(`/campo/firmas/${res.fichaId}`));
      } else if (opciones.otraCadena) {
        // Nueva cadena: misma jornada (proyecto, fecha, horario, equipo), con
        // la definición VIGENTE del agente y sin datos de la anterior.
        setFichaId(undefined);
        setVersionEdicion(undefined);
        setCodigoCadena('');
        setFormulario(definicion.formulario);
        setVersionFicha(definicion.version);
        setVistaExtraccion((version) => version + 1);
        setValores(valoresIniciales(definicion.formulario));
        setCab((prev) => cabeceraOtraCadena(prev, cabeceraVacia(prev.proyectoId)));
        setErrorDni('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        sincronizarUrl(definicion.agente.id, cab.proyectoId);
      } else {
        setFichaId(res.fichaId);
        setVersionEdicion(res.versionEdicion);
        setCodigoCadena(res.codigoCadena);
        if (res.fichaId !== fichaIdParam)
          sincronizarUrl(definicion.agente.id, cab.proyectoId, res.fichaId);
        if (!opciones.silencioso) preguntarFirmasBorrador(res.fichaId);
      }
      return res.fichaId;
    } catch (e) {
      if (fichaId && !opciones.silencioso && e instanceof ApiError && e.status === 0) {
        intentoOffline.current = intentoEdicionId;
        const resultado = await guardarFichaPendiente(
          construirFichaOfflinePendiente(datosEnvio, '/monitoreo/fichas/dinamica'),
        );
        if (resultado.ok) setEnvioEdicion((estado) => estado ?? {});
        else {
          intentoOffline.current = undefined;
          mostrarError(resultado.error);
        }
        return null;
      }
      // El servidor revalida con el esquema: sus errores van a cada campo.
      const delServidor = e instanceof ApiError && e.status === 422 ? erroresDeRespuesta(e.cuerpo) : [];
      if (delServidor.length) mostrarErroresCampos(delServidor, 'El servidor rechazó la ficha');
      else mostrarError(getErrorMessage(e, 'No se pudo guardar la ficha.'));
      return null;
    } finally {
      setGuardando(false);
      guardandoRef.current = false;
    }
  };

  if (cargando)
    return <div className="p-8 text-center text-gray-400">Cargando ficha…</div>;
  if (errorCarga || !definicion || !formulario)
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 text-center space-y-3">
        <p className="text-[13px] text-red-600">{errorCarga ?? 'No se pudo cargar la ficha.'}</p>
        <Link href={enEspacio('/campo')} className="text-[12px] text-[#185FA5] underline">
          Volver a fichas de campo
        </Link>
      </div>
    );

  const ref = definicion.agente.tipoReferencia;
  /** Props de un input de cabecera con su posible error. */
  const conError = (clave: string) => {
    const id = { 'cabecera.nombreEvaluado': 'fd-nombre', 'cabecera.areaEvaluado': 'fd-area', 'cabecera.puntoMonitoreo': 'fd-punto' }[clave];
    return {
      'aria-invalid': errores[clave] ? true : undefined,
      'aria-describedby': errores[clave] && id ? `${id}-error` : undefined,
      className: `mt-1 ${inputCls}${errores[clave] ? ' border-red-500 dark:border-red-500' : ''}`,
    };
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <Link
        href={enEspacio('/campo')}
        className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600"
      >
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      {envioEdicion && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          {envioEdicion.conflictoId
            ? 'Otro dispositivo modificó la ficha. Tus cambios quedaron pendientes de revisión.'
            : envioEdicion.sincronizada
              ? 'Los cambios se sincronizaron. Vuelve a abrir la ficha para continuar.'
              : 'Los cambios se guardaron en este dispositivo y se enviarán al recuperar la conexión. Las firmas se realizan después de sincronizar.'}
          {envioEdicion.conflictoId && usuario?.rol?.nombre === ROL_SUPERVISOR && (
            <Link className="ml-2 font-semibold underline" href={enEspacio(`/campo/conflictos?id=${envioEdicion.conflictoId}`)}>
              Comparar versiones
            </Link>
          )}
        </div>
      )}

      <section className={`${tarjetaCls} space-y-3`} aria-labelledby="ficha-titulo">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 id="ficha-titulo" className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            {definicion.agente.nombre}
          </h1>
          {versionFicha !== null && (
            <span className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
              Definición v{versionFicha}
            </span>
          )}
        </div>
        <p className="text-[12px] text-gray-500">
          Código:{' '}
          <span className="font-mono font-semibold text-[#185FA5]">
            {codigoCadena || 'se asigna al guardar'}
          </span>
        </p>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="sm:col-span-2">
            <label htmlFor="fd-proyecto" className={labelCls}>Proyecto *</label>
            <select
              id="fd-proyecto"
              value={cab.proyectoId}
              disabled={!!fichaId}
              onChange={(e) => setCab((p) => ({ ...p, proyectoId: e.target.value, equipoId: '' }))}
              className={`mt-1 ${inputCls}`}
            >
              <option value="">Seleccionar proyecto…</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo ? `${p.codigo} — ` : ''}
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="fd-fecha" className={labelCls}>Fecha de campo *</label>
            <input id="fd-fecha" type="date" value={cab.fechaCampo} onChange={(e) => fijar('fechaCampo', e.target.value)} className={`mt-1 ${inputCls}`} />
          </div>
          <div>
            <label htmlFor="fd-equipo" className={labelCls}>Equipo (N.° de serie)</label>
            <select id="fd-equipo" value={cab.equipoId} onChange={(e) => fijar('equipoId', e.target.value)} className={`mt-1 ${inputCls}`}>
              <option value="">Asignado al proyecto</option>
              {equipos.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.numeroSerie}
                  {eq.tipoNombre ? ` · ${eq.tipoNombre}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="fd-hi" className={labelCls}>Hora de inicio *</label>
            <input id="fd-hi" type="time" value={cab.horaInicio} onChange={(e) => fijar('horaInicio', e.target.value)} className={`mt-1 ${inputCls}`} />
          </div>
          <div>
            <label htmlFor="fd-hf" className={labelCls}>Hora de fin *</label>
            <input id="fd-hf" type="time" value={cab.horaFin} onChange={(e) => fijar('horaFin', e.target.value)} className={`mt-1 ${inputCls}`} />
          </div>
        </div>
      </section>

      <section className={`${tarjetaCls} space-y-3`} aria-labelledby="ficha-evaluado">
        <h2 id="ficha-evaluado" className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          {ref === 'puesto' ? 'Trabajador evaluado' : ref === 'area' ? 'Área evaluada' : 'Punto de monitoreo'}
        </h2>
        {ref === 'puesto' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <DniTrabajadorBuscador
              proyectoId={cab.proyectoId}
              dni={cab.dni}
              onDniChange={(v) => fijar('dni', v)}
              onBuscar={(v) => void buscarTrabajador(v)}
              onLimpiar={limpiarTrabajador}
              errorDni={errorDni || errores['cabecera.dniEvaluado']}
              buscando={buscandoDni}
            />
            <div>
              <label htmlFor="fd-nombre" className={labelCls}>Nombre *</label>
              <input id="fd-nombre" value={cab.nombre} onChange={(e) => fijar('nombre', e.target.value)} {...conError('cabecera.nombreEvaluado')} />
              <ErrorCampo id="fd-nombre" mensaje={errores['cabecera.nombreEvaluado']} />
            </div>
            <div>
              <label htmlFor="fd-puesto" className={labelCls}>Puesto</label>
              <input id="fd-puesto" value={cab.puesto} onChange={(e) => fijar('puesto', e.target.value)} className={`mt-1 ${inputCls}`} />
            </div>
            <div>
              <label htmlFor="fd-area" className={labelCls}>Área</label>
              <input id="fd-area" list="fd-areas" value={cab.area} onChange={(e) => fijar('area', e.target.value)} className={`mt-1 ${inputCls}`} />
            </div>
          </div>
        )}
        {ref === 'area' && (
          <div>
            <label htmlFor="fd-area" className={labelCls}>Área evaluada *</label>
            <input id="fd-area" list="fd-areas" value={cab.area} onChange={(e) => fijar('area', e.target.value)} {...conError('cabecera.areaEvaluado')} />
            <ErrorCampo id="fd-area" mensaje={errores['cabecera.areaEvaluado']} />
          </div>
        )}
        {ref === 'fuente' && (
          <div>
            <label htmlFor="fd-punto" className={labelCls}>Punto / fuente evaluada *</label>
            <input id="fd-punto" value={cab.punto} onChange={(e) => fijar('punto', e.target.value)} {...conError('cabecera.puntoMonitoreo')} />
            <ErrorCampo id="fd-punto" mensaje={errores['cabecera.puntoMonitoreo']} />
          </div>
        )}
      </section>

      <datalist id="fd-areas">{areasMaestras.map((area) => <option key={area} value={area} />)}</datalist>

      <RevisionPdfEquipo key={`${definicion.agente.id}:${fichaId ?? 'nueva'}:${vistaExtraccion}`}
        agenteId={definicion.agente.id} fichaId={fichaId} formulario={formulario}
        deshabilitada={guardando || !!envioEdicion}
        onConfirmar={(nuevos) => {
          setValores((prev) => ({ ...prev, ...nuevos }));
          setErrores((prev) => Object.fromEntries(Object.entries(prev).filter(([clave]) => !Object.hasOwn(nuevos, clave))));
        }}
      />

      <RenderizadorFicha
        formulario={formulario}
        valores={valores}
        onCambiar={cambiarValor}
        errores={errores}
        idPrefijo="fd"
      />

      <FotosFichaDinamica
        fichaId={fichaId}
        asegurarFicha={() => guardar('borrador', { silencioso: true })}
      />

      {cadenas.length > 0 && (
        <section
          aria-labelledby="fd-cadenas"
          className={`${tarjetaCls} space-y-2`}
        >
          <h2 id="fd-cadenas" className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Cadenas de esta jornada ({cadenas.length})
          </h2>
          <ul className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
            {cadenas.map((c) => (
              <li key={c.fichaId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[12px]">
                <span className="min-w-0">
                  <span className="font-mono font-semibold text-[#185FA5]">{c.codigoCadena}</span>
                  <span className="ml-2 text-gray-600 dark:text-gray-300">{c.etiqueta}</span>
                  {c.fichaId === fichaId && (
                    <span className="ml-2 text-[10px] text-gray-500">(en pantalla)</span>
                  )}
                </span>
                <span className="flex gap-3">
                  {c.fichaId !== fichaId && (
                    <Link
                      href={enEspacio(rutaFichaDinamica({ agenteId: definicion.agente.id, proyectoId: cab.proyectoId, fichaId: c.fichaId }))}
                      className="text-[#185FA5] underline"
                    >
                      Editar
                    </Link>
                  )}
                  <Link href={enEspacio(`/campo/firmas/${c.fichaId}`)} className="text-[#185FA5] underline">
                    Firmas
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap justify-end gap-2 pb-6">
        <button
          type="button"
          disabled={guardando || !!envioEdicion}
          onClick={() => void guardar('borrador')}
          className="px-4 py-2 rounded-lg text-[12px] font-semibold border border-[#185FA5] text-[#185FA5] hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-60"
        >
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando || !!envioEdicion}
          onClick={() => void guardar('borrador', { otraCadena: true })}
          title="Guarda esta cadena como borrador y empieza otra con el mismo proyecto, fecha, horario y equipo"
          className="px-4 py-2 rounded-lg text-[12px] font-semibold border border-[#185FA5] text-[#185FA5] hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-60"
        >
          Guardar y registrar otra cadena
        </button>
        <button
          type="button"
          disabled={guardando || !!envioEdicion}
          onClick={() => void guardar('firmas')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold bg-[#185FA5] text-white hover:bg-[#134d85] disabled:opacity-60"
        >
          {guardando && <IconLoader2 size={13} className="animate-spin" />}
          Guardar y pasar a firmas
        </button>
      </div>

      {modalError}
      {modalFirmasBorrador}
    </div>
  );
}
