/**
 * HT-26 (SS-43) · DEF-33: lo que el generador genérico no puede deducir.
 *
 * test:ht22 arma cada petición desde los DTO. Cuando un endpoint exige algo
 * que el DTO no dice (un equipo existente, un rango de fechas, un rol concreto,
 * un Excel con sus columnas…), la petición sale en 400/403 y el intento cruzado
 * «pasa» sin probar nada. Aquí se declara, por endpoint:
 *
 *   FIXTURES    lo que hay que mandar (o el rol que lo puede llamar) para que la
 *               petición de A llegue al servicio y el ataque a B sea real.
 *   EXCEPCIONES los endpoints que NO se pueden atacar con la sesión de un
 *               administrador de A, con el motivo. Cualquier otro endpoint que
 *               no llegue al servicio hace fallar la suite (salida 2).
 */
import ExcelJS from 'exceljs';
import { TENANT_A, TENANT_B } from './datos-tenants';
import { ID_CONTROL, MARCA_CONTROL, type Juego } from './valores';

export interface ArchivoFixture {
  buffer: Buffer;
  nombre: string;
}

export interface Fixture {
  /** Rol de A que hace el intento (por defecto, administrador). */
  rol?: string;
  query?: (j: Juego) => Record<string, unknown>;
  cuerpo?: (j: Juego) => Record<string, unknown>;
  /** Archivo válido para el endpoint (Excel con sus columnas, PDF, imagen…). */
  archivo?: (j: Juego) => Promise<ArchivoFixture> | ArchivoFixture;
}

/** Id del tenant del juego (todas sus filas comparten id) o uno inexistente. */
export const idDe = (j: Juego): string =>
  j === 'A' ? TENANT_A.id : j === 'B' ? TENANT_B.id : ID_CONTROL;
/** Código del programa del juego. */
export const codigoDe = (j: Juego): string =>
  j === 'A' ? TENANT_A.codigo : j === 'B' ? TENANT_B.codigo : MARCA_CONTROL;
/** Marca de texto del juego (HT22A, HT22B o HT22X). */
export const marcaDe = (j: Juego): string =>
  j === 'A' ? TENANT_A.marca : j === 'B' ? TENANT_B.marca : MARCA_CONTROL;
/** Equipo de gases sembrado en gas_lecturas para el juego. */
const equipoGas = (j: Juego) => `${marcaDe(j)}-gas_lecturas-equipo`;

/** Distingue los correos de esta corrida: los usuarios creados quedan en la base entre corridas. */
const CORRIDA = Date.now().toString(36);

const RANGO = { desde: '2026-11-01', hasta: '2026-11-30' };
const DIA = '2026-11-10';

// ── archivos de prueba ─────────────────────────────────────────────────────
// El contenido NO lleva la marca de B: un texto de B guardado en A por un
// archivo que A mismo subió no es una fuga, y la suite lo contaría como tal.
async function xlsx(
  hoja: string,
  encabezados: string[],
  filas: (string | number)[][],
  nombre = 'ht22.xlsx',
): Promise<ArchivoFixture> {
  const libro = new ExcelJS.Workbook();
  const h = libro.addWorksheet(hoja);
  h.addRow(encabezados);
  for (const f of filas) h.addRow(f);
  return { buffer: Buffer.from(await libro.xlsx.writeBuffer()), nombre };
}

/**
 * PDF mínimo pero válido (con xref), con un texto en la página. Pesa más de
 * 4 KB a propósito: Node guarda los buffers menores en un pool compartido y
 * pdf-parse (pdf.js 1.x) lee mal esos buffers pequeños, así que un PDF
 * diminuto daba «No se pudo leer el PDF» al azar.
 */
