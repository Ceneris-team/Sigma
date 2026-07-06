// Catálogo de agentes de higiene de Cerro Verde.
// Es DISTINTO al de San Martín: comparten algunos agentes (Dosimetría,
// Sonometría, Iluminación, Vibración, H. Metálicos) pero Cerro Verde suma
// otros propios (Polvo, Arsénico, Plomo, Neblina Ácida, Metales Pesados,
// Gases VOC / Blackline). Por ahora este catálogo alimenta solo el SELECTOR
// de la ficha de campo; el formulario de cada agente se construirá luego,
// iterando agente por agente.
export interface AgenteCerroVerde {
  /** Slug estable, usado en rutas y estado (no cambiar a la ligera). */
  id: string;
  nombre: string;
  /** Nombre del ícono de Material Symbols (la fuente ya se carga en el layout). */
  icono: string;
  /** Acento del ícono, en la paleta cálida de Cerro Verde. */
  color: string;
}

export const AGENTES_CERRO_VERDE: AgenteCerroVerde[] = [
  { id: 'dosimetria', nombre: 'Dosimetría', icono: 'graphic_eq', color: '#f59e0b' },
  { id: 'vibracion', nombre: 'Vibración', icono: 'vibration', color: '#f97316' },
  { id: 'polvo', nombre: 'Polvo', icono: 'grain', color: '#d97706' },
  { id: 'arsenico', nombre: 'Arsénico', icono: 'science', color: '#eab308' },
  { id: 'humos-metalicos', nombre: 'H. Metálicos', icono: 'local_fire_department', color: '#ea580c' },
  { id: 'plomo', nombre: 'Plomo', icono: 'colorize', color: '#ca8a04' },
  { id: 'neblina-acida', nombre: 'Neblina Ácida', icono: 'foggy', color: '#f59e0b' },
  { id: 'metales-pesados', nombre: 'Metales Pesados', icono: 'scatter_plot', color: '#b45309' },
  { id: 'gases-voc', nombre: 'Gases VOC', icono: 'air', color: '#f97316' },
  { id: 'gases-voc-blackline', nombre: 'Gases VOC Blackline', icono: 'sensors', color: '#78350f' },
  { id: 'iluminacion', nombre: 'Iluminación', icono: 'lightbulb', color: '#eab308' },
  { id: 'sonometria', nombre: 'Sonometría', icono: 'volume_up', color: '#d97706' },
];
