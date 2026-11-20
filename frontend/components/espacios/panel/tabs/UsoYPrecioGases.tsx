'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { GlassButton } from '../../ui/GlassButton';

interface UsoMensual {
  mes: string;
  importaciones: string;
  lecturas: string;
  consultasIa: string;
}

interface Precio {
  monto: string;
  moneda: string;
  topeDetectores: number;
  aprobadoPor: string;
  referencia: string;
  fechaAprobacion: string;
}

interface Resumen {
  uso: UsoMensual;
  historial: UsoMensual[];
  detectores: number;
  precio: Precio | null;
  superaTope: boolean | null;
}

const base = '/configuracion-espacio';
const entero = new Intl.NumberFormat('es-PE');
const camposPrecio = [
  { name: 'monto', label: 'Precio fijo por espacio', inputMode: 'decimal', pattern: '[0-9]{1,10}([.][0-9]{1,2})?' },
  { name: 'moneda', label: 'Moneda (código de 3 letras)', pattern: '[A-Z]{3}', maxLength: 3 },
  { name: 'topeDetectores', label: 'Tope de detectores', type: 'number', min: 1, max: 2147483647 },
  { name: 'aprobadoPor', label: 'Responsable de gerencia', maxLength: 160 },
  { name: 'referencia', label: 'Referencia del acta o decisión', maxLength: 400 },
  { name: 'fechaAprobacion', label: 'Fecha de aprobación', type: 'date' },
] as const;

export function UsoYPrecioGases({ codigo }: { codigo: string }) {
  const rutaUso = `${base}/${encodeURIComponent(codigo)}/complementos/gases/uso`;
  const [resumen, setResumen] = useState<Resumen>();
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState(false);

  useEffect(() => {
    let vigente = true;
    apiFetch<Resumen>(rutaUso)
      .then((datos) => { if (vigente) setResumen(datos); })
      .catch((err: unknown) => {
        if (vigente) setError(getErrorMessage(err, 'No se pudo consultar el uso de gases.'));
      });
    return () => { vigente = false; };
  }, [rutaUso]);

  async function registrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError('');
    try {
      await apiFetch(`${base}/complementos/gases/precio-aprobado`, {
        method: 'POST',
        body: { ...Object.fromEntries(datos), topeDetectores: Number(datos.get('topeDetectores')) },
      });
      setEditando(false);
      await apiFetch<Resumen>(rutaUso)
        .then(setResumen)
        .catch(() => setError('La aprobación se registró. Vuelve a abrir el espacio para ver el precio actualizado.'));
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo registrar la aprobación.'));
    } finally {
      setGuardando(false);
    }
  }

  const precio = resumen?.precio;

  return (
    <div className="mt-6 grid gap-6 border-t border-white/10 pt-4">
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!resumen && !error && <p role="status" className="text-sm">Cargando uso y precio…</p>}
      {resumen && (
        <>
          <div>
            <h4 className="mb-2 font-medium">Uso por mes (UTC)</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="p-2">Mes</th>
                    <th scope="col" className="p-2 text-right">Archivos importados</th>
                    <th scope="col" className="p-2 text-right">Lecturas nuevas</th>
                    <th scope="col" className="p-2 text-right">Consultas a IA</th>
                  </tr>
                </thead>
                <tbody>
                  {[resumen.uso, ...resumen.historial].map((mes) => (
                    <tr key={mes.mes} className="border-t border-white/10">
                      <th scope="row" className="p-2 font-normal">{mes.mes}</th>
                      {[mes.importaciones, mes.lecturas, mes.consultasIa].map((valor, indice) => (
                        <td key={indice} className="p-2 text-right tabular-nums">{entero.format(BigInt(valor))}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="grid gap-2 text-sm">
            <h4 className="text-base font-medium">Precio por espacio</h4>
            {precio ? (
              <>
                <p>{precio.moneda} {precio.monto} por espacio · hasta {entero.format(precio.topeDetectores)} detectores</p>
                <p className="break-words">Aprobación registrada a nombre de {precio.aprobadoPor} · {precio.fechaAprobacion} · {precio.referencia}</p>
              </>
            ) : (
              <p>Propuesta de precio fijo por espacio con tope de detectores. Pendiente de aprobación de gerencia.</p>
            )}
            <p>
              {entero.format(resumen.detectores)} detectores registrados
              {resumen.superaTope && ' · supera el tope del precio aprobado'}
            </p>
            {!editando && (
              <GlassButton type="button" variant="ghost" className="justify-self-start" onClick={() => setEditando(true)}>
                Registrar aprobación de gerencia
              </GlassButton>
            )}
            {editando && (
              <form className="grid gap-3" onSubmit={(evento) => void registrar(evento)}>
                <p>Registra una decisión ya aprobada. El precio se publica para todos los espacios.</p>
                <fieldset disabled={guardando} className="grid gap-3 sm:grid-cols-2">
                  {camposPrecio.map(({ label, ...campo }) => (
                    <label key={campo.name} className="grid gap-1">
                      {label}
                      <input required {...campo} className="min-w-0 rounded-lg bg-[var(--lg-surface-container-high)] px-3 py-2" />
                    </label>
                  ))}
                </fieldset>
                <div className="flex flex-wrap gap-2">
                  <GlassButton type="submit" disabled={guardando}>Guardar aprobación</GlassButton>
                  <GlassButton type="button" variant="ghost" disabled={guardando} onClick={() => setEditando(false)}>Cerrar</GlassButton>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );
}
