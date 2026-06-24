'use client';

import { useEffect, useState } from 'react';
import { IconChevronRight, IconDeviceFloppy, IconLoader2, IconTarget } from '@tabler/icons-react';
import { informesService } from '@/modules/informes/informes.service';
import type { ProgramadoAgente } from '@/modules/informes/informes.types';

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

export default function ProgramacionEvaluaciones({
  proyectoId,
  onGuardado,
}: {
  proyectoId: string;
  onGuardado?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [agentes, setAgentes] = useState<ProgramadoAgente[]>([]);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [cargadoUnaVez, setCargadoUnaVez] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const loading = abierto && !cargadoUnaVez && !error;

  useEffect(() => {
    if (!abierto || !proyectoId) return;
    let cancelado = false;
    informesService
      .listarProgramados(proyectoId)
      .then((res) => {
        if (cancelado) return;
        setAgentes(res.agentes);
        setValores(
          Object.fromEntries(res.agentes.map((a) => [a.agenteId, String(a.cantidadProgramada || '')])),
        );
        setError(null);
        setCargadoUnaVez(true);
      })
      .catch((e) => {
        if (!cancelado) setError(getErrorMessage(e));
      });
    return () => {
      cancelado = true;
    };
  }, [abierto, proyectoId]);

  async function guardar() {
    setGuardando(true);
    setError(null);
    setSuccess(false);
    try {
      const items = agentes.map((a) => ({
        agenteId: a.agenteId,
        cantidadProgramada: parseInt(valores[a.agenteId] || '0', 10) || 0,
      }));
      const res = await informesService.guardarProgramados(proyectoId, items);
      setAgentes(res.agentes);
      setSuccess(true);
      onGuardado?.();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="rounded-xl border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f]">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="w-full flex items-center gap-2 px-4 py-3 text-left"
      >
        <IconChevronRight size={14} className={`transition-transform ${abierto ? 'rotate-90' : ''}`} />
        <IconTarget size={16} className="text-[#185FA5] dark:text-[#5a9fd4]" />
        <span className="text-[12.5px] font-semibold text-[#0B2341] dark:text-[#8ab4cc]">
          Programar evaluaciones por agente ocupacional
        </span>
      </button>

      {abierto && (
        <div className="px-4 pb-4 border-t border-gray-100 dark:border-white/[0.05] pt-3">
          <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] mb-3">
            Define cuántas evaluaciones se esperan completar por agente en este proyecto. Este número es el
            &quot;Programado&quot; del dashboard de avance.
          </p>

          {loading ? (
            <div className="flex items-center gap-2 py-6 justify-center text-gray-400 text-[12px]">
              <IconLoader2 size={14} className="animate-spin" /> Cargando...
            </div>
          ) : (
            <>
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {agentes.map((a) => (
                  <div key={a.agenteId} className="flex items-center justify-between gap-3 py-1">
                    <span className="text-[12px] text-gray-700 dark:text-[#a8c5dc]">{a.agenteNombre}</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={valores[a.agenteId] ?? ''}
                      onChange={(e) =>
                        setValores((prev) => ({ ...prev, [a.agenteId]: e.target.value }))
                      }
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0a1828] text-[12px] text-gray-700 dark:text-[#8ab4cc] text-center focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30"
                      placeholder="0"
                    />
                  </div>
                ))}
              </div>

              {error && <p className="text-[11px] text-red-600 dark:text-red-400 mt-2">{error}</p>}
              {success && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-2">
                  Programación guardada correctamente.
                </p>
              )}

              <button
                type="button"
                onClick={() => void guardar()}
                disabled={guardando}
                className="mt-3 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#185FA5] text-[11.5px] font-medium text-white hover:bg-[#134a82] transition-colors disabled:opacity-50"
              >
                {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
                Guardar programación
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
