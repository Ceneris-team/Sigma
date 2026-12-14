import { documentoHtml, escaparHtml as e, renderizarHtml } from './html';

/** Datos preparados por la API; el worker no consulta la base de negocio. */
export interface DatosCadenaHtml {
  codigo: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  sedeNombre: string | null;
  agenteNombre: string;
  periodoInicio: string;
  periodoFin: string;
  items: Array<{
    numeroMuestra: number;
    fechaMuestra: string;
    nombreTrabajador: string | null;
    valorTwa: string | null;
    unidad: string;
  }>;
}

/** Mantiene el contenido y estilo de la cadena HTML existente. */
export function renderizarCadenaHtml(cadena: DatosCadenaHtml): Promise<Buffer> {
  return renderizarHtml(
    documentoHtml(
      'CADENA DE CUSTODIA',
      '<h1>CADENA DE CUSTODIA</h1><p>SIGMA · ' +
        e(cadena.codigo) +
        '</p>' +
        '<p>' +
        e(cadena.proyectoCodigo) +
        ' · ' +
        e(cadena.proyectoNombre) +
        '</p>' +
        '<p>Sede: ' +
        e(cadena.sedeNombre) +
        ' · Agente: ' +
        e(cadena.agenteNombre) +
        '</p>' +
        '<p>Periodo: ' +
        e(cadena.periodoInicio) +
        ' — ' +
        e(cadena.periodoFin) +
        '</p>' +
        '<table><thead><tr><th>Muestra</th><th>Fecha</th><th>Trabajador</th><th>TWA</th><th>Unidad</th></tr></thead><tbody>' +
        cadena.items
          .map(
            (i) =>
              '<tr><td>' +
              e(i.numeroMuestra) +
              '</td><td>' +
              e(i.fechaMuestra) +
              '</td><td>' +
              e(i.nombreTrabajador ?? '-') +
              '</td><td>' +
              e(i.valorTwa ?? '-') +
              '</td><td>' +
              e(i.unidad) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>',
    ),
  );
}
