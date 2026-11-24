'use client';

import { useRef, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { descargar } from '@/modules/monitoreo/export.api';

type Resultado = { creadas: number; actualizadas: number; errores?: { fila: number; mensaje: string }[] };

export function ExcelMaestros({ ruta, nombre, onImportar, ayuda }: {
  ruta: string;
  nombre: string;
  onImportar: () => void | Promise<void>;
  ayuda: string;
}) {
  const archivo = useRef<HTMLInputElement>(null);
  const [ocupada, setOcupada] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<Resultado>();
  const boton = 'rounded-lg border border-current/20 px-3 py-1.5 text-sm font-semibold disabled:opacity-50';

  async function importar(excel: File) {
    setError('');
    setResultado(undefined);
    if (excel.size > 5 * 1024 * 1024) {
      setError('El Excel debe pesar como máximo 5 MB.');
      return;
    }
    setOcupada(true);
    try {
      const body = new FormData();
      body.append('archivo', excel);
      setResultado(await apiFetch<Resultado>(`${ruta}/importar`, { method: 'POST', body, isFormData: true }));
      await onImportar();
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo completar la importación.'));
    } finally {
      setOcupada(false);
    }
  }

  async function exportar() {
    setError('');
    setOcupada(true);
    try {
      await descargar(`${ruta}/exportar`, nombre);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo descargar el Excel.'));
    } finally {
      setOcupada(false);
    }
  }

  return (
    <section aria-label="Importar y exportar Excel" className="space-y-2 rounded-xl border border-current/15 p-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={boton} disabled={ocupada} onClick={() => archivo.current?.click()}>Importar Excel</button>
        <button type="button" className={boton} disabled={ocupada} onClick={() => void exportar()}>Exportar Excel</button>
        <input ref={archivo} type="file" accept=".xlsx" className="hidden" onChange={(e) => {
          const excel = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (excel) void importar(excel);
        }} />
      </div>
      <p className="text-xs text-[var(--lg-on-surface-variant)]">{ayuda}</p>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
      {resultado && (
        <div role="status" className="space-y-1 text-sm">
          <p>Registros creados: {resultado.creadas}. Actualizados: {resultado.actualizadas}.</p>
          {!!resultado.errores?.length && (
            <ul className="list-disc pl-5 text-red-600 dark:text-red-300">
              {resultado.errores.map(({ fila, mensaje }) => <li key={fila}>Fila {fila}. {mensaje}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
