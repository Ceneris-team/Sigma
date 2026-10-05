'use client';

import { useLayoutEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { getProgramaActivo } from '@/lib/programa-activo';
import { authService } from '@/modules/auth/services/auth.service';
import type { ModuloEspacioId } from './types';

/** Identidad visual del proyecto que se pinta con el diseño de Cerro Verde. */
export interface MarcaProyectoCV {
  nombre: string;
  /** Nombre de Material Symbols (el mismo que se eligió al crear el proyecto). */
  icono: string;
  /** "r, g, b" para usar dentro de rgba(...). */
  colorRgb: string;
  /** Módulos activos del proyecto; null = no se filtra (Cerro Verde real). */
  modulos: Set<ModuloEspacioId> | null;
  /** Modo día: oscurece el acento si es muy claro. Cerro Verde no: su color es fijo. */
  oscurecerEnClaro: boolean;
  /** false mientras no se sabe qué marca corresponde: el shell espera en vez de pintar una equivocada. */
  resuelta: boolean;
}

export const MARCA_CERRO_VERDE: MarcaProyectoCV = {
  nombre: 'Cerro Verde',
  icono: 'park',
  colorRgb: '255, 225, 108',
  modulos: null,
  oscurecerEnClaro: false,
  resuelta: false,
};

interface ConfiguracionEspacioApi {
  nombre: string;
  icono: string;
  colorRgb: string;
  modulosActivos: string[];
}

/**
 * En modo claro un acento casi blanco (p. ej. el neutro de un proyecto sin
 * color propio) desaparece sobre el fondo: se oscurece hasta que se lea.
 */
function legibleEnClaro(colorRgb: string): string {
  const [r, g, b] = colorRgb.split(',').map((n) => Number(n.trim()));
  if ([r, g, b].some((n) => Number.isNaN(n))) return colorRgb;
  const luz = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (luz <= 0.7) return colorRgb;
  const k = 0.45 / luz;
  return `${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)}`;
}

/** Helpers de color a partir de "r, g, b". Con `modoClaro` garantiza contraste sobre fondo claro. */
export function acento(rgb: string, modoClaro = false) {
  const colorRgb = modoClaro ? legibleEnClaro(rgb) : rgb;
  return {
    solido: `rgb(${colorRgb})`,
    alfa: (a: number) => `rgba(${colorRgb}, ${a})`,
  };
}

/** Marca ya resuelta por código de proyecto: evita parpadeos al volver a entrar. */
const cache = new Map<string, MarcaProyectoCV>();
/** Peticiones en curso: la barra lateral y la superior comparten una sola. */
const enCurso = new Map<string, Promise<MarcaProyectoCV>>();

const CLAVE_STORAGE = 'sigma:marca-proyecto:';

/**
 * La marca se guarda en sessionStorage, no en localStorage. Solo sirve para
 * que un F5 no parpadee con la marca de Cerro Verde: dura lo que la pestaña
 * y se refresca contra el API en cada carga. En localStorage era una copia de
 * la configuración del espacio que sobrevivía días en cada equipo; la fuente
 * de verdad es la BD (Fase 2).
 */
function almacen(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

let limpiezaHecha = false;

/** Una vez por carga: borra las copias de la marca que dejaron versiones anteriores en localStorage. */
function limpiarCopiasViejas(): void {
  if (limpiezaHecha) return;
  limpiezaHecha = true;
  try {
    const viejas = Object.keys(window.localStorage).filter((k) => k.startsWith(CLAVE_STORAGE));
    for (const k of viejas) window.localStorage.removeItem(k);
  } catch {
    /* storage no disponible */
  }
}

type MarcaGuardada = Omit<MarcaProyectoCV, 'modulos' | 'resuelta' | 'oscurecerEnClaro'> & { modulos: string[] };

/** Sobrevive a la recarga de la pestaña: sin esto cada F5 vuelve a mostrar la marca por defecto un instante. */
function leerGuardada(codigo: string): MarcaProyectoCV | undefined {
  const enMemoria = cache.get(codigo);
  if (enMemoria) return enMemoria;
  try {
    const raw = almacen()?.getItem(CLAVE_STORAGE + codigo);
    if (!raw) return undefined;
    const g = JSON.parse(raw) as MarcaGuardada;
    const marca: MarcaProyectoCV = {
      nombre: g.nombre,
      icono: g.icono,
      colorRgb: g.colorRgb,
      modulos: new Set(g.modulos as ModuloEspacioId[]),
      oscurecerEnClaro: true,
      resuelta: true,
    };
    cache.set(codigo, marca);
    return marca;
  } catch {
    return undefined;
  }
}

function guardar(codigo: string, marca: MarcaProyectoCV): void {
  cache.set(codigo, marca);
  try {
    const g: MarcaGuardada = {
      nombre: marca.nombre,
      icono: marca.icono,
      colorRgb: marca.colorRgb,
      modulos: [...(marca.modulos ?? [])],
    };
    almacen()?.setItem(CLAVE_STORAGE + codigo, JSON.stringify(g));
  } catch {
    /* storage no disponible */
  }
}

function pedirMarca(codigo: string): Promise<MarcaProyectoCV> {
  let p = enCurso.get(codigo);
  if (!p) {
    p = apiFetch<ConfiguracionEspacioApi>(`/configuracion-espacio/${encodeURIComponent(codigo)}`)
      .then((c) => {
        const resuelta: MarcaProyectoCV = {
          nombre: c.nombre,
          icono: c.icono,
          colorRgb: c.colorRgb,
          modulos: new Set(c.modulosActivos as ModuloEspacioId[]),
          oscurecerEnClaro: true,
          resuelta: true,
        };
        guardar(codigo, resuelta);
        return resuelta;
      })
      .finally(() => enCurso.delete(codigo));
    enCurso.set(codigo, p);
  }
  return p;
}

/** Sin acceso a la configuración (no es el owner): neutra, con el nombre del proyecto y todos los módulos. */
function marcaNeutra(nombre: string): MarcaProyectoCV {
  return { ...MARCA_CERRO_VERDE, nombre, colorRgb: '240, 244, 248', modulos: null, oscurecerEnClaro: true, resuelta: true };
}

/**
 * Marca del proyecto activo. Un entorno demo hereda el diseño de Cerro Verde
 * pero con SU nombre, icono, color y módulos (los que se marcaron al crearlo).
 * Mientras no se sabe cuál es (`resuelta: false`) el shell no debe pintarla:
 * la última conocida se guarda en la pestaña (sessionStorage), así que solo
 * la primera carga de cada pestaña espera a la API.
 */
export function useMarcaProyectoCV(): MarcaProyectoCV {
  const [marca, setMarca] = useState<MarcaProyectoCV>(MARCA_CERRO_VERDE);

  // Layout effect: resuelve la marca antes del primer pintado.
  useLayoutEffect(() => {
    limpiarCopiasViejas();
    // Demo abierto por el owner, o programa demo del usuario logueado (un
    // usuario de Minsur no tiene "programa activo" en el navegador).
    const abierto = getProgramaActivo();
    const propio = authService.getUsuario()?.programa;
    const activo = abierto?.esDemo ? abierto : propio?.esDemo ? propio : null;
    if (!activo) {
      // Cerro Verde real: su marca es la de siempre y ya se puede pintar.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMarca({ ...MARCA_CERRO_VERDE, resuelta: true });
      return;
    }
    const nombre = activo.nombre || activo.codigo;
    const guardada = leerGuardada(activo.codigo);
    if (guardada) setMarca(guardada);
    let cancelado = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Al recargar la página la sesión puede tardar en estar lista y la primera
    // petición falla: se reintenta en vez de caer en la marca de Cerro Verde.
    // Con marca guardada se refresca en segundo plano sin tocar lo que ya se ve.
    const cargar = (intento: number) => {
      pedirMarca(activo.codigo)
        .then((resuelta) => {
          if (!cancelado) setMarca(resuelta);
        })
        .catch(() => {
          if (cancelado || guardada) return;
          if (intento < 3) {
            timer = setTimeout(() => cargar(intento + 1), 700 * (intento + 1));
            return;
          }
          setMarca(marcaNeutra(nombre));
        });
    };
    cargar(0);
    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  return marca;
}
