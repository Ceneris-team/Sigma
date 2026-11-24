import {
  descargarCadenaDosimetriaExcel,
  descargarCadenaDosimetriaPdf,
  descargarCadenaVibracionPlantillaExcel,
  descargarCadenaVibracionPlantillaPdf,
  descargarCadenaPolvoExcel,
  descargarCadenaPolvoPdf,
  descargarCadenaArsenicoExcel,
  descargarCadenaArsenicoPdf,
  descargarCadenaHumosMetalicosExcel,
  descargarCadenaHumosMetalicosPdf,
  descargarCadenaPlomoExcel,
  descargarCadenaPlomoPdf,
  descargarCadenaNeblinaAcidaExcel,
  descargarCadenaNeblinaAcidaPdf,
  descargarCadenaMetalesPesadosExcel,
  descargarCadenaMetalesPesadosPdf,
  descargarCadenaGasesVocBlacklineExcel,
  descargarCadenaGasesVocBlacklinePdf,
  descargarCadenaGasesVocExcel,
  descargarCadenaGasesVocPdf,
  descargarCadenaGasesSo2H2sExcel,
  descargarCadenaGasesSo2H2sPdf,
  descargarCadenaAcidoInorganicoVolatilExcel,
  descargarCadenaAcidoInorganicoVolatilPdf,
  descargarCadenaIluminacionPlantillaExcel,
  descargarCadenaIluminacionPlantillaPdf,
  descargarCadenaSonometriaPlantillaExcel,
  descargarCadenaSonometriaPlantillaPdf,
  descargarFichaDinamicaExcel,
} from './export.api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { rutaFichaDinamica } from '@/modules/campo/ficha-dinamica';

/**
 * Punto único de traducción "nombre del agente en `agentes_monitoreo`" →
 * pantalla, exports y rutas de Cerro Verde.
 *
 * Antes cada bandeja (Borradores, Por completar, Revisión, Aprobadas,
 * Revisadas, Cadenas por firmar) llevaba su propia copia de este mapeo, y las
 * copias divergieron con consecuencias reales:
 *
 *  - Borradores y "Por completar" comparaban por **nombre exacto** contra
 *    `'Polvo'` y `'Neblina Ácida'`, pero los nombres reales sembrados por la
 *    migración `0058` son `'Polvo Respirable y Sílice'` y
 *    `'Ácido Sulfúrico (Neblinas Ácidas)'` → esas cadenas quedaban fuera de
 *    ambas bandejas, invisibles para el monitorista.
 *  - Sonometría e Iluminación no estaban en ningún mapa pese a tener
 *    formulario habilitado, con el mismo efecto.
 *  - "Por completar" además nunca listó `COV` / `COVs` / `Gases VOC Blackline`.
 *
 * Por eso aquí se compara **normalizando** (minúsculas + sin diacríticos) y por
 * prefijo/inclusión, que es lo que ya hacían bien los archivos de export.
 * Agregar un agente nuevo se hace en un solo lugar: esta tabla.
 */
export interface AgenteCadenaPlantilla {
  /** Slug del formulario en `/espacios/[codigo]/campo/{slug}`. `null` si aún no tiene. */
  slug: string | null;
  /** `true` si el backend ya expone export Excel + PDF para este agente. */
  exportable: boolean;
  /** Predicado sobre el nombre ya normalizado (sin tildes, en minúsculas). */
  coincide: (normalizado: string) => boolean;
}

