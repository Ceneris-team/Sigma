"use client";

import { ORIGEN } from "./formato";
import { Colapsable } from "./ui";

// HU-06: el estado vacío con la elección de marca y la zona para soltar
// archivos pasó a la pantalla Importar (FormularioImportacion). Aquí queda solo
// la explicación de formatos que esa pantalla muestra.

/** Texto largo de formatos: solo bajo demanda. */
export function FormatosAceptados() {
  return (
    <Colapsable titulo="Formatos aceptados">
      <dl className="grid gap-2 text-[13px] text-[var(--lg-on-surface-variant)]">
        <div>
          <dt className="font-medium text-[var(--lg-on-surface)]">
            Blackline ({ORIGEN.blackline.extension})
          </dt>
          <dd>
            Se leen las columnas Sensor Type, Date/Time, Device ID, User, Sensor
            Reading, Units y las coordenadas. El detector reporta cada 5 min.
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--lg-on-surface)]">
            Crowcon ({ORIGEN.crowcon.extension})
          </dt>
          <dd>
            Columna Time y una columna por gas, p. ej. &quot;O2 (%vol)&quot;. El
            detector se selecciona del catálogo o se registra por su serie; las
            lecturas por minuto se promedian en intervalos de 5 min.
          </dd>
        </div>
        <div>
          <dd>Volver a subir el mismo archivo no duplica lecturas.</dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--lg-on-surface)]">Hanwei (.xls o .xlsx)</dt>
          <dd>Columnas Serial Number, Operator, Location, Channel, Gas, Unit, Alarm, Value y Date. Fechas día/mes/año y hora del detector, sin desplazarlas. Si la serie no está disponible, debes seleccionar el detector. Los canales sin gas configurado y los datos inválidos se indican en el resultado, sin inventar mediciones.</dd>
        </div>
      </dl>
    </Colapsable>
  );
}
