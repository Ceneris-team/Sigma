"use client";

/**
 * HU-06 (punto 2 del boceto validado): Detectores, Flota y los modelos del
 * asistente se abren desde Configuración, como accesos, en vez de ocupar
 * pestañas propias.
 *
 * Se muestra a todos, también a quien no tiene el permiso de configurar gases:
 * antes Detectores y Flota estaban en la cabecera del análisis para cualquiera
 * con acceso al módulo, y moverlos aquí no debe quitárselos.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { IconBuildingFactory2, IconCpu, IconRobot } from "@tabler/icons-react";
import { rutaEspacio } from "@/lib/rutas-espacio";
import {
  estadoAsistente,
  type EstadoIA,
} from "@/modules/monitoreo/analisis-datos.api";
import { RutaModelos } from "./ModelosIA";
import { Tarjeta, btnSecundario } from "./ui";
import { useAuth } from "@/modules/auth/hooks/useAuth";

export function AccesosConfiguracion() {
  const { codigo } = useParams<{ codigo: string }>();
  const { usuario } = useAuth();
  const [estadoIA, setEstadoIA] = useState<EstadoIA | null>(null);
  const [errorIA, setErrorIA] = useState(false);

  useEffect(() => {
    let vigente = true;
    estadoAsistente()
      .then((e) => {
        if (vigente) setEstadoIA(e);
      })
      .catch(() => {
        if (vigente) setErrorIA(true);
      });
    return () => {
      vigente = false;
    };
  }, []);

  const tarjeta =
    "flex flex-col gap-2 rounded-xl border border-[var(--lg-overlay-border)] p-4";
  const texto =
    "text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]";

  return (
    <Tarjeta titulo="Detectores, flota y asistente">
      <div className="grid gap-3 md:grid-cols-3">
        {usuario?.rol.nombre === "owner" && (
          <div className={tarjeta}>
            <h3 className="text-[14px] font-semibold">Permisos de gases</h3>
            <p className={texto}>
              Administra quién puede editar umbrales y justificaciones mediante
              los roles del espacio.
            </p>
            <Link
              className={`${btnSecundario} mt-auto self-start`}
              href={rutaEspacio(
                codigo,
                "/analisis-datos/configuracion/permisos",
              )}
            >
              Administrar permisos de gases
            </Link>
          </div>
        )}
        <div className={tarjeta}>
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--lg-on-surface)]">
            <IconCpu size={16} />
            Registro de detectores
          </h3>
          <p className={texto}>
            Alta y edición de equipos: marca, número de serie y ubicación.
          </p>
          <Link
            className={`${btnSecundario} mt-auto self-start`}
            href={rutaEspacio(codigo, "/analisis-datos/detectores")}
          >
            Abrir detectores
          </Link>
        </div>
        <div className={tarjeta}>
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--lg-on-surface)]">
            <IconBuildingFactory2 size={16} />
            Flota de detectores
          </h3>
          <p className={texto}>
            Estado de calibración y uso de cada equipo, con filtro de
            excepciones.
          </p>
          <Link
            className={`${btnSecundario} mt-auto self-start`}
            href={rutaEspacio(codigo, "/analisis-datos/flota")}
          >
            Abrir flota
          </Link>
        </div>
        <div className={tarjeta}>
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--lg-on-surface)]">
            <IconRobot size={16} />
            Modelos del asistente IA
          </h3>
          <p className={texto}>
            Qué modelo atiende ahora y en qué orden se usan los de respaldo.
          </p>
          {estadoIA ? (
            <RutaModelos estado={estadoIA} />
          ) : (
            <p className={texto}>
              {errorIA
                ? "No se pudo consultar el estado del asistente."
                : "Consultando…"}
            </p>
          )}
        </div>
      </div>
    </Tarjeta>
  );
}
