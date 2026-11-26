// Catálogo de agentes de higiene de Cerro Verde.
// Es DISTINTO al de San Martín: comparten algunos agentes (Dosimetría,
// Sonometría, Iluminación, Vibración, H. Metálicos) pero Cerro Verde suma
// otros propios (Polvo, Arsénico, Plomo, Neblina Ácida, Metales Pesados,
// Gases VOC / Blackline). Por ahora este catálogo alimenta solo el SELECTOR
// de la ficha de campo; el formulario de cada agente se construirá luego,
// iterando agente por agente.
export interface AgentePlantillaExcel {
  /** Slug estable, usado en rutas y estado (no cambiar a la ligera). */
  id: string;
  nombre: string;
  /** Nombre del ícono de Material Symbols (la fuente ya se carga en el layout). */
  icono: string;
  /** Acento del ícono, en la paleta cálida de Cerro Verde. */
  color: string;
  /** Descripción corta mostrada como tooltip en el selector. */
  descripcion: string;
}

export const AGENTES_PLANTILLA_EXCEL: AgentePlantillaExcel[] = [
  { id: 'dosimetria', nombre: 'Dosimetría', icono: 'graphic_eq', color: '#f59e0b', descripcion: 'Exposición personal al ruido' },
  { id: 'vibracion', nombre: 'Vibración', icono: 'vibration', color: '#f97316', descripcion: 'Vibración mano-brazo y cuerpo completo' },
  { id: 'polvo', nombre: 'Polvo Respirable y Sílice', icono: 'grain', color: '#d97706', descripcion: 'Partículas respirables e inhalables' },
  { id: 'arsenico', nombre: 'Arsénico', icono: 'science', color: '#eab308', descripcion: 'Monitoreo de arsénico en aire' },
  { id: 'humos-metalicos', nombre: 'H. Metálicos', icono: 'local_fire_department', color: '#ea580c', descripcion: 'Humos metálicos de soldadura' },
  { id: 'plomo', nombre: 'Plomo', icono: 'colorize', color: '#ca8a04', descripcion: 'Monitoreo de plomo en aire' },
  { id: 'neblina-acida', nombre: 'Ácido Sulfúrico (Neblinas Ácidas)', icono: 'foggy', color: '#f59e0b', descripcion: 'Neblina de ácido sulfúrico' },
  { id: 'metales-pesados', nombre: 'Metales Pesados', icono: 'scatter_plot', color: '#b45309', descripcion: 'Metales pesados en aire' },
  { id: 'gases-voc', nombre: 'Gases VOC', icono: 'air', color: '#f97316', descripcion: 'Compuestos orgánicos volátiles' },
  { id: 'gases-voc-blackline', nombre: 'Gases VOC Blackline', icono: 'sensors', color: '#78350f', descripcion: 'VOC con equipos Blackline' },
  { id: 'gases-so2-h2s', nombre: 'Gases SO2 y H2S', icono: 'masks', color: '#0e7490', descripcion: 'Dióxido de azufre y ácido sulfhídrico' },
  { id: 'acido-inorganico-volatil', nombre: 'Ácido Inorgánico Volátil', icono: 'science', color: '#a16207', descripcion: 'Ácidos clorhídrico, bromhídrico y nítrico' },
  { id: 'iluminacion', nombre: 'Iluminación', icono: 'lightbulb', color: '#eab308', descripcion: 'Niveles de iluminación por área' },
  { id: 'sonometria', nombre: 'Sonometría', icono: 'volume_up', color: '#d97706', descripcion: 'Medición por fuente o máquina' },
];

/** Agentes con formulario de campo ya habilitado. */
export const AGENTES_PLANTILLA_HABILITADOS = new Set([
  'dosimetria',
  'vibracion',
  'polvo',
  'arsenico',
  'humos-metalicos',
  'plomo',
  'neblina-acida',
  'metales-pesados',
  'gases-voc',
  'gases-voc-blackline',
  'gases-so2-h2s',
  'acido-inorganico-volatil',
  'iluminacion',
  'sonometria',
]);

/**
 * Agentes cuyo formulario ya consume los valores del paso previo
 * "Condiciones ambientales" (ver `CondicionesAmbientalesModal.tsx`,
 * disparado desde `nueva-ficha/page.tsx` al pulsar "Continuar"). Solo estos
 * agentes muestran ese paso — el resto sigue navegando directo al
 * formulario, tal cual antes, hasta que su propia pantalla se conecte a los
 * valores (agrégalo aquí recién en ese momento, no antes: mostrar el paso
 * sin que el formulario lo use se sentiría como un dato que se pide y luego
 * desaparece).
 */
export const AGENTES_CON_CONDICIONES_AMBIENTALES = new Set([
  'dosimetria',
  'vibracion',
  'polvo',
  'arsenico',
  'humos-metalicos',
  'plomo',
  'neblina-acida',
  'metales-pesados',
  'gases-so2-h2s',
  'acido-inorganico-volatil',
  'iluminacion',
  'sonometria',
]);
