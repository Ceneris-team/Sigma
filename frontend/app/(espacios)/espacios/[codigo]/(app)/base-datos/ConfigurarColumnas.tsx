'use client';

/**
 * HU-35 · SIG-642: elegir y ordenar las columnas del Excel de un agente.
 * A la izquierda, las columnas que salen (en orden, con subir/bajar/quitar);
 * a la derecha, el catálogo de la Base de Datos agrupado por bloque.
 */
import { useEffect, useMemo, useState } from 'react';
import { IconArrowDown, IconArrowUp, IconPlus, IconX } from '@tabler/icons-react';
import { getErrorMessage } from '@/lib/api';
import {
  guardarColumnasAgente,
  obtenerColumnasAgente,
  restablecerColumnasAgente,
  type ColumnaCatalogo,
  type ColumnasAgente,
} from '@/modules/monitoreo/exportacion-excel.api';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

interface Props {
  agente: { id: string; nombre: string };
  catalogo: ColumnaCatalogo[];
  onCerrar: () => void;
  onGuardado: (c: ColumnasAgente) => void;
}

export function ConfigurarColumnas({ agente, catalogo, onCerrar, onGuardado }: Props) {
  const [estado, setEstado] = useState<ColumnasAgente | null>(null);
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    obtenerColumnasAgente(agente.id)
      .then((c) => {
        if (!vigente) return;
        setEstado(c);
        // Sin configuración previa se parte de las sugeridas del agente, no de las 70.
        setSeleccion(c.configurada ? c.columnas : c.sugeridas);
      })
      .catch((e) => vigente && setError(getErrorMessage(e, 'No se pudieron cargar las columnas.')));
    return () => {
      vigente = false;
    };
  }, [agente.id]);

  useEffect(() => {
    const cerrarConEsc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', cerrarConEsc);
    return () => window.removeEventListener('keydown', cerrarConEsc);
  }, [onCerrar]);

  const porCodigo = useMemo(() => new Map(catalogo.map((c) => [c.codigo, c])), [catalogo]);
  const bloques = useMemo(() => {
    const grupos = new Map<string, ColumnaCatalogo[]>();
    for (const c of catalogo) grupos.set(c.bloqueEtiqueta, [...(grupos.get(c.bloqueEtiqueta) ?? []), c]);
    return [...grupos.entries()];
  }, [catalogo]);

  const mover = (i: number, delta: number) =>
    setSeleccion((s) => {
      const j = i + delta;
      if (j < 0 || j >= s.length) return s;
      const copia = [...s];
      [copia[i], copia[j]] = [copia[j], copia[i]];
      return copia;
    });
  const quitar = (codigo: string) => setSeleccion((s) => s.filter((c) => c !== codigo));
  const agregar = (codigo: string) => setSeleccion((s) => (s.includes(codigo) ? s : [...s, codigo]));

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      onGuardado(await guardarColumnasAgente(agente.id, seleccion));
      onCerrar();
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron guardar las columnas.'));
    } finally {
      setGuardando(false);
    }
  };

  const restablecer = async () => {
    setGuardando(true);
    setError(null);
    try {
      onGuardado(await restablecerColumnasAgente(agente.id));
      onCerrar();
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo restablecer el layout completo.'));
    } finally {
      setGuardando(false);
    }
  };

  const etiqueta = (codigo: string) => porCodigo.get(codigo)?.encabezado.replace(/\s+/g, ' ').trim() ?? codigo;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-columnas"
      onClick={onCerrar}
    >
      <div
        className="glass-card rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col gap-4 p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="titulo-columnas" className="text-lg font-semibold text-[var(--lg-on-surface)]">
              Columnas del Excel · {agente.nombre}
            </h2>
            <p className="text-sm text-[var(--lg-on-surface-variant)]">
              Elige qué columnas salen y en qué orden. Sin configuración, el agente exporta las 70 columnas del
              formato auditado.
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="rounded-lg border border-[var(--lg-overlay-border)] w-8 h-8 flex items-center justify-center text-[var(--lg-on-surface-variant)]"
          >
            <IconX size={16} />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-2 text-sm text-red-300">{error}</div>
        )}

        {!estado ? (
          <div className="h-40 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
        ) : (
          <div className="grid md:grid-cols-2 gap-4 min-h-0 flex-1">
            <div className="flex flex-col gap-2 min-h-0">
              <h3 className="text-sm font-semibold text-[var(--lg-on-surface)]">
                Columnas que salen ({seleccion.length})
              </h3>
              <ol className="flex flex-col gap-1 overflow-y-auto pr-1 max-h-[55vh]">
                {seleccion.map((codigo, i) => (
                  <li
                    key={codigo}
                    className="flex items-center gap-2 rounded-lg border border-[var(--lg-overlay-border)] px-2 py-1.5 text-xs"
                  >
                    <span className="w-6 text-right tabular-nums text-[var(--lg-on-surface-variant)]">{i + 1}</span>
                    <span className="flex-1 text-[var(--lg-on-surface)]">{etiqueta(codigo)}</span>
                    <span className="text-[10px] text-[var(--lg-on-surface-variant)]">
                      {porCodigo.get(codigo)?.bloqueEtiqueta}
                    </span>
                    <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir"
                      className="w-6 h-6 flex items-center justify-center rounded disabled:opacity-30 hover:bg-[var(--lg-overlay-medium)]">
                      <IconArrowUp size={12} />
                    </button>
                    <button type="button" onClick={() => mover(i, 1)} disabled={i === seleccion.length - 1} aria-label="Bajar"
                      className="w-6 h-6 flex items-center justify-center rounded disabled:opacity-30 hover:bg-[var(--lg-overlay-medium)]">
                      <IconArrowDown size={12} />
                    </button>
                    <button type="button" onClick={() => quitar(codigo)} aria-label="Quitar"
                      className="w-6 h-6 flex items-center justify-center rounded text-red-300 hover:bg-red-400/10">
                      <IconX size={12} />
                    </button>
                  </li>
                ))}
                {seleccion.length === 0 && (
                  <li className="text-xs text-[var(--lg-on-surface-variant)] px-2 py-3">
                    Agrega al menos una columna desde la lista de la derecha.
                  </li>
                )}
              </ol>
            </div>

            <div className="flex flex-col gap-2 min-h-0">
              <h3 className="text-sm font-semibold text-[var(--lg-on-surface)]">Columnas disponibles</h3>
              <div className="flex flex-col gap-3 overflow-y-auto pr-1 max-h-[55vh]">
                {bloques.map(([bloque, columnas]) => (
                  <div key={bloque} className="flex flex-col gap-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
                      {bloque}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {columnas.map((c) => {
                        const usada = seleccion.includes(c.codigo);
                        return (
                          <button
                            key={c.codigo}
                            type="button"
                            disabled={usada}
                            onClick={() => agregar(c.codigo)}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--lg-overlay-border)] px-2 py-1 text-[11px] text-[var(--lg-on-surface)] disabled:opacity-35 hover:bg-[var(--lg-overlay-medium)]"
                          >
                            {!usada && <IconPlus size={10} />}
                            {c.encabezado.replace(/\s+/g, ' ').trim()}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void restablecer()}
            disabled={guardando || !estado?.configurada}
            className="text-xs px-3 py-2 rounded-full border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] disabled:opacity-40"
          >
            Volver al formato auditado completo
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => estado && setSeleccion(estado.sugeridas)}
              disabled={!estado || guardando}
              className="text-xs px-3 py-2 rounded-full border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface)]"
            >
              Usar las sugeridas
            </button>
            <button
              type="button"
              onClick={() => void guardar()}
              disabled={guardando || seleccion.length === 0}
              className="text-xs font-semibold px-4 py-2 rounded-full text-black disabled:opacity-50"
              style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
            >
              {guardando ? 'Guardando…' : 'Guardar columnas'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
