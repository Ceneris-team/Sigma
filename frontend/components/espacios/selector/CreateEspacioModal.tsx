'use client';

import { useEffect, useState } from 'react';
import { fetchPresetsFicha } from '@/modules/espacios/api';
import { useCatalogoModulos } from '@/modules/espacios/hooks';
import { MODULO_FICHAS, MODULO_GASES, type CrearEspacioInput, type Espacio, type IconoEspacio, type PresetFicha } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';
import { IconPicker } from './IconPicker';

interface CreateEspacioModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CrearEspacioInput) => Promise<unknown>;
  /** Espacios existentes: de aquí salen los programas que un demo puede replicar. */
  espacios?: Espacio[];
}

/**
 * Alta de un espacio, sin tocar código ni SQL:
 *   - Programa: real y permanente. Si enciende Fichas de campo elige su preset
 *     de ficha (tabla presets_ficha) y copia los catálogos del programa base
 *     del preset; sin fichas (p. ej. solo Análisis de datos) nace sin preset
 *     ni agentes de higiene.
 *   - Demo: isla de prueba que replica otro programa (preset incluido) y se
 *     puede eliminar desde el selector.
 * Agentes, roles y formato de código se ajustan después en su panel.
 */
const COLORES_PROYECTO = [
  { nombre: 'Blanco', rgb: '240, 244, 248' },
  { nombre: 'Gris', rgb: '148, 163, 184' },
  { nombre: 'Cian', rgb: '0, 220, 229' },
  { nombre: 'Violeta', rgb: '232, 179, 255' },
  { nombre: 'Rojo', rgb: '255, 180, 171' },
  { nombre: 'Verde', rgb: '34, 197, 94' },
  { nombre: 'Amarillo', rgb: '255, 225, 108' },
];

const ESTADO_INICIAL = {
  tipo: 'programa' as CrearEspacioInput['tipo'],
  colorRgb: COLORES_PROYECTO[0].rgb,
  nombre: '',
  codigo: '',
  icono: 'corporate_fare' as IconoEspacio,
  presetFicha: '',
  plantilla: '',
  /** null = sin tocar: solo el módulo base. */
  modulos: null as string[] | null,
};

function palabrasDe(nombre: string): string[] {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
}

/**
 * Código sugerido a partir del nombre. Un programa usa el propio nombre
 * ("Mi Cliente" → MI-CLIENTE); un demo, SIGMA- más las iniciales.
 */
function codigoDesdeNombre(nombre: string, tipo: CrearEspacioInput['tipo']): string {
  const palabras = palabrasDe(nombre);
  if (palabras.length === 0) return '';
  if (tipo === 'programa') return palabras.join('-').slice(0, 20);
  const iniciales =
    palabras.length > 1
      ? palabras[0][0] + palabras[1][0]
      : palabras[0][0] + (palabras[0].length > 1 ? palabras[0].slice(-1) : '');
  return `SIGMA-${iniciales}`;
}

const claseSelect =
  'w-full bg-white/5 border-b border-white/10 rounded-t-md px-4 py-3 text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary-fixed-dim)] focus:bg-white/10 transition-colors text-base';
const claseOpcion = 'bg-[var(--lg-surface-container-high)] text-[var(--lg-on-surface)]';

