'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { listarTodosCatalogos } from '@/modules/catalogos/api';

export interface CondicionesAmbientales {
  fecha: string;
  temperatura: string;
  presion: string;
  humedad: string;
  clima: string;
  /** Supervisor de Ceneris — es la misma persona que el "Supervisor responsable"
   *  del pie de ficha: comparten catálogo (`dosimetria_supervisor_responsable`)
   *  y el valor elegido acá viaja como `caSupervisorCeneris` para prellenar ese
   *  campo. No es el "Supervisor" (área del colaborador) de la sección "Datos
   *  del puesto", que queda en blanco para escribirse a mano en cada ficha. */
  supervisorCeneris: string;
}

/** Recuerda el último "Supervisor responsable" elegido para no obligar al
 *  monitorista a volver a seleccionarlo en cada cadena/agente nuevo. */
const CLAVE_ULTIMO_SUPERVISOR = 'cv_ultimo_supervisor_responsable';

function leerUltimoSupervisor(): string {
  try {
    return window.localStorage.getItem(CLAVE_ULTIMO_SUPERVISOR) ?? '';
  } catch {
    return '';
  }
}

function guardarUltimoSupervisor(valor: string): void {
  try {
    if (valor) window.localStorage.setItem(CLAVE_ULTIMO_SUPERVISOR, valor);
  } catch {
    // localStorage no disponible (privado/bloqueado): sin memoria entre fichas, no rompe nada.
  }
}

function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

const campoCls =
  'mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:border-project transition-colors';
const labelCls = 'text-[13px] font-semibold text-gray-700 dark:text-gray-200';

/**
 * Paso previo a abrir la ficha de un agente: réplica del formulario
 * "CONDICIONES AMBIENTALES" del sistema anterior del cliente (Windows Forms).
 * Se dispara desde `nueva-ficha/page.tsx` al elegir el primer agente del día
 * (se reutiliza para el resto sin volver a preguntar — ver
 * `leerCondicionesHoy`/`guardarCondicionesHoy` ahí) y también desde el botón
 * "Editar" de esa misma pantalla para corregirlas. Los valores que confirma
 * el monitorista viajan por query string (`caFecha`, `caTemperatura`,
 * `caPresion`, `caHumedad`, `caClima`, `caSupervisorCeneris`) hacia el
 * formulario del agente, que prellena con ellos los campos equivalentes de su
 * propia ficha (ver `dosimetria/page.tsx` y `vibracion/page.tsx` para el
 * patrón de consumo).
 */
export function CondicionesAmbientalesModal({
  abierto,
  agenteNombre,
  valoresIniciales,
  onCancelar,
  onConfirmar,
}: {
  abierto: boolean;
  agenteNombre: string;
  /** Si viene, precarga el formulario con estos valores (editar lo ya guardado
   *  del día) en vez de arrancar en blanco (primera vez del día). */
  valoresIniciales?: CondicionesAmbientales | null;
  onCancelar: () => void;
  onConfirmar: (datos: CondicionesAmbientales) => void;
}) {
  const [fecha, setFecha] = useState(fechaHoyLocal());
  const [temperatura, setTemperatura] = useState('');
  const [presion, setPresion] = useState('');
  const [humedad, setHumedad] = useState('');
  const [clima, setClima] = useState('');
  const [supervisorCeneris, setSupervisorCeneris] = useState(leerUltimoSupervisor);
  const [catalogos, setCatalogos] = useState<Record<string, string[]>>({});

  // Reinicia el formulario cada vez que se abre, para no arrastrar los valores
  // de un agente al siguiente si el monitorista cancela y elige otro. El ajuste
  // va durante el render y no en un efecto (patrón recomendado por React para
  // estado derivado de props): así no hay un render intermedio mostrando los
  // datos del agente anterior.
  const [abiertoPrevio, setAbiertoPrevio] = useState(abierto);
  if (abierto !== abiertoPrevio) {
    setAbiertoPrevio(abierto);
    if (abierto) {
      if (valoresIniciales) {
        setFecha(valoresIniciales.fecha || fechaHoyLocal());
        setTemperatura(valoresIniciales.temperatura);
        setPresion(valoresIniciales.presion);
        setHumedad(valoresIniciales.humedad);
        setClima(valoresIniciales.clima);
        setSupervisorCeneris(valoresIniciales.supervisorCeneris || leerUltimoSupervisor());
      } else {
        setFecha(fechaHoyLocal());
        setTemperatura('');
        setPresion('');
        setHumedad('');
        setClima('');
        setSupervisorCeneris(leerUltimoSupervisor());
      }
    }
  }

  useEffect(() => {
    let activo = true;
    void (async () => {
      try {
        const data = await listarTodosCatalogos();
        if (!activo) return;
        const agrupado: Record<string, string[]> = {};
        for (const o of data) {
          if (!o.activo) continue;
          (agrupado[o.campo] ??= []).push(o.valor);
        }
        setCatalogos(agrupado);
      } catch {
        // Si falla, los desplegables quedan vacíos; el resto del modal sigue usable.
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  if (!abierto) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-project-panel rounded-2xl max-w-md w-full p-6 shadow-xl">
        <div className="mb-4">
          <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">Condiciones ambientales</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{agenteNombre}</p>
        </div>

        <div className="flex flex-col gap-3.5">
          <label className="block">
            <span className={labelCls}>Fecha de registro</span>
            <input type="date" className={campoCls} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelCls}>Temperatura</span>
            <input type="number" step="0.1" className={campoCls} value={temperatura} onChange={(e) => setTemperatura(e.target.value)} />
          </label>
          <label className="block">
            {/* hPa: es la unidad de las cadenas reales del cliente ("1015.9 hPa")
                y la que escriben los exports de Cerro Verde. */}
            <span className={labelCls}>Presión (hPa)</span>
            <input type="number" step="0.1" className={campoCls} value={presion} onChange={(e) => setPresion(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelCls}>Humedad</span>
            <input type="number" step="0.1" className={campoCls} value={humedad} onChange={(e) => setHumedad(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelCls}>Clima</span>
            <select className={campoCls} value={clima} onChange={(e) => setClima(e.target.value)}>
              <option value="">Seleccione...</option>
              {(catalogos['cv_condiciones_ambientales_clima'] ?? []).map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Supervisor de Ceneris</span>
            <select className={campoCls} value={supervisorCeneris} onChange={(e) => setSupervisorCeneris(e.target.value)}>
              <option value="">Seleccione...</option>
              {(catalogos['cv_supervisor_responsable'] ?? []).map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancelar}
            className="rounded-xl border border-gray-300 dark:border-white/10 px-4 h-10 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              guardarUltimoSupervisor(supervisorCeneris);
              onConfirmar({ fecha, temperatura, presion, humedad, clima, supervisorCeneris });
            }}
            className="rounded-xl px-5 h-10 text-sm font-semibold text-black transition-colors"
            style={{ background: 'var(--lg-primary)', color: 'var(--lg-on-primary)' }}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>,
    document.getElementById('operacion-portales') ?? document.body,
  );
}
