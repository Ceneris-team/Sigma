'use client';

/**
 * Ventana emergente de errores para las fichas con plantilla Excel.
 *
 * El backend valida el DTO con class-validator, que responde en inglés y con
 * el nombre técnico del campo ("horaInicio must match /^\d{2}:\d{2}$/ regular
 * expression"). Hasta ahora eso se pintaba tal cual en una franja roja arriba
 * del formulario: el monitorista no entiende qué le falta ni dónde está.
 *
 * Este componente recibe el mismo mensaje y lo convierte en una lista de
 * problemas en castellano, cada uno con la etiqueta que el campo tiene en el
 * formulario y la sección donde vive, para que se sepa a dónde ir a corregir.
 *
 * La comparten las pantallas de `/espacios/[codigo]/campo` que usan ese motor.
 */

/** Un problema ya traducido, listo para mostrar. */
export interface ProblemaFicha {
  /** Frase principal, en lenguaje del monitorista. */
  titulo: string;
  /** Ayuda opcional: cómo corregirlo. */
  detalle?: string;
  /** Sección del formulario donde está el campo. */
  seccion?: string;
}

/** Campos que el backend valida, con su nombre real en el formulario. */
const CAMPOS: Record<string, { etiqueta: string; seccion?: string }> = {
  horaInicio: { etiqueta: 'hora de inicio', seccion: 'Resultados de Evaluación' },
  horaFin: { etiqueta: 'hora de finalización', seccion: 'Resultados de Evaluación' },
  fechaCampo: { etiqueta: 'fecha de monitoreo', seccion: 'Datos del Puesto y Personal Evaluado' },
  dniEvaluado: { etiqueta: 'DNI del colaborador', seccion: 'Datos del Puesto y Personal Evaluado' },
  nombreEvaluado: { etiqueta: 'nombre del colaborador', seccion: 'Datos del Puesto y Personal Evaluado' },
  puestoEvaluado: { etiqueta: 'puesto de trabajo', seccion: 'Datos del Puesto y Personal Evaluado' },
  areaEvaluado: { etiqueta: 'área del colaborador', seccion: 'Datos del Puesto y Personal Evaluado' },
  personalId: { etiqueta: 'colaborador evaluado', seccion: 'Datos del Puesto y Personal Evaluado' },
  proyectoId: { etiqueta: 'proyecto de la ficha' },
  agenteId: { etiqueta: 'agente de higiene de la ficha' },
  fichaId: { etiqueta: 'ficha que se está editando' },
  codigoCadena: { etiqueta: 'código de cadena' },
  valorMin: { etiqueta: 'valor mínimo', seccion: 'Resultados de Evaluación' },
  valorMax: { etiqueta: 'valor máximo', seccion: 'Resultados de Evaluación' },
  valorPico: { etiqueta: 'valor pico', seccion: 'Resultados de Evaluación' },
  valorTwa: { etiqueta: 'valor TWA', seccion: 'Resultados de Evaluación' },
  limitePermisible: { etiqueta: 'límite permisible', seccion: 'Información Técnica' },
  superaLimite: { etiqueta: 'indicador de superación del límite', seccion: 'Resultados de Evaluación' },
  notasCampo: { etiqueta: 'notas de campo' },
  datosAgente: { etiqueta: 'contenido de la ficha' },
  accion: { etiqueta: 'acción de guardado' },
};

/** Mayúscula inicial, respetando siglas ya escritas en mayúscula (DNI, TWA). */
function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * `ApiError` une los mensajes de class-validator con ". " (ver
 * `formatApiMessage` en lib/api.ts). Solo se vuelve a partir cuando el texto
 * tiene pinta de ser esa lista de validaciones; un error en prosa
 * ("No se pudo conectar con el API…") se deja entero para no cortarlo a la
 * mitad.
 */
function separarMensajes(mensaje: string): string[] {
  const pareceValidacion = /\b(must|should not)\b/.test(mensaje);
  if (!pareceValidacion) return [mensaje.trim()];
  return mensaje.split('. ').map((m) => m.trim()).filter(Boolean);
}

