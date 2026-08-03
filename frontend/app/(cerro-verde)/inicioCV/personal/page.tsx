'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { IconFileSpreadsheet, IconPencil, IconTrash, IconUserPlus, IconUsers } from '@tabler/icons-react';
import {
  listarProyectosPrograma,
  type ProyectoPrograma,
} from '@/modules/proyectos/programa.api';
import {
  crearPersonalCerroVerde,
  eliminarPersonalCerroVerde,
  listarPersonalCerroVerde,
  type CrearPersonalCerroVerdeInput,
  type PersonalCerroVerde,
} from '@/modules/proyectos/personal-cerro-verde.api';
import {
  actualizarPersonalSap,
  eliminarPersonalSap,
  importarPersonalSapExcel,
  listarPersonalSap,
  type ActualizarPersonalSapInput,
  type PersonalSap,
} from '@/modules/personal/personal-sap.api';

const CV_ACCENT = 'rgb(255, 225, 108)';
const PROGRAMA_CODIGO = 'CV';

const FORM_VACIO: CrearPersonalCerroVerdeInput = {
  dni: '',
  nombres: '',
  apellidos: '',
  cargo: '',
  areaNombre: '',
  codSap: '',
  proyectoId: '',
};

export default function PersonalCerroVerdePage() {
  const [personal, setPersonal] = useState<PersonalCerroVerde[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoPrograma[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [personalEditando, setPersonalEditando] = useState<PersonalCerroVerde | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // El listado SAP puede volcar miles de colaboradores aquí (dual-write en el
  // import — ver PersonalSapService.sincronizarPersonal): se pagina/filtra del
  // lado del cliente porque el endpoint sigue devolviendo el array completo (lo
  // sigue usando /inicioCV/proyectos para asignar personal, sin paginar).
  const PERSONAL_PAGE_SIZE = 20;
  const [personalBuscar, setPersonalBuscar] = useState('');
  const [personalPage, setPersonalPage] = useState(1);
  const personalFiltrado = useMemo(() => {
    const q = personalBuscar.trim().toLowerCase();
    if (!q) return personal;
    return personal.filter((p) =>
      [p.dni, p.nombres, p.apellidos, p.cargo, p.areaNombre, p.codSap]
        .some((v) => (v ?? '').toLowerCase().includes(q)),
    );
  }, [personal, personalBuscar]);
  const personalPagina = personalFiltrado.slice(
    (personalPage - 1) * PERSONAL_PAGE_SIZE,
    personalPage * PERSONAL_PAGE_SIZE,
  );

  // Importación del listado SAP (solo para validar la superintendencia en la
  // cadena, nunca para autocompletarla — ver SuperintendenciaSap.tsx).
  const inputSapRef = useRef<HTMLInputElement>(null);
  const [importandoSap, setImportandoSap] = useState(false);
  const [resultadoSap, setResultadoSap] = useState<string | null>(null);
  const [errorSap, setErrorSap] = useState<string | null>(null);

  // Tabla del listado SAP ya importado (buscar/paginar/editar/eliminar).
  const SAP_PAGE_SIZE = 20;
  const [sapItems, setSapItems] = useState<PersonalSap[]>([]);
  const [sapTotal, setSapTotal] = useState(0);
  const [sapPage, setSapPage] = useState(1);
  const [sapBuscar, setSapBuscar] = useState('');
  const [sapCargando, setSapCargando] = useState(false);
  const [sapErrorLista, setSapErrorLista] = useState<string | null>(null);
  const [sapEditando, setSapEditando] = useState<PersonalSap | null>(null);
  const [sapEliminandoCod, setSapEliminandoCod] = useState<string | null>(null);

  const cargarListaSap = async (buscar: string, page: number) => {
    setSapCargando(true);
    setSapErrorLista(null);
    try {
      const r = await listarPersonalSap({ buscar, page, pageSize: SAP_PAGE_SIZE });
      setSapItems(r.items);
      setSapTotal(r.total);
    } catch (e) {
      setSapErrorLista(e instanceof Error ? e.message : 'No se pudo cargar el listado SAP.');
    } finally {
      setSapCargando(false);
    }
  };

  // Recarga al cambiar de página o, con un pequeño debounce, al escribir en el buscador.
  useEffect(() => {
    const t = setTimeout(() => void cargarListaSap(sapBuscar, sapPage), sapBuscar ? 350 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sapBuscar, sapPage]);

  const eliminarSap = async (p: PersonalSap) => {
    if (!window.confirm(`¿Eliminar el registro SAP ${p.codSap} (${p.nombreCompletoSap})?`)) return;
    setSapEliminandoCod(p.codSap);
    try {
      await eliminarPersonalSap(p.codSap);
      await cargarListaSap(sapBuscar, sapPage);
    } catch (e) {
      setSapErrorLista(e instanceof Error ? e.message : 'No se pudo eliminar el registro.');
    } finally {
      setSapEliminandoCod(null);
    }
  };

  const cargarDatos = async () => {
    setCargando(true);
    try {
      const [personalData, proyectosData] = await Promise.all([
        listarPersonalCerroVerde(),
        listarProyectosPrograma(PROGRAMA_CODIGO),
      ]);
      setPersonal(personalData);
      setProyectos(proyectosData);
    } catch {
      setPersonal([]);
      setProyectos([]);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    let activo = true;
    void (async () => {
      setCargando(true);
      try {
        const [personalData, proyectosData] = await Promise.all([
          listarPersonalCerroVerde(),
          listarProyectosPrograma(PROGRAMA_CODIGO),
        ]);
        if (!activo) return;
        setPersonal(personalData);
        setProyectos(proyectosData);
      } catch {
        if (!activo) return;
        setPersonal([]);
        setProyectos([]);
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  const importarSap = async (file: File) => {
    setImportandoSap(true);
    setErrorSap(null);
    setResultadoSap(null);
    try {
      const r = await importarPersonalSapExcel(file);
      setResultadoSap(
        `Listado SAP actualizado: ${r.total} filas (${r.creados} nuevas, ${r.actualizados} actualizadas). ` +
          `Ya disponibles en las cadenas por código SAP: ${r.personalCreados} colaboradores nuevos, ${r.personalActualizados} actualizados.`,
      );
      setSapPage(1);
      await cargarListaSap(sapBuscar, 1);
    } catch (e) {
      setErrorSap(e instanceof Error ? e.message : 'No se pudo importar el listado SAP.');
    } finally {
      setImportandoSap(false);
      if (inputSapRef.current) inputSapRef.current.value = '';
    }
  };

  const eliminar = async (p: PersonalCerroVerde) => {
    if (!window.confirm(`¿Eliminar a ${p.nombres} ${p.apellidos}? Podrás volver a registrarlo con el mismo DNI si te equivocas.`)) return;
    setEliminandoId(p.id);
    setError(null);
    try {
      await eliminarPersonalCerroVerde(p.id);
      setPersonal((prev) => prev.filter((x) => x.id !== p.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el personal.');
    } finally {
      setEliminandoId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      {/* Hero */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              border: `1px solid rgba(255, 225, 108, 0.45)`,
              color: CV_ACCENT,
              boxShadow: `0 0 24px rgba(255, 225, 108, 0.25)`,
              background: 'rgba(255, 225, 108, 0.06)',
            }}
          >
            <IconUsers size={26} />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
              Personal
            </h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Registra trabajadores (DNI, puesto, área) y asígnalos a un proyecto de Cerro Verde.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalAbierto(true)}
          className="flex shrink-0 items-center gap-1.5 rounded-xl px-4 h-11 text-sm font-semibold text-black transition-transform hover:-translate-y-0.5"
          style={{ background: CV_ACCENT }}
        >
          <IconUserPlus size={18} />
          Nuevo personal
        </button>
      </div>

      {/* Listado SAP de referencia (solo validación, no autocompletado) */}
      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              Listado SAP (validación)
            </label>
            <p className="text-[12.5px] text-[var(--lg-on-surface-variant)] max-w-xl">
              Importa el Excel de RRHH (Registro, Apellidos y nombres, Posición, Gerencia General, Gerencia,
              Superintendencia). En la ficha de campo se usa solo para comparar la superintendencia SAP contra
              la que escribes a mano — no la reemplaza ni aparece en el PDF/Excel final.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <input
              ref={inputSapRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importarSap(file);
              }}
            />
            <button
              type="button"
              onClick={() => inputSapRef.current?.click()}
              disabled={importandoSap}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border-strong)] px-4 h-11 text-sm font-semibold text-[var(--lg-on-surface)] transition-colors hover:bg-[var(--lg-overlay-soft)] disabled:opacity-50"
            >
              <IconFileSpreadsheet size={18} />
              {importandoSap ? 'Importando…' : 'Importar Excel SAP'}
            </button>
          </div>
        </div>

        {resultadoSap && (
          <div className="mt-4 rounded-xl border border-green-400/40 bg-green-400/10 px-4 py-3 text-sm text-green-300">
            {resultadoSap}
          </div>
        )}
        {errorSap && (
          <div className="mt-4 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
            {errorSap}
          </div>
        )}

        <div className="mt-6 pt-5 border-t border-[var(--lg-overlay-border)]">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <input
              type="text"
              value={sapBuscar}
              onChange={(e) => {
                setSapPage(1);
                setSapBuscar(e.target.value);
              }}
              placeholder="Buscar por código SAP, nombre, puesto o superintendencia…"
              className="flex-1 min-w-[240px] rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-10 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
            />
            <span className="text-[12px] text-[var(--lg-on-surface-variant)] shrink-0">
              {sapTotal.toLocaleString('es-PE')} registros
            </span>
          </div>

          {sapErrorLista && (
            <div className="mb-3 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
              {sapErrorLista}
            </div>
          )}

          {sapCargando ? (
            <div className="flex flex-col gap-2">
              <div className="h-10 rounded-lg animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-10 rounded-lg animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            </div>
          ) : sapItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              {sapBuscar ? 'Sin resultados para esa búsqueda.' : 'Aún no se ha importado ningún listado SAP.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-2 pr-3">Código SAP</th>
                    <th className="pb-2 pr-3">Nombre (SAP)</th>
                    <th className="pb-2 pr-3">Puesto</th>
                    <th className="pb-2 pr-3">Superintendencia</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody>
                  {sapItems.map((p) => (
                    <tr key={p.codSap} className="border-t border-[var(--lg-overlay-border)]">
                      <td className="py-2.5 pr-3 text-[var(--lg-on-surface)]">{p.codSap}</td>
                      <td className="py-2.5 pr-3 text-[var(--lg-on-surface)]">{p.nombreCompletoSap}</td>
                      <td className="py-2.5 pr-3 text-[var(--lg-on-surface-variant)]">{p.puesto || '—'}</td>
                      <td className="py-2.5 pr-3 text-[var(--lg-on-surface-variant)]">{p.superintendencia || '—'}</td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSapEditando(p)}
                          className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors mr-3"
                          aria-label="Editar registro SAP"
                          title="Editar"
                        >
                          <IconPencil size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void eliminarSap(p)}
                          disabled={sapEliminandoCod === p.codSap}
                          className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-red-400 transition-colors disabled:opacity-50"
                          aria-label="Eliminar registro SAP"
                          title="Eliminar"
                        >
                          <IconTrash size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex items-center justify-between mt-4 text-[12.5px] text-[var(--lg-on-surface-variant)]">
                <button
                  type="button"
                  onClick={() => setSapPage((p) => Math.max(1, p - 1))}
                  disabled={sapPage <= 1}
                  className="rounded-lg border border-[var(--lg-overlay-border)] px-3 h-8 disabled:opacity-40 hover:bg-[var(--lg-overlay-soft)] transition-colors"
                >
                  Anterior
                </button>
                <span>
                  Página {sapPage} de {Math.max(1, Math.ceil(sapTotal / SAP_PAGE_SIZE))}
                </span>
                <button
                  type="button"
                  onClick={() => setSapPage((p) => (p * SAP_PAGE_SIZE < sapTotal ? p + 1 : p))}
                  disabled={sapPage * SAP_PAGE_SIZE >= sapTotal}
                  className="rounded-lg border border-[var(--lg-overlay-border)] px-3 h-8 disabled:opacity-40 hover:bg-[var(--lg-overlay-soft)] transition-colors"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Listado */}
      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
            Personal registrado
          </label>
          <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
            {personalFiltrado.length.toLocaleString('es-PE')} de {personal.length.toLocaleString('es-PE')}
          </span>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {!cargando && personal.length > 0 && (
          <input
            type="text"
            value={personalBuscar}
            onChange={(e) => {
              setPersonalPage(1);
              setPersonalBuscar(e.target.value);
            }}
            placeholder="Buscar por DNI, nombre, puesto, área o código SAP…"
            className="w-full mb-4 rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-10 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
          />
        )}

        {cargando ? (
          <div className="flex flex-col gap-2">
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
          </div>
        ) : personal.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            Aún no hay personal registrado. Crea el primero con el botón «Nuevo personal».
          </div>
        ) : personalFiltrado.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            Sin resultados para esa búsqueda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                  <th className="pb-3 pr-3">DNI</th>
                  <th className="pb-3 pr-3">Nombre</th>
                  <th className="pb-3 pr-3">Puesto</th>
                  <th className="pb-3 pr-3">Área</th>
                  <th className="pb-3 pr-3">Código SAP</th>
                  <th className="pb-3 pr-3">Proyecto</th>
                  <th className="pb-3" />
                </tr>
              </thead>
              <tbody>
                {personalPagina.map((p) => (
                  <tr key={p.id} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)]">{p.dni}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)]">
                      {p.nombres} {p.apellidos}
                    </td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{p.cargo || '—'}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{p.areaNombre || '—'}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{p.codSap || '—'}</td>
                    <td className="py-3 pr-3">
                      {p.proyectoNombre ? (
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-medium"
                          style={{ background: 'rgba(255, 225, 108, 0.12)', color: CV_ACCENT }}
                        >
                          {p.proyectoNombre}
                        </span>
                      ) : (
                        <span className="text-[var(--lg-on-surface-variant)]">Sin asignar</span>
                      )}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setPersonalEditando(p)}
                        className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors mr-3"
                        aria-label="Editar personal"
                        title="Editar"
                      >
                        <IconPencil size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void eliminar(p)}
                        disabled={eliminandoId === p.id}
                        className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-red-400 transition-colors disabled:opacity-50"
                        aria-label="Eliminar personal"
                        title="Eliminar"
                      >
                        <IconTrash size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {personalFiltrado.length > PERSONAL_PAGE_SIZE && (
              <div className="flex items-center justify-between mt-4 text-[12.5px] text-[var(--lg-on-surface-variant)]">
                <button
                  type="button"
                  onClick={() => setPersonalPage((p) => Math.max(1, p - 1))}
                  disabled={personalPage <= 1}
                  className="rounded-lg border border-[var(--lg-overlay-border)] px-3 h-8 disabled:opacity-40 hover:bg-[var(--lg-overlay-soft)] transition-colors"
                >
                  Anterior
                </button>
                <span>
                  Página {personalPage} de {Math.max(1, Math.ceil(personalFiltrado.length / PERSONAL_PAGE_SIZE))}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPersonalPage((p) => (p * PERSONAL_PAGE_SIZE < personalFiltrado.length ? p + 1 : p))
                  }
                  disabled={personalPage * PERSONAL_PAGE_SIZE >= personalFiltrado.length}
                  className="rounded-lg border border-[var(--lg-overlay-border)] px-3 h-8 disabled:opacity-40 hover:bg-[var(--lg-overlay-soft)] transition-colors"
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {modalAbierto && (
        <PersonalFormModal
          proyectos={proyectos}
          onCerrar={() => setModalAbierto(false)}
          onGuardado={async () => {
            setModalAbierto(false);
            await cargarDatos();
          }}
        />
      )}

      {personalEditando && (
        <PersonalFormModal
          proyectos={proyectos}
          inicial={personalEditando}
          onCerrar={() => setPersonalEditando(null)}
          onGuardado={async () => {
            setPersonalEditando(null);
            await cargarDatos();
          }}
        />
      )}

      {sapEditando && (
        <PersonalSapEditModal
          registro={sapEditando}
          onCerrar={() => setSapEditando(null)}
          onGuardado={async () => {
            setSapEditando(null);
            await cargarListaSap(sapBuscar, sapPage);
          }}
        />
      )}
    </div>
  );
}

function PersonalFormModal({
  proyectos,
  inicial,
  onCerrar,
  onGuardado,
}: {
  proyectos: ProyectoPrograma[];
  /** Si viene, el modal edita este registro en vez de crear uno nuevo (el DNI no se toca). */
  inicial?: PersonalCerroVerde;
  onCerrar: () => void;
  onGuardado: () => void | Promise<void>;
}) {
  const editando = !!inicial;
  const [form, setForm] = useState<CrearPersonalCerroVerdeInput>(
    inicial
      ? {
          dni: inicial.dni,
          nombres: inicial.nombres,
          apellidos: inicial.apellidos,
          cargo: inicial.cargo ?? '',
          areaNombre: inicial.areaNombre ?? '',
          codSap: inicial.codSap ?? '',
          proyectoId: inicial.proyectoId ?? '',
        }
      : FORM_VACIO,
  );
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const validar = (): string | null => {
    if (!/^\d{1,15}$/.test(form.dni.trim())) return 'El DNI debe ser numérico.';
    if (form.nombres.trim().length < 2) return 'Ingresa los nombres.';
    if (form.apellidos.trim().length < 2) return 'Ingresa los apellidos.';
    return null;
  };

  const guardar = async () => {
    const mensajeError = validar();
    if (mensajeError) {
      setError(mensajeError);
      return;
    }

    setGuardando(true);
    setError(null);
    try {
      await crearPersonalCerroVerde({
        dni: form.dni.trim(),
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
        cargo: form.cargo?.trim() || undefined,
        areaNombre: form.areaNombre?.trim() || undefined,
        codSap: form.codSap?.trim() || undefined,
        proyectoId: form.proyectoId || undefined,
      });
      await onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el personal.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        className="relative z-10 w-full max-w-md rounded-2xl border border-[var(--lg-overlay-border)] p-6"
        style={{
          background: 'var(--lg-surface-container, #1c2426)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)',
        }}
      >
        <h2 className="text-lg font-semibold text-[var(--lg-on-surface)]">
          {editando ? 'Editar personal' : 'Nuevo personal'}
        </h2>
        <p className="text-[12.5px] text-[var(--lg-on-surface-variant)] mt-1 mb-5">
          {editando
            ? 'El DNI identifica al registro y no se puede cambiar aquí.'
            : 'Si el DNI ya existe, se actualizan sus datos en vez de duplicarlo.'}
        </p>

        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              DNI
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={form.dni}
              onChange={(e) => setForm((f) => ({ ...f, dni: e.target.value }))}
              placeholder="Ej. 45678912"
              maxLength={15}
              disabled={editando}
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Nombres
              </label>
              <input
                type="text"
                value={form.nombres}
                onChange={(e) => setForm((f) => ({ ...f, nombres: e.target.value }))}
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Apellidos
              </label>
              <input
                type="text"
                value={form.apellidos}
                onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Puesto
              </label>
              <input
                type="text"
                value={form.cargo}
                onChange={(e) => setForm((f) => ({ ...f, cargo: e.target.value }))}
                placeholder="Ej. Monitorista"
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Área
              </label>
              <input
                type="text"
                value={form.areaNombre}
                onChange={(e) => setForm((f) => ({ ...f, areaNombre: e.target.value }))}
                placeholder="Ej. Higiene Ocupacional"
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              Código SAP
            </label>
            <input
              type="text"
              value={form.codSap}
              onChange={(e) => setForm((f) => ({ ...f, codSap: e.target.value }))}
              placeholder="Ej. 67306"
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              Proyecto (opcional)
            </label>
            <div className="relative">
              <select
                value={form.proyectoId}
                onChange={(e) => setForm((f) => ({ ...f, proyectoId: e.target.value }))}
                className="w-full appearance-none rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              >
                <option value="">— Sin asignar —</option>
                {proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)]">
                expand_more
              </span>
            </div>
          </div>

          {error && (
            <p className="text-[12.5px] text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando}
            className="rounded-xl px-4 h-10 text-sm font-medium text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void guardar()}
            disabled={guardando}
            className="rounded-xl px-4 h-10 text-sm font-semibold text-black transition-opacity disabled:opacity-60"
            style={{ background: CV_ACCENT }}
          >
            {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear personal'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Corrige una fila ya importada del listado SAP. El código SAP es la clave: no se edita aquí. */
function PersonalSapEditModal({
  registro,
  onCerrar,
  onGuardado,
}: {
  registro: PersonalSap;
  onCerrar: () => void;
  onGuardado: () => void | Promise<void>;
}) {
  const [form, setForm] = useState<ActualizarPersonalSapInput>({
    nombreCompletoSap: registro.nombreCompletoSap,
    puesto: registro.puesto ?? '',
    gerenciaGeneral: registro.gerenciaGeneral ?? '',
    gerencia: registro.gerencia ?? '',
    superintendencia: registro.superintendencia ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (!form.nombreCompletoSap?.trim()) {
      setError('El nombre completo SAP no puede quedar vacío.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await actualizarPersonalSap(registro.codSap, form);
      await onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el registro.');
    } finally {
      setGuardando(false);
    }
  };

  const campo = (label: string, valor: string | null | undefined, onChange: (v: string) => void) => (
    <div>
      <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
        {label}
      </label>
      <input
        type="text"
        value={valor ?? ''}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        className="relative z-10 w-full max-w-md rounded-2xl border border-[var(--lg-overlay-border)] p-6"
        style={{
          background: 'var(--lg-surface-container, #1c2426)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)',
        }}
      >
        <h2 className="text-lg font-semibold text-[var(--lg-on-surface)]">Editar registro SAP</h2>
        <p className="text-[12.5px] text-[var(--lg-on-surface-variant)] mt-1 mb-5">
          Código SAP <span className="font-semibold text-[var(--lg-on-surface)]">{registro.codSap}</span> — no se
          puede cambiar aquí (es la clave del registro).
        </p>

        <div className="flex flex-col gap-4">
          {campo('Nombre completo (SAP)', form.nombreCompletoSap, (v) => setForm((f) => ({ ...f, nombreCompletoSap: v })))}
          {campo('Puesto', form.puesto, (v) => setForm((f) => ({ ...f, puesto: v })))}
          <div className="grid grid-cols-2 gap-3">
            {campo('Gerencia general', form.gerenciaGeneral, (v) => setForm((f) => ({ ...f, gerenciaGeneral: v })))}
            {campo('Gerencia', form.gerencia, (v) => setForm((f) => ({ ...f, gerencia: v })))}
          </div>
          {campo('Superintendencia', form.superintendencia, (v) => setForm((f) => ({ ...f, superintendencia: v })))}

          {error && (
            <p className="text-[12.5px] text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando}
            className="rounded-xl px-4 h-10 text-sm font-medium text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void guardar()}
            disabled={guardando}
            className="rounded-xl px-4 h-10 text-sm font-semibold text-black transition-opacity disabled:opacity-60"
            style={{ background: CV_ACCENT }}
          >
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    </div>
  );
}
