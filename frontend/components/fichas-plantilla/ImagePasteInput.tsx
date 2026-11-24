'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ClipboardEvent } from 'react';
import { IconClipboard, IconUpload } from '@tabler/icons-react';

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

/** Caja del campo cuando el llamador no pasa su propio `className` (caso normal
 *  fuera de `overlay`). Los `className` que sí pasan las 14 pantallas (`fileCls`,
 *  `inputCls`, ...) ya son de este mismo estilo — borde + fondo blanco + padding —
 *  así que se reusan tal cual sobre la caja nueva en vez de necesitar tocar cada
 *  pantalla: antes ese `className` vestía el `<input type="file">` nativo, ahora
 *  viste esta caja, que cumple el mismo rol visual de "campo".
 */
const CAJA_POR_DEFECTO =
  'w-full min-w-0 rounded-lg bg-white border border-dashed border-[#999] px-3 h-11 text-[13px] text-gray-600';

/**
 * Campo de carga de imagen con dos formas explícitas de completarlo, una al
 * lado de la otra: pegar una captura con Ctrl+V sobre la caja, o pulsar
 * "Subir imagen" para elegirla del dispositivo con el selector nativo. Antes
 * solo existía la de pegar (había que hacer clic en el campo y después
 * Ctrl+V, sin ningún botón visible) — el selector de archivo nativo seguía
 * disponible pero escondido detrás del propio `<input>`, sin una etiqueta que
 * dijera qué hacía. Si se pasa `value`, muestra una miniatura de vista previa
 * (útil también cuando el archivo se asigna programáticamente, p. ej.
 * autocompletado desde PDF).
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

  const abrirSelectorArchivo = () => inputRef.current?.click();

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
    // El input invisible sigue cubriendo todo el recuadro que dibuja la
    // pantalla (permite seguir haciendo clic en cualquier punto de la foto
    // para abrir el selector, como ya funcionaba). La franja de abajo pasa de
    // un solo texto ambiguo a dos controles separados: uno para enfocar la
    // caja y pegar, otro — un botón de verdad — para subir del dispositivo.
    return (
      <div tabIndex={-1} onPaste={handlePaste} className="absolute inset-0 outline-none">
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
        <div className="absolute bottom-0 inset-x-0 flex items-center justify-center gap-1.5 py-1 px-1 bg-white/85">
          <button
            type="button"
            onClick={(e) => e.currentTarget.focus()}
            className="inline-flex items-center gap-0.5 text-[9px] text-gray-600 outline-none focus:ring-1 focus:ring-[#F5A623] rounded px-0.5"
            title="Clic aquí y pega con Ctrl+V"
          >
            <IconClipboard size={11} stroke={2} />
            {pegado ? <span className="text-green-600 font-medium">Pegada ✓</span> : 'Ctrl+V'}
          </button>
          <span className="text-gray-300">·</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              abrirSelectorArchivo();
            }}
            className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-gray-700 hover:text-gray-900"
          >
            <IconUpload size={11} stroke={2.25} />
            Subir imagen
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div
        tabIndex={0}
        onPaste={handlePaste}
        className={`flex items-center justify-between gap-2 cursor-text outline-none focus:ring-1 focus:ring-[#F5A623] transition-colors ${className ?? CAJA_POR_DEFECTO}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1 text-gray-500">
          <IconClipboard size={15} stroke={1.75} className="shrink-0" />
          <span className="truncate">
            {pegado ? (
              <span className="text-green-600 font-medium">Imagen pegada ✓</span>
            ) : (
              'Pega una imagen aquí (Ctrl+V)'
            )}
          </span>
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            abrirSelectorArchivo();
          }}
          className="shrink-0 inline-flex items-center gap-1 rounded-md border border-[#ccc] bg-white px-2.5 h-7 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
        >
          <IconUpload size={13} stroke={2} />
          Subir imagen
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            setPegado(false);
            onChange(e);
          }}
        />
      </div>
      {preview}
      {previewGuardada}
    </div>
  );
}