/** Traduce un mensaje suelto de class-validator a lenguaje del monitorista. */
function traducirDetalle(mensaje: string): ProblemaFicha {
  const texto = mensaje.trim().replace(/\.$/, '');
  const partes = /^([A-Za-z][A-Za-z0-9_]*)\s+(.+)$/.exec(texto);
  const info = partes ? CAMPOS[partes[1]] : undefined;

  // Sin campo reconocido: o ya viene en castellano (los @Matches con `message`
  // propio, p. ej. el del DNI) o es un error de negocio. Se muestra tal cual.
  if (!info || !partes) return { titulo: capitalizar(texto) + '.' };

  const restriccion = partes[2];
  const { etiqueta, seccion } = info;
  const esHora = partes[1] === 'horaInicio' || partes[1] === 'horaFin';

  if (/regular expression/.test(restriccion)) {
    if (esHora) {
      return {
        titulo: `Falta la ${etiqueta}.`,
        detalle: 'Complétela en formato de 24 horas, por ejemplo 08:30.',
        seccion,
      };
    }
    return { titulo: `${capitalizar(etiqueta)}: el formato no es válido.`, seccion };
  }
  if (/should not be empty/.test(restriccion)) {
    return { titulo: `Falta completar la ${etiqueta}.`, seccion };
  }
  if (/ISO 8601|must be a Date/.test(restriccion)) {
    return { titulo: `Falta la ${etiqueta} o su formato no es válido.`, seccion };
  }
  if (/must be a UUID/.test(restriccion)) {
    return {
      titulo: `No quedó seleccionado el ${etiqueta}.`,
      detalle: 'Vuelva a elegirlo antes de guardar.',
      seccion,
    };
  }
  if (/must be a number/.test(restriccion)) {
    return { titulo: `${capitalizar(etiqueta)}: debe ser un número.`, seccion };
  }
  if (/must be a boolean/.test(restriccion)) {
    return { titulo: `${capitalizar(etiqueta)}: debe ser Sí o No.`, seccion };
  }
  if (/must be a string/.test(restriccion)) {
    return { titulo: `${capitalizar(etiqueta)}: debe ser texto.`, seccion };
  }
  if (/must be one of the following values|must be an object/.test(restriccion)) {
    return { titulo: `${capitalizar(etiqueta)}: tiene un valor no permitido.`, seccion };
  }
  if (/longer than|shorter than|must be shorter/.test(restriccion)) {
    return { titulo: `${capitalizar(etiqueta)}: el texto es demasiado largo.`, seccion };
  }
  return { titulo: `Revise la ${etiqueta}.`, detalle: texto, seccion };
}

/** Convierte el mensaje crudo del API en la lista de problemas a mostrar. */
export function traducirErroresFicha(mensaje: string): ProblemaFicha[] {
  return separarMensajes(mensaje).map(traducirDetalle);
}

const HEADER_BG = '#37474F';
const BTN_PRIMARY_BG = 'var(--lg-primary)';

export function ErroresFichaModal({
  mensaje,
  onCerrar,
}: {
  /** Mensaje crudo del API; `null` mantiene la ventana cerrada. */
  mensaje: string | null;
  onCerrar: () => void;
}) {
  if (!mensaje) return null;

  const problemas = traducirErroresFicha(mensaje);
  // Si todo lo que falló son campos del formulario, el título habla de datos
  // faltantes; si hay algo más (red, permisos, error del servidor) se usa un
  // título neutro para no prometer que se arregla completando campos.
  const soloCampos = problemas.every((p) => p.seccion);
  const titulo = soloCampos ? 'Faltan datos por completar' : 'No se pudo guardar la ficha';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center"
      style={{ animation: 'plantillaErrorFade 180ms ease-out' }}
      role="alertdialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={onCerrar}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-lg rounded-lg bg-white shadow-2xl"
        style={{
          fontFamily: "'Roboto Condensed', 'Arial Narrow', sans-serif",
          animation: 'plantillaErrorScale 180ms ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="rounded-t-lg px-4 py-2.5 text-center text-sm font-bold uppercase text-white"
          style={{ background: HEADER_BG }}
        >
          {titulo}
        </div>

        <div className="flex flex-col gap-3 p-5">
          <p className="text-xs text-gray-600">
            {soloCampos
              ? 'Corrija lo siguiente y vuelva a guardar:'
              : 'El guardado no se completó por lo siguiente:'}
          </p>

          <ul className="flex flex-col gap-2">
            {problemas.map((p, i) => (
              <li key={i} className="flex gap-2 rounded border border-red-200 bg-red-50 px-3 py-2">
                <span className="mt-[2px] text-sm leading-none text-red-600">•</span>
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-gray-800">{p.titulo}</p>
                  {p.detalle && <p className="text-[12px] text-gray-600">{p.detalle}</p>}
                  {p.seccion && (
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      Está en la sección <span className="font-bold">{p.seccion}</span>.
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={onCerrar}
              className="h-8 rounded px-6 text-xs font-bold text-white transition-transform duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}
            >
              ENTENDIDO
            </button>
          </div>
        </div>
      </div>

      {/* Keyframes propios: solo tres de las diez fichas declaran `fadeIn`/
        * `scaleIn`, así que el modal trae los suyos con nombre propio para
        * animarse igual en todas y no chocar con los de la página. */}
      <style jsx global>{`
        @keyframes plantillaErrorFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes plantillaErrorScale {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>
  );
}
