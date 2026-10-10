'use client';

import { useLayoutEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getProgramaActivo, setProgramaActivo } from '@/lib/programa-activo';
import { rutaEspacio } from '@/lib/rutas-espacio';
import { authService } from '@/modules/auth/services/auth.service';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';

/** Códigos para los que esta pestaña ya reemitió la sesión (una vez por carga). */
const sesionReemitida = new Set<string>();

function yaAlineado(codigo: string): boolean {
  const usuario = authService.getUsuario();
  if (!usuario) return true; // sin sesión en caché: decide el AuthGuard
  if (usuario.rol?.nombre === ROL_OWNER) return getProgramaActivo()?.codigo === codigo;
  return usuario.programa?.codigo === codigo || sesionReemitida.has(codigo);
}

/**
 * Desde la Fase 3 el espacio en el que se trabaja lo dice la URL
 * (/espacios/[codigo]/…), no lo que quedó guardado. Esto alinea la sesión
 * con ella ANTES de pintar la página, para que ninguna petición salga con el
 * programa anterior:
 *
 * - owner: pasa a ser su espacio activo (cabecera X-Programa y cookie del
 *   proxy) y, de fondo, se reemite el token con su rol en ese espacio, como
 *   hacía el panel al entrar.
 * - el resto: si la URL es de otro programa suyo se reemite la sesión con
 *   ese programa (el backend decide por el token); si no tiene membresía
 *   ahí, vuelve a su propio espacio.
 *
 * Devuelve `true` cuando ya se puede renderizar. Empieza en false también
 * cuando ya está alineado: la sesión vive en localStorage, que el servidor no
 * ve, y así el HTML del servidor y la primera pintada coinciden. El efecto
 * corre antes de pintar, así que no se ve ningún parpadeo.
 */
export function useProgramaDeUrl(codigo: string): boolean {
  const router = useRouter();
  const [listo, setListo] = useState(false);

  useLayoutEffect(() => {
    const usuario = authService.getUsuario();
    if (!usuario) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setListo(true);
      return;
    }
    let cancelado = false;

    if (usuario.rol?.nombre === ROL_OWNER) {
      const previo = getProgramaActivo();
      if (previo?.codigo !== codigo) {
        setProgramaActivo({ codigo, nombre: codigo, esDemo: false, plantillaCodigo: null });
      }
      setListo(true);
      if (!sesionReemitida.has(codigo)) {
        sesionReemitida.add(codigo);
        authService
          .cambiarPrograma(codigo)
          .then(({ programa }) => {
            if (getProgramaActivo()?.codigo !== programa.codigo) return;
            setProgramaActivo({
              codigo: programa.codigo,
              nombre: programa.nombre,
              esDemo: programa.esDemo,
              plantillaCodigo: programa.plantillaCodigo,
            });
          })
          .catch(() => {
            // Sin rol propio en ese espacio sigue con el global; la cabecera basta para los datos.
            sesionReemitida.delete(codigo);
          });
      }
      return;
    }

    if (yaAlineado(codigo)) {
      setListo(true);
      return;
    }
    setListo(false);
    authService
      .cambiarPrograma(codigo)
      .then(() => {
        sesionReemitida.add(codigo);
        if (!cancelado) setListo(true);
      })
      .catch(() => {
        // No es miembro de ese espacio: a su propio inicio.
        const propio = usuario.programa?.codigo;
        if (!cancelado) router.replace(propio ? rutaEspacio(propio) : '/login');
      });
    return () => {
      cancelado = true;
    };
  }, [codigo, router]);

  return listo;
}
