import dosimetria from './dosimetria-1.0.0.schema.json';
import vibracion from './vibracion-1.0.0.schema.json';
import polvo from './polvo-1.0.0.schema.json';
import { compilarAgente } from './motor-esquema';

// Cada documento nuevo requiere otra revisión; no reemplazar contratos publicados.
const documentos = [dosimetria, vibracion, polvo];

export function obtenerEsquemaAgente(agente: string, revision: string) {
  const esquema = documentos.find(
    (e) => e['x-sigma'].agente === agente && e['x-sigma'].revision === revision,
  );
  if (!esquema) throw new Error(`Esquema no soportado: ${agente}@${revision}`);
  return structuredClone(esquema);
}

export function motorAgente(agente: string, revision: string) {
  return compilarAgente(obtenerEsquemaAgente(agente, revision));
}
