'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { fichasService } from '@/modules/fichas/fichas.service';
import type { AgenteItem, ProyectoItem, PersonalAutocomplete, EquipoAutocomplete } from '@/modules/fichas/fichas.types';
import {
  IconSearch,
  IconLoader2,
  IconX,
  IconCheck,
  IconPlus,
  IconBarcode,
} from '@tabler/icons-react';

const UNIDADES = ['dB', 'dB(A)', 'dB(C)', 'dB(Z)', 'mg/m³', 'm/s²', 'µg/m³', 'ppm', 'ppb', '%'];

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

export default function NuevaFichaPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [agentes, setAgentes] = useState<AgenteItem[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoItem[]>([]);
  const [loadingCatalogo, setLoadingCatalogo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [proyectoId, setProyectoId] = useState('');
  const [agenteId, setAgenteId] = useState('');

  const [dniInput, setDniInput] = useState('');
  const debouncedDni = useDebounce(dniInput, 400);
  const [dniResults, setDniResults] = useState<PersonalAutocomplete[]>([]);
  const [dniLoading, setDniLoading] = useState(false);
  const [dniOpen, setDniOpen] = useState(false);
  const [selectedPersonal, setSelectedPersonal] = useState<PersonalAutocomplete | null>(null);

  const [numeroSerie, setNumeroSerie] = useState('');
  const [equipoEncontrado, setEquipoEncontrado] = useState<EquipoAutocomplete | null>(null);
  const [equipoLoading, setEquipoLoading] = useState(false);
  const [equipoError, setEquipoError] = useState<string | null>(null);

  const [fechaCampo, setFechaCampo] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [unidad, setUnidad] = useState('dB(A)');
  const [limitePermisible, setLimitePermisible] = useState('');
  const [puntoMonitoreo, setPuntoMonitoreo] = useState('');
  const [notasCampo, setNotasCampo] = useState('');
  const [superaLimite, setSuperaLimite] = useState(false);

  useEffect(() => {
    Promise.all([
      fichasService.fetchAgentes(),
      fichasService.fetchProyectos(),
    ]).then(([a, p]) => {
      setAgentes(a);
      setProyectos(p);
    }).catch(() => {
      setError('Error al cargar catálogos');
    }).finally(() => setLoadingCatalogo(false));
  }, []);

  useEffect(() => {
    if (!debouncedDni || debouncedDni.length < 2) {
      setDniResults([]);
      setDniOpen(false);
      return;
    }
    setDniLoading(true);
    fichasService.buscarPersonal(debouncedDni)
      .then((res) => {
        setDniResults(res);
        setDniOpen(res.length > 0);
      })
      .catch(() => setDniResults([]))
      .finally(() => setDniLoading(false));
  }, [debouncedDni]);

  const handleDniSelect = (persona: PersonalAutocomplete) => {
    setSelectedPersonal(persona);
    setDniInput(persona.dni);
    setDniOpen(false);
  };

  const handleBuscarEquipo = async () => {
    if (!numeroSerie.trim()) return;
    setEquipoLoading(true);
    setEquipoError(null);
    setEquipoEncontrado(null);
    try {
      const eq = await fichasService.buscarEquipoPorSerie(numeroSerie.trim());
      setEquipoEncontrado(eq);
    } catch {
      setEquipoError('Equipo no encontrado');
    } finally {
      setEquipoLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proyectoId || !agenteId || !fechaCampo || !horaInicio || !horaFin || !dniInput) {
      setError('Complete los campos obligatorios');
      return;
    }
    if (!selectedPersonal) {
      setError('Seleccione un trabajador del autocomplete');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        proyectoId,
        agenteId,
        fechaCampo,
        horaInicio,
        horaFin,
        dniEvaluado: selectedPersonal.dni,
        nombreEvaluado: `${selectedPersonal.nombres} ${selectedPersonal.apellidos}`,
        puestoEvaluado: selectedPersonal.cargo ?? undefined,
        valorMin: valorMin ? parseFloat(valorMin) : undefined,
        valorMax: valorMax ? parseFloat(valorMax) : undefined,
        valorPico: valorPico ? parseFloat(valorPico) : undefined,
        valorTwa: valorTwa ? parseFloat(valorTwa) : undefined,
        unidad,
        limitePermisible: limitePermisible ? parseFloat(limitePermisible) : undefined,
        puntoMonitoreo: puntoMonitoreo || undefined,
        notasCampo: notasCampo || undefined,
      };
      await fichasService.crearFicha(payload);
      router.push('/fichas');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear ficha');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingCatalogo) {
    return (
      <div className="flex items-center justify-center py-24">
        <IconLoader2 size={24} className="animate-spin text-[#185FA5]" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Nueva ficha de campo
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            Registrar medición de hygiene ocupacional
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-[13px] text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Proyecto y Agente */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
              Proyecto <span className="text-red-500">*</span>
            </label>
            <select
              value={proyectoId}
              onChange={(e) => setProyectoId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            >
              <option value="">Seleccionar proyecto...</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.codigo ?? '—'}] {p.nombre}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
              Agente <span className="text-red-500">*</span>
            </label>
            <select
              value={agenteId}
              onChange={(e) => setAgenteId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            >
              <option value="">Seleccionar agente...</option>
              {agentes.map((a) => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
          </div>
        </div>

        {/* DNI con autocomplete */}
        <div>
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
            DNI del evaluado <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <input
              type="text"
              value={dniInput}
              onChange={(e) => {
                setDniInput(e.target.value.replace(/\D/g, '').slice(0, 8));
                setSelectedPersonal(null);
                setDniOpen(false);
              }}
              onFocus={() => { if (dniResults.length > 0) setDniOpen(true); }}
              placeholder="Escriba DNI (mín 2 caracteres)"
              className="w-full px-3 py-2 pr-10 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
            {dniLoading && (
              <IconLoader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />
            )}
            {dniInput && !dniLoading && (
              <button
                type="button"
                onClick={() => { setDniInput(''); setSelectedPersonal(null); setDniResults([]); setDniOpen(false); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <IconX size={14} />
              </button>
            )}
            {dniOpen && dniResults.length > 0 && (
              <div className="absolute z-20 w-full mt-1 bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.08] rounded-lg shadow-lg max-h-48 overflow-y-auto">
                {dniResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleDniSelect(p)}
                    className="w-full text-left px-3 py-2 text-[13px] hover:bg-blue-50 dark:hover:bg-blue-950/30 text-gray-700 dark:text-[#8ab4cc] border-b border-gray-50 dark:border-white/[0.05]"
                  >
                    <span className="font-medium">{p.nombres} {p.apellidos}</span>
                    <span className="ml-2 text-[11px] text-gray-400">DNI {p.dni}</span>
                    {p.cargo && <span className="ml-2 text-[11px] text-gray-400">· {p.cargo}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          {selectedPersonal && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-green-600 dark:text-green-400">
              <IconCheck size={12} />
              <span>{selectedPersonal.nombres} {selectedPersonal.apellidos}{selectedPersonal.cargo ? ` — ${selectedPersonal.cargo}` : ''}</span>
            </div>
          )}
        </div>

        {/* Equipo serial */}
        <div>
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
            N° Serie del equipo (opcional)
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <IconBarcode size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={numeroSerie}
                onChange={(e) => { setNumeroSerie(e.target.value); setEquipoEncontrado(null); setEquipoError(null); }}
                placeholder="Buscar por número de serie..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
              />
            </div>
            <button
              type="button"
              onClick={handleBuscarEquipo}
              disabled={!numeroSerie.trim() || equipoLoading}
              className="px-3 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] hover:bg-[#145089] disabled:opacity-50 transition-colors flex items-center gap-1.5"
            >
              {equipoLoading ? <IconLoader2 size={13} className="animate-spin" /> : <IconSearch size={13} />}
              Buscar
            </button>
          </div>
          {equipoError && (
            <p className="mt-1 text-[12px] text-red-500">{equipoError}</p>
          )}
          {equipoEncontrado && (
            <div className="mt-1.5 p-2.5 rounded-lg bg-gray-50 dark:bg-[#0a1520] border border-gray-100 dark:border-white/[0.05] text-[12px]">
              <p className="font-medium text-gray-800 dark:text-[#8ab4cc]">
                {equipoEncontrado.marca ?? '—'} {equipoEncontrado.nombreModelo ?? 'Modelo desconocido'}
              </p>
              <p className="text-gray-500 dark:text-[#3d5a72] mt-0.5">
                Serie: {equipoEncontrado.numeroSerie} · Tipo: {equipoEncontrado.tipoEquipo}
              </p>
              {equipoEncontrado.certificado && (
                <p className="text-gray-400 dark:text-[#3d5a72] mt-0.5">
                  Cert: {equipoEncontrado.certificado.numeroCertificado} · Vence: {equipoEncontrado.certificado.fechaVencimiento}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Fecha y horarios */}
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
              Fecha <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={fechaCampo}
              onChange={(e) => setFechaCampo(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
              Hora inicio <span className="text-red-500">*</span>
            </label>
            <input
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
              Hora fin <span className="text-red-500">*</span>
            </label>
            <input
              type="time"
              value={horaFin}
              onChange={(e) => setHoraFin(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
        </div>

        {/* Valores numéricos */}
        <div className="grid grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Valor Mín</label>
            <input
              type="number"
              step="any"
              value={valorMin}
              onChange={(e) => setValorMin(e.target.value)}
              placeholder="0.0"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Valor Máx</label>
            <input
              type="number"
              step="any"
              value={valorMax}
              onChange={(e) => setValorMax(e.target.value)}
              placeholder="0.0"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Valor Pico</label>
            <input
              type="number"
              step="any"
              value={valorPico}
              onChange={(e) => setValorPico(e.target.value)}
              placeholder="0.0"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">TWA</label>
            <input
              type="number"
              step="any"
              value={valorTwa}
              onChange={(e) => setValorTwa(e.target.value)}
              placeholder="0.0"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Límite perm.</label>
            <input
              type="number"
              step="any"
              value={limitePermisible}
              onChange={(e) => setLimitePermisible(e.target.value)}
              placeholder="0.0"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
        </div>

        {/* Unidad y punto monitoreo */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Unidad</label>
            <select
              value={unidad}
              onChange={(e) => setUnidad(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            >
              {UNIDADES.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Punto de monitoreo</label>
            <input
              type="text"
              value={puntoMonitoreo}
              onChange={(e) => setPuntoMonitoreo(e.target.value)}
              placeholder="Ej: Pozo 3 - Nivel -10m"
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9]"
            />
          </div>
        </div>

        {/* Supera límite */}
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="superaLimite"
            checked={superaLimite}
            onChange={(e) => setSuperaLimite(e.target.checked)}
            className="w-4 h-4 rounded border-gray-300 text-[#185FA5] focus:ring-[#185FA5]"
          />
          <label htmlFor="superaLimite" className="text-[13px] text-gray-700 dark:text-[#8ab4cc]">
            La medición supera el límite permisible
          </label>
        </div>

        {/* Notas */}
        <div>
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Notas de campo</label>
          <textarea
            value={notasCampo}
            onChange={(e) => setNotasCampo(e.target.value)}
            rows={3}
            placeholder="Observaciones adicionales..."
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] resize-none"
          />
        </div>

        {/* Submit */}
        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] hover:bg-[#145089] disabled:opacity-50 transition-colors font-medium"
          >
            {submitting ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />}
            {submitting ? 'Guardando...' : 'Guardar ficha'}
          </button>
          <button
            type="button"
            onClick={() => router.back()}
            className="px-4 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[13px] text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-white/[0.05] transition-colors"
          >
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}