export function pdfValido(texto: string): Buffer {
  const relleno = `\n% ${'HT22 relleno '.repeat(450)}\n`;
  const flujo = `BT /F1 12 Tf 72 720 Td (${texto}) Tj ET${relleno}`;
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const desplazamientos: number[] = [];
  objetos.forEach((o, i) => {
    desplazamientos.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf +=
    `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` +
    desplazamientos
      .map((d) => `${String(d).padStart(10, '0')} 00000 n \n`)
      .join('') +
    `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// Un solo CSV de Crowcon basta: el export de Blackline exige un juego de tres
// archivos por equipo (Device Log, Device Report y lecturas).
const crowcon = (): ArchivoFixture => ({
  buffer: Buffer.from(
    'Time,O2 (%vol)\n2026-11-12 08:00:00,20.9\n2026-11-12 08:01:00,20.8\n',
    'utf8',
  ),
  nombre: 'ht22-crowcon.csv',
});

const pdf = (nombre: string) => () => ({
  buffer: pdfValido('HT22X'),
  nombre,
});

export const FIXTURES: Record<string, Fixture> = {
  // ── roles con permiso para la puerta (antes: 403 también para A) ──────────
  'GET /monitoreo/base-datos': { rol: 'gabinete' },
  'GET /monitoreo/base-datos/export': { rol: 'gabinete' },
  'GET /monitoreo/fichas/aprobadas-para-firmar': { rol: 'aprobador_firmante' },
  'POST /auth/me/firma': {
    rol: 'monitorista',
    cuerpo: () => ({ imagenBase64: `data:image/png;base64,${PNG_BASE64}` }),
  },
  'DELETE /auth/me/firma': { rol: 'monitorista' },
  'PATCH /usuarios/:id/rol': { cuerpo: () => ({ rol: 'supervisor' }) },

  // ── consultas que exigen equipo, gas o rango de fechas ────────────────────
  'GET /cronograma/preview-bloques': {
    query: () => ({ fecha_inicio: '2026-11-10', fecha_fin: '2026-11-12' }),
  },
  'GET /monitoreo/analisis-datos/flota': { query: () => RANGO },
  // SS-43: resumen por día o turno (HT-06); exige desde y hasta.
  'GET /monitoreo/analisis-datos/jornadas/agrupadas': { query: () => RANGO },
  'GET /monitoreo/analisis-datos/serie': {
    query: (j) => ({ equipo: equipoGas(j), gas: 'CO', ...RANGO }),
  },
  'GET /monitoreo/analisis-datos/seguridad': {
    query: (j) => ({ equipo: equipoGas(j), ...RANGO }),
  },
  'GET /monitoreo/analisis-datos/estado-gases': {
    query: (j) => ({ equipo: equipoGas(j), ...RANGO }),
  },
  'GET /monitoreo/analisis-datos/alarmas': {
    query: (j) => ({
      equipo: equipoGas(j),
      desde: `${DIA}T00:00:00`,
      hasta: '2026-11-11T00:00:00',
    }),
  },
  'GET /personal/disponibilidad': { query: () => RANGO },
  'GET /plantillas-entregables/:codigo': { query: () => ({ tipo: 'informe' }) },
  'GET /plantillas-entregables/:codigo/historial': {
    query: () => ({ tipo: 'informe' }),
  },

  // ── altas y ediciones con datos únicos por juego ──────────────────────────
  // El correo es único en toda la base: sin uno propio de cada juego, el segundo
  // intento daba 409 y ninguna alta ni edición de usuarios llegaba a escribir
  // (DEF-33: así quedaban sin detectar las fugas de alta y edición).
  'POST /usuarios': {
    cuerpo: (j) => ({
      email: `ht22-alta-${j.toLowerCase()}-${CORRIDA}@ht22.test`,
      contrasena: 'Ht22-Alta!2026',
      rol: 'supervisor',
      // Sin DNI: un supervisor no lo necesita y el del juego B abría una ficha
      // de personal en A que hacía fallar la alta con un 500.
      dni: undefined,
    }),
  },
  'POST /usuarios/monitoristas': {
    cuerpo: (j) => ({
      email: `ht22-monitorista-${j.toLowerCase()}-${CORRIDA}@ht22.test`,
      contrasena: 'Ht22-Alta!2026',
    }),
  },
  'PATCH /usuarios/:id': {
    // Sin DNI (opcional): con el de B el servicio buscaba su ficha de personal,
    // no la veía por RLS y respondía 500 antes de escribir.
    cuerpo: (j) => ({
      email: `ht22-edicion-${j.toLowerCase()}-${CORRIDA}@ht22.test`,
      dni: undefined,
    }),
  },
  'PATCH /usuarios/monitoristas/:id': {
    cuerpo: (j) => ({
      email: `ht22-edicion-mon-${j.toLowerCase()}-${CORRIDA}@ht22.test`,
    }),
  },
  'POST /equipos': {
    cuerpo: (j) => ({ numeroSerie: `${marcaDe(j)}-NUEVO-1` }),
  },
  'POST /sedes-mineras': { cuerpo: () => ({ nombre: 'ATOCONGO' }) },
  'POST /configuracion-espacio/:codigo/editor-agentes': {
    cuerpo: (j) => ({
      nombre: 'Agente HT22',
      clave: `ht22-agente-${marcaDe(j).toLowerCase()}`,
      tipoReferencia: 'puesto',
      metaPuntosPorDia: 1,
    }),
  },
  'POST /configuracion-espacio/:codigo/editor-agentes/clonar': {
    cuerpo: (j) => ({
      origen: 'dosimetria',
      nombre: 'Clon HT22',
      clave: `ht22-clon-${marcaDe(j).toLowerCase()}`,
    }),
  },
  'PUT /monitoreo/analisis-datos/umbrales/:gas': {
    cuerpo: () => ({ unidad: 'ppm' }),
  },
  'PUT /monitoreo/analisis-datos/seguridad': {
    cuerpo: (j) => ({ equipo: equipoGas(j), fecha: DIA }),
  },
  'PUT /monitoreo/analisis-datos/alarmas/justificaciones': {
    cuerpo: (j) => ({
      equipo: equipoGas(j),
      gas: 'CO',
      nivel: 'alta',
      sentido: 'sobre',
      inicio: `${DIA}T13:00:00`,
      texto: 'HT22 justificación',
    }),
  },

  // ── cargas de archivo ─────────────────────────────────────────────────────
  'POST /catalogos/importar': {
    archivo: () =>
      xlsx(
        'Catálogos',
        ['campo', 'valor', 'orden'],
        [['ht22_campo', 'HT22 valor', 1]],
      ),
  },
  'POST /usuarios/personal-maestro/importar': {
    archivo: () =>
      xlsx(
        'Personal',
        ['rol', 'nombres', 'apellidos', 'email', 'dni'],
        [
          [
            'supervisor',
            'HT22',
            'Importado',
            'ht22x-importado@ht22.test',
            '73000001',
          ],
        ],
      ),
  },
  'POST /equipos/importar': {
    archivo: () =>
      xlsx(
        'Equipos',
        ['Numero de serie', 'Tipo de equipo'],
        [['HT22X-IMPORTADO-1', 'Dosímetro de Ruido']],
      ),
  },
  'POST /monitoreo/analisis-datos/importar': {
    cuerpo: () => ({ detectores: '[]' }),
    archivo: crowcon,
  },
  'POST /monitoreo/analisis-datos/importar-lote': {
    cuerpo: () => ({ detectores: '[]' }),
    archivo: crowcon,
  },
  'POST /monitoreo/analisis-datos/revisar-detectores': { archivo: crowcon },
  'POST /monitoreo/dosimetria/extraer-pdf': { archivo: pdf('ht22.pdf') },
  'POST /monitoreo/sonometria/extraer-pdf': { archivo: pdf('ht22.pdf') },
  'POST /monitoreo/vibracion-plantilla/extraer-pdf': {
    archivo: pdf('ht22.pdf'),
  },
  'POST /uploads/portada-espacio': {
    archivo: () => ({
      buffer: Buffer.from(PNG_BASE64, 'base64'),
      nombre: 'portada.png',
    }),
  },
  'POST /uploads/sustento': { archivo: pdf('sustento.pdf') },
  // SS-43 (DEF-33): con la regla nueva (un 5xx no cuenta como cobertura) estos
  // endpoints daban 500 también a A: les faltaba el cuerpo o el archivo válido.
  'POST /personal/import': {
    archivo: () =>
      xlsx(
        'Activos',
        ['DNI', 'Nombres Completos'],
        [['73000011', 'HT22 Importado Personal']],
      ),
  },
  'POST /personal/sap/importar-excel': {
    archivo: () =>
      xlsx(
        'SAP',
        ['REGISTRO', 'APELLIDOS Y NOMBRES'],
        [[990011, 'HT22 IMPORTADO SAP']],
      ),
  },
  // Sin DTO de clase: el cuerpo no se puede deducir del inventario.
  'POST /push-tokens': {
    cuerpo: (j) => ({
      token: `ht22-${marcaDe(j)}-${CORRIDA}`,
      plataforma: 'web',
    }),
  },
  'DELETE /push-tokens': {
    cuerpo: (j) => ({ token: `ht22-${marcaDe(j)}-${CORRIDA}` }),
  },
  'POST /cadenas-custodia/generar': {
    cuerpo: (j) => ({
      proyectoId: idDe(j),
      agenteId: idDe(j),
      periodoInicio: RANGO.desde,
      periodoFin: RANGO.hasta,
    }),
  },
};

/**
 * Endpoints que la sesión de un administrador de A no puede ejercitar. No son
 * una laguna: cada uno tiene su propia comprobación, que se cita.
 */
const SOLO_OWNER =
  'Solo owner (plataforma): para el administrador de A, el 403 del guard de roles ES el aislamiento; el owner cruza organizaciones por diseño.';
const PUBLICO =
  'Público o con clave de integración (sin sesión de tenant): el ataque no parte de un usuario de A.';

export const EXCEPCIONES: Record<string, string> = {
  'GET /configuracion-espacio': SOLO_OWNER,
  'GET /organizaciones': SOLO_OWNER,
  'GET /organizaciones/:id/auditoria': SOLO_OWNER,
  'GET /organizaciones/indicadores': SOLO_OWNER,
  'POST /organizaciones/:id/reactivar': SOLO_OWNER,
  'POST /organizaciones/:id/suspender': SOLO_OWNER,
  'PATCH /organizaciones/:id/plan': SOLO_OWNER,
  'POST /programas': SOLO_OWNER,
  'POST /programas/demo': SOLO_OWNER,
  'POST /lmp/normas': SOLO_OWNER,
  'PATCH /lmp/normas/:id': SOLO_OWNER,
  'PUT /configuracion-espacio/:codigo/politica-modulos': SOLO_OWNER,
  'POST /ausencias/sync': PUBLICO + ' Webhook de RRHH con RRHH_SYNC_API_KEY.',
  'POST /auth/login': PUBLICO + ' Es el inicio de sesión.',
  'POST /auth/invitaciones/aceptar':
    PUBLICO + ' Se autoriza con el token de la invitación.',
  'POST /auth/invitaciones/consultar':
    PUBLICO + ' Se autoriza con el token de la invitación.',
  'POST /auth/restablecer-contrasena':
    PUBLICO + ' Se autoriza con el token del correo.',
  'POST /notificaciones-organizacion/integracion/emo':
    PUBLICO + ' Integración con token.',
  'POST /notificaciones-organizacion/integracion/rebote':
    PUBLICO + ' Integración con token.',
  // SS-43 (DEF-33): responde 503 a cualquiera mientras no haya REDIS_URL ni el
  // worker PDF (HT-44). Se declara para que NO cuente como probado.
  'GET /monitoreo/analisis-datos/reporte':
    'Requiere REDIS_URL y el worker PDF (HT-44); sin ellos responde 503 a A y a B. HT-22 no lo puede ejercitar en este entorno y queda fuera de su cobertura.',
};

/** Fixture de un endpoint, si lo hay. */
export function fixtureDe(metodo: string, ruta: string): Fixture | undefined {
  return FIXTURES[`${metodo} ${ruta}`];
}
