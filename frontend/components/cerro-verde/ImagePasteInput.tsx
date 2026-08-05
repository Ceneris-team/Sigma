'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ClipboardEvent } from 'react';

interface ImagePasteInputProps {
  className?: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  /** Modo superpuesto: para inputs invisibles que cubren un recuadro de vista previa (position: relative). */
  overlay?: boolean;
  /** Archivo actualmente seleccionado (elegido a mano, pegado, o autocompletado), para mostrar una miniatura de vista previa. */
  value?: File | null;
  /** URL de una foto ya guardada en el servidor para este mismo campo (viene de
   *  `GET /monitoreo/fichas/:id/fotos`). Se muestra en el mismo recuadro cuando
   *  no hay un `value` local más reciente — así el campo "recuerda" su foto al
   *  reabrir el borrador, en vez de mandarla a una galería aparte. */
  savedUrl?: string | null;
  /** Si se indica, se muestra un botón para borrar la foto ya guardada (sin
   *  afectar `value`, que sigue siendo la selección local pendiente de subir). */
  onDeleteSaved?: () => void;
  eliminandoSaved?: boolean;
}

/**
 * Campo de carga de imagen que conserva el selector de archivo nativo ("Choose File")
 * y además acepta pegar una captura de pantalla con Ctrl+V sobre el campo. Si se
 * pasa `value`, muestra una miniatura de vista previa (útil también cuando el
 * archivo se asigna programáticamente, p. ej. autocompletado desde PDF).
 */
export default function ImagePasteInput({
  className,
  onChange,
  overlay = false,
  value,
  savedUrl,
  onDeleteSaved,
  eliminandoSaved,
}: ImagePasteInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pegado, setPegado] = useState(false);
  const previewUrl = useMemo(() => (value ? URL.createObjectURL(value) : null), [value]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // Solo se muestra la foto ya guardada si no hay una selección local más
  // reciente pendiente de subir.
  const mostrarGuardada = !previewUrl && !!savedUrl;

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
    const blob = item?.getAsFile();
    const input = inputRef.current;
    if (!blob || !input) return;
    e.preventDefault();
    const ext = blob.type.split('/')[1] || 'png';
    const file = new File([blob], `captura-${Date.now()}.${ext}`, { type: blob.type });
    const dt = new DataTransfer();
    dt.items.add(file);
    // Refleja el archivo pegado en el input nativo para que muestre su nombre.
    input.files = dt.files;
    setPegado(true);
    onChange({ target: input, currentTarget: input } as ChangeEvent<HTMLInputElement>);
  };

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      className={className}
      onChange={(e) => {
        setPegado(false);
        onChange(e);
      }}
    />
  );

  const preview = previewUrl && (
    <img
      src={previewUrl}
      alt="Vista previa"
      className="mt-1.5 h-20 w-auto max-w-full rounded-lg border border-[#ccc] object-cover"
    />
  );

  const previewGuardada = mostrarGuardada && (
    <div className="mt-1.5 relative inline-block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={savedUrl ?? ''}
        alt="Foto guardada"
        className="h-20 w-auto max-w-full rounded-lg border border-[#34a853] object-cover"
      />
      <span className="absolute -top-1.5 -left-1.5 rounded-full bg-[#34a853] text-white text-[9px] font-semibold px-1.5 py-0.5">
        Guardada
      </span>
      {onDeleteSaved && (
        <button
          type="button"
          onClick={onDeleteSaved}
          disabled={eliminandoSaved}
          title="Eliminar foto guardada"
          className="absolute -top-1.5 -right-1.5 flex items-center justify-center h-5 w-5 rounded-full bg-red-600 text-white text-[11px] leading-none disabled:opacity-50"
        >
          ×
        </button>
      )}
    </div>
  );

  if (overlay) {
    return (
      <div tabIndex={-1} onPaste={handlePaste} className="absolute inset-0 outline-none">
        {fileInput}
        <button
          type="button"
          onClick={(e) => e.currentTarget.focus()}
          className="absolute bottom-0 inset-x-0 py-0.5 text-[9px] bg-white/75 text-gray-600 outline-none focus:ring-1 focus:ring-[#F5A623]"
        >
          {pegado ? (
            <span className="text-green-600 font-medium">Imagen pegada ✓</span>
          ) : (
            'Clic aquí y Ctrl+V para pegar captura'
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      onPaste={handlePaste}
      className="flex flex-col gap-1 outline-none rounded-lg focus:ring-1 focus:ring-[#F5A623]"
    >
      {fileInput}
      <span className="text-[10px] text-gray-500">
        También puedes hacer clic en el campo y pegar una captura con Ctrl+V
        {pegado && <span className="text-green-600 font-medium"> — imagen pegada ✓</span>}
      </span>
      {preview}
      {previewGuardada}
    </div>
  );
}
