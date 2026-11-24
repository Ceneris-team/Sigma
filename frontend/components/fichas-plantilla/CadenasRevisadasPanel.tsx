'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconChecklist, IconCircleCheck } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { fmtFechaPlantilla, rutaFichaPlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { PlantillaError, PlantillaEsqueleto, PlantillaPanelHero, PlantillaSeccion, PlantillaVacio } from './PlantillaPanelUi';
import { PlantillaBotonesExport } from './PlantillaBotonesExport';

/**
 * "Revisadas": las cadenas propias que gabinete ya aprobó. Antes esta vista
 * también tenía un bloque "Devueltas para corregir" (`estado = 'observado'`),
 * pero nada en el flujo de gabinete emite esa acción todavía (`RevisionPanel`
 * solo ofrece aprobar, no observar) — el bloque quedaba siempre vacío y
 * confundía al monitorista, así que se quitó (pedido del cliente 2026-08-19).
 * Si algún día se agrega "Observar" del lado de gabinete, este bloque debe
 * volver.
 *
 * El enlace "Ver" abre la ficha en modo de solo lectura (`?version=oficina`,
 * mismo mecanismo que oculta EDITAR/APROBAR CADENA en la pantalla del agente
 * — ver `versionHistorica`): una cadena ya aprobada no debe poder editarse
 * desde aquí, solo verse y exportarse a Excel/PDF.
 */
interface FichaRevisada {
  /** HT-43-T04: se llena en la ficha única (formulario diseñado). */
  formularioDisenado?: boolean;
  fichaId: string;
  estado: string;
  fechaCampo: string;
  nombreEvaluado: string | null;
  codigoCadena: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  motivoObservacion: string | null;
  revisadaPor: string | null;
  revisadaEn: string | null;
}

export function CadenasRevisadasPanel() {
  const [items, setItems] = useState<FichaRevisada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    apiFetch<FichaRevisada[]>('/monitoreo/fichas/revisadas-mias')
      .then((data) => {
        if (vivo) setItems(data);
      })
      .catch((e) => {
        if (vivo) setError(getErrorMessage(e, 'No se pudo cargar las cadenas revisadas.'));
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const autorizadas = items.filter((f) => f.estado === 'aprobada');

  return (
    <div className="flex flex-col gap-6">
      <PlantillaPanelHero
        icon={<IconChecklist size={26} />}
        titulo="Revisadas"
        descripcion="Tus cadenas ya autorizadas por gabinete."
      />

      {error && <PlantillaError>{error}</PlantillaError>}

      {cargando ? (
        <PlantillaEsqueleto filas={2} alto="h-24" />
      ) : (
        <PlantillaSeccion titulo="Autorizadas" icon={<IconCircleCheck size={14} className="text-green-400" />}>
            {autorizadas.length === 0 ? (
              <PlantillaVacio>Aún no tienes cadenas autorizadas.</PlantillaVacio>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                      <th className="pb-3 pr-3">Agente</th>
                      <th className="pb-3 pr-3">Ficha</th>
                      <th className="pb-3 pr-3">Código de cadena</th>
                      <th className="pb-3 pr-3">Autorizó</th>
                      <th className="pb-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {autorizadas.map((f) => {
                      const ruta = rutaFichaPlantilla(f, 'revision', 'oficina');
                      return (
                        <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                          <td className="py-3 pr-3 text-[var(--lg-on-surface)]">{f.agenteNombre}</td>
                          <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                            {fmtFechaPlantilla(f.fechaCampo)} — {f.nombreEvaluado || 'Sin colaborador'}
                          </td>
                          <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)] font-mono text-[12px] break-all">
                            {f.codigoCadena || '—'}
                          </td>
                          <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.revisadaPor || '—'}</td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {ruta && (
                                <Link
                                  href={ruta}
                                  className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                                >
                                  Ver
                                </Link>
                              )}
                              <PlantillaBotonesExport
                                fichaId={f.fichaId}
                                agenteNombre={f.agenteNombre}
                                formularioDisenado={f.formularioDisenado}
                                onError={setError}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </PlantillaSeccion>
      )}
    </div>
  );
}
