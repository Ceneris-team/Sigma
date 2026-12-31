'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { IconDownload, IconFileSpreadsheet, IconPencil, IconTrash, IconUserPlus, IconUsers } from '@tabler/icons-react';
import {
  crearPersonalSimple,
  eliminarPersonalSimple,
  listarPersonalSimple,
  type CrearPersonalSimpleInput,
  type PersonalSimple,
} from '@/modules/proyectos/personal-simple.api';
import {
  descargarPlantillaPersonalSap,
  importarPersonalSapExcel,
} from '@/modules/personal/personal-sap.api';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

const FORM_VACIO: CrearPersonalSimpleInput = {
  dni: '',
  nombres: '',
  apellidos: '',
  cargo: '',
  areaNombre: '',
  codSap: '',
};

export default function PersonalExcelPage() {
  const [personal, setPersonal] = useState<PersonalSimple[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [personalEditando, setPersonalEditando] = useState<PersonalSimple | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // El listado SAP puede volcar miles de colaboradores aquí (dual-write en el
  // import — ver PersonalSapService.sincronizarPersonal): se pagina/filtra del
  // lado del cliente porque el endpoint sigue devolviendo el array completo.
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
  // cadena, nunca para autocompletarla — ver SuperintendenciaSap.tsx). El
  // detalle importado ya no se lista aquí para no duplicar "Personal
  // registrado" (mismo dual-write, misma gente) — solo el roster CV se ve.
  const inputSapRef = useRef<HTMLInputElement>(null);
  const [importandoSap, setImportandoSap] = useState(false);
  const [descargandoFormato, setDescargandoFormato] = useState(false);
  const [resultadoSap, setResultadoSap] = useState<string | null>(null);
  const [errorSap, setErrorSap] = useState<string | null>(null);

  const cargarDatos = async () => {
    setCargando(true);
    try {
      const personalData = await listarPersonalSimple();
      setPersonal(personalData);
    } catch {
      setPersonal([]);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    let activo = true;
    void (async () => {
      setCargando(true);
      try {
        const personalData = await listarPersonalSimple();
        if (!activo) return;
        setPersonal(personalData);
      } catch {
        if (!activo) return;
        setPersonal([]);
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  const descargarFormatoSap = async () => {
    setDescargandoFormato(true);
    setErrorSap(null);
    try {
      await descargarPlantillaPersonalSap();
    } catch (e) {
      setErrorSap(e instanceof Error ? e.message : 'No se pudo descargar el formato.');
    } finally {
      setDescargandoFormato(false);
    }
  };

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
      await cargarDatos();
    } catch (e) {
      setErrorSap(e instanceof Error ? e.message : 'No se pudo importar el listado SAP.');
    } finally {
      setImportandoSap(false);
      if (inputSapRef.current) inputSapRef.current.value = '';
    }
  };

  const eliminar = async (p: PersonalSimple) => {
    if (!window.confirm(`¿Eliminar a ${p.nombres} ${p.apellidos}? Podrás volver a registrarlo con el mismo DNI si te equivocas.`)) return;
    setEliminandoId(p.id);
    setError(null);
    try {
      await eliminarPersonalSimple(p.id);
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
              border: `1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)`,
              color: PLANTILLA_ACCENT,
              boxShadow: `0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)`,
              background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
            }}
          >
            <IconUsers size={26} />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
              Personal
            </h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Registra trabajadores (DNI, puesto, área) del programa.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalAbierto(true)}
          className="flex shrink-0 items-center gap-1.5 rounded-xl px-4 h-11 text-sm font-semibold text-black transition-transform hover:-translate-y-0.5"
          style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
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
            <p className="mt-1.5 text-[12.5px] text-[var(--lg-on-surface-variant)] max-w-xl">
              ¿No tienes el archivo a la mano? <strong className="font-semibold">Descargar formato</strong> te
              baja el listado que ya está cargado, con las columnas en el orden correcto: corrige el área, el
              cargo o la superintendencia de quien haya cambiado y vuelve a subirlo. Las filas que no toques se
              quedan igual.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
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
              onClick={() => void descargarFormatoSap()}
              disabled={descargandoFormato}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border-strong)] px-4 h-11 text-sm font-semibold text-[var(--lg-on-surface-variant)] transition-colors hover:bg-[var(--lg-overlay-soft)] hover:text-[var(--lg-on-surface)] disabled:opacity-50"
            >
              <IconDownload size={18} />
              {descargandoFormato ? 'Preparando…' : 'Descargar formato'}
            </button>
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
            className="w-full mb-4 rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-10 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors"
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
          onCerrar={() => setModalAbierto(false)}
          onGuardado={async () => {
            setModalAbierto(false);
            await cargarDatos();
          }}
        />
      )}

      {personalEditando && (
        <PersonalFormModal
          inicial={personalEditando}
          onCerrar={() => setPersonalEditando(null)}
          onGuardado={async () => {
            setPersonalEditando(null);
            await cargarDatos();
          }}
        />
      )}
    </div>
  );
}

function PersonalFormModal({
  inicial,
  onCerrar,
  onGuardado,
}: {
  /** Si viene, el modal edita este registro en vez de crear uno nuevo (el DNI no se toca). */
  inicial?: PersonalSimple;
  onCerrar: () => void;
  onGuardado: () => void | Promise<void>;
}) {
  const editando = !!inicial;
  const [form, setForm] = useState<CrearPersonalSimpleInput>(
    inicial
      ? {
          dni: inicial.dni,
          nombres: inicial.nombres,
          apellidos: inicial.apellidos,
          cargo: inicial.cargo ?? '',
          areaNombre: inicial.areaNombre ?? '',
          codSap: inicial.codSap ?? '',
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
      await crearPersonalSimple({
        dni: form.dni.trim(),
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
        cargo: form.cargo?.trim() || undefined,
        areaNombre: form.areaNombre?.trim() || undefined,
        codSap: form.codSap?.trim() || undefined,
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
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors disabled:opacity-60"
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
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors"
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
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors"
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
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors"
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
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors"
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
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors"
            />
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
            style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
          >
            {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear personal'}
          </button>
        </div>
      </div>
    </div>
  );
}
