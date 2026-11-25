'use client';
import type { IdentidadVisual } from '@/components/espacios/panel/IdentidadPanel';

import { useLayoutEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/api';
import { getProgramaActivo } from '@/lib/programa-activo';
import { MOTOR_POR_DEFECTO, type MotorExport } from '@/lib/modulos-rutas';
import { authService } from '@/modules/auth/services/auth.service';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import {
  borrarNavegacionOffline,
  esFalloDeConexion,
  guardarNavegacionOffline,
  leerNavegacionOffline,
} from '@/lib/navegacion-offline';

/** Un módulo del menú tal como lo sirve GET /configuracion-espacio/:codigo/navegacion. */
export interface ModuloNavegacion {
  clave: string;
  etiqueta: string;
  /** Nombre de Material Symbols (modulos.icono). */
  icono: string | null;
  rutaBase: string | null;
  orden: number;
}

interface NavegacionApi {
  identidadVisual?: IdentidadVisual | null;
  codigo: string;
  nombre: string;
  icono: string;
  colorRgb: string;
  /** presets_ficha.clave: un dato que el frontend no compara. */
  presetFicha: string | null;
  motorExport: MotorExport | null;
  firmaFinal: boolean;
  modulosActivos: string[];
  modulos: ModuloNavegacion[];
}

/** Lo que el AppShell necesita del espacio en el que se está trabajando. */
export interface EspacioActivo {
  identidadVisual?: IdentidadVisual | null;
  /** false mientras no se sabe: el shell reserva su sitio sin pintar una marca equivocada. */
  resuelta: boolean;
  codigo: string | null;
  nombre: string;
  icono: string;
  /** "r, g, b" (programas.color_rgb). */
  colorRgb: string;
  /** Motor del preset: decide qué familia de pantallas se pinta. */
  motor: MotorExport;
  /** El preset del espacio tiene firma final del aprobador. */
  firmaFinal: boolean;
  /** Encendidos y visibles para el rol, en orden de menú. */
  modulos: ModuloNavegacion[];
  /** Encendidos en el programa, para cualquier rol. */
  modulosActivos: string[];
}

const SIN_RESOLVER: EspacioActivo = {
  resuelta: false,
  codigo: null,
  nombre: '',
  icono: 'dashboard',
  colorRgb: '240, 244, 248',
  motor: MOTOR_POR_DEFECTO,
  firmaFinal: false,
  modulos: [],
  modulosActivos: [],
};

/**
 * Programa de la sesión: el owner trabaja en el que abrió desde el selector
 * (y si no abrió ninguno, en el suyo); el resto, siempre en el suyo. Misma
 * regla que ProgramaContextoMiddleware en el backend.
 */
export function codigoProgramaDeSesion(): string | null {
  const usuario = authService.getUsuario();
  const abierto = getProgramaActivo()?.codigo ?? null;
  const propio = usuario?.programa?.codigo ?? null;
  return usuario?.rol?.nombre === ROL_OWNER ? (abierto ?? propio) : (propio ?? abierto);
}

const CLAVE_STORAGE = 'sigma:navegacion:';
const cache = new Map<string, EspacioActivo>();
const enCurso = new Map<string, Promise<EspacioActivo>>();
const revisiones = new Map<string, number>();
/** Cada montaje de useEspacioActivo: si uno falla, la respuesta de otro también lo corrige. */
const suscriptores = new Map<string, Set<(e: EspacioActivo) => void>>();

/** Solo la pestaña (sessionStorage): evita el parpadeo de un F5; la verdad es el API. */
function almacen(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

let limpiezaHecha = false;

/** Una vez por carga: borra las copias de la marca que guardaban versiones anteriores (`sigma:marca-proyecto:*`). */
function limpiarCopiasViejas(): void {
  if (limpiezaHecha) return;
  limpiezaHecha = true;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      Object.keys(storage)
        .filter((k) => k.startsWith('sigma:marca-proyecto:'))
        .forEach((k) => storage.removeItem(k));
    } catch {
      /* storage no disponible */
    }
  }
}

function desdeApi(n: NavegacionApi): EspacioActivo {
  return {
    resuelta: true,
    identidadVisual: n.identidadVisual,
    codigo: n.codigo,
    nombre: n.nombre,
    icono: n.icono,
    colorRgb: n.colorRgb,
    motor: n.motorExport ?? MOTOR_POR_DEFECTO,
    firmaFinal: n.firmaFinal,
    modulos: n.modulos,
    modulosActivos: n.modulosActivos,
  };
}

function leerGuardado(codigo: string): EspacioActivo | undefined {
  const enMemoria = cache.get(codigo);
  if (enMemoria) return enMemoria;
  try {
    const raw = almacen()?.getItem(CLAVE_STORAGE + codigo);
    if (!raw) return undefined;
    const e = JSON.parse(raw) as EspacioActivo;
    // Copia de una versión anterior (sin motor): se ignora y se pide al API.
    if (!e.motor) return undefined;
    cache.set(codigo, e);
    return e;
  } catch {
    return undefined;
  }
}

/**
 * Copia del último menú que vio este usuario en este espacio, para abrir sin
 * red (HU-27, OBS-58). Solo se usa si el API no responde por falta de conexión.
 */
function leerCopiaOffline(codigo: string): EspacioActivo | null {
  const usuarioId = authService.getUsuario()?.id;
  if (!usuarioId) return null;
  const e = leerNavegacionOffline<EspacioActivo>(usuarioId, codigo);
  return e?.motor ? e : null;
}

