'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { descargar } from '@/modules/monitoreo/export.api';
import { useRutaEspacio } from '@/modules/espacios/useRutaEspacio';

type Proyecto = { id: string; nombre: string };
type Cadena = {
  id: string;
  codigo: string;
  agenteNombre: string | null;
  estado: 'borrador' | 'emitida' | 'firmada' | 'anulada';
  archivoPdfUrl: string | null;
  verificable: boolean;
};
const API = '/cadenas-custodia';
const ESTADOS = { borrador: 'Borrador', emitida: 'Emitida', firmada: 'Firmada', anulada: 'Anulada' };
const boton = 'rounded-md border px-3 py-2 text-sm font-semibold disabled:opacity-50';

export default function CadenasCustodiaPage() {
  const enEspacio = useRutaEspacio();
  const [proyectos, setProyectos] = useState<Proyecto[]>();
  const [proyecto, setProyecto] = useState('');
  const [cadenas, setCadenas] = useState<Cadena[]>();
  const [operacion, setOperacion] = useState<string>();
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let activo = true;
    void apiFetch<Proyecto[]>('/monitoreo/proyectos')
      .then((datos) => { if (activo) setProyectos(datos); })
      .catch((e) => { if (activo) setError(getErrorMessage(e, 'No se pudieron cargar los proyectos.')); });
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    if (!proyecto) return;
    let activo = true;
    void apiFetch<Cadena[]>(`${API}/proyecto/${proyecto}`)
      .then((datos) => { if (activo) setCadenas(datos); })
      .catch((e) => { if (activo) setError(getErrorMessage(e, 'No se pudieron cargar las cadenas.')); });
    return () => { activo = false; };
  }, [proyecto]);

  async function procesar(cadena: Cadena, accion: 'firmar' | 'descargar') {
    if (operacion) return;
    setOperacion(cadena.id);
    setError('');
    setMensaje('');
    try {
      if (accion === 'firmar') {
        await apiFetch(`${API}/${cadena.id}/firmar`, { method: 'POST' });
        setCadenas((lista) => lista?.map((item) => item.id === cadena.id
          ? { ...item, estado: 'firmada', verificable: true }
          : item));
        setMensaje(`Se firmó la cadena ${cadena.codigo}. El PDF firmado incluye su enlace de verificación.`);
      } else {
        await descargar(`${API}/${cadena.id}/descargar`, `${cadena.codigo}.pdf`);
      }
    } catch (e) {
      setError(getErrorMessage(e, accion === 'firmar' ? 'No se pudo firmar la cadena.' : 'No se pudo descargar el PDF.'));
    } finally {
      setOperacion(undefined);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <Link href={enEspacio('/campo')} className="text-sm font-semibold text-[#185FA5] underline dark:text-blue-300">Volver a Campo</Link>
      <h1 className="text-2xl font-bold text-[#0B2341] dark:text-white">Cadenas de custodia</h1>
      <section className="space-y-4 rounded-xl border bg-white p-4 dark:border-slate-700 dark:bg-[#0e1c2f] sm:p-5">
        <label className="block max-w-lg space-y-1 text-sm font-semibold">
          <span>Proyecto</span>
          <select value={proyecto} disabled={!proyectos || !!operacion} className="block w-full rounded-md border bg-transparent p-2"
            onChange={(e) => {
              setProyecto(e.target.value);
              setCadenas(undefined);
              setMensaje('');
              setError('');
            }}>
            <option value="">{proyectos ? 'Selecciona un proyecto' : 'Cargando proyectos…'}</option>
            {proyectos?.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        {mensaje && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300">{mensaje}</p>}
        {proyecto && !cadenas && !error && <p role="status" className="text-sm">Cargando cadenas…</p>}
        {cadenas?.length === 0 && <p className="text-sm">El proyecto aún no tiene cadenas de custodia.</p>}
        {!!cadenas?.length && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b dark:border-slate-600">
                  {['Código', 'Agente', 'Estado', 'Documento'].map((texto) => <th key={texto} scope="col" className="py-2 pr-3">{texto}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-700">
                {cadenas.map((cadena) => (
                  <tr key={cadena.id}>
                    <th scope="row" className="py-3 pr-3 font-semibold">{cadena.codigo}</th>
                    <td className="py-3 pr-3">{cadena.agenteNombre ?? '—'}</td>
                    <td className="py-3 pr-3">{ESTADOS[cadena.estado]}</td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-2">
                        {cadena.archivoPdfUrl && (
                          <button type="button" className={boton} disabled={!!operacion} onClick={() => void procesar(cadena, 'descargar')}>
                            {cadena.verificable ? 'Descargar PDF firmado' : 'Descargar PDF'}
                          </button>
                        )}
                        {cadena.estado === 'emitida' && cadena.archivoPdfUrl && (
                          <button type="button" className={`${boton} bg-[#185FA5] text-white`} disabled={!!operacion}
                            onClick={() => void procesar(cadena, 'firmar')}>Firmar PDF</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
