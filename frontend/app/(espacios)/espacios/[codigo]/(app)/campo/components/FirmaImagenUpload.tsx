'use client';

import { useCallback, useRef, useState } from 'react';

interface FirmaImagenUploadProps {
  label: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
  clearLabel?: string;
  heightClass?: string;
  icon?: string | null;
}

const TIPOS_ACEPTADOS = ['image/png', 'image/jpeg', 'image/jpg'];

export function FirmaImagenUpload({
  label,
  value,
  onChange,
  disabled,
  placeholder = 'Suba una imagen de la firma (.png, .jpg, .jpeg)',
  clearLabel = 'Quitar imagen y volver a subir',
  heightClass = 'h-52',
  icon = '👤',
}: FirmaImagenUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = useCallback(
    (file: File | undefined | null) => {
      if (!file) return;
      if (!TIPOS_ACEPTADOS.includes(file.type)) {
        setError('Formato no soportado. Use una imagen .png, .jpg o .jpeg.');
        return;
      }
      setError(null);
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') onChange(reader.result);
      };
      reader.readAsDataURL(file);
    },
    [onChange],
  );

  const limpiar = () => {
    setError(null);
    onChange(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] p-4 shadow-sm">
      <p className="text-sm font-semibold text-gray-800 dark:text-[#8ab4cc] mb-3 flex items-center gap-2 min-h-[2.5rem]">
        {icon ? <span aria-hidden>{icon}</span> : null}
        {label}
      </p>
      <div
        className={`relative rounded-xl border-2 border-dashed ${
          value ? 'border-blue-300 dark:border-cyan-600/50' : 'border-gray-300 dark:border-white/20'
        } bg-gray-50 dark:bg-slate-900/40 overflow-hidden ${heightClass} flex items-center justify-center`}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt={label} className="max-h-full max-w-full object-contain" />
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
            className="flex flex-col items-center gap-2 text-xs text-gray-400 dark:text-gray-500 px-4 text-center disabled:opacity-40"
          >
            <span className="text-2xl" aria-hidden>
              📤
            </span>
            {placeholder}
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".png,.jpg,.jpeg,image/png,image/jpeg"
          disabled={disabled}
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="hidden"
        />
      </div>
      {error && <p className="mt-2 text-[10px] text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={limpiar}
          disabled={disabled || !value}
          className="text-xs text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-cyan-400 disabled:opacity-40"
        >
          🔄 {clearLabel}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
            className="text-xs text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-cyan-400 disabled:opacity-40"
          >
            Cambiar imagen
          </button>
        )}
      </div>
    </div>
  );
}
