'use client';

import { useCallback, useEffect, useMemo, useRef, useState, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconFileTypePdf, IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { AGENTES_CERRO_VERDE } from '../cerro-verde-agentes';

const CV_ACCENT = 'rgb(255, 225, 108)';

const inputCls =
  'w-full rounded-lg bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-10 text-[13px] text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors placeholder:text-[var(--lg-on-surface-variant)] disabled:opacity-60';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full rounded-lg bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 py-2 text-[13px] text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors resize-y';
const fileCls =
  'w-full rounded-lg bg-[var(--lg-surface-container)] border border-dashed border-[var(--lg-overlay-border-strong)] px-3 py-2 text-[12px] text-[var(--lg-on-surface-variant)] file:mr-3 file:rounded-lg file:border-0 file:bg-[rgba(255,225,108,0.14)] file:px-3 file:py-1.5 file:text-[12px] file:font-medium file:text-[var(--lg-on-surface)]';
const labelCls = 'block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--lg-on-surface-variant)] mb-1.5';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-4 h-10 text-[13px] font-medium text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-xl px-4 h-10 text-[13px] font-semibold text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

// ── Catálogos fijos de la especificación (Metales Pesados) ────────────────

const JORNADA_OPTS = ['Día', 'Noche'];
const REGIMEN_OPTS = ['14x7', '10x10', '5x2', '4x3', 'Otro'];
const CLIMA_OPTS = ['Soleado', 'Nublado', 'Lluvioso', 'Ventoso'];
const TIPO_PROTECTOR_OPTS = ['Descartable', 'Silicona media cara', 'Full Face', 'No Aplica'];
const MARCA_MODELO_PROTECTOR_OPTS = [
  '3M / 8511',
  '3M / 8576',
  '3M / 8577',
  '3M / 7502',
  '3M / 6300',
  '3M / 6800',
  'No Aplica',
];
const FILTROS_USADOS_OPTS = [
  '3M / 6003',
  '3M / 6003 con 3M / 7093',
  '3M / 2097',
  '3M / 7093',
  '3M / 6003 con paños retenedores de partículas',
  '3M / 2078',
  'No Aplica',
];
const BOMBA_OPTS = ['XR 5000', 'AirChek Touch', 'Otro'];
const CALIBRADOR_OPTS = [
  'SKC / Chek - mate/22553582',
  'Mesa Labs / Defender 520-M / 164815',
  'SKC / Chek - mate/16537682',
  'SKC / Chek - mate/22553582 con rotámetro',
  'SKC / Chek - mate/16537682 con rotámetro',
];
const METODOLOGIA_OPTS = ['NIOSH 7303', 'NIOSH 7082', 'Otro'];
const MEDIO_MUESTREO_OPTS = [
  'Cassette with cellulose ester membrane filter 0.8 μm pore size, 37 mm diameter',
  'Otro',
];
const CICLON_OPTS = ['No Aplica', 'SKC Aluminum Cyclone', 'Otro'];
const PERIODO_EVALUACION_OPTS = ['Tiempo Completo', 'Tiempo Parcial'];
const ESTATUS_OPERACION_OPTS = ['Capacidad Total', 'Capacidad Parcial', 'Mantenimiento', 'Parada', 'Construcción'];
const ESTRATEGIA_MUESTREO_OPTS = ['Típica', 'Peor de los casos', 'Queja', 'Conformidad'];
const ESTADO_EQUIPO_OPTS = [
  'Estado del sello de puerta',
  'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación',
  'Estado de láminas',
  'Colectores de Polvo',
  'Aspersores de Agua en Fajas',
  'Chancadora con paneles acústicos (CR-01)',
  'Presurizador de aire',
  'Gomas en puertas y ventanas',
  'Doble puerta',
  'Aire acondicionado',
  'Aspersores de Agua en Dump Pocket',
  'Campanas como Sistema de extracción',
  'En el sector 5 - sistema de extracción para polvo',
  'Mangas de extracción de polvo',
  'Caja acústica para equipos de rotapeo',
  'Uso de reactivo tenso activo, FC-1100',
  'Esfera de polipropileno sobre las celdas',
  'Mantas Nomad',
  'Uso de adaptador silenciador en pistola',
  'Uso de máscara Full Face con PAPR',
  'Uso de pistola para sopleteo marca Silver',
  'Uso de panel view',
  'Cámara de corte',
];
const ESTADO_EQUIPO_ETIQUETAS = [
  'Estado del sello de puerta',
  'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación',
  'Estado de láminas',
];
const DETALLES_ADICIONALES_OPTS = ['Verificado visualmente por Monitorista', 'Indicado por el Operador'];
const SUPERVISORES_RESPONSABLES = [
  'Christopher Begazo',
  'Jeysson Solís',
  'Victor Quiñones',
  'Marjorie Costa',
  'Daniel Otazú',
  'Andreina Cornejo',
  'Henry Cerpa',
  'Ronald Cornejo',
  'Paolo Linares',
];

// ── Tipos ────────────────────────────────────────────────────────────────

interface ProyectoCV {
  id: string;
  codigo: string | null;
  nombre: string;
}
interface AgenteApi {
  id: string;
  nombre: string;
}
interface RosterPersonalCV {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  area: string | null;
}
interface MuestreoRow {
  horaInicio: string;
  horaFin: string;
  codigoFiltro: string;
  descripcionActividades: string;
  observaciones: string;
}
interface EstadoEquipoFila {
  campo: string;
  bueno: boolean;
  deficiente: boolean;
  detalles: string;
}
interface FotoDinamica {
  id: string;
  file: File | null;
  previewUrl: string | null;
  descripcion: string;
}

function nuevaFotoDinamica(): FotoDinamica {
  return { id: crypto.randomUUID(), file: null, previewUrl: null, descripcion: '' };
}

const MUESTREO_VACIO: MuestreoRow = {
  horaInicio: '',
  horaFin: '',
  codigoFiltro: '',
  descripcionActividades: '',
  observaciones: '',
};
const ESTADO_EQUIPO_VACIO: EstadoEquipoFila[] = ESTADO_EQUIPO_ETIQUETAS.map(() => ({
  campo: '',
  bueno: false,
  deficiente: false,
  detalles: '',
}));

/** Fecha local de hoy en formato YYYY-MM-DD (para precargar "Fecha de monitoreo"). */
function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

function calcularTiempoTotalMin(horaInicio: string, horaFin: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(horaInicio) || !/^\d{2}:\d{2}$/.test(horaFin)) return null;
  const [hi, mi] = horaInicio.split(':').map(Number);
  const [hf, mf] = horaFin.split(':').map(Number);
  const total = hf * 60 + mf - (hi * 60 + mi);
  return total > 0 ? total : null;
}

