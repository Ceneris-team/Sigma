import { writeFileSync } from 'fs';
import { CadenasCustodiaPdfService } from './src/modules/cadenas-custodia/cadenas-custodia-pdf.service';

const svc = new CadenasCustodiaPdfService();

const data: any = {
  codigoDocumento: 'GLO-PY-PR-01-F-11',
  versionDocumento: '01',
  fechaDocumento: '2025-01-15',
  codigoEvaluacion: 'GLO.SM.02-03-26-07',
  agenteEvaluado: 'Humos metálicos',
  materialAporte: 'Chanfercor y tamaño',
  metalBase: 'R400',
  tareaMonitoreo: 'Oxicorte y soldadura de labios de cargador frontal',
  tipoSoldadura: 'Oxicorte / MIG',
  empresa: 'San Martin C.G. S.A.',
  sede: 'Tarma',
  fechaCampo: '2025-06-29',
  puestoTrabajo: 'Titular - soldador',
  dni: '40660807',
  nombreColaborador: 'Chavez Arango Wilmer',
  area: 'Equipos',
  zonaLabora: 'Área de soldadura',
  horarioTrabajo: '07:00 - 19:00',
  bombaMarcaModelo: 'SKC / 5020',
  bombaSerie: '96400',
  calibradorMarcaModelo: 'SKC / Chek-mate',
  calibradorSerie: '22554008',
  flujoEvaluacion: '1.00',
  tiempoExposicion: '2 horas',
  cassettes: [{ codigo: 'MCE-28', horaInicio: '08:00', horaFin: '18:00' }],
  codigoCassette: 'MCE-28',
  horaInicio: '08:00',
  horaFin: '18:00',
  flujoPre: { f1: '1.002', f2: '1.008', f3: '1.006', promedio: '1.005' },
  flujoPost: { f1: '1.010', f2: '1.006', f3: '1.002', promedio: '1.006' },
  flujoPromedio: '1.005',
  tareas: [
    {
      numero: 1,
      hora: '07:00 - 13:00',
      descripcion: 'Oxicorte, esmerilado y soldeo de labios',
      ubicacion: 'Área de soldadura',
    },
    {
      numero: 2,
      hora: '13:00 - 19:00',
      descripcion: 'de cuchara de cargador frontal',
      ubicacion: 'Bahía',
    },
    { numero: 3, hora: '', descripcion: 'C-87', ubicacion: '' },
    { numero: 4, hora: '', descripcion: '', ubicacion: '' },
  ],
  proteccionRespiratoria: {
    cuentaRespirador: true,
    marcaModeloSerie: '3M / 7502',
    frecuenciaCambio: 'Anual',
    cuentaFiltro: true,
    filtroTipo: 'Cartucho',
    filtroCodigo: '7093C',
    filtroFrecuencia: '15 días',
    cuentaMascarilla: false,
    mascarillaModelo: '—',
    mascarillaFrecuencia: '—',
    cuentaCaretaSoldar: true,
    caretaMarcaModeloSerie: 'Steel Pro / optech 230 2000 71',
  },
  fuenteExposicion: 'Humos de soldadura y oxicorte.',
  medidasControl: 'Uso de respirador y careta.',
  monitorista: 'Monitorista Prueba',
  firmas: [],
  valoresDesdeArchivo: false,
  generadoEn: '2025-06-29T12:00:00Z',
};

svc.generarHumosMetalicos(data).then((buf) => {
  writeFileSync(process.argv[2], buf);
  console.log('ok', buf.length);
});
