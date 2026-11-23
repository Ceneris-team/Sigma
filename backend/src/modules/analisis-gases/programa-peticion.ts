/**
 * Cómo llega a los servicios del módulo el programa del espacio activo.
 *
 * Es una función y no el id ya resuelto porque cada servicio lo pide en el
 * mismo punto en que lo pedía la fachada antes de HT-09: la importación, por
 * ejemplo, valida el juego de archivos antes de mirar el espacio, y ese orden
 * decide qué error ve quien sube un lote incompleto sin espacio. La fachada
 * (`AnalisisDatosService.programaId`) es la única que lo calcula.
 */
export type ProgramaPeticion = () => Promise<string>;
