'use client';

import { useState } from 'react';
import { RenderizadorFicha } from '@/components/campo/RenderizadorFicha';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { aDatosAgente, desdeDatosAgente, type FormularioEsquema, type ValoresFicha } from '@/modules/campo/ficha-dinamica';
import { API_PLANTILLAS_PDF, type ExtraccionPdf } from '@/modules/campo/plantillas-extraccion-pdf';
import { erroresPorClave, validarDatosFicha } from '@/modules/campo/validar-datos-ficha';

export function RevisionPdfEquipo({ agenteId, fichaId, formulario, onConfirmar, deshabilitada }: {
  agenteId: string;
  fichaId?: string;
  formulario: FormularioEsquema;
  onConfirmar: (valores: ValoresFicha) => void;
  deshabilitada: boolean;
}) {
  const [extraccion, setExtraccion] = useState<ExtraccionPdf>();
  const [valores, setValores] = useState<ValoresFicha>({});
  const [ocupada, setOcupada] = useState(false);
  const [error, setError] = useState('');
  const [confirmados, setConfirmados] = useState(0);
  const borrador: FormularioEsquema = {
    ...formulario,
    secciones: formulario.secciones.map((s) => ({
      ...s,
      campos: s.campos.filter((c) => extraccion && Object.hasOwn(extraccion.valores, c.clave))
        .map((c) => ({ ...c, obligatorio: false })),
    })).filter((s) => s.campos.length > 0),
  };
  const revision = validarDatosFicha(borrador, aDatosAgente(borrador, valores), 'borrador');

  async function extraer(archivo: File) {
    setExtraccion(undefined);
    setConfirmados(0);
    setError('');
    if (archivo.size > 5 * 1024 * 1024) {
      setError('El PDF debe pesar como máximo 5 MB.');
      return;
    }
    setOcupada(true);
    try {
      const body = new FormData();
      body.append('pdf', archivo);
      const query = new URLSearchParams({ agenteId });
      if (fichaId) query.set('fichaId', fichaId);
      const resultado = await apiFetch<ExtraccionPdf>(`${API_PLANTILLAS_PDF}/extraer?${query}`, {
        body, method: 'POST', isFormData: true,
      });
      setExtraccion(resultado);
      setValores(desdeDatosAgente(formulario, resultado.valores));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo leer el PDF del equipo.'));
    } finally {
      setOcupada(false);
    }
  }

  function confirmar() {
    if (!revision.valido || deshabilitada) return;
    const claves = Object.keys(revision.datos);
    onConfirmar(Object.fromEntries(claves.map((clave) => [clave, valores[clave]])));
    setConfirmados(claves.length);
    setExtraccion(undefined);
  }

  return (
    <section className="space-y-3 rounded-xl border border-black/10 bg-white p-4 dark:border-slate-700 dark:bg-project-panel">
      <h2 className="text-sm font-semibold">Autocompletar desde el PDF del equipo</h2>
      <label className="block text-sm">
        <span className="block">Reporte del equipo (PDF, máximo 5 MB)</span>
        <input type="file" accept=".pdf,application/pdf" className="mt-1 block w-full text-sm"
          disabled={ocupada || deshabilitada} onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = '';
            if (archivo) void extraer(archivo);
          }} />
      </label>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {ocupada && <p role="status" className="text-sm">Identificando equipo y leyendo el reporte…</p>}
      {!!confirmados && <p role="status" className="text-sm">Valores aplicados a la ficha. Guarda la ficha para registrarlos.</p>}
      {extraccion && (
        <div className="space-y-3 border-t pt-3 dark:border-slate-700">
          <h3 className="text-sm font-semibold">{extraccion.plantilla.marca} {extraccion.plantilla.modelo}</h3>
          {!!extraccion.advertencias.length && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-amber-900 dark:text-amber-200">
              {extraccion.advertencias.map(({ campo, mensaje }) => (
                <li key={campo}>{formulario.secciones.flatMap((s) => s.campos).find((c) => c.clave === campo)?.etiqueta ?? campo}. {mensaje}</li>
              ))}
            </ul>
          )}
          {borrador.secciones.length ? (
            <>
              <p className="text-sm">Revisa y corrige los valores. Deja vacío un campo para conservar el valor que ya tiene la ficha.</p>
              <RenderizadorFicha formulario={borrador} valores={valores} idPrefijo="revision-pdf"
                errores={erroresPorClave(revision.errores)} onCambiar={(clave, dato) => setValores((prev) => ({ ...prev, [clave]: dato }))} />
            </>
          ) : <p className="text-sm">No se encontraron valores que puedan aplicarse a la ficha.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={confirmar} disabled={deshabilitada || !revision.valido || !Object.keys(revision.datos).length}
              className="rounded-lg bg-project px-3 py-2 text-sm font-semibold text-on-project disabled:opacity-50">
              Confirmar y aplicar valores
            </button>
            <button type="button" onClick={() => setExtraccion(undefined)} className="rounded-lg border px-3 py-2 text-sm">
              Descartar extracción
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
