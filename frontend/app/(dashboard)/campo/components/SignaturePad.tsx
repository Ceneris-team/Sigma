'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface SignaturePadProps {
  label: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
  clearLabel?: string;
  heightClass?: string;
  icon?: string | null;
  lineWidth?: number;
  strokeColor?: string;
}

export function SignaturePad({
  label,
  value,
  onChange,
  disabled,
  placeholder = 'Firme aquí con el dedo o lápiz óptico',
  clearLabel = 'Limpiar y volver a firmar',
  heightClass = 'h-52',
  icon = '👤',
  lineWidth = 2,
  strokeColor = '#0B2341',
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);

  const getCtx = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return canvas.getContext('2d');
  }, []);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * ratio);
    canvas.height = Math.floor(rect.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (value) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, rect.width, rect.height);
        ctx.drawImage(img, 0, 0, rect.width, rect.height);
        hasStrokeRef.current = true;
        setHasStroke(true);
      };
      img.src = value;
    }
  }, [value, strokeColor, lineWidth]);

  useEffect(() => {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    return () => window.removeEventListener('resize', resizeCanvas);
  }, [resizeCanvas]);

  const pointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.preventDefault();
    const ctx = getCtx();
    if (!ctx) return;
    drawingRef.current = true;
    canvasRef.current?.setPointerCapture(e.pointerId);
    const { x, y } = pointerPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    e.preventDefault();
    const ctx = getCtx();
    if (!ctx) return;
    const { x, y } = pointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    hasStrokeRef.current = true;
    setHasStroke(true);
  };

  const endDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    canvasRef.current?.releasePointerCapture(e.pointerId);
    const canvas = canvasRef.current;
    if (canvas && hasStrokeRef.current) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const limpiar = () => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    hasStrokeRef.current = false;
    setHasStroke(false);
    onChange(null);
  };

  const preview = value && (hasStroke || value);

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] p-4 shadow-sm">
      <p className="text-sm font-semibold text-gray-800 dark:text-[#8ab4cc] mb-3 flex items-center gap-2 min-h-[2.5rem]">
        {icon ? <span aria-hidden>{icon}</span> : null}
        {label}
      </p>
      <div
        className={`relative rounded-xl border-2 border-dashed ${
          preview ? 'border-blue-300 dark:border-cyan-600/50' : 'border-gray-300 dark:border-white/20'
        } bg-gray-50 dark:bg-slate-900/40 overflow-hidden`}
      >
        <canvas
          ref={canvasRef}
          className={`w-full ${heightClass} touch-none cursor-crosshair block`}
          onPointerDown={startDraw}
          onPointerMove={draw}
          onPointerUp={endDraw}
          onPointerLeave={endDraw}
          aria-label={label}
        />
        {!preview && !disabled && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-gray-400 dark:text-gray-500 px-4 text-center">
            {placeholder}
          </p>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={limpiar}
          disabled={disabled || !preview}
          className="text-xs text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-cyan-400 disabled:opacity-40"
        >
          🔄 {clearLabel}
        </button>
        {preview && (
          <span className="text-[10px] text-gray-400 dark:text-gray-500">Vista previa lista</span>
        )}
      </div>
    </div>
  );
}