function pedir(codigo: string): Promise<EspacioActivo> {
  let p = enCurso.get(codigo);
  if (!p) {
    const revision = revisiones.get(codigo) ?? 0;
    p = apiFetch<NavegacionApi>(`/configuracion-espacio/${encodeURIComponent(codigo)}/navegacion`)
      .then((n) => {
        if ((revisiones.get(codigo) ?? 0) !== revision) return pedir(codigo);
        const e = desdeApi(n);
        cache.set(codigo, e);
        suscriptores.get(codigo)?.forEach((avisar) => avisar(e));
        try {
          almacen()?.setItem(CLAVE_STORAGE + codigo, JSON.stringify(e));
        } catch {
          /* storage no disponible */
        }
        const usuarioId = authService.getUsuario()?.id;
        if (usuarioId) guardarNavegacionOffline(usuarioId, codigo, e);
        return e;
      })
      .finally(() => { if (enCurso.get(codigo) === p) enCurso.delete(codigo); });
    enCurso.set(codigo, p);
  }
  return p;
}

/**
 * Olvida lo cacheado tras cambiar la configuración del espacio en el panel:
 * aquí (el menú se vuelve a pedir) y en el proxy, que da 404 a los módulos
 * apagados y sin esto seguiría con la lista vieja unos segundos (el owner
 * enciende un módulo, entra y ve "no encontrado"). Nunca falla: si el aviso
 * al proxy no llega, su caché vence sola.
 */
export async function invalidarEspacioActivo(codigo?: string): Promise<void> {
  const codigos = codigo ? [codigo] : [...new Set([...cache.keys(), ...suscriptores.keys(), ...enCurso.keys()])];
  for (const c of codigos) {
    revisiones.set(c, (revisiones.get(c) ?? 0) + 1);
    enCurso.delete(c);
    cache.delete(c);
    try {
      almacen()?.removeItem(CLAVE_STORAGE + c);
    } catch {
      /* storage no disponible */
    }
  }
  borrarNavegacionOffline(codigo);
  try {
    const qs = codigo ? `?codigo=${encodeURIComponent(codigo)}` : '';
    await fetch(`/_sigma/navegacion/invalidar${qs}`, { method: 'POST', credentials: 'same-origin' });
  } catch {
    /* proxy inalcanzable: vence por TTL */
  }
  await Promise.allSettled(codigos.filter((c) => suscriptores.get(c)?.size).map(pedir));
}

/**
 * Marca y menú del espacio en el que se está: el de la URL
 * (/espacios/[codigo]/…) y, fuera de un espacio, el de la sesión. La última
 * respuesta se guarda en la pestaña, así que solo la primera carga de cada
 * pestaña espera al API; aun así se refresca en cada montaje. Si no hay red,
 * se usa la copia offline del usuario (HU-27, OBS-58).
 */
export function useEspacioActivo(): EspacioActivo {
  const [espacio, setEspacio] = useState<EspacioActivo>(SIN_RESOLVER);
  const params = useParams<{ codigo?: string }>();
  const codigoUrl = params?.codigo ? decodeURIComponent(params.codigo) : null;

  useLayoutEffect(() => {
    limpiarCopiasViejas();
    const codigo = codigoUrl ?? codigoProgramaDeSesion();
    if (!codigo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEspacio({ ...SIN_RESOLVER, resuelta: true, nombre: 'SIGMA' });
      return;
    }
    const guardado = leerGuardado(codigo);
    if (guardado) setEspacio(guardado);
    let cancelado = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const aplicar = (e: EspacioActivo) => setEspacio(e);
    const delCodigo = suscriptores.get(codigo) ?? new Set();
    delCodigo.add(aplicar);
    suscriptores.set(codigo, delCodigo);
    // Recién recargada la página la sesión puede no estar lista y la primera
    // petición falla: se reintenta. Con algo guardado se refresca en segundo plano.
    const cargar = (intento: number) => {
      pedir(codigo)
        .then((e) => {
          if (!cancelado) setEspacio(e);
        })
        .catch((err: unknown) => {
          if (cancelado) return;
          const rechazo = err instanceof ApiError && [401, 403, 404].includes(err.status);
          if (guardado && !rechazo) return;
          // Sin conexión (HU-27, OBS-58): el último menú que vio este usuario en
          // este espacio. Se vuelve a pedir al recuperar la red (listener abajo).
          if (err instanceof ApiError && esFalloDeConexion(err.status)) {
            const copia = leerCopiaOffline(codigo);
            if (copia) {
              setEspacio(copia);
              return;
            }
          }
          // Un 403 también puede ser pasajero: al cambiar de espacio, el token se
          // reemite a la vez que esta petición. Por eso se reintenta, menos que un
          // 401 o un fallo de red, antes de pintar el espacio sin menú.
          const denegado = err instanceof ApiError && [403, 404].includes(err.status);
          if (intento < (denegado ? 2 : 3)) {
            timer = setTimeout(() => cargar(intento + 1), 700 * (intento + 1));
            return;
          }
          setEspacio({ ...SIN_RESOLVER, resuelta: true, codigo, nombre: codigo });
        });
    };
    cargar(0);
    // Al volver la red se refresca el menú desde el API (puede haber cambiado).
    const alReconectar = () => cargar(0);
    const refrescar = () => { if (document.visibilityState === 'visible' && navigator.onLine) cargar(0); };
    const refresco = setInterval(refrescar, 15_000);
    window.addEventListener('focus', refrescar);
    document.addEventListener('visibilitychange', refrescar);
    window.addEventListener('online', alReconectar);
    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
      clearInterval(refresco);
      window.removeEventListener('focus', refrescar);
      document.removeEventListener('visibilitychange', refrescar);
      window.removeEventListener('online', alReconectar);
      delCodigo.delete(aplicar);
    };
  }, [codigoUrl]);

  return espacio;
}
