'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ApiError, apiFetch, getErrorMessage } from '@/lib/api';
import { useRutaEspacio } from '@/modules/espacios/useRutaEspacio';

type Decision = 'servidor' | 'dispositivo';
type Resumen = { id: string; codigoCadena: string | null; fecha: string };
type Valores = Record<string, unknown> & { datosAgente: Record<string, unknown> };
type Comparacion = {
  id: string;
  codigoCadena: string | null;
  versionBase: number;
  versionEdicion: number;
  decision: Decision | null;
  puedeAplicar: boolean;
  campos: { clave: string; etiqueta: string }[];
  servidor: Valores;
  dispositivo: Valores;
};

const LISTA = '/monitoreo/conflictos-sync';
const CABECERA = [
  ['proyectoId', 'Proyecto'], ['equipoId', 'Equipo'], ['personalId', 'Personal asociado'],
  ['fechaCampo', 'Fecha de campo'], ['horaInicio', 'Hora de inicio'], ['horaFin', 'Hora de fin'],
  ['dniEvaluado', 'DNI'], ['nombreEvaluado', 'Trabajador'], ['puestoEvaluado', 'Puesto'],
  ['areaEvaluado', 'Área'], ['puntoMonitoreo', 'Punto de monitoreo'], ['notasCampo', 'Notas de campo'],
] as const;
const panel = 'rounded-xl border border-gray-200 bg-white p-4 dark:border-slate-700 dark:bg-[#0e1c2f] sm:p-5';
const enlace = 'font-semibold text-[#185FA5] underline underline-offset-4 dark:text-blue-300';

function texto(valor: unknown, clave: string): string {
  if (valor == null || valor === '') return '—';
  if (clave === 'horaInicio' || clave === 'horaFin') return String(valor).slice(0, 5);
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (typeof valor !== 'object') return String(valor);
  if (Array.isArray(valor)) return valor.map((item) => texto(item, '')).join(', ') || '—';
  return Object.entries(valor).sort(([a], [b]) => a.localeCompare(b))
    .map(([nombre, dato]) => `${nombre}: ${texto(dato, '')}`).join('\n') || '—';
}