function numOrUndef(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

function Field({
  label,
  required,
  className,
  children,
}: {
  label: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className={labelCls}>
        {label}
        {required && <span className="text-red-400"> *</span>}
      </label>
      {children}
    </div>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="glass-card rounded-2xl p-6 flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">{title}</h2>
        {subtitle && <p className="text-[12px] text-[var(--lg-on-surface-variant)] mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

/** Buscador de colaborador por "Apellido Nombre" (o DNI) con autocompletado de DNI/Puesto/Área. */
function ColaboradorBuscador({
  roster,
  nombre,
  onNombreChange,
  onSeleccionar,
  onLimpiar,
}: {
  roster: RosterPersonalCV[];
  nombre: string;
  onNombreChange: (valor: string) => void;
  onSeleccionar: (p: RosterPersonalCV) => void;
  onLimpiar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const q = nombre.trim().toLowerCase();
  const sugerencias = q
    ? roster
        .filter((p) => {
          const completo = `${p.apellidos} ${p.nombres}`.toLowerCase();
          return (
            completo.includes(q) ||
            p.apellidos.toLowerCase().includes(q) ||
            p.nombres.toLowerCase().includes(q) ||
            p.dni.includes(q)
          );
        })
        .slice(0, 10)
    : [];

  return (
    <div ref={ref} className="relative">
      <input
        className={inputCls}
        placeholder="Apellido Nombre"
        value={nombre}
        onChange={(e) => {
          onNombreChange(e.target.value);
          onLimpiar();
          setAbierto(true);
        }}
        onFocus={() => {
          if (sugerencias.length > 0) setAbierto(true);
        }}
      />
      {abierto && sugerencias.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] shadow-lg z-50">
          {sugerencias.map((p) => (
            <button
              key={p.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onSeleccionar(p);
                setAbierto(false);
              }}
              className="w-full text-left px-3 py-2 text-[12px] hover:bg-[var(--lg-overlay-medium)] border-b border-[var(--lg-overlay-border)] last:border-b-0 transition-colors"
            >
              <div className="font-medium text-[var(--lg-on-surface)]">
                {p.apellidos} {p.nombres}
              </div>
              <div className="text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                DNI: {p.dni} · {p.cargo || '—'} · {p.area || '—'}
              </div>
            </button>
          ))}
        </div>
      )}
      {abierto && q && sugerencias.length === 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 px-3 py-2 text-[11px] text-[var(--lg-on-surface-variant)] bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] rounded-lg z-50">
          No se encontraron resultados
        </div>
      )}
    </div>
  );
}

function MetalesPesadosCerroVerdeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyectoId') ?? '';

  const agenteInfo = useMemo(() => AGENTES_CERRO_VERDE.find((a) => a.id === 'metales-pesados'), []);

  const [proyecto, setProyecto] = useState<ProyectoCV | null>(null);
  const [agentes, setAgentes] = useState<AgenteApi[]>([]);
  const [cargando, setCargando] = useState(() => !!proyectoIdParam);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<'borrador' | 'generar' | null>(null);

  // Tipo de monitoreo
  const [tipoOcupacional, setTipoOcupacional] = useState(false);
  const [tipoAmbiental, setTipoAmbiental] = useState(false);
  const [codigoMetalesPesados, setCodigoMetalesPesados] = useState('');

  // Datos del puesto y personal evaluado
  const [roster, setRoster] = useState<RosterPersonalCV[]>([]);
  const [personalId, setPersonalId] = useState('');
  const [superintendencia, setSuperintendencia] = useState('');
  const [supervisor, setSupervisor] = useState('');
  const [numeroEquipo, setNumeroEquipo] = useState('');
  const [seg, setSeg] = useState('');
  const [nombreColaborador, setNombreColaborador] = useState('');
  const [dniColaborador, setDniColaborador] = useState('');
  const [puestoEvaluado, setPuestoEvaluado] = useState('');
  const [areaEvaluado, setAreaEvaluado] = useState('');
  const [fechaCampo, setFechaCampo] = useState(() => fechaHoyLocal());
  const [jornadaLaboral, setJornadaLaboral] = useState('');
  const [regimen, setRegimen] = useState('');

  const limpiarColaborador = useCallback(() => {
    setPersonalId('');
    setDniColaborador('');
    setPuestoEvaluado('');
    setAreaEvaluado('');
  }, []);

  const seleccionarColaborador = useCallback((p: RosterPersonalCV) => {
    setNombreColaborador(`${p.apellidos} ${p.nombres}`.trim());
    setDniColaborador(p.dni);
    setPuestoEvaluado(p.cargo ?? '');
    setAreaEvaluado(p.area ?? '');
    setPersonalId(p.id);
  }, []);

  // Registro fotográfico estático
  const [fotoRegistro1, setFotoRegistro1] = useState<File | null>(null);
  const [fotoRegistro2, setFotoRegistro2] = useState<File | null>(null);

  // Condiciones ambientales
  const [temperatura, setTemperatura] = useState('');
  const [presion, setPresion] = useState('');
  const [humedad, setHumedad] = useState('');
  const [clima, setClima] = useState('');

  // Descripción de uso del protector respiratorio
  const [tipoProtector, setTipoProtector] = useState('');
  const [marcaModeloProtector, setMarcaModeloProtector] = useState('');
  const [filtrosUsados, setFiltrosUsados] = useState('');

  // Información técnica (valores por defecto de la especificación de Metales Pesados)
  const [bombaModelo, setBombaModelo] = useState('XR 5000');
  const [numeroSerieBomba, setNumeroSerieBomba] = useState('');
  const [calibrador, setCalibrador] = useState('');
  const [ciclon, setCiclon] = useState('No Aplica');
  const [metodologiaMuestreo, setMetodologiaMuestreo] = useState('NIOSH 7303');
  const [medioMuestreo, setMedioMuestreo] = useState(MEDIO_MUESTREO_OPTS[0]);
  const [flujoEvaluacion, setFlujoEvaluacion] = useState('2');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('Tiempo Completo');
  const [estatusOperacion, setEstatusOperacion] = useState('Capacidad Total');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('Típica');
  const [estrategiaEvaluacion, setEstrategiaEvaluacion] = useState('');
  const [leo, setLeo] = useState('');
  const [precalibracion, setPrecalibracion] = useState('');
  const [fotoPrecalibracion, setFotoPrecalibracion] = useState<File | null>(null);
  const [postcalibracion, setPostcalibracion] = useState('');
  const [fotoPostcalibracion, setFotoPostcalibracion] = useState<File | null>(null);
  const [tasaFlujoCol2, setTasaFlujoCol2] = useState('');

  // Resultados de evaluación
  const [muestreo, setMuestreo] = useState<MuestreoRow[]>([{ ...MUESTREO_VACIO }]);
  const setMuestreoCampo = (idx: number, key: keyof MuestreoRow, value: string) =>
    setMuestreo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const addMuestreo = () => setMuestreo((prev) => [...prev, { ...MUESTREO_VACIO }]);
  const removeMuestreo = (idx: number) =>
    setMuestreo((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  // Tiempo total = suma de los tiempos de cada cassette; Volumen de aire = tiempo × flujo.
  const tiempoTotalMinCalc = useMemo(() => {
    const total = muestreo.reduce((acc, m) => acc + (calcularTiempoTotalMin(m.horaInicio, m.horaFin) ?? 0), 0);
    return total > 0 ? total : null;
  }, [muestreo]);
  const volumenAireCalc = useMemo(() => {
    const flujo = Number(flujoEvaluacion);
    if (tiempoTotalMinCalc == null || Number.isNaN(flujo) || flujo <= 0) return null;
    return Math.round(tiempoTotalMinCalc * flujo * 100) / 100;
  }, [tiempoTotalMinCalc, flujoEvaluacion]);

  const [fuentesExposicion, setFuentesExposicion] = useState('');
  const [actividadMayorInfluencia, setActividadMayorInfluencia] = useState('');
  const [fuenteExposicionAsociada, setFuenteExposicionAsociada] = useState('');
  const [consideracion1, setConsideracion1] = useState('');
  const [consideracion2, setConsideracion2] = useState('');
  const [consideracion3, setConsideracion3] = useState('');
  const [consideracion4, setConsideracion4] = useState('');

  // Estado del equipo (línea amarilla o pesado)
  const [estadoEquipo, setEstadoEquipo] = useState<EstadoEquipoFila[]>(ESTADO_EQUIPO_VACIO);
  const setEstadoEquipoCampo = (idx: number, key: keyof EstadoEquipoFila, value: string | boolean) => {
    setEstadoEquipo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  };
  const [otrosEquipo, setOtrosEquipo] = useState('');
  const [zonasTrabajo, setZonasTrabajo] = useState('');
  const [comentariosAdicionales, setComentariosAdicionales] = useState('');

  // Registro fotográfico dinámico — Ambiente de trabajo (4 slots)
  const [photoFields, setPhotoFields] = useState<FotoDinamica[]>(() => [
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
  ]);
  const cantidadImagenes = useMemo(() => photoFields.filter((f) => f.file).length, [photoFields]);

  const addPhotoField = () => setPhotoFields((prev) => [...prev, nuevaFotoDinamica()]);
  const removePhotoField = (id: string) =>
    setPhotoFields((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  const setPhotoFieldFile = (id: string, file: File | null) =>
    setPhotoFields((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
        return { ...f, file, previewUrl: file ? URL.createObjectURL(file) : null };
      }),
    );
  const setPhotoFieldDescripcion = (id: string, descripcion: string) =>
    setPhotoFields((prev) => prev.map((f) => (f.id === id ? { ...f, descripcion } : f)));

  // Pie de formulario
  const [responsableEvaluacion, setResponsableEvaluacion] = useState('');
  const [supervisorResponsable, setSupervisorResponsable] = useState('');

  useEffect(() => {
    let activo = true;
    if (!proyectoIdParam) {
      return;
    }
    void (async () => {
      try {
        const [proyectos, agentesData, personalProyecto] = await Promise.all([
          apiFetch<ProyectoCV[]>('/monitoreo/proyectos?programa=CV'),
          apiFetch<AgenteApi[]>('/monitoreo/agentes'),
          apiFetch<RosterPersonalCV[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
        ]);
        if (!activo) return;
        setProyecto(proyectos.find((p) => p.id === proyectoIdParam) ?? null);
        setAgentes(agentesData);
        setRoster(personalProyecto);
      } catch (e) {
        if (activo) setError(getErrorMessage(e, 'No se pudo cargar el contexto del formulario.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, [proyectoIdParam]);

  const volver = () => {
    router.push(`/inicioCV/nueva-ficha${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`);
  };

  const subirFotos = async (fichaId: string) => {
    const pendientes: { file: File }[] = [];
    if (fotoRegistro1) pendientes.push({ file: fotoRegistro1 });
    if (fotoRegistro2) pendientes.push({ file: fotoRegistro2 });
    if (fotoPrecalibracion) pendientes.push({ file: fotoPrecalibracion });
    if (fotoPostcalibracion) pendientes.push({ file: fotoPostcalibracion });
    for (const f of photoFields) {
      if (f.file) pendientes.push({ file: f.file });
    }
    for (const { file } of pendientes) {
      const form = new FormData();
      form.append('foto', file);
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos`, { method: 'POST', body: form, isFormData: true });
    }
  };

  const guardar = async (accion: 'borrador' | 'generar') => {
    if (!proyecto) {
      setError('Falta el proyecto. Vuelva a seleccionarlo.');
      return;
    }
    const agente = agentes.find((a) => a.nombre === 'Metales Pesados');
    if (!agente) {
      setError('No se encontró el agente "Metales Pesados". Vuelva a intentarlo.');
      return;
    }

    setError(null);
    setExito(null);
    setGuardando(accion);
    try {
      const primeraMuestra = muestreo[0];
      const horaInicio = primeraMuestra?.horaInicio ?? '';
      const horaFin = primeraMuestra?.horaFin ?? '';

      const datosAgente = {
        tipoMonitoreo: {
          ocupacional: tipoOcupacional,
          ambiental: tipoAmbiental,
        },
        codigoMetalesPesados,
        superintendencia,
        supervisor,
        numeroEquipo,
        seg,
        jornadaLaboral,
        regimen,
        condicionesAmbientales: {
          temperatura: numOrUndef(temperatura),
          presion: numOrUndef(presion),
          humedad: numOrUndef(humedad),
          clima,
        },
        protectorRespiratorio: {
          tipo: tipoProtector,
          marcaModelo: marcaModeloProtector,
          filtrosUsados,
        },
        informacionTecnica: {
          bombaModelo,
          numeroSerieBomba,
          calibrador,
          ciclon,
          metodologiaMuestreo,
          medioMuestreo,
          flujoEvaluacion: numOrUndef(flujoEvaluacion),
          periodoEvaluacion,
          estatusOperacion,
          estrategiaMuestreo,
          estrategiaEvaluacion,
          leo,
          precalibracion: numOrUndef(precalibracion),
          postcalibracion: numOrUndef(postcalibracion),
          tasaFlujoCol2: numOrUndef(tasaFlujoCol2),
        },
        resultadosEvaluacion: {
          muestreo: muestreo
            .filter((m) => m.codigoFiltro.trim() || m.descripcionActividades.trim() || m.observaciones.trim())
            .map((m) => ({
              ...m,
              tiempoTotalMin: calcularTiempoTotalMin(m.horaInicio, m.horaFin),
            })),
          fuentesExposicion,
          tiempoTotalMin: tiempoTotalMinCalc ?? undefined,
          volumenAire: volumenAireCalc ?? undefined,
          actividadMayorInfluencia,
          fuenteExposicionAsociada,
          consideracionesAdicionales: [consideracion1, consideracion2, consideracion3, consideracion4],
          estadoEquipo,
          otrosEquipo,
          zonasTrabajo,
          comentariosAdicionales,
        },
        responsableEvaluacion,
        supervisorResponsable,
        cantidadImagenesRegistro: cantidadImagenes,
      };

      const dto = {
        accion,
        proyectoId: proyecto.id,
        personalId: personalId || undefined,
        agenteId: agente.id,
        fechaCampo,
        horaInicio,
        horaFin,
        dniEvaluado: dniColaborador || undefined,
        nombreEvaluado: nombreColaborador || undefined,
        puestoEvaluado: puestoEvaluado || undefined,
        areaEvaluado: areaEvaluado || superintendencia || undefined,
        datosAgente,
      };

      const res = await apiFetch<{ fichaId: string }>('/monitoreo/fichas/polvo', {
        method: 'POST',
        body: dto,
      });

      await subirFotos(res.fichaId);

      setExito(accion === 'generar' ? 'Ficha guardada y reporte generado.' : 'Borrador guardado.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la ficha.'));
    } finally {
      setGuardando(null);
    }
  };

  if (cargando) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <div className="h-24 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
      </div>
    );
  }

  if (!proyectoIdParam || !proyecto) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <section className="glass-card rounded-2xl p-6 flex flex-col items-start gap-3">
          <p className="text-sm text-[var(--lg-on-surface)]">
            No se encontró el proyecto para esta ficha. Vuelva a seleccionarlo.
          </p>
          <button type="button" onClick={volver} className={btnSecondary}>
            <IconArrowLeft size={16} /> Volver a Fichas de campo
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] flex flex-col gap-6">
      <div className="relative">
        <button
          type="button"
          onClick={volver}
          className={`${btnSecondary} absolute right-full top-1/2 -translate-y-1/2 mr-3 -translate-x-16 md:-translate-x-10`}
        >
          <IconArrowLeft size={16} /> Volver
        </button>

        {/* Cabecera de contexto */}
        <section className="glass-card rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap w-full">
          <div className="flex items-center gap-3">
            <span
              className="flex h-11 w-11 items-center justify-center rounded-xl"
              style={{
                backgroundColor: `${agenteInfo?.color ?? '#b45309'}22`,
                color: agenteInfo?.color ?? '#b45309',
                border: `1px solid ${agenteInfo?.color ?? '#b45309'}55`,
              }}
            >
              <span className="material-symbols-outlined">{agenteInfo?.icono ?? 'scatter_plot'}</span>
            </span>
            <div>
              <p className="text-sm font-semibold text-[var(--lg-on-surface)]">Registro de Monitoreo - Metales Pesados</p>
              <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
                {proyecto.codigo ? `${proyecto.codigo} — ${proyecto.nombre}` : proyecto.nombre}
              </p>
            </div>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: CV_ACCENT, background: 'rgba(255, 225, 108, 0.10)', border: '1px solid rgba(255, 225, 108, 0.25)' }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: CV_ACCENT }} />
            Metales Pesados — {proyecto.nombre}
          </span>
        </section>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}
      {exito && (
        <div
          className="rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: 'rgba(255,225,108,0.4)', background: 'rgba(255,225,108,0.08)', color: 'var(--lg-on-surface)' }}
        >
          {exito}
        </div>
      )}

      {/* Tipo de monitoreo y código */}
      <Section title="Tipo de monitoreo y código">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Tipo de monitoreo">
            <div className="flex items-center gap-5 h-10">
              <label className="flex items-center gap-2 text-[13px] text-[var(--lg-on-surface)]">
                <input type="checkbox" checked={tipoOcupacional} onChange={(e) => setTipoOcupacional(e.target.checked)} />
                Ocupacional
              </label>
              <label className="flex items-center gap-2 text-[13px] text-[var(--lg-on-surface)]">
                <input type="checkbox" checked={tipoAmbiental} onChange={(e) => setTipoAmbiental(e.target.checked)} />
                Ambiental
              </label>
            </div>
          </Field>
          <Field label="Código Metales Pesados">
            <input className={inputCls} value={codigoMetalesPesados} onChange={(e) => setCodigoMetalesPesados(e.target.value)} />
          </Field>
        </div>
      </Section>

      {/* Datos del puesto y personal evaluado + Registro fotográfico + Condiciones ambientales (bloque único, 3 columnas) */}
      <section className="glass-card rounded-2xl p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 w-full">
        {/* Columna 1: Datos del puesto y personal evaluado */}
        <div className="flex flex-col gap-4">
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Datos del puesto y personal evaluado</h2>
          <Field label="Nombre del colaborador" required>
            <ColaboradorBuscador
              roster={roster}
              nombre={nombreColaborador}
              onNombreChange={setNombreColaborador}
              onSeleccionar={seleccionarColaborador}
              onLimpiar={limpiarColaborador}
            />
          </Field>
          <Field label="Registro (DNI)">
            <input className={inputCls} value={dniColaborador} disabled readOnly placeholder="Autocompletado" />
          </Field>
          <Field label="Puesto de trabajo (Posición SAP)">
            <input className={inputCls} value={puestoEvaluado} disabled readOnly placeholder="Autocompletado" />
          </Field>
          <Field label="Área">
            <input className={inputCls} value={areaEvaluado} disabled readOnly placeholder="Autocompletado" />
          </Field>
          <Field label="Superintendencia">
            <input className={inputCls} value={superintendencia} onChange={(e) => setSuperintendencia(e.target.value)} />
          </Field>
          <Field label="Supervisor">
            <input className={inputCls} value={supervisor} onChange={(e) => setSupervisor(e.target.value)} />
          </Field>
          <Field label="Número de equipo">
            <input className={inputCls} value={numeroEquipo} onChange={(e) => setNumeroEquipo(e.target.value)} />
          </Field>
          <Field label="SEG">
            <input className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)} />
          </Field>
          <Field label="Fecha de monitoreo" required>
            <input type="date" className={inputCls} value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} />
          </Field>
          <Field label="Jornada laboral">
            <select className={selectCls} value={jornadaLaboral} onChange={(e) => setJornadaLaboral(e.target.value)}>
              <option value="">Seleccione...</option>
              {JORNADA_OPTS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label="Régimen">
            <select className={selectCls} value={regimen} onChange={(e) => setRegimen(e.target.value)}>
              <option value="">Seleccione...</option>
              {REGIMEN_OPTS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* Columna 2: Registro fotográfico */}
        <div className="flex flex-col gap-4">
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Registro fotográfico</h2>
          <Field label="Fotografía 1">
            <input type="file" accept="image/*" className={fileCls} onChange={(e) => setFotoRegistro1(e.target.files?.[0] ?? null)} />
          </Field>
          <Field label="Fotografía 2">
            <input type="file" accept="image/*" className={fileCls} onChange={(e) => setFotoRegistro2(e.target.files?.[0] ?? null)} />
          </Field>
        </div>

        {/* Columna 3: Condiciones ambientales + Descripción de uso del protector respiratorio */}
        <div className="flex flex-col gap-4">
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Condiciones ambientales</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Temperatura (°C)">
              <input type="number" step="0.1" className={inputCls} value={temperatura} onChange={(e) => setTemperatura(e.target.value)} />
            </Field>
            <Field label="Presión (mmHg)">
              <input type="number" step="0.1" className={inputCls} value={presion} onChange={(e) => setPresion(e.target.value)} />
            </Field>
            <Field label="Humedad (%)">
              <input type="number" step="0.1" className={inputCls} value={humedad} onChange={(e) => setHumedad(e.target.value)} />
            </Field>
            <Field label="Clima">
              <select className={selectCls} value={clima} onChange={(e) => setClima(e.target.value)}>
                <option value="">Seleccione...</option>
                {CLIMA_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="flex flex-col gap-4 pt-4 border-t border-[var(--lg-overlay-border)]">
            <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Descripción de uso del protector respiratorio</h3>
            <Field label="Tipo">
              <select className={selectCls} value={tipoProtector} onChange={(e) => setTipoProtector(e.target.value)}>
                <option value="">Seleccione...</option>
                {TIPO_PROTECTOR_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Marca y modelo">
              <select className={selectCls} value={marcaModeloProtector} onChange={(e) => setMarcaModeloProtector(e.target.value)}>
                <option value="">Seleccione...</option>
                {MARCA_MODELO_PROTECTOR_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Filtros usados">
              <select className={selectCls} value={filtrosUsados} onChange={(e) => setFiltrosUsados(e.target.value)}>
                <option value="">Seleccione...</option>
                {FILTROS_USADOS_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </section>

      {/* Información técnica (bloque único, 3 columnas: datos técnicos / tasa de flujo
          precal.+postcal. / tasa de flujo independiente) */}
      <section className="glass-card rounded-2xl p-8 grid grid-cols-1 lg:grid-cols-[2fr_1fr_1fr] gap-10 w-full">
        {/* Columna izquierda: datos técnicos del equipo y estrategia de evaluación */}
        <div className="flex flex-col gap-5 min-w-0">
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Información técnica</h2>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Field label="Bomba usada (modelo)">
              <select className={selectCls} value={bombaModelo} onChange={(e) => setBombaModelo(e.target.value)}>
                <option value="">Seleccione...</option>
                {BOMBA_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Número de serie">
              <input className={inputCls} value={numeroSerieBomba} onChange={(e) => setNumeroSerieBomba(e.target.value)} />
            </Field>
            <Field label="Modelo y número de serie del calibrador" className="sm:col-span-2">
              <select className={selectCls} value={calibrador} onChange={(e) => setCalibrador(e.target.value)}>
                <option value="">Seleccione...</option>
                {CALIBRADOR_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>

            <Field label="Metodología de muestreo" className="flex flex-col h-full">
              <select className={`${selectCls} mt-auto`} value={metodologiaMuestreo} onChange={(e) => setMetodologiaMuestreo(e.target.value)}>
                <option value="">Seleccione...</option>
                {METODOLOGIA_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Medio de muestreo" className="flex flex-col h-full">
              <select className={`${selectCls} mt-auto`} value={medioMuestreo} onChange={(e) => setMedioMuestreo(e.target.value)}>
                <option value="">Seleccione...</option>
                {MEDIO_MUESTREO_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Ciclón" className="flex flex-col h-full">
              <select className={`${selectCls} mt-auto`} value={ciclon} onChange={(e) => setCiclon(e.target.value)}>
                <option value="">Seleccione...</option>
                {CICLON_OPTS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Flujo de evaluación (L/min)" className="flex flex-col h-full">
              <input type="number" step="0.01" className={`${inputCls} mt-auto`} value={flujoEvaluacion} onChange={(e) => setFlujoEvaluacion(e.target.value)} />
            </Field>

            <div className="sm:col-span-3 flex flex-col gap-3 pt-2 border-t border-[var(--lg-overlay-border)]">
              <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Estrategia de evaluación</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Periodo de evaluación">
                  <select className={selectCls} value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {PERIODO_EVALUACION_OPTS.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Estatus de la operación">
                  <select className={selectCls} value={estatusOperacion} onChange={(e) => setEstatusOperacion(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {ESTATUS_OPERACION_OPTS.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Estrategia de muestreo">
                  <select className={selectCls} value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {ESTRATEGIA_MUESTREO_OPTS.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Estrategia de evaluación (detalle)">
                <textarea
                  className={textareaCls}
                  rows={2}
                  value={estrategiaEvaluacion}
                  onChange={(e) => setEstrategiaEvaluacion(e.target.value)}
                />
              </Field>
            </div>
            <Field
              label="* L.E.O. (mg/m3)"
              className="flex flex-col h-full pt-2 border-t border-[var(--lg-overlay-border)]"
            >
              <input
                type="number"
                step="0.01"
                className={`${inputCls} mt-auto`}
                value={leo}
                onChange={(e) => setLeo(e.target.value)}
              />
            </Field>
          </div>
        </div>

        {/* Columna centro: Tasa de flujo (L/min) — Precalibración + Postcalibración */}
        <div className="flex flex-col gap-5">
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Tasa de flujo (L/min)</h2>

          <div className="flex flex-col gap-3">
            <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Precalibración</h3>
            <Field label="Precalibración">
              <input type="number" step="0.01" className={inputCls} placeholder="0.00" value={precalibracion} onChange={(e) => setPrecalibracion(e.target.value)} />
            </Field>
            <Field label="Foto de precalibración">
              <input type="file" accept="image/*" className={fileCls} onChange={(e) => setFotoPrecalibracion(e.target.files?.[0] ?? null)} />
            </Field>
          </div>

          <div className="flex flex-col gap-3 pt-2 border-t border-[var(--lg-overlay-border)]">
            <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Postcalibración</h3>
            <Field label="Postcalibración">
              <input type="number" step="0.01" className={inputCls} placeholder="0.00" value={postcalibracion} onChange={(e) => setPostcalibracion(e.target.value)} />
            </Field>
            <Field label="Foto de postcalibración">
              <input type="file" accept="image/*" className={fileCls} onChange={(e) => setFotoPostcalibracion(e.target.files?.[0] ?? null)} />
            </Field>
          </div>
        </div>

        {/* Columna derecha: Tasa de flujo (L/min) independiente, sin foto asociada */}
        <div className="flex flex-col gap-5">
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Tasa de flujo (L/min)</h2>
          <Field label="Tasa de flujo (L/min)">
            <input type="number" step="0.01" className={inputCls} placeholder="0.00" value={tasaFlujoCol2} onChange={(e) => setTasaFlujoCol2(e.target.value)} />
          </Field>
        </div>
      </section>

      {/* Resultados de evaluación (bloque único, 2 columnas: cassettes+exposición / estado del equipo+consideraciones) */}
      <section className="glass-card rounded-2xl p-8 flex flex-col gap-6 w-full">
        <div>
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Resultados de evaluación</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Columna izquierda: cassettes + fuentes/tiempos de exposición */}
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3">
              {muestreo.map((m, idx) => {
                const tiempoTotal = calcularTiempoTotalMin(m.horaInicio, m.horaFin);
                return (
                  <div key={idx} className="rounded-xl border border-[var(--lg-overlay-border)] p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-[var(--lg-on-surface-variant)]">Cassette {idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => removeMuestreo(idx)}
                        disabled={muestreo.length <= 1}
                        className="inline-flex items-center gap-1 text-[12px] text-red-300 hover:text-red-200 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <IconTrash size={14} /> Eliminar
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <Field label="Hora de inicio">
                        <input type="time" className={inputCls} value={m.horaInicio} onChange={(e) => setMuestreoCampo(idx, 'horaInicio', e.target.value)} />
                      </Field>
                      <Field label="Hora de finalización">
                        <input type="time" className={inputCls} value={m.horaFin} onChange={(e) => setMuestreoCampo(idx, 'horaFin', e.target.value)} />
                      </Field>
                      <Field label="Tiempo total (min)">
                        <input className={inputCls} value={tiempoTotal ?? ''} disabled placeholder="Calculado automáticamente" />
                      </Field>
                      <Field label="Código de filtro">
                        <input className={inputCls} value={m.codigoFiltro} onChange={(e) => setMuestreoCampo(idx, 'codigoFiltro', e.target.value)} />
                      </Field>
                    </div>
                    <Field label="Descripción de actividades">
                      <textarea
                        className={textareaCls}
                        rows={2}
                        value={m.descripcionActividades}
                        onChange={(e) => setMuestreoCampo(idx, 'descripcionActividades', e.target.value)}
                      />
                    </Field>
                    <Field label="Observaciones / Lugar-Área donde realizó las actividades">
                      <textarea
                        className={textareaCls}
                        rows={2}
                        value={m.observaciones}
                        onChange={(e) => setMuestreoCampo(idx, 'observaciones', e.target.value)}
                      />
                    </Field>
                  </div>
                );
              })}
            </div>
            <button type="button" onClick={addMuestreo} className={btnSecondary + ' self-start'}>
              <IconPlus size={16} /> Añadir cassette
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Tiempo total (min.)">
                <input className={inputCls} value={tiempoTotalMinCalc ?? ''} disabled placeholder="Calculado automáticamente" />
              </Field>
              <Field label="Volumen de aire (L)">
                <input className={inputCls} value={volumenAireCalc ?? ''} disabled placeholder="Tiempo total × flujo" />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Actividad de mayor influencia">
                <textarea className={textareaCls} rows={2} value={actividadMayorInfluencia} onChange={(e) => setActividadMayorInfluencia(e.target.value)} />
              </Field>
              <Field label="Fuente de exposición asociada">
                <textarea className={textareaCls} rows={2} value={fuenteExposicionAsociada} onChange={(e) => setFuenteExposicionAsociada(e.target.value)} />
              </Field>
            </div>
          </div>

          {/* Columna derecha: estado del equipo + consideraciones adicionales */}
          <div className="flex flex-col gap-5">
            <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Estado del equipo línea amarilla o pesado</h3>
            <div className="flex flex-col gap-4">
              {ESTADO_EQUIPO_ETIQUETAS.map((etiqueta, idx) => (
                <div key={etiqueta} className="grid grid-cols-1 sm:grid-cols-[1.5fr_auto_auto_1.5fr] gap-4 items-end">
                  <Field label={etiqueta} className="flex flex-col h-full">
                    <select
                      className={`${selectCls} mt-auto`}
                      value={estadoEquipo[idx]?.campo ?? ''}
                      onChange={(e) => setEstadoEquipoCampo(idx, 'campo', e.target.value)}
                    >
                      <option value="">Seleccione...</option>
                      {ESTADO_EQUIPO_OPTS.map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  </Field>
                  <label className="flex items-center gap-2 h-10 text-[13px] text-[var(--lg-on-surface)]">
                    <input
                      type="checkbox"
                      checked={estadoEquipo[idx]?.bueno ?? false}
                      onChange={(e) => setEstadoEquipoCampo(idx, 'bueno', e.target.checked)}
                    />
                    Bueno
                  </label>
                  <label className="flex items-center gap-2 h-10 text-[13px] text-[var(--lg-on-surface)]">
                    <input
                      type="checkbox"
                      checked={estadoEquipo[idx]?.deficiente ?? false}
                      onChange={(e) => setEstadoEquipoCampo(idx, 'deficiente', e.target.checked)}
                    />
                    Deficiente
                  </label>
                  <Field label="Detalles adicionales" className="flex flex-col h-full">
                    <select
                      className={`${selectCls} mt-auto`}
                      value={estadoEquipo[idx]?.detalles ?? ''}
                      onChange={(e) => setEstadoEquipoCampo(idx, 'detalles', e.target.value)}
                    >
                      <option value="">Seleccione...</option>
                      {DETALLES_ADICIONALES_OPTS.map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-4 pt-2 border-t border-[var(--lg-overlay-border)]">
              <Field label="Fuentes de exposición">
                <textarea className={textareaCls} rows={3} value={fuentesExposicion} onChange={(e) => setFuentesExposicion(e.target.value)} />
              </Field>
              <Field label="Otros">
                <input className={inputCls} value={otrosEquipo} onChange={(e) => setOtrosEquipo(e.target.value)} />
              </Field>
              <Field label="Zonas de trabajo">
                <input className={inputCls} value={zonasTrabajo} onChange={(e) => setZonasTrabajo(e.target.value)} />
              </Field>
              <Field label="Comentarios adicionales">
                <textarea className={textareaCls} rows={2} value={comentariosAdicionales} onChange={(e) => setComentariosAdicionales(e.target.value)} />
              </Field>
            </div>

            <div className="flex flex-col gap-3 pt-2 border-t border-[var(--lg-overlay-border)]">
              <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Consideraciones adicionales</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Consideraciones adicionales 1">
                  <input className={inputCls} value={consideracion1} onChange={(e) => setConsideracion1(e.target.value)} />
                </Field>
                <Field label="Consideraciones adicionales 2">
                  <input className={inputCls} value={consideracion2} onChange={(e) => setConsideracion2(e.target.value)} />
                </Field>
                <Field label="Consideraciones adicionales 3">
                  <input className={inputCls} value={consideracion3} onChange={(e) => setConsideracion3(e.target.value)} />
                </Field>
                <Field label="Consideraciones adicionales 4">
                  <input className={inputCls} value={consideracion4} onChange={(e) => setConsideracion4(e.target.value)} />
                </Field>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Registro fotográfico dinámico — Ambiente de trabajo + Responsables */}
      <Section
        title="Registro fotográfico - Ambiente de trabajo"
        subtitle={`Cantidad de imágenes en registro: ${cantidadImagenes}`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {photoFields.map((f, idx) => (
            <div key={f.id} className="rounded-xl border border-[var(--lg-overlay-border)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[var(--lg-on-surface-variant)]">Bloque {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => removePhotoField(f.id)}
                  disabled={photoFields.length <= 1}
                  className="inline-flex items-center gap-1 text-[12px] text-red-300 hover:text-red-200 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <IconTrash size={14} /> Eliminar
                </button>
              </div>
              <input
                type="file"
                accept="image/*"
                className={fileCls}
                onChange={(e) => setPhotoFieldFile(f.id, e.target.files?.[0] ?? null)}
              />
              <input
                className={inputCls}
                placeholder="Descripción de la imagen"
                value={f.descripcion}
                onChange={(e) => setPhotoFieldDescripcion(f.id, e.target.value)}
              />
            </div>
          ))}
        </div>
        <button type="button" onClick={addPhotoField} className={btnSecondary + ' self-start'}>
          <IconPlus size={16} /> Añadir más campos
        </button>

        <div className="flex flex-col gap-4 pt-4 border-t border-[var(--lg-overlay-border)]">
          <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">Responsables</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Responsable de la evaluación (monitorista)" required>
              <input className={inputCls} value={responsableEvaluacion} onChange={(e) => setResponsableEvaluacion(e.target.value)} />
            </Field>
            <Field label="Supervisor responsable" required>
              <select className={selectCls} value={supervisorResponsable} onChange={(e) => setSupervisorResponsable(e.target.value)}>
                <option value="">Seleccione...</option>
                {SUPERVISORES_RESPONSABLES.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </Section>

      {/* Acciones */}
      <div className="flex items-center justify-end gap-3 pb-10">
        <button type="button" onClick={volver} className={btnSecondary}>
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void guardar('borrador')}
          disabled={guardando !== null}
          className={btnSecondary}
        >
          {guardando === 'borrador' ? 'Guardando...' : 'Guardar borrador'}
        </button>
        <button
          type="button"
          onClick={() => void guardar('generar')}
          disabled={guardando !== null}
          className={btnPrimary}
          style={{ background: CV_ACCENT }}
        >
          <IconFileTypePdf size={16} />
          {guardando === 'generar' ? 'Generando...' : 'Guardar y generar reporte'}
        </button>
      </div>
    </div>
  );
}

export default function MetalesPesadosCerroVerdePage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-4xl h-24 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />}>
      <MetalesPesadosCerroVerdeContent />
    </Suspense>
  );
}
