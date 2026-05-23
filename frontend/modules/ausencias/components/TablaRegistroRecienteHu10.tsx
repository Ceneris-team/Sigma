'use client';

// HU-10 — Tabla registro reciente con badges, impacto y icono sync RRHH
import { IconCloudUpload, IconFileTypePdf, IconLoader2 } from '@tabler/icons-react';
import type { RegistroAusenciaHu10Item } from '../ausencias.types';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function formatFecha(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

// HU-10 — colores por tipo de ausencia
const BADGE_TIPO: Record<string, string> = {
  permiso:
    'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
  vacaciones:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  enfermedad:
    'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  emergencia:
    'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300',
};

interface TablaRegistroRecienteHu10Props {
  filas: RegistroAusenciaHu10Item[];
  loading: boolean;
}

export function TablaRegistroRecienteHu10({
  filas,
  loading,
}: TablaRegistroRecienteHu10Props) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0e1c2f]">
      <h3 className="mb-3 text-[13px] font-semibold text-slate-800 dark:text-[#8ab4cc]">
        Registro reciente (HU-10)
      </h3>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-slate-400">
          <IconLoader2 size={18} className="animate-spin" />
          <span className="text-[12px]">Cargando registros…</span>
        </div>
      ) : filas.length === 0 ? (
        <p className="py-8 text-center text-[12px] text-slate-400 dark:text-[#5a7a94]">
          No hay ausencias registradas. Las sincronizadas desde RRHH aparecerán
          aquí automáticamente.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400 dark:border-white/[0.06] dark:text-[#5a7a94]">
                <th className="pb-2 pr-3 font-medium">Monitorista</th>
                <th className="pb-2 pr-3 font-medium">Tipo</th>
                <th className="pb-2 pr-3 font-medium">Estado</th>
                <th className="pb-2 pr-3 font-medium">Impacto</th>
                <th className="pb-2 font-medium">Evidencia</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr
                  key={f.id}
                  className="border-b border-slate-50 last:border-0 dark:border-white/[0.04]"
                >
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-1.5">
                      {f.fuente === 'sync_rrhh' && (
                        <IconCloudUpload
                          size={14}
                          className="shrink-0 text-indigo-500"
                          title="Sincronizado desde RRHH"
                          aria-label="Sync RRHH"
                        />
                      )}
                      <div>
                        <p className="font-medium text-slate-800 dark:text-[#8ab4cc]">
                          {f.monitoristaNombre}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {formatFecha(f.fechaInicio)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        BADGE_TIPO[f.tipo] ??
                        'bg-slate-100 text-slate-600 dark:bg-slate-800'
                      }`}
                    >
                      {f.tipoLabel}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600 dark:text-[#7a9ab5]">
                    {f.estadoLabel}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={
                        f.impacto === 'ALTA'
                          ? 'font-semibold text-red-600 dark:text-red-400'
                          : 'text-slate-500 dark:text-[#5a7a94]'
                      }
                    >
                      {f.impacto}
                    </span>
                  </td>
                  <td className="py-2.5">
                    {f.documentoRespaldoUrl ? (
                      <a
                        href={`${API_URL}${f.documentoRespaldoUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#185FA5] hover:underline"
                      >
                        <IconFileTypePdf size={14} />
                        Ver
                      </a>
                    ) : (
                      <span className="text-slate-300 dark:text-[#3d5a72]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
