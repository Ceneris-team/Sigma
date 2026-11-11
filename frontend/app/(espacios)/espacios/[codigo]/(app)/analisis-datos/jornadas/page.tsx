"use client";

import { useMemo, useState } from "react";
import { getErrorMessage } from "@/lib/api";
import {
  guardarJustificacion,
  type EpisodioAlarma,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  CvEsqueleto,
  CvError,
  CvVacio,
} from "@/components/cerro-verde/CvPanelUi";
import { TablaHoras, claveAlarmaTabla, type EdicionJust } from "../TablaHoras";
import { SeguridadJornadas } from "../SeguridadJornadas";
import { useModuloGases } from "../ModuloGases";

/**
 * "Análisis de gases" · Jornadas (HU-06): el detalle de la jornada elegida
 * arriba, en los filtros.
 *
 * - Tabla por rango (HU-09): cobertura y alarmas de cada bloque, con su
 *   justificación y el export a Excel de lo que se ve.
 * - Registro de la jornada (SSOst0026): quién monitoreó, de qué hora a qué hora
 *   y qué se hizo al saltar la alarma. Es donde se escriben las justificaciones,
 *   y la tabla las lee de aquí: por eso van en la misma pantalla.
 *
 * Antes eran las pestañas «Alarmas por rango» y «Registro de la jornada» de la
 * página única; los enlaces viejos con ?tab=alarmas|registro llegan aquí.
 */
export default function JornadasGasesPage() {
  const m = useModuloGases();
  const { serie, setSerie, gas, desde, hasta } = m;

  // Justificación en edición: hora + texto; null cuando no se edita ninguna.
  const [edicionJust, setEdicionJust] = useState<EdicionJust>(null);
  const [guardandoJust, setGuardandoJust] = useState(false);
  const [errorJust, setErrorJust] = useState<string | null>(null);

  const guardarJust = (hora: string, texto: string) => {
    if (!serie) return;
    setGuardandoJust(true);
    setErrorJust(null);
    guardarJustificacion({ equipo: serie.equipo, gas: serie.gas, hora, texto })
      .then((j) => {
        setSerie((prev) =>
          prev
            ? {
                ...prev,
                horas: prev.horas.map((h) =>
                  h.hora === hora ? { ...h, justificacion: j.texto } : h,
                ),
              }
            : prev,
        );
        setEdicionJust(null);
      })
      .catch((e) =>
        setErrorJust(getErrorMessage(e, "No se pudo guardar la justificación.")),
      )
      .finally(() => setGuardandoJust(false));
  };

  // Alarmas del gas elegido, con lo escrito en el registro. Por alarma y no por
  // hora: con bloques de 15 o 30 min la fila que la muestra no es la de la hora.
  const [alarmasSeg, setAlarmasSeg] = useState<EpisodioAlarma[]>([]);
  const justificacionPorAlarma = useMemo(
    () =>
      new Map(
        alarmasSeg.map((a) => [claveAlarmaTabla(a), a.justificacion] as const),
      ),
    [alarmasSeg],
  );

  if (m.cargandoResumen && !m.resumen) return <CvEsqueleto filas={2} alto="h-10" />;
  if (!m.resumen || m.resumen.series.length === 0) {
    return (
      <CvVacio>
        No hay lecturas importadas. Importa los archivos de los detectores para
        ver el detalle de cada jornada.
      </CvVacio>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {m.errorSerie && <CvError>{m.errorSerie}</CvError>}
      {m.cargandoSerie && !serie && <CvEsqueleto filas={3} alto="h-28" />}

      {serie && (
        <>
            <TablaHoras
              serie={serie}
              // Vacías son la importación entera, como pinta la barra.
              fechas={{
                desde: desde || (m.serieActual?.desde ?? ""),
                hasta: hasta || (m.serieActual?.hasta ?? ""),
              }}
              justificacionPorAlarma={justificacionPorAlarma}
              edicion={edicionJust}
              guardando={guardandoJust}
              error={errorJust}
              onEditar={setEdicionJust}
              onGuardar={guardarJust}
            />

            <SeguridadJornadas
              equipo={serie.equipo}
              gas={gas}
              gases={m.gasesDelEquipo.map((s) => s.gas)}
              desde={desde}
              hasta={hasta}
              onGas={m.setGas}
              onAlarmas={setAlarmasSeg}
            />
        </>
      )}
    </div>
  );
}
