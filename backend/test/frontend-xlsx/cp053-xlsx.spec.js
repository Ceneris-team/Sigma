/**
 * Ejecución QA de MIN-57 (HT-12) · la librería xlsx del frontend.
 *
 *   cd backend && npx jest -c test/jest-frontend-xlsx.json
 *
 * Prueba el código del FRONTEND (`exportar-horas.ts` y `detectar-export.ts`)
 * con la xlsx instalada en `frontend/node_modules`, que es la que va al
 * navegador. Está escrita en JavaScript y con configuración propia para que el
 * `tsc` del backend no intente compilar los imports `@/` del frontend.
 *
 * CP-053 · la xlsx es la 0.20.3 y sigue haciendo lo que hacía:
 *   - leer los exports que se suben, para detectar su tipo antes de importarlos;
 *   - escribir el Excel de «Detalle hora a hora» con las mismas celdas que la tabla.
 *
 * Si `frontend/node_modules` trae otra versión, la primera prueba falla: así un
 * `npm install` que no llegue a cdn.sheetjs.com no pasa por bueno.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FRONT = path.resolve(__dirname, '../../../frontend');
const MODULO = path.join(FRONT, 'app/(espacios)/espacios/[codigo]/(app)/analisis-datos');
const XLSX = require(require.resolve('xlsx', { paths: [FRONT] }));
const { detectarExport } = require(path.join(MODULO, 'detectar-export.ts'));
const { filasHoras, nombreArchivoHoras, descargarHorasExcel } = require(path.join(MODULO, 'exportar-horas.ts'));

/** Un libro de una hoja con estas filas, como lo bajaría el usuario del portal de Blackline. */
const archivo = (nombre, filas) =>
  new File([XLSX.write(
    (() => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'Export');
      return wb;
    })(),
    { type: 'buffer', bookType: 'xlsx' },
  )], nombre);

const hora = (h, o = {}) => ({
  hora: `2026-08-24T${h}:00:00`, lecturas: 12, intervalos: 12, coberturaMin: 60,
  primeraLectura: `${h}:00`, ultimaLectura: `${h}:55`, minimo: 0.4, promedio: 0.81234,
  maximo: 1.2, cambio: null, horasDesdeAnterior: null, fueraLimite: false, inflexion: false,
  justificacion: null, ...o,
});

/** Una serie como la que devuelve el API: dos horas medidas y una sin lecturas. */
const SERIE = {
  equipo: '3571044063', origen: 'blackline', gas: 'H2S', unidad: 'ppm', cadenciaMin: 5, puntosPorHora: 12,
  umbral: { gas: 'H2S', unidad: 'ppm', limiteInferior: null, limiteSuperior: 10, evacuacion: 15 },
  horas: [
    hora('06'),
    hora('07', { lecturas: 0, intervalos: 0, coberturaMin: 0, minimo: null, promedio: null, maximo: null }),
    hora('08', { maximo: 12.4, cambio: 3.456, fueraLimite: true, justificacion: 'Purga de la bomba' }),
  ],
};

describe('QA · MIN-57 · librería xlsx del frontend', () => {
  describe('CP-053 · la xlsx 0.20.3 sigue leyendo y escribiendo lo de siempre', () => {
    it('la versión instalada en el frontend es la 0.20.3', () => {
      expect(XLSX.version).toBe('0.20.3');
    });

    it.each([
      ['largo', ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Sensor Units']],
      ['pivot-promedio', ['User', 'Incident Date', 'Sensor Type', 'Promedio de Sensor Reading (Err Adj)']],
      ['pivot-twa', ['User', 'Incident Date', 'Sensor Type', 'Promedio de TWA Reading']],
      ['device-log', ['Date/Time', 'Event Type', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading']],
      ['device-report', ['User_DateTime', 'Event_Type', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading']],
      ['desconocido', ['Columna', 'Otra']],
    ])('lee el export y lo reconoce como «%s»', async (tipo, cabecera) => {
      const f = archivo('export.xlsx', [cabecera, cabecera.map(() => 'x')]);
      await expect(detectarExport(f)).resolves.toBe(tipo);
    });

    it('un archivo dañado no rompe la subida: sale «desconocido»', async () => {
      await expect(detectarExport(new File([Buffer.from('no es un xlsx')], 'roto.xlsx'))).resolves.toBe('desconocido');
    });

    it('el Excel de «Detalle hora a hora» trae las mismas celdas que la tabla', () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-cp053-'));
      const antes = process.cwd();
      try {
        process.chdir(dir);
        descargarHorasExcel(SERIE);
        const nombre = nombreArchivoHoras(SERIE);
        expect(nombre).toBe('hora-a-hora-3571044063-H2S-2026-08-24.xlsx');
        const wb = XLSX.read(fs.readFileSync(path.join(dir, nombre)));
        expect(wb.SheetNames).toEqual(['H₂S hora a hora']);
        const leidas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
        // Las mismas filas que arma la pantalla: cabecera y dos horas (la de 07:00 no tiene lecturas).
        // Una celda vacía puede volver como '' o como null según cómo se lea: se comparan iguales.
        const vacio = (filas) => filas.map((f) => f.map((c) => (c === '' ? null : c)));
        expect(vacio(leidas)).toEqual(vacio(filasHoras(SERIE)));
        expect(leidas[2]).toEqual(['2026-08-24 08:00', 12, 12, 0.4, 0.81, 12.4, 3.46, 'Sobre máximo', 'Purga de la bomba']);
      } finally {
        process.chdir(antes);
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
