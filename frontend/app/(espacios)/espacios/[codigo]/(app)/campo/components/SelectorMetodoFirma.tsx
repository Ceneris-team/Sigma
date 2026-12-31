'use client';

const BOTON_METODO_FIRMA_CLS = 'flex-1 text-[11px] font-semibold py-1.5 rounded-lg transition-colors disabled:opacity-40';

export function SelectorMetodoFirma({
  metodo,
  onChange,
  disabled,
}: {
  metodo: 'imagen' | 'digital';
  onChange: (m: 'imagen' | 'digital') => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-1.5 mb-2">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange('imagen')}
        className={`${BOTON_METODO_FIRMA_CLS} ${
          metodo === 'imagen'
            ? 'bg-project text-on-project'
            : 'bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300'
        }`}
      >
        📤 Imagen
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange('digital')}
        className={`${BOTON_METODO_FIRMA_CLS} ${
          metodo === 'digital'
            ? 'bg-project text-on-project'
            : 'bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300'
        }`}
      >
        ✍️ Firma digital
      </button>
    </div>
  );
}

/**
 * Reserva exactamente la misma altura que SelectorMetodoFirma para columnas
 * (p. ej. Monitorista) que no ofrecen el toggle Imagen/Firma digital, de modo
 * que las 3 columnas de firmas queden alineadas horizontalmente.
 */
export function EspaciadorMetodoFirma() {
  return (
    <div className="flex gap-1.5 mb-2 invisible" aria-hidden="true">
      <span className={BOTON_METODO_FIRMA_CLS}>·</span>
      <span className={BOTON_METODO_FIRMA_CLS}>·</span>
    </div>
  );
}
