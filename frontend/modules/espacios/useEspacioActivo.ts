'use client';

import { useLayoutEffect, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import { getProgramaActivo } from '@/lib/programa-activo';
import type { Plantilla } from '@/lib/modulos-rutas';
import { authService } from '@/modules/auth/services/auth.service';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';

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
  codigo: string;
  nombre: string;
  icono: string;
  colorRgb: string;
  presetFicha: Plantilla | null;
  modulosActivos: string[];
  modulos: ModuloNavegacion[];
}

/** Lo que el AppShell necesita del espacio en el que se está trabajando. */
export interface EspacioActivo {
  /** false mientras no se sabe: el shell reserva su sitio sin pintar una marca equivocada. */
  resuelta: boolean;
  codigo: string | null;
  nombre: string;
  icono: string;
  /** "r, g, b" (programas.color_rgb). */
  colorRgb: string;
  plantilla: Plantilla;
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
  plantilla: 'SM',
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
    codigo: n.codigo,
    nombre: n.nombre,
    icono: n.icono,
    colorRgb: n.colorRgb,
    plantilla: n.presetFicha ?? 'SM',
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
    cache.set(codigo, e);
    return e;
  } catch {
    return undefined;
  }
}

function pedir(codigo: string): Promise<EspacioActivo> {
  let p = enCurso.get(codigo);
  if (!p) {
    p = apiFetch<NavegacionApi>(`/configuracion-espacio/${encodeURIComponent(codigo)}/navegacion`)
      .then((n) => {
        const e = desdeApi(n);
        cache.set(codigo, e);
        try {
          almacen()?.setItem(CLAVE_STORAGE + codigo, JSON.stringify(e));
        } catch {
          /* storage no disponible */
        }
        return e;
      })
      .finally(() => enCurso.delete(codigo));
    enCurso.set(codigo, p);
  }
  return p;
}

/** Olvida lo cacheado: tras cambiar módulos en el panel, el menú se vuelve a pedir. */
export function invalidarEspacioActivo(codigo?: string): void {
  for (const c of codigo ? [codigo] : [...cache.keys()]) {
    cache.delete(c);
    try {
      almacen()?.removeItem(CLAVE_STORAGE + c);
    } catch {
      /* storage no disponible */
    }
  }
}

/**
 * Marca y menú del espacio de la sesión. La última respuesta se guarda en la
 * pestaña, así que solo la primera carga de cada pestaña espera al API; aun
 * así se refresca en cada montaje.
 */
export function useEspacioActivo(): EspacioActivo {
  const [espacio, setEspacio] = useState<EspacioActivo>(SIN_RESOLVER);

  useLayoutEffect(() => {
    limpiarCopiasViejas();
    const codigo = codigoProgramaDeSesion();
    if (!codigo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEspacio({ ...SIN_RESOLVER, resuelta: true, nombre: 'SIGMA' });
      return;
    }
    const guardado = leerGuardado(codigo);
    if (guardado) setEspacio(guardado);
    let cancelado = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Recién recargada la página la sesión puede no estar lista y la primera
    // petición falla: se reintenta. Con algo guardado se refresca en segundo plano.
    const cargar = (intento: number) => {
      pedir(codigo)
        .then((e) => {
          if (!cancelado) setEspacio(e);
        })
        .catch((err: unknown) => {
          if (cancelado || guardado) return;
          // 403/404 no se arreglan reintentando; un 401 o un fallo de red sí.
          const definitivo = err instanceof ApiError && [403, 404].includes(err.status);
          if (!definitivo && intento < 3) {
            timer = setTimeout(() => cargar(intento + 1), 700 * (intento + 1));
            return;
          }
          setEspacio({ ...SIN_RESOLVER, resuelta: true, codigo, nombre: codigo });
        });
    };
    cargar(0);
    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  return espacio;
}
