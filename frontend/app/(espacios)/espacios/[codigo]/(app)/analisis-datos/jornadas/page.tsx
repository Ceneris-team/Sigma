"use client";

import { useMemo, useState } from "react";
import { getErrorMessage } from "@/lib/api";
import {
  guardarJustificacion,
  type EpisodioAlarma,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  PlantillaEsqueleto,
  PlantillaError,
  PlantillaVacio,
} from "@/components/fichas-plantilla/PlantillaPanelUi";
import { TablaHoras, claveAlarmaTabla, type EdicionJust } from "../TablaHoras";
import { SeguridadJornadas } from "../SeguridadJornadas";
import { JornadasAgrupadas } from "../JornadasAgrupadas";
import { Aviso } from "../ui";
import { useModuloGases } from "../ModuloGases";
import { useSoloConsultaGases } from "@/modules/monitoreo/AccesoAnalisisDatos";
import { errorRangoAnalisis } from "@/modules/monitoreo/rango-analisis";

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
 *
 * Con el modo simulación abierto en el Panel (HU-18), la tabla muestra la serie
 * simulada; el registro y las justificaciones siempre son de la vigente.
 */
export default function JornadasGasesPage() {
  const m = useModuloGases();
  const soloConsulta = useSoloConsultaGases();
  const { serie, serieVigente, setSerie, gas, desde, hasta } = m;

  // Justificación en edición: hora + texto; null cuando no se edita ninguna.
  const [edicionJust, setEdicionJust] = useState<EdicionJust>(null);
  const [guardandoJust, setGuardandoJust] = useState(false);
  const [errorJust, setErrorJust] = useState<string | null>(null);

  // La justificación es de la serie real: en simulación la tabla no deja
  // escribirla (HU-18), y si se escribe va a la vigente.
  const guardarJust = (hora: string, texto: string) => {
    if (!serieVigente) return;
    setGuardandoJust(true);
    setErrorJust(null);
    guardarJustificacion({
      equipo: serieVigente.equipo,
      gas: serieVigente.gas,
      hora,
      texto,
    })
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

  if (m.cargandoResumen && !m.resumen) return <PlantillaEsqueleto filas={2} alto="h-10" />;
  if (!m.resumen || m.resumen.series.length === 0) {
    return (
      <PlantillaVacio>
        No hay lecturas importadas para ver el detalle de las jornadas.
      </PlantillaVacio>
    );
  }

  const errorRango = errorRangoAnalisis(desde, hasta);
  if (errorRango) return <PlantillaError>{errorRango}</PlantillaError>;

  return (
    <div className="flex flex-col gap-6">
      <JornadasAgrupadas
        desde={desde || m.serieActual?.desde.slice(0, 10) || ''}
        hasta={hasta || m.serieActual?.hasta.slice(0, 10) || ''}
        equipo={m.equipo}
        gas={gas}
      />
      {m.errorSerie && <PlantillaError>{m.errorSerie}</PlantillaError>}
      {m.cargandoSerie && !serie && <PlantillaEsqueleto filas={3} alto="h-28" />}

      {serie && !m.errorSerie && (
        <>
            <TablaHoras
              serie={serie}
              // Vacías son la importación entera, como pinta la barra.
              fechas={{
                desde: desde || (m.serieActual?.desde ?? ""),
                hasta: hasta || (m.serieActual?.hasta ?? ""),
              }}
              justificacionPorAlarma={justificacionPorAlarma}
              simulacion={serie.simulacion}
              edicion={edicionJust}
              guardando={guardandoJust}
              error={errorJust}
              onEditar={setEdicionJust}
              onGuardar={guardarJust}
            />

            {m.simulando && (
              <Aviso tono="info">
                El registro de la jornada trabaja siempre con los límites
                vigentes: la simulación no cambia sus alarmas.
              </Aviso>
            )}

            <SeguridadJornadas
              soloConsulta={soloConsulta}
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
