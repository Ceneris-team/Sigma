'use client';

import { useEffect, useState } from 'react';
import { buscarPersonalSap, type PersonalSap } from '@/modules/personal/personal-sap.api';

function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Compara la "Superintendencia" del campo manual contra el listado SAP
 * importado en /inicioCV/personal (por código SAP del colaborador
 * seleccionado). Este componente solo VALIDA — el precargado inicial del
 * campo lo hace cada pantalla al elegir colaborador (ver `seleccionarColaborador`),
 * y el campo sigue siendo editable: si el monitorista lo corrige a mano (p. ej.
 * el colaborador apoyó otra área ese día), este recuadro alerta si diverge de
 * SAP. La comparación no viaja al export (PDF/Excel): es un control exclusivo
 * de la pantalla de captura, confirmado así por el cliente.
 *
 * Si el colaborador no tiene código SAP guardado (campo opcional en
 * /inicioCV/personal) o el código no está en el listado importado, no se
 * muestra nada reprochable — solo un aviso neutro.
 */
export function SuperintendenciaSap({
  codSap,
  superintendencia,
}: {
  codSap: string;
  superintendencia: string;
}) {
  const [datos, setDatos] = useState<PersonalSap | null>(null);
  const [cargando, setCargando] = useState(false);
  const [noEncontrado, setNoEncontrado] = useState(false);

  useEffect(() => {
    let activo = true;
    const cod = codSap.trim();
    void (async () => {
      // Limpiar lo del código anterior es parte de la misma carga: si no, al
      // cambiar de colaborador se vería un instante la superintendencia del
      // anterior como si fuera la suya.
      setDatos(null);
      setNoEncontrado(false);
      if (!cod) return;

      setCargando(true);
      try {
        const d = await buscarPersonalSap(cod);
        if (!activo) return;
        setDatos(d);
        setNoEncontrado(!d);
      } catch {
        if (activo) setNoEncontrado(true);
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, [codSap]);

  if (!codSap.trim()) return null;
  if (cargando) {
    return <p className="text-[11px] text-gray-500 mt-1.5">Buscando en el listado SAP…</p>;
  }
  if (noEncontrado || !datos) {
    return (
      <p className="text-[11px] text-gray-500 mt-1.5">
        Código SAP {codSap} no está en el listado importado (/inicioCV/personal).
      </p>
    );
  }

  const coincide =
    !superintendencia.trim() || normalizar(datos.superintendencia ?? '') === normalizar(superintendencia);

  return (
    <div
      className={
        coincide
          ? 'mt-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] text-gray-600'
          : 'mt-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[11.5px] font-medium text-red-700'
      }
    >
      {!coincide && '⚠ '}
      Superintendencia SAP: {datos.superintendencia || '—'}
      {!coincide && ' — no coincide con la ingresada. Verificar si el colaborador apoyó otra área ese día.'}
      {datos.puesto && (
        <span className="block font-normal text-gray-500 mt-0.5">
          SAP: {datos.nombreColaborador || '—'} · {datos.puesto}
        </span>
      )}
    </div>
  );
}
