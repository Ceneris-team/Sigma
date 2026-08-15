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
  /**
   * Fallo de red, distinto de "no encontrado". `buscarPersonalSap` devuelve
   * null cuando el código no está importado y solo RECHAZA cuando la petición
   * no llegó (sin señal, backend caído). Antes ambos casos caían en el mismo
   * `.catch` y en campo se leía "no está en el listado importado" — mentira que
   * empujaba al monitorista a reimportar el Excel de RRHH sin necesidad.
   */
  const [sinConexion, setSinConexion] = useState(false);

  // El reinicio al cambiar de colaborador se hace durante el render (patrón
  // "adjusting state during rendering" de React, ya usado en las fichas) y no
  // dentro del efecto, que dispararía `react-hooks/set-state-in-effect`.
  const cod = codSap.trim();
  const [codConsultado, setCodConsultado] = useState('');
  if (cod !== codConsultado) {
    setCodConsultado(cod);
    setDatos(null);
    setNoEncontrado(false);
    setSinConexion(false);
    setCargando(Boolean(cod));
  }

  useEffect(() => {
    let activo = true;
    const cod = codSap.trim();
    if (!cod) return;

    buscarPersonalSap(cod)
      .then((d) => {
        if (!activo) return;
        setDatos(d);
        setNoEncontrado(!d);
      })
      .catch(() => {
        if (activo) setSinConexion(true);
      })
      .finally(() => {
        if (activo) setCargando(false);
      });
    return () => {
      activo = false;
    };
  }, [codSap]);

  if (!cod) return null;
  if (cargando) {
    return <p className="text-[11px] text-gray-500 mt-1.5">Buscando en el listado SAP…</p>;
  }
  if (sinConexion) {
    return (
      <p className="text-[11px] text-gray-500 mt-1.5">
        Sin conexión: la superintendencia se completará desde SAP al sincronizar la ficha.
      </p>
    );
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
