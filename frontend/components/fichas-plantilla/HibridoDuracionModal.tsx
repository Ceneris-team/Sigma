'use client';
import '@/components/espacios/ui/dialog.css';

import { useState } from 'react';
import { createPortal } from 'react-dom';

import {
  ETIQUETA_UNIDAD_DURACION,
  UNIDADES_DURACION_HIBRIDO,
  type UnidadDuracionHibrido,
} from '@/modules/fichas-plantilla/equipo-trabajo.api';
import { HIBRIDO_VISUAL } from '@/modules/roles/roles-colores';

/**
 * Ventana emergente que pide la vigencia del híbrido ANTES de activarlo.
 *
 * El líder de proyecto o supervisor escribe una cantidad y elige la unidad
 * (días, semanas, meses o años): con eso el backend calcula cuándo vence y un
 * cron lo apaga solo al cumplirse el plazo (ver `EquipoTrabajoExpiracionCron`),
 * sin que nadie tenga que acordarse. Por eso solo aparece al ENCENDER el
 * interruptor — apagarlo a mano no necesita duración.
 */
export function HibridoDuracionModal({
  abierto,
  nombrePersona,
  rolDestino,
  guardando,
  onCancelar,
  onConfirmar,
}: {
  abierto: boolean;
  nombrePersona: string;
  /** Etiqueta del rol al que va a pasar (p. ej. "gabinetista"), para que la
   *  pregunta sea concreta y no un genérico "los dos frentes". */
  rolDestino: string;
  guardando: boolean;
  onCancelar: () => void;
  onConfirmar: (cantidad: number, unidad: UnidadDuracionHibrido) => void;
}) {
  const [cantidad, setCantidad] = useState('1');
  const [unidad, setUnidad] = useState<UnidadDuracionHibrido>('dias');

  // Reinicia el formulario cada vez que se abre, para no arrastrar la duración
  // elegida para la persona anterior si el líder cancela y abre otra ficha.
  const [abiertoPrevio, setAbiertoPrevio] = useState(abierto);
  if (abierto !== abiertoPrevio) {
    setAbiertoPrevio(abierto);
    if (abierto) {
      setCantidad('1');
      setUnidad('dias');
    }
  }

  if (!abierto) return null;

  const cantidadNum = Number(cantidad);
  const esValido = Number.isInteger(cantidadNum) && cantidadNum >= 1;

  return createPortal(
    <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div data-tone="info" className="sigma-dialog relative w-full max-w-sm overflow-hidden rounded-2xl border p-6 shadow-2xl">
        <div className="mb-1 flex items-center gap-2">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: `${HIBRIDO_VISUAL.color}26`, color: HIBRIDO_VISUAL.color }}
          >
            <span className="material-symbols-outlined text-[18px]">{HIBRIDO_VISUAL.icono}</span>
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--lg-on-surface)]">
              Pasar a {rolDestino.toLowerCase()}
            </h2>
            <p className="truncate text-[12px] text-[var(--lg-on-surface-variant)]">{nombrePersona}</p>
          </div>
        </div>

        <p className="mt-3 text-[12px] leading-relaxed text-[var(--lg-on-surface-variant)]">
          ¿Por cuánto tiempo va a trabajar como {rolDestino.toLowerCase()}? Al cumplirse el plazo — o si
          lo apagas antes — vuelve solo a su rol de siempre.
        </p>

        <div className="mt-4 flex items-end gap-2">
          <label className="flex-1">
            <span className="text-[12px] font-medium text-[var(--lg-on-surface-variant)]">Cantidad</span>
            <input
              type="number"
              min={1}
              step={1}
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 text-[13px] text-[var(--lg-on-surface)] outline-none"
            />
          </label>
          <label className="flex-[1.4]">
            <span className="text-[12px] font-medium text-[var(--lg-on-surface-variant)]">Unidad</span>
            {/* Los <option> nativos ignoran el color heredado del <select>: la lista
                desplegable la pinta el SO/navegador. En modo oscuro sale texto
                negro sobre fondo oscuro y no se lee. Se fija color y fondo en
                cada option — es de lo poco que el navegador respeta ahí. */}
            <select
              value={unidad}
              onChange={(e) => setUnidad(e.target.value as UnidadDuracionHibrido)}
              className="mt-1 h-10 w-full rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 text-[13px] text-[var(--lg-on-surface)] outline-none"
            >
              {UNIDADES_DURACION_HIBRIDO.map((u) => (
                <option key={u} value={u} style={{ background: '#0e1c2f', color: '#e5e7eb' }}>
                  {cantidadNum === 1 ? ETIQUETA_UNIDAD_DURACION[u].singular : ETIQUETA_UNIDAD_DURACION[u].plural}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!esValido && (
          <p className="mt-2 text-[11px] text-red-400">La cantidad debe ser un número entero de 1 a más.</p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancelar}
            disabled={guardando}
            className="h-10 rounded-xl border border-[var(--lg-overlay-border)] px-4 text-[13px] font-medium text-[var(--lg-on-surface-variant)] transition-colors hover:text-[var(--lg-on-surface)] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!esValido || guardando}
            onClick={() => onConfirmar(cantidadNum, unidad)}
            className="h-10 rounded-xl px-5 text-[13px] font-semibold text-black transition-opacity disabled:opacity-50"
            style={{ background: HIBRIDO_VISUAL.color }}
          >
            {guardando ? 'Guardando…' : `Pasar a ${rolDestino.toLowerCase()}`}
          </button>
        </div>
      </div>
    </div>,
    document.getElementById('operacion-portales') ?? document.body,
  );
}
