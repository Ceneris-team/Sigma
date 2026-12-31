'use client';

/**
 * HU-35: exportar la Base de Datos por agente.
 * - Filtros de fecha, estado, sede y monitorista (SIG-644).
 * - La exportación se pide y se genera en segundo plano; la lista se refresca
 *   sola mientras haya alguna en curso y muestra un aviso cuando termina (SIG-643).
 * - Acceso a la configuración de columnas del agente (SIG-642).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconAdjustmentsHorizontal, IconBell, IconDownload, IconFileSpreadsheet, IconX } from '@tabler/icons-react';
import { getErrorMessage } from '@/lib/api';
import {
  descargarExportacion,
  ETIQUETA_ESTADO_FICHA,
  listarExportaciones,
  marcarAvisoExportacion,
  obtenerOpcionesExportacion,
  solicitarExportacion,
  type Exportacion,
  type FiltrosExportacion,
  type OpcionesExportacion,
} from '@/modules/monitoreo/exportacion-excel.api';
import { ConfigurarColumnas } from './ConfigurarColumnas';

const PLANTILLA_ACCENT = 'var(--lg-primary)';
const INTERVALO_MS = 4000;
const TODOS = '';

const campo =
  'rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface)] px-2 py-1.5 text-xs text-[var(--lg-on-surface)]';

function fechaHora(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
}

function resumenFiltros(f: FiltrosExportacion, opciones: OpcionesExportacion | null): string {
  const partes: string[] = [];
  if (f.fechaDesde || f.fechaHasta) partes.push(`${f.fechaDesde ?? '…'} a ${f.fechaHasta ?? '…'}`);
  partes.push((f.estados?.length ? f.estados : ['aprobada']).map((e) => ETIQUETA_ESTADO_FICHA[e] ?? e).join(', '));
  if (f.sedeId) partes.push(opciones?.sedes.find((s) => s.id === f.sedeId)?.nombre ?? 'sede');
  if (f.monitorista) partes.push(f.monitorista);
  return partes.join(' · ');
}

const ESTILO_ESTADO: Record<Exportacion['estado'], { texto: string; clase: string }> = {
  pendiente: { texto: 'En cola', clase: 'border-sky-400/40 text-sky-300' },
  procesando: { texto: 'Generando…', clase: 'border-sky-400/40 text-sky-300' },
  lista: { texto: 'Lista', clase: 'border-green-500/40 text-green-400' },
  error: { texto: 'Error', clase: 'border-red-500/40 text-red-300' },
};

export function ExportacionPorAgente() {
  const [opciones, setOpciones] = useState<OpcionesExportacion | null>(null);
  const [exportaciones, setExportaciones] = useState<Exportacion[]>([]);
  const [agenteId, setAgenteId] = useState(TODOS);
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [estados, setEstados] = useState<string[]>(['aprobada']);
  const [sedeId, setSedeId] = useState(TODOS);
  const [monitorista, setMonitorista] = useState(TODOS);
  const [pidiendo, setPidiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<Exportacion[]>([]);
  const [configurando, setConfigurando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const avisados = useRef(new Set<string>());

  /** Aplica la lista recibida y muestra (una sola vez) el aviso de las que terminaron. */
  const aplicarLista = useCallback((lista: Exportacion[]) => {
    setExportaciones(lista);
    const nuevos = lista.filter((e) => e.avisoPendiente && !avisados.current.has(e.id));
    if (!nuevos.length) return;
    nuevos.forEach((e) => avisados.current.add(e.id));
    setAvisos((a) => [...nuevos, ...a]);
    // El aviso se muestra una sola vez: se marca como visto en el servidor.
    void Promise.all(nuevos.map((e) => marcarAvisoExportacion(e.id).catch(() => undefined)));
  }, []);

  const errorLista = (e: unknown) => setError(getErrorMessage(e, 'No se pudieron cargar las exportaciones.'));
  const refrescar = useCallback(
    () => listarExportaciones().then(aplicarLista).catch(errorLista),
    [aplicarLista],
  );

  // Carga inicial: los setState ocurren al resolver las promesas, no dentro del efecto.
  useEffect(() => {
    obtenerOpcionesExportacion()
      .then(setOpciones)
      .catch((e) => setError(getErrorMessage(e, 'No se pudieron cargar las opciones de exportación.')));
    listarExportaciones().then(aplicarLista).catch(errorLista);
  }, [aplicarLista]);

  // Mientras haya exportaciones en curso, se consulta cada pocos segundos.
  const enCurso = exportaciones.some((e) => e.estado === 'pendiente' || e.estado === 'procesando');
  useEffect(() => {
    if (!enCurso) return;
    const t = window.setInterval(() => void refrescar(), INTERVALO_MS);
    return () => window.clearInterval(t);
  }, [enCurso, refrescar]);

  const alternarEstado = (e: string) =>
    setEstados((actual) => (actual.includes(e) ? actual.filter((x) => x !== e) : [...actual, e]));

  const pedir = async () => {
    setPidiendo(true);
    setError(null);
    const filtros: FiltrosExportacion = {
      ...(fechaDesde ? { fechaDesde } : {}),
      ...(fechaHasta ? { fechaHasta } : {}),
      ...(estados.length ? { estados } : {}),
      ...(sedeId ? { sedeId } : {}),
      ...(monitorista ? { monitorista } : {}),
    };
    try {
      const nueva = await solicitarExportacion(agenteId || null, filtros);
      setExportaciones((l) => [nueva, ...l]);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo pedir la exportación.'));
    } finally {
      setPidiendo(false);
    }
  };

  const descargar = async (e: Exportacion) => {
    setError(null);
    try {
      await descargarExportacion(e);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo descargar el archivo.'));
    }
  };

  const agente = opciones?.agentes.find((a) => a.id === agenteId) ?? null;

  return (
    <section className="glass-card rounded-2xl p-4 flex flex-col gap-4" aria-labelledby="titulo-exportar">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="titulo-exportar" className="text-base font-semibold text-[var(--lg-on-surface)] flex items-center gap-2">
            <IconFileSpreadsheet size={18} style={{ color: PLANTILLA_ACCENT }} />
            Exportar Excel por agente
          </h2>
          <p className="text-xs text-[var(--lg-on-surface-variant)] mt-0.5">
            El archivo se genera en segundo plano: puedes seguir trabajando y te avisamos aquí cuando esté listo. Se
            conserva 7 días.
          </p>
        </div>
      </div>

      {avisos.map((a) => (
        <div
          key={a.id}
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm ${
            a.estado === 'lista' ? 'border-green-500/40 bg-green-500/10 text-green-300' : 'border-red-400/40 bg-red-400/10 text-red-300'
          }`}
        >
          <span className="flex items-center gap-2">
            <IconBell size={16} />
            {a.estado === 'lista'
              ? `Tu Excel de ${a.agenteNombre ?? 'la Base de Datos'} está listo (${a.filas ?? 0} filas).`
              : `No se pudo generar el Excel de ${a.agenteNombre ?? 'la Base de Datos'}: ${a.error ?? 'error desconocido'}`}
          </span>
          <span className="flex items-center gap-2">
            {a.estado === 'lista' && (
              <button type="button" onClick={() => void descargar(a)} className="text-xs font-semibold underline">
                Descargar
              </button>
            )}
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => setAvisos((l) => l.filter((x) => x.id !== a.id))}
              className="w-6 h-6 flex items-center justify-center rounded hover:bg-black/20"
            >
              <IconX size={14} />
            </button>
          </span>
        </div>
      ))}

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-2 text-sm text-red-300">{error}</div>
      )}
      {mensaje && (
        <div role="status" className="rounded-xl border border-green-500/40 bg-green-500/10 px-4 py-2 text-sm text-green-300">
          {mensaje}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] items-end">
        <label className="flex flex-col gap-1 text-[11px] text-[var(--lg-on-surface-variant)]" htmlFor="exp-agente">
          Agente
          <select id="exp-agente" className={campo} value={agenteId} onChange={(e) => setAgenteId(e.target.value)}>
            <option value={TODOS}>Todos (formato auditado)</option>
            {opciones?.agentes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--lg-on-surface-variant)]" htmlFor="exp-desde">
          Desde
          <input id="exp-desde" type="date" className={campo} value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--lg-on-surface-variant)]" htmlFor="exp-hasta">
          Hasta
          <input id="exp-hasta" type="date" className={campo} value={fechaHasta} onChange={(e) => setFechaHasta(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--lg-on-surface-variant)]" htmlFor="exp-sede">
          Sede
          <select id="exp-sede" className={campo} value={sedeId} onChange={(e) => setSedeId(e.target.value)}>
            <option value={TODOS}>Todas</option>
            {opciones?.sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-[var(--lg-on-surface-variant)]" htmlFor="exp-monitorista">
          Monitorista
          <select id="exp-monitorista" className={campo} value={monitorista} onChange={(e) => setMonitorista(e.target.value)}>
            <option value={TODOS}>Todos</option>
            {opciones?.monitoristas.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="text-[11px] text-[var(--lg-on-surface-variant)] mb-1">Estado de la ficha</legend>
        {opciones?.estados.map((e) => {
          const activo = estados.includes(e);
          return (
            <button
              key={e}
              type="button"
              aria-pressed={activo}
              onClick={() => alternarEstado(e)}
              className={`rounded-full border px-2.5 py-1 text-[11px] ${
                activo
                  ? 'border-project/60 bg-project/12 text-[var(--lg-on-surface)]'
                  : 'border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)]'
              }`}
            >
              {ETIQUETA_ESTADO_FICHA[e] ?? e}
            </button>
          );
        })}
        {estados.length === 0 && (
          <span className="text-[11px] text-[var(--lg-on-surface-variant)]">Sin estados elegidos: solo aprobadas.</span>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void pedir()}
          disabled={pidiendo || !opciones}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-full text-black disabled:opacity-50"
          style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
        >
          <IconFileSpreadsheet size={14} />
          {pidiendo ? 'Pidiendo…' : 'Generar Excel'}
        </button>
        <button
          type="button"
          onClick={() => setConfigurando(true)}
          disabled={!agente}
          title={agente ? undefined : 'Elige un agente para configurar sus columnas'}
          className="inline-flex items-center gap-1.5 text-xs px-4 py-2 rounded-full border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface)] disabled:opacity-40"
        >
          <IconAdjustmentsHorizontal size={14} />
          Configurar columnas{agente ? ` de ${agente.nombre}` : ''}
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-[var(--lg-on-surface)]">Mis exportaciones</h3>
        {exportaciones.length === 0 ? (
          <p className="text-xs text-[var(--lg-on-surface-variant)]">Aún no has pedido ninguna exportación.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-[var(--lg-on-surface-variant)]">
                  <th className="px-2 py-1.5 font-semibold">Pedida</th>
                  <th className="px-2 py-1.5 font-semibold">Agente</th>
                  <th className="px-2 py-1.5 font-semibold">Filtros</th>
                  <th className="px-2 py-1.5 font-semibold">Estado</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Filas</th>
                  <th className="px-2 py-1.5 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {exportaciones.map((e) => (
                  <tr key={e.id} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{fechaHora(e.creadaEn)}</td>
                    <td className="px-2 py-1.5">{e.agenteNombre ?? '—'}</td>
                    <td className="px-2 py-1.5 text-[var(--lg-on-surface-variant)]">{resumenFiltros(e.filtros, opciones)}</td>
                    <td className="px-2 py-1.5">
                      <span className={`rounded-full border px-2 py-0.5 ${ESTILO_ESTADO[e.estado].clase}`} title={e.error ?? undefined}>
                        {ESTILO_ESTADO[e.estado].texto}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{e.filas ?? '—'}</td>
                    <td className="px-2 py-1.5 text-right">
                      {e.descargable ? (
                        <button
                          type="button"
                          onClick={() => void descargar(e)}
                          className="inline-flex items-center gap-1 rounded-full border border-green-500/40 text-green-400 px-2 py-0.5 hover:bg-green-500/10"
                        >
                          <IconDownload size={12} /> Descargar
                        </button>
                      ) : e.estado === 'lista' ? (
                        <span className="text-[var(--lg-on-surface-variant)]">Caducada</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {configurando && agente && opciones && (
        <ConfigurarColumnas
          agente={agente}
          catalogo={opciones.catalogoColumnas}
          onCerrar={() => setConfigurando(false)}
          onGuardado={(c) =>
            setMensaje(
              c.configurada
                ? `Columnas de ${c.agenteNombre} guardadas: ${c.columnas.length}. Se usan en las próximas exportaciones.`
                : `${c.agenteNombre} vuelve al formato auditado completo.`,
            )
          }
        />
      )}
    </section>
  );
}
