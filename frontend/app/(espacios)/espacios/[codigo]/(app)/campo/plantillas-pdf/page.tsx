'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import type { CampoFormulario, DefinicionFicha } from '@/modules/campo/ficha-dinamica';
import {
  API_PLANTILLAS_PDF, type ConfiguracionPlantillaPdf, type PlantillaPdf, type ReglaExtraccionPdf,
} from '@/modules/campo/plantillas-extraccion-pdf';
import { ROL_ADMINISTRADOR, ROL_OWNER } from '@/modules/auth/roles.generated';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useRutaEspacio } from '@/modules/espacios/useRutaEspacio';

type Agente = { id: string; nombre: string; formularioDisenado: boolean };
const reglaInicial: ReglaExtraccionPdf = { campo: '', rotulo: '', lineaSiguiente: false };
const plantillaInicial: ConfiguracionPlantillaPdf = {
  agenteId: '', marca: '', modelo: '', identificadores: [], reglas: [reglaInicial], separadorDecimal: '.', activa: true,
};
const control = 'block w-full rounded-lg border bg-transparent px-3 py-2 text-sm dark:border-slate-600 dark:bg-[#0a1828]';
const panel = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#0e1c2f] sm:p-5';

function GestionPlantillas() {
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [plantillas, setPlantillas] = useState<PlantillaPdf[]>();
  const [campos, setCampos] = useState<CampoFormulario[]>([]);
  const [plantilla, setPlantilla] = useState(plantillaInicial);
  const [identificadores, setIdentificadores] = useState('');
  const [edicion, setEdicion] = useState<string>();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [errorCampos, setErrorCampos] = useState('');
  const [mensaje, setMensaje] = useState('');
  const { agenteId } = plantilla;

  useEffect(() => {
    let activo = true;
    void Promise.all([
      apiFetch<Agente[]>('/monitoreo/agentes'),
      apiFetch<PlantillaPdf[]>(API_PLANTILLAS_PDF),
    ]).then(([disponibles, guardadas]) => {
      if (!activo) return;
      setAgentes(disponibles.filter((agente) => agente.formularioDisenado));
      setPlantillas(guardadas);
    }).catch((e) => { if (activo) setError(getErrorMessage(e, 'No se pudieron cargar las plantillas.')); });
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    if (!agenteId) return;
    let activo = true;
    void apiFetch<DefinicionFicha>(`/monitoreo/agentes/${agenteId}/definicion`)
      .then((def) => { if (activo) setCampos(def.formulario.secciones.flatMap((s) => s.campos)); })
      .catch((e) => { if (activo) setErrorCampos(getErrorMessage(e, 'No se pudieron cargar los campos.')); });
    return () => { activo = false; };
  }, [agenteId]);

  function abrir(config?: PlantillaPdf) {
    if (config?.agenteId !== agenteId) {
      setCampos([]);
      setErrorCampos('');
    }
    setEdicion(config?.id);
    setPlantilla(config ?? plantillaInicial);
    setIdentificadores(config?.identificadores.join('\n') ?? '');
    setError('');
    setMensaje('');
  }

  function cambiarRegla(indice: number, cambio: Partial<ReglaExtraccionPdf>) {
    setPlantilla((p) => ({ ...p, reglas: p.reglas.map((regla, i) => i === indice ? { ...regla, ...cambio } : regla) }));
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError('');
    setMensaje('');
    try {
      const { agenteId, marca, modelo, reglas, separadorDecimal, activa } = plantilla;
      const body = {
        agenteId, marca, modelo, reglas, separadorDecimal, activa,
        identificadores: identificadores.split('\n').map((linea) => linea.trim()).filter(Boolean),
      };
      const respuesta = await apiFetch<{ id: string }>(edicion ? `${API_PLANTILLAS_PDF}/${edicion}` : API_PLANTILLAS_PDF, {
        method: edicion ? 'PATCH' : 'POST', body,
      });
      setEdicion(respuesta.id);
      const guardada = { ...body, marca: marca.trim(), modelo: modelo.trim(), id: respuesta.id };
      setPlantillas((previas) => [...(previas ?? []).filter((p) => p.id !== respuesta.id), guardada]
        .sort((a, b) => `${a.marca} ${a.modelo}`.localeCompare(`${b.marca} ${b.modelo}`)));
      setMensaje('Plantilla guardada.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la plantilla.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Equipos configurados</h2>
          <button type="button" disabled={guardando} onClick={() => abrir()} className="rounded-lg border px-3 py-2 text-sm font-semibold">
            Nueva plantilla
          </button>
        </div>
        {plantillas?.length === 0 && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Agrega una plantilla para identificar el primer equipo.</p>}
        <ul className="mt-3 divide-y dark:divide-slate-700">
          {plantillas?.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={guardando} aria-pressed={p.id === edicion} onClick={() => abrir(p)}
                className="w-full rounded-md px-2 py-3 text-left text-sm aria-pressed:bg-blue-50 dark:aria-pressed:bg-blue-950">
                <span className="block font-semibold">{p.marca} {p.modelo}</span>
                <span className="block text-xs text-slate-600 dark:text-slate-300">
                  {agentes.find((a) => a.id === p.agenteId)?.nombre ?? 'Agente fuera del catálogo activo'}
                  {p.activa ? '' : ' · Inactiva'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className={panel}>
        <h2 className="mb-4 font-semibold">{edicion ? 'Editar plantilla' : 'Nueva plantilla'}</h2>
        {error && <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        {mensaje && <p role="status" className="mb-3 text-sm text-emerald-800 dark:text-emerald-300">{mensaje}</p>}
        <form onSubmit={guardar}>
          <fieldset disabled={guardando} className="space-y-4">
            <label className="block space-y-1 text-sm">
              <span>Agente con ficha diseñada</span>
              <select required value={agenteId} className={control} onChange={(e) => {
                setCampos([]);
                setErrorCampos('');
                setPlantilla({ ...plantilla, agenteId: e.target.value, reglas: [reglaInicial] });
              }}>
                <option value="">Selecciona un agente</option>
                {agentes.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span>Marca</span>
                <input required maxLength={100} value={plantilla.marca} onChange={(e) => setPlantilla({ ...plantilla, marca: e.target.value })} className={control} />
              </label>
              <label className="space-y-1 text-sm"><span>Modelo</span>
                <input required maxLength={100} value={plantilla.modelo} onChange={(e) => setPlantilla({ ...plantilla, modelo: e.target.value })} className={control} />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span>Identificadores del PDF (opcional)</span>
              <textarea className={control} rows={3} maxLength={808} value={identificadores}
                onChange={(e) => setIdentificadores(e.target.value)} aria-describedby="marcadores-pdf" />
            </label>
            <p id="marcadores-pdf" className="text-xs text-slate-600 dark:text-slate-300">
              Escribe una frase por línea. Todas deben aparecer en el reporte. Si dejas este campo vacío, se buscan la marca y el modelo.
            </p>
            <label className="block max-w-xs space-y-1 text-sm">
              <span>Separador decimal del PDF</span>
              <select className={control} value={plantilla.separadorDecimal}
                onChange={(e) => setPlantilla({ ...plantilla, separadorDecimal: e.target.value === ',' ? ',' : '.' })}>
                <option value=".">Punto (12.5)</option>
                <option value=",">Coma (12,5)</option>
              </select>
            </label>
            <fieldset className="space-y-3 border-t pt-3 dark:border-slate-700">
              <legend className="pr-2 text-sm font-semibold">Campos a extraer</legend>
              <p className="text-xs text-slate-600 dark:text-slate-300">Copia el inicio de la línea que identifica cada valor en el reporte.</p>
              {errorCampos && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{errorCampos}</p>}
              {plantilla.reglas.map((regla, i) => (
                <fieldset key={i} className="grid gap-2 rounded-lg border p-3 dark:border-slate-700 sm:grid-cols-2">
                  <label className="space-y-1 text-sm"><span>Campo de la ficha</span>
                    <select className={control} required value={regla.campo} onChange={(e) => cambiarRegla(i, { campo: e.target.value })}>
                      <option value="">Selecciona un campo</option>
                      {regla.campo && !campos.some((c) => c.clave === regla.campo) && <option value={regla.campo}>{regla.campo} (sin campo publicado)</option>}
                      {campos.map((c) => <option key={c.clave} value={c.clave}>{c.etiqueta}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm"><span>Rótulo del PDF</span>
                    <input className={control} required maxLength={120} value={regla.rotulo} onChange={(e) => cambiarRegla(i, { rotulo: e.target.value })} />
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={regla.lineaSiguiente} onChange={(e) => cambiarRegla(i, { lineaSiguiente: e.target.checked })} />
                    Buscar también en la línea siguiente
                  </label>
                  {plantilla.reglas.length > 1 && (
                    <button type="button" className="justify-self-end text-sm underline" onClick={() => setPlantilla((p) => ({
                      ...p, reglas: p.reglas.filter((_, indice) => indice !== i),
                    }))}>Quitar campo</button>
                  )}
                </fieldset>
              ))}
              <button type="button" disabled={!campos.length || plantilla.reglas.length >= 50} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
                onClick={() => setPlantilla({ ...plantilla, reglas: [...plantilla.reglas, reglaInicial] })}>Agregar campo</button>
            </fieldset>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={plantilla.activa} onChange={(e) => setPlantilla({ ...plantilla, activa: e.target.checked })} />
              Disponible para detectar PDFs
            </label>
            <button type="submit" disabled={!campos.length} className="rounded-lg bg-[#185FA5] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {guardando ? 'Guardando…' : 'Guardar plantilla'}
            </button>
          </fieldset>
        </form>
      </section>
    </div>
  );
}

export default function PlantillasPdfPage() {
  const enEspacio = useRutaEspacio();
  const { usuario, loading } = useAuth();
  const administrador = usuario?.rol?.nombre === ROL_ADMINISTRADOR || usuario?.rol?.nombre === ROL_OWNER;
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <Link href={enEspacio('/campo')} className="text-sm font-semibold text-[#185FA5] underline dark:text-blue-300">Volver a Campo</Link>
      <h1 className="text-2xl font-bold text-[#0B2341] dark:text-white">Plantillas de extracción PDF</h1>
      {loading ? <p role="status">Cargando…</p> : administrador
        ? <GestionPlantillas />
        : <p>Solo un administrador puede configurar plantillas de extracción.</p>}
    </div>
  );
}
