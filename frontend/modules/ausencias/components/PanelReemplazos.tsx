'use client';

import {
  IconCheck,
  IconLoader2,
  IconShieldCheck,
  IconUserPlus,
  IconUsers,
} from '@tabler/icons-react';
import type { ReemplazoSugerido } from '../ausencias.types';

export function PanelReemplazos({
  reemplazos,
  loading,
  listo,
  intentado = false,
  confirmado,
  asignandoId,
  asignadosOk,
  onAsignar,
}: {
  reemplazos: ReemplazoSugerido[];
  loading: boolean;
  listo: boolean;
  intentado?: boolean;
  confirmado: boolean;
  asignandoId: string | null;
  asignadosOk?: Set<string>;
  onAsignar?: (r: ReemplazoSugerido) => void;
}) {
  const aptos = reemplazos.filter((r) => r.nivel !== 'parcial');
  const parciales = reemplazos.filter((r) => r.nivel === 'parcial');

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0e1c2f]">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-slate-800 dark:text-[#8ab4cc]">
        <IconUsers size={16} />
        Sugerencia de reemplazo apto
      </h3>

      {loading && (
        <div className="mt-4 flex items-center gap-2 text-[12px] text-slate-400">
          <IconLoader2 size={16} className="animate-spin" />
          Buscando candidatos con EMO y habilitaciones…
        </div>
      )}

      {!loading && !listo && (
        <p className="mt-3 text-[12px] leading-relaxed text-slate-400">
          Al elegir monitorista y fechas, el sistema listará candidatos con EMO vigente,
          habilitaciones en sede y disponibilidad en el rango.
        </p>
      )}

      {!loading && listo && intentado && reemplazos.length === 0 && (
        <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-[12px] text-slate-500 dark:border-white/10">
          No se encontraron candidatos aptos para los proyectos afectados. Revise EMO,
          habilitaciones por sede o asigne manualmente desde el proyecto.
        </div>
      )}

      {!loading && listo && reemplazos.length > 0 && (
        <div className="mt-3 max-h-[320px] space-y-3 overflow-y-auto">
          {aptos.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                Listos para asignar ({aptos.length})
              </p>
              <ul className="space-y-2">
                {aptos.map((r) => (
                  <ReemplazoCard
                    key={`${r.proyectoId}:${r.personalId}`}
                    r={r}
                    confirmado={confirmado}
                    busy={asignandoId === `${r.proyectoId}:${r.personalId}`}
                    asignado={asignadosOk?.has(`${r.proyectoId}:${r.personalId}`)}
                    onAsignar={onAsignar}
                  />
                ))}
              </ul>
            </div>
          )}

          {parciales.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                Requieren revisión ({parciales.length})
              </p>
              <ul className="space-y-2">
                {parciales.map((r) => (
                  <ReemplazoCard
                    key={`${r.proyectoId}:${r.personalId}`}
                    r={r}
                    confirmado={confirmado}
                    busy={asignandoId === `${r.proyectoId}:${r.personalId}`}
                    onAsignar={onAsignar}
                    parcial
                  />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {listo && !confirmado && reemplazos.length > 0 && (
        <p className="mt-3 text-[10px] text-slate-400 italic">
          Vista previa. Confirme el registro para bloquear disponibilidad y notificar flujo crítico.
        </p>
      )}
    </div>
  );
}

function ReemplazoCard({
  r,
  confirmado,
  busy,
  asignado,
  onAsignar,
  parcial,
}: {
  r: ReemplazoSugerido;
  confirmado: boolean;
  busy: boolean;
  asignado?: boolean;
  onAsignar?: (r: ReemplazoSugerido) => void;
  parcial?: boolean;
}) {
  const puedeAsignar = confirmado && !parcial && onAsignar && !asignado;

  return (
    <li
      className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 ${
        parcial
          ? 'border-amber-200/80 bg-amber-50/50 dark:border-amber-900/30 dark:bg-amber-950/20'
          : 'border-emerald-200/60 bg-emerald-50/30 dark:border-emerald-900/30 dark:bg-emerald-950/15'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-slate-800 dark:text-[#8ab4cc]">
          {r.nombres} {r.apellidos}
        </p>
        <p
          className={`mt-0.5 flex items-center gap-1 text-[10px] ${
            parcial ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {parcial ? <IconUserPlus size={12} /> : <IconShieldCheck size={12} />}
          {parcial
            ? (r.motivoParcial ?? 'Revisar requisitos')
            : 'EMO vigente · Habilitaciones OK (HU-07 / HU-08)'}
        </p>
        <p className="mt-0.5 truncate text-[10px] text-slate-400">{r.proyectoNombre}</p>
        {r.estadoEmo && (
          <p className="mt-0.5 text-[10px] text-slate-400">{r.estadoEmo}</p>
        )}
      </div>
      {asignado ? (
        <span className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">
          <IconCheck size={14} />
          Asignado
        </span>
      ) : puedeAsignar ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onAsignar(r)}
          className="shrink-0 rounded-lg bg-[#185FA5] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#134a85] disabled:opacity-50"
        >
          {busy ? '…' : 'Asignar'}
        </button>
      ) : parcial ? null : confirmado ? (
        <IconCheck size={18} className="shrink-0 text-emerald-500" />
      ) : (
        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium text-slate-500 dark:bg-white/10">
          Preview
        </span>
      )}
    </li>
  );
}
