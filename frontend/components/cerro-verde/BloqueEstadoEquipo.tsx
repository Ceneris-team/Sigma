'use client';

import { useId } from 'react';

const CV_ACCENT = 'rgb(255, 225, 108)';

/**
 * Bloque inferior derecho de la cadena CEN.DS. Cambia de contenido según si el
 * colaborador opera equipo, igual que el Excel oficial:
 *
 *  - **opera equipo** → "Estado del equipo (línea amarilla o pesado)": las 4 partes
 *    fijas de la cabina (sello de puerta, gomas, ventilación, láminas).
 *  - **no opera equipo** → "Verificación de controles implementados": los controles
 *    de ingeniería del área (colectores de polvo, conectores de agua en fajas,
 *    campanas extractoras…). Se eligen del catálogo `cv_control_implementado`, pero
 *    el campo es libre: si el control no está en la lista se escribe a mano.
 *
 * Verificado contra los Excel emitidos: DOS-01 (con equipo) trae el primer
 * encabezado; DOS-05 y DOS.MC-09 (sin equipo) traen el segundo.
 *
 * Son siempre 4 filas porque el formato solo tiene 4 ranuras exportables
 * (`FILAS_ESTADO_EQUIPO` en dosimetria-export.service.ts).
 */

export interface EstadoEquipoFila {
  campo: string;
  bueno: boolean;
  deficiente: boolean;
  detalles: string;
}

/** Las 4 partes de cabina que revisa el monitorista cuando el colaborador opera equipo. */
export const ESTADO_EQUIPO_ETIQUETAS = [
  'Estado del sello de puerta',
  'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación',
  'Estado de láminas',
];

export const ESTADO_EQUIPO_VACIO: EstadoEquipoFila[] = ESTADO_EQUIPO_ETIQUETAS.map(() => ({
  campo: '',
  bueno: false,
  deficiente: false,
  detalles: '',
}));

const labelCls = 'block text-[11px] font-semibold uppercase tracking-wide text-gray-600 mb-1.5';
const inputCls =
  'w-full h-11 px-3 rounded-md border border-[#ccc] bg-white text-[14px] text-gray-900 outline-none focus:border-[#34a853]';
const selectCls = `${inputCls} appearance-none`;

interface Props {
  operaEquipo: boolean;
  filas: EstadoEquipoFila[];
  onCampo: (idx: number, clave: 'campo' | 'detalles', valor: string) => void;
  onBool: (idx: number, clave: 'bueno' | 'deficiente', valor: boolean) => void;
  /** Catálogo `<agente>_estado_equipo`, para el modo "opera equipo". */
  opcionesEstadoEquipo: string[];
  /** Catálogo compartido `cv_control_implementado`, para el modo "no opera equipo". */
  opcionesControles: string[];
  otros: string;
  onOtros: (v: string) => void;
  zonas: string;
  onZonas: (v: string) => void;
  comentarios: string;
  onComentarios: (v: string) => void;
}

export function BloqueEstadoEquipo({
  operaEquipo,
  filas,
  onCampo,
  onBool,
  opcionesEstadoEquipo,
  opcionesControles,
  otros,
  onOtros,
  zonas,
  onZonas,
  comentarios,
  onComentarios,
}: Props) {
  // `useId` evita que los datalist choquen si el bloque se monta más de una vez.
  const listaId = useId();

  return (
    <div className="flex flex-col gap-5">
      <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">
        {operaEquipo ? 'Estado del equipo (línea amarilla o pesado)' : 'Verificación de controles implementados'}
      </h3>

      {!operaEquipo && (
        <p className="-mt-3 text-[12px] text-gray-600">
          El colaborador no opera equipo: registre los controles de ingeniería del área. Puede elegir uno de la lista o
          escribir uno nuevo.
        </p>
      )}

      {!operaEquipo && (
        <datalist id={listaId}>
          {opcionesControles.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}

      <div className="flex flex-col gap-4">
        {filas.map((fila, idx) => (
          <div key={idx} className="grid grid-cols-[1.4fr_auto_auto_1fr] gap-3 items-end">
            {operaEquipo ? (
              <div>
                <label className={labelCls}>{ESTADO_EQUIPO_ETIQUETAS[idx]}</label>
                <select
                  className={selectCls}
                  value={fila?.campo ?? ''}
                  onChange={(e) => onCampo(idx, 'campo', e.target.value)}
                >
                  <option value="">Seleccione...</option>
                  {opcionesEstadoEquipo.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className={labelCls}>Control {idx + 1}</label>
                <input
                  className={inputCls}
                  list={listaId}
                  placeholder="Elija o escriba un control"
                  value={fila?.campo ?? ''}
                  onChange={(e) => onCampo(idx, 'campo', e.target.value)}
                />
              </div>
            )}

            <div>
              <label className={labelCls}>Bueno</label>
              <div className="h-11 flex items-center justify-center">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded"
                  style={{ accentColor: CV_ACCENT }}
                  checked={fila?.bueno ?? false}
                  onChange={(e) => onBool(idx, 'bueno', e.target.checked)}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Deficiente</label>
              <div className="h-11 flex items-center justify-center">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded"
                  style={{ accentColor: CV_ACCENT }}
                  checked={fila?.deficiente ?? false}
                  onChange={(e) => onBool(idx, 'deficiente', e.target.checked)}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Detalles adicionales</label>
              <input
                className={inputCls}
                value={fila?.detalles ?? ''}
                onChange={(e) => onCampo(idx, 'detalles', e.target.value)}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-4 pt-4 border-t border-[#ccc]">
        <div>
          <label className={labelCls}>Otros</label>
          <input className={inputCls} value={otros} onChange={(e) => onOtros(e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>Zonas de trabajo</label>
          <input className={inputCls} value={zonas} onChange={(e) => onZonas(e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>Comentarios adicionales</label>
          <input className={inputCls} value={comentarios} onChange={(e) => onComentarios(e.target.value)} />
        </div>
      </div>
    </div>
  );
}
