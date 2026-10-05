'use client';

import { useEffect, useState } from 'react';
import { IconLoader2 } from '@tabler/icons-react';
import type { AgenteMonitoreo, AlcanceServicio, GuardarAlcancePayload } from '@/modules/comercial/types';
import { TIPOS_MONITOREO } from '@/modules/comercial/types';
import { ordenarAgentesAlcance } from '@/modules/comercial/utils';

interface Props {
  agentes: AgenteMonitoreo[];
  alcance: AlcanceServicio;
  saving: boolean;
  onGuardar: (payload: GuardarAlcancePayload) => Promise<void>;
}

export function AlcanceServicioForm({ agentes, alcance, saving, onGuardar }: Props) {
  const [tipoMonitoreo, setTipoMonitoreo] = useState(alcance.tipoMonitoreo ?? '');
  const [tipoOtro, setTipoOtro] = useState('');
  const [agenteIds, setAgenteIds] = useState<string[]>(alcance.agentes.map((a) => a.id));
  const [cantidadPuntos, setCantidadPuntos] = useState(
    alcance.cantidadPuntos != null ? String(alcance.cantidadPuntos) : '',
  );
  const [entregables, setEntregables] = useState(alcance.entregablesEsperados ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const tipo = alcance.tipoMonitoreo ?? '';
      const esPreset = TIPOS_MONITOREO.includes(tipo as (typeof TIPOS_MONITOREO)[number]);
      setTipoMonitoreo(esPreset ? tipo : tipo ? 'Otro' : '');
      setTipoOtro(esPreset ? '' : tipo);
      setAgenteIds(alcance.agentes.map((a) => a.id));
      setCantidadPuntos(alcance.cantidadPuntos != null ? String(alcance.cantidadPuntos) : '');
      setEntregables(alcance.entregablesEsperados ?? '');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [alcance]);

  const agentesOrdenados = ordenarAgentesAlcance(agentes);

  const toggleAgente = (id: string) => {
    setAgenteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
    setErrors((e) => ({ ...e, agentes: '' }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    const tipoFinal = tipoMonitoreo === 'Otro' ? tipoOtro.trim() : tipoMonitoreo.trim();
    if (!tipoFinal) e.tipoMonitoreo = 'Indique el tipo de monitoreo.';
    if (agenteIds.length === 0) e.agentes = 'Seleccione al menos un agente.';
    const pts = Number(cantidadPuntos);
    if (!cantidadPuntos || !Number.isInteger(pts) || pts < 1) {
      e.cantidadPuntos = 'Ingrese una cantidad de puntos válida (entero ≥ 1).';
    }
    if (entregables.trim().length < 10) {
      e.entregables = 'Describa los entregables esperados (mín. 10 caracteres).';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) return;
    const tipoFinal = tipoMonitoreo === 'Otro' ? tipoOtro.trim() : tipoMonitoreo.trim();
    await onGuardar({
      tipoMonitoreo: tipoFinal,
      agenteIds,
      cantidadPuntos: Number(cantidadPuntos),
      entregablesEsperados: entregables.trim(),
    });
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
          Tipo de monitoreo
        </label>
        <select
          value={tipoMonitoreo}
          onChange={(e) => setTipoMonitoreo(e.target.value)}
          className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-sm"
        >
          <option value="">Seleccionar…</option>
          {TIPOS_MONITOREO.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
          <option value="Otro">Otro</option>
        </select>
        {tipoMonitoreo === 'Otro' && (
          <input
            type="text"
            value={tipoOtro}
            onChange={(e) => setTipoOtro(e.target.value)}
            placeholder="Especifique el tipo"
            className="mt-2 w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-sm"
          />
        )}
        {errors.tipoMonitoreo && (
          <p className="text-xs text-red-600 mt-1">{errors.tipoMonitoreo}</p>
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">
          Agentes incluidos
        </label>
        <div className="flex flex-wrap gap-2">
          {agentesOrdenados.map((a) => {
            const sel = agenteIds.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleAgente(a.id)}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  sel
                    ? 'bg-[#185FA5] text-white border-[#185FA5]'
                    : 'border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5'
                }`}
              >
                {a.nombre}
              </button>
            );
          })}
        </div>
        {errors.agentes && <p className="text-xs text-red-600 mt-1">{errors.agentes}</p>}
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
          Cantidad de puntos de monitoreo
        </label>
        <input
          type="number"
          min={1}
          max={9999}
          value={cantidadPuntos}
          onChange={(e) => setCantidadPuntos(e.target.value)}
          className="w-full max-w-[200px] rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-sm"
        />
        {errors.cantidadPuntos && (
          <p className="text-xs text-red-600 mt-1">{errors.cantidadPuntos}</p>
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
          Entregables esperados
        </label>
        <textarea
          rows={4}
          value={entregables}
          onChange={(e) => setEntregables(e.target.value)}
          placeholder="Informe técnico, mapas de exposición, actas de reunión, etc."
          className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 text-sm resize-y"
        />
        {errors.entregables && (
          <p className="text-xs text-red-600 mt-1">{errors.entregables}</p>
        )}
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-sm font-medium disabled:opacity-60"
      >
        {saving && <IconLoader2 size={16} className="animate-spin" />}
        Guardar alcance del servicio
      </button>
    </form>
  );
}