export function CreateEspacioModal({ open, onClose, onCreate, espacios = [] }: CreateEspacioModalProps) {
  const [form, setForm] = useState(ESTADO_INICIAL);
  const [saving, setSaving] = useState(false);
  const [codigoManual, setCodigoManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presets, setPresets] = useState<PresetFicha[]>([]);
  const { catalogo, error: errorCatalogo } = useCatalogoModulos();
  // Los módulos base (es_core) van siempre y no se pueden desmarcar.
  const modulosBase = catalogo.filter((m) => m.esCore).map((m) => m.clave);
  const programasReales = espacios.filter((e) => !e.esDemo && e.programaCodigo);

  // Presets activos de la BD: insertar una fila en presets_ficha basta para verla aquí.
  useEffect(() => {
    if (!open) return;
    fetchPresetsFicha()
      .then(setPresets)
      .catch(() => setPresets([]));
  }, [open]);

  // Solo "Inicio" arranca marcado; el usuario agrega el resto y el proyecto
  // muestra únicamente los módulos que deje marcados.
  const modulosActivos = form.modulos ?? modulosBase;
  // El formato de ficha solo tiene sentido si el proyecto tiene fichas.
  const conFichas = modulosActivos.includes(MODULO_FICHAS);

  function toggleModulo(id: string) {
    setForm((prev) => {
      const actuales = prev.modulos ?? modulosBase;
      return {
        ...prev,
        modulos: actuales.includes(id) ? actuales.filter((m) => m !== id) : [...actuales, id],
      };
    });
  }

  function handleClose() {
    setForm(ESTADO_INICIAL);
    setCodigoManual(false);
    setError(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nombre.trim() || !form.codigo.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onCreate({
        tipo: form.tipo,
        nombre: form.nombre.trim(),
        codigo: form.codigo.trim(),
        icono: form.icono,
        modulos: modulosActivos,
        colorRgb: form.colorRgb,
        ...(form.tipo === 'programa'
          ? { presetFicha: conFichas ? form.presetFicha : undefined }
          : { plantilla: form.plantilla }),
      });
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el espacio.');
    } finally {
      setSaving(false);
    }
  }

  const presetElegido = presets.find((p) => p.clave === form.presetFicha);

  return (
    <GlassModal open={open} onClose={handleClose} title="Nuevo proyecto">
      <form className="space-y-6" onSubmit={handleSubmit}>
        <GlassField label="Tipo">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['programa', 'Programa', 'Permanente, con sus propios módulos.'],
                ['demo', 'Demo', 'Isla de prueba que replica otro programa. Se puede eliminar.'],
              ] as const
            ).map(([valor, etiqueta, ayuda]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={form.tipo === valor}
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    tipo: valor,
                    codigo: codigoManual ? p.codigo : codigoDesdeNombre(p.nombre, valor),
                  }))
                }
                className={`rounded-lg border p-3 text-left transition-colors ${
                  form.tipo === valor ? 'border-[var(--lg-primary)] bg-[var(--lg-primary)]/10' : 'border-white/10 bg-white/5'
                }`}
              >
                <span className="block text-sm font-semibold text-[var(--lg-on-surface)]">{etiqueta}</span>
                <span className="block text-xs text-[var(--lg-on-surface-variant)]">{ayuda}</span>
              </button>
            ))}
          </div>
        </GlassField>

        <GlassField label="Nombre del proyecto">
          <GlassInput
            value={form.nombre}
            onChange={(e) => {
              const nombre = e.target.value;
              setForm((p) => ({
                ...p,
                nombre,
                codigo: codigoManual ? p.codigo : codigoDesdeNombre(nombre, p.tipo),
              }));
            }}
            required
          />
        </GlassField>

        <GlassField label="Código (identificador)">
          <GlassInput
            className="uppercase"
            value={form.codigo}
            onChange={(e) => {
              setCodigoManual(true);
              setForm((p) => ({ ...p, codigo: e.target.value.toUpperCase() }));
            }}
            required
          />
        </GlassField>

        {form.tipo === 'demo' && (
          <GlassField label="Programa que replica">
            <select
              value={form.plantilla}
              onChange={(e) => setForm((p) => ({ ...p, plantilla: e.target.value }))}
              className={claseSelect}
              required
            >
              <option value="" disabled className={claseOpcion}>
                Elige un programa…
              </option>
              {programasReales.map((e) => (
                <option key={e.programaCodigo!} value={e.programaCodigo!} className={claseOpcion}>
                  {e.nombre}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
              Replica su estructura, preset y catálogos. <strong>No</strong> trae subproyectos, fichas, equipos,
              personal ni usuarios, y nada de lo que crees dentro aparece en el programa original.
            </p>
          </GlassField>
        )}

        <GlassField label="Color del proyecto">
          <div className="flex flex-wrap gap-3">
            {COLORES_PROYECTO.map((c) => (
              <button
                key={c.rgb}
                type="button"
                title={c.nombre}
                aria-label={c.nombre}
                onClick={() => setForm((p) => ({ ...p, colorRgb: c.rgb }))}
                aria-pressed={form.colorRgb === c.rgb}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                  form.colorRgb === c.rgb
                    ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#0b1413]'
                    : 'opacity-70 hover:opacity-100 hover:scale-105'
                }`}
                style={{ background: `rgb(${c.rgb})` }}
              >
                {form.colorRgb === c.rgb && (
                  <span className="material-symbols-outlined text-[18px] font-bold text-black/70">check</span>
                )}
              </button>
            ))}
          </div>
        </GlassField>

        <GlassField label="Icono Principal">
          <IconPicker value={form.icono} onChange={(icono) => setForm((p) => ({ ...p, icono }))} />
        </GlassField>

        <GlassField label="Módulos del proyecto">
          <div className="space-y-2">
            {errorCatalogo && <p className="text-sm text-red-300">{errorCatalogo}</p>}
            {catalogo.filter((modulo) => modulo.clave !== MODULO_GASES).map((modulo) => (
              <label
                key={modulo.clave}
                title={modulo.descripcion ?? undefined}
                className="flex items-center gap-3 p-3 rounded-lg bg-white/5 border border-white/5 cursor-pointer hover:bg-white/10"
              >
                <input
                  type="checkbox"
                  checked={modulo.esCore || modulosActivos.includes(modulo.clave)}
                  disabled={modulo.esCore}
                  onChange={() => toggleModulo(modulo.clave)}
                  className="rounded bg-transparent border-white/20 text-[var(--lg-primary-fixed-dim)] focus:ring-[var(--lg-primary-fixed-dim)]"
                />
                <span className="text-sm text-[var(--lg-on-surface)]">{modulo.etiqueta}</span>
              </label>
            ))}
          </div>
        </GlassField>

        {form.tipo === 'programa' &&
          (conFichas ? (
            <GlassField label="Formato de las fichas de campo">
              <select
                value={form.presetFicha}
                onChange={(e) => setForm((p) => ({ ...p, presetFicha: e.target.value }))}
                className={claseSelect}
                required
              >
                <option value="" disabled className={claseOpcion}>
                  Elige un preset…
                </option>
                {presets.map((p) => (
                  <option key={p.clave} value={p.clave} className={claseOpcion}>
                    {p.etiqueta}
                  </option>
                ))}
              </select>
              {presetElegido && (
                <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
                  {presetElegido.programaBase
                    ? `Copia agentes, tipos de equipo y catálogos de ${presetElegido.programaBase}.`
                    : 'Este preset no tiene programa base: el proyecto nace sin catálogos.'}
                  {presetElegido.firmaFinal ? ' Incluye firma final del aprobador.' : ''}
                </p>
              )}
            </GlassField>
          ) : (
            <p className="text-xs text-[var(--lg-on-surface-variant)]">
              Sin Fichas de campo el proyecto no exporta fichas ni usa agentes de higiene, así que no lleva formato
              PDF/Excel. Si lo marcas, te pedirá elegirlo.
            </p>
          ))}

        {error && (
          <p className="text-sm text-[var(--lg-error,#ffb4ab)] bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <GlassButton type="submit" className="w-full" disabled={saving}>
          {saving ? 'Creando…' : 'Crear proyecto'}
        </GlassButton>
      </form>
    </GlassModal>
  );
}