/** Minúsculas y sin diacríticos, para comparar contra nombres de BD con tildes. */
export function normalizarNombreAgente(nombre: string): string {
  return nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/**
 * Orden importante: se evalúa de arriba abajo y gana la primera coincidencia.
 * "Polvo Respirable y Sílice" tiene que probarse antes que cualquier regla
 * genérica de polvo.
 */
const AGENTES_CADENA_PLANTILLA: AgenteCadenaPlantilla[] = [
  { slug: 'dosimetria', exportable: true, coincide: (n) => n.startsWith('dosimetr') },
  // Vibración se guarda como dos agentes (Mano Brazo / Cuerpo Completo) que
  // comparten la misma pantalla y el mismo formato CEN.VB-01.
  { slug: 'vibracion', exportable: true, coincide: (n) => n.startsWith('vibraci') },
  { slug: 'polvo', exportable: true, coincide: (n) => n.startsWith('polvo') },
  { slug: 'arsenico', exportable: true, coincide: (n) => n.startsWith('arsenico') },
  { slug: 'humos-metalicos', exportable: true, coincide: (n) => n.startsWith('humos metalicos') },
  { slug: 'plomo', exportable: true, coincide: (n) => n.startsWith('plomo') },
  // Nombre real en BD: 'Ácido Sulfúrico (Neblinas Ácidas)'. Se aceptan ambas
  // formas porque el catálogo del selector lo muestra como "Neblina Ácida".
  {
    slug: 'neblina-acida',
    exportable: true,
    coincide: (n) => n.startsWith('acido sulfurico') || n.startsWith('neblina'),
  },
  { slug: 'metales-pesados', exportable: true, coincide: (n) => n.startsWith('metales pesados') },
  // VOC con equipo de lectura directa Blackline: ficha propia, antes que la
  // regla genérica de COV/VOC.
  { slug: 'gases-voc-blackline', exportable: true, coincide: (n) => n.includes('blackline') },
  {
    slug: 'gases-voc',
    exportable: true,
    coincide: (n) => n === 'cov' || n === 'covs' || n.startsWith('gases voc'),
  },
  { slug: 'gases-so2-h2s', exportable: true, coincide: (n) => n.startsWith('gases so2') },
  {
    slug: 'acido-inorganico-volatil',
    exportable: true,
    coincide: (n) => n.startsWith('acido inorganico volatil'),
  },
  { slug: 'iluminacion', exportable: true, coincide: (n) => n.startsWith('iluminaci') },
  { slug: 'sonometria', exportable: true, coincide: (n) => n.startsWith('sonometr') },
];

function resolverAgente(agenteNombre: string): AgenteCadenaPlantilla | undefined {
  const normalizado = normalizarNombreAgente(agenteNombre);
  return AGENTES_CADENA_PLANTILLA.find((a) => a.coincide(normalizado));
}

/** Slug de la pantalla del agente, o `null` si el nombre no es de Cerro Verde. */
export function slugAgentePlantilla(agenteNombre: string): string | null {
  return resolverAgente(agenteNombre)?.slug ?? null;
}

/**
 * `true` si el agente pertenece al catálogo de cadenas de Cerro Verde.
 * HT-43-T04: un agente con formulario diseñado no está en la tabla (no tiene
 * pantalla ni Excel propios), pero su cadena es del espacio igual: se abre en
 * la ficha única y se exporta con el formato genérico.
 */
export function esAgentePlantilla(agenteNombre: string, formularioDisenado = false): boolean {
  return formularioDisenado || resolverAgente(agenteNombre) !== undefined;
}

/** Qué formatos de export existen hoy en el backend para este agente. */
export function formatosExportablesPlantilla(
  agenteNombre: string,
  formularioDisenado = false,
): { excel: boolean; pdf: boolean } {
  // HT-43-T04: la ficha diseñada sale en Excel, el formato del espacio; el
  // guard de preset rechaza el PDF en Cerro Verde.
  if (formularioDisenado) return { excel: true, pdf: false };
  const exportable = resolverAgente(agenteNombre)?.exportable ?? false;
  return { excel: exportable, pdf: exportable };
}

/** Ruta a la pantalla del agente. `modo: 'revision'` la abre en solo lectura. */
export function rutaFichaPlantilla(
  f: {
    agenteNombre: string;
    proyectoId: string;
    fichaId: string;
    /** HT-43-T04: con formulario diseñado se abre la ficha única. */
    formularioDisenado?: boolean;
    agenteId?: string;
  },
  modo?: 'revision',
  /** Cualquier valor no vacío basta para que la pantalla del agente entre en
   *  modo de solo lectura (oculta EDITAR/APROBAR CADENA — ver
   *  `versionHistorica` en cada `page.tsx` de agente): úsalo para un enlace
   *  "Ver" que no debe dejar editar la cadena, como el de un monitorista
   *  mirando su propia cadena ya aprobada en "Revisadas". */
  version?: 'campo' | 'oficina' | 'gabinete',
): string | null {
  // HT-43-T04: la ficha única carga el agente desde la propia ficha, así que
  // basta el `fichaId`; no tiene modo revisión ni versiones propias.
  if (f.formularioDisenado)
    return enEspacio(
      rutaFichaDinamica({ agenteId: f.agenteId ?? '', proyectoId: f.proyectoId, fichaId: f.fichaId }),
    );
  const slug = slugAgentePlantilla(f.agenteNombre);
  if (!slug) return null;
  const params = new URLSearchParams({ proyectoId: f.proyectoId, ficha_id: f.fichaId });
  if (modo) params.set('modo', modo);
  if (version) params.set('version', version);
  return enEspacio(`/campo/${slug}?${params.toString()}`);
}

/**
 * Descarga la cadena en el formato oficial del agente. Reemplaza el `switch`
 * de 8 ramas que estaba copiado en Aprobadas, Revisadas y Cadenas por firmar.
 */
export function descargarCadenaPlantilla(
  fichaId: string,
  agenteNombre: string,
  formato: 'excel' | 'pdf',
  formularioDisenado = false,
): Promise<void> {
  if (formularioDisenado) return descargarFichaDinamicaExcel(fichaId);
  const slug = slugAgentePlantilla(agenteNombre);
  const esExcel = formato === 'excel';
  switch (slug) {
    case 'vibracion':
      return esExcel ? descargarCadenaVibracionPlantillaExcel(fichaId) : descargarCadenaVibracionPlantillaPdf(fichaId);
    case 'polvo':
      return esExcel ? descargarCadenaPolvoExcel(fichaId) : descargarCadenaPolvoPdf(fichaId);
    case 'arsenico':
      return esExcel ? descargarCadenaArsenicoExcel(fichaId) : descargarCadenaArsenicoPdf(fichaId);
    case 'humos-metalicos':
      return esExcel
        ? descargarCadenaHumosMetalicosExcel(fichaId)
        : descargarCadenaHumosMetalicosPdf(fichaId);
    case 'plomo':
      return esExcel ? descargarCadenaPlomoExcel(fichaId) : descargarCadenaPlomoPdf(fichaId);
    case 'neblina-acida':
      return esExcel ? descargarCadenaNeblinaAcidaExcel(fichaId) : descargarCadenaNeblinaAcidaPdf(fichaId);
    case 'metales-pesados':
      return esExcel
        ? descargarCadenaMetalesPesadosExcel(fichaId)
        : descargarCadenaMetalesPesadosPdf(fichaId);
    case 'gases-voc-blackline':
      return esExcel
        ? descargarCadenaGasesVocBlacklineExcel(fichaId)
        : descargarCadenaGasesVocBlacklinePdf(fichaId);
    case 'gases-voc':
      return esExcel ? descargarCadenaGasesVocExcel(fichaId) : descargarCadenaGasesVocPdf(fichaId);
    case 'gases-so2-h2s':
      return esExcel ? descargarCadenaGasesSo2H2sExcel(fichaId) : descargarCadenaGasesSo2H2sPdf(fichaId);
    case 'acido-inorganico-volatil':
      return esExcel
        ? descargarCadenaAcidoInorganicoVolatilExcel(fichaId)
        : descargarCadenaAcidoInorganicoVolatilPdf(fichaId);
    case 'iluminacion':
      return esExcel ? descargarCadenaIluminacionPlantillaExcel(fichaId) : descargarCadenaIluminacionPlantillaPdf(fichaId);
    case 'sonometria':
      return esExcel ? descargarCadenaSonometriaPlantillaExcel(fichaId) : descargarCadenaSonometriaPlantillaPdf(fichaId);
    default:
      // Dosimetría y cualquier agente aún sin export propio caen al formato
      // CEN.DS-01.1, que es el que el backend sirve por defecto.
      return esExcel ? descargarCadenaDosimetriaExcel(fichaId) : descargarCadenaDosimetriaPdf(fichaId);
  }
}

/** Fecha corta es-PE. Tolera cadenas vacías o no parseables. */
export function fmtFechaPlantilla(fecha: string | null): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Fecha + hora es-PE, para sellos de revisión. */
export function fmtFechaHoraPlantilla(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}