function Comparar({ id }: { id: string }) {
  const enEspacio = useRutaEspacio();
  const [par, setPar] = useState<Comparacion>();
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState<Decision | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let activo = true;
    void apiFetch<Comparacion>(`${LISTA}/${encodeURIComponent(id)}`).then((datos) => {
      if (activo) setPar(datos);
    }).catch((e) => {
      if (activo) setError(getErrorMessage(e, 'No se pudo abrir el conflicto.'));
    }).finally(() => {
      if (activo) setCargando(false);
    });
    return () => { activo = false; };
  }, [id]);

  async function resolver(decision: Decision) {
    if (!par || guardando) return;
    setGuardando(decision);
    setError('');
    try {
      await apiFetch(`${LISTA}/${par.id}/resolver`, {
        method: 'POST',
        body: { decision, versionEdicion: par.versionEdicion },
      });
      setPar({ ...par, decision });
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo resolver el conflicto.'));
      if (e instanceof ApiError && [400, 409].includes(e.status)) {
        try {
          setPar(await apiFetch<Comparacion>(`${LISTA}/${par.id}`));
        } catch (recarga) {
          setError(getErrorMessage(recarga, 'No se pudo recargar la comparación.'));
          setPar(undefined);
        }
      }
    } finally {
      setGuardando(null);
    }
  }

  const filas = par ? [
    ...CABECERA.map(([clave, etiqueta]) => ({
      id: clave, etiqueta, servidor: texto(par.servidor[clave], clave), dispositivo: texto(par.dispositivo[clave], clave),
    })),
    ...par.campos.map(({ clave, etiqueta }) => ({
      id: `campo.${clave}`, etiqueta,
      servidor: texto(par.servidor.datosAgente[clave], ''), dispositivo: texto(par.dispositivo.datosAgente[clave], ''),
    })),
  ].filter(({ servidor, dispositivo }) => servidor !== dispositivo) : [];

  return (
    <section className={panel} aria-label="Comparación del conflicto">
      <Link href={enEspacio('/campo/conflictos')} className={enlace}>Volver a conflictos pendientes</Link>
      {cargando && <p role="status" className="mt-4 text-sm">Cargando comparación…</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {par?.decision && (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          {par.decision === 'servidor' ? 'Se conservó la versión del servidor.' : 'Se aplicó la versión del dispositivo.'}
        </p>
      )}
      {par && !par.decision && (
        <>
          <h2 className="mt-4 text-lg font-semibold">Ficha {par.codigoCadena ?? 'de monitoreo'}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
            El dispositivo partió de la versión {par.versionBase}. El servidor tiene la versión {par.versionEdicion}.
          </p>
          {filas.length ? (
            <div tabIndex={0} role="region" aria-label="Campos que cambiaron" className="mt-4 overflow-x-auto rounded-lg border border-gray-200 dark:border-slate-700">
              <table className="w-full min-w-[36rem] table-fixed text-left text-sm">
                <thead className="bg-slate-100 dark:bg-slate-800">
                  <tr>
                    <th scope="col" className="w-1/4 px-3 py-3">Campo</th>
                    <th scope="col" className="px-3 py-3">Servidor</th>
                    <th scope="col" className="px-3 py-3">Dispositivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                  {filas.map((fila) => (
                    <tr key={fila.id} className="align-top">
                      <th scope="row" className="px-3 py-2 font-medium">{fila.etiqueta}</th>
                      <td className="whitespace-pre-wrap break-words px-3 py-2">{fila.servidor}</td>
                      <td className="whitespace-pre-wrap break-words bg-blue-50 px-3 py-2 dark:bg-blue-950/50">{fila.dispositivo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="mt-4 text-sm text-gray-600 dark:text-gray-300">Los campos de ambas versiones coinciden.</p>}
          {!par.puedeAplicar && <p className="mt-4 text-sm">La ficha está cerrada. Solo se puede conservar la versión del servidor.</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" disabled={!!guardando} onClick={() => void resolver('servidor')}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold disabled:opacity-50 dark:border-slate-500">
              {guardando === 'servidor' ? 'Guardando…' : 'Conservar servidor'}
            </button>
            <button type="button" disabled={!!guardando || !par.puedeAplicar} onClick={() => void resolver('dispositivo')}
              className="rounded-lg bg-[#185FA5] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {guardando === 'dispositivo' ? 'Guardando…' : 'Aplicar versión del dispositivo'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Pendientes() {
  const enEspacio = useRutaEspacio();
  const [lista, setLista] = useState<Resumen[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let activo = true;
    void apiFetch<Resumen[]>(LISTA).then((datos) => {
      if (activo) setLista(datos);
    }).catch((e) => {
      if (activo) setError(getErrorMessage(e, 'No se pudieron cargar los conflictos.'));
    });
    return () => { activo = false; };
  }, []);

  return (
    <section className={panel} aria-label="Conflictos pendientes">
      {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>
        : !lista ? <p role="status" className="text-sm">Cargando conflictos…</p>
        : !lista.length ? <p className="text-sm">No hay conflictos de sincronización pendientes.</p>
        : (
          <ul className="divide-y divide-gray-200 dark:divide-slate-700">
            {lista.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="text-sm font-semibold">{item.codigoCadena ?? 'Ficha de monitoreo'}</p>
                  <time dateTime={item.fecha} className="text-xs text-gray-600 dark:text-gray-300">
                    {new Date(item.fecha).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                  </time>
                </div>
                <Link href={enEspacio(`/campo/conflictos?id=${item.id}`)} className={`${enlace} text-sm`}>
                  Comparar versiones
                </Link>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

function Conflictos() {
  const id = useSearchParams().get('id');
  return id ? <Comparar key={id} id={id} /> : <Pendientes />;
}

export default function ConflictosSyncPage() {
  const enEspacio = useRutaEspacio();
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 text-slate-900 dark:text-slate-100">
      <Link href={enEspacio('/campo')} className={`${enlace} text-sm`}>Volver a fichas de campo</Link>
      <h1 className="text-2xl font-bold tracking-tight">Conflictos de sincronización</h1>
      <Suspense fallback={<p role="status" className="text-sm">Cargando conflictos…</p>}><Conflictos /></Suspense>
    </div>
  );
}
