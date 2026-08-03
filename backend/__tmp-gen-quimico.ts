import { writeFileSync } from 'fs';
import { CadenasCustodiaPdfService } from './src/modules/cadenas-custodia/cadenas-custodia-pdf.service';

const svc = new CadenasCustodiaPdfService();

const flujoPre: any = { f1: '1.002', f2: '1.006', f3: '1.002', promedio: '1.003' };
const flujoPost: any = { f1: '1.010', f2: '1.008', f3: '1.006', promedio: '1.008' };

const data: any = {
  codigoDocumento: 'GLO-PY-PR-01-F-09',
  versionDocumento: '01',
  fechaDocumento: '2025-01-15',
  codigoEvaluacion: 'GLO.SM.02-03-26-07',
  agenteEvaluado: 'Sílice',
  empresa: 'San Martin I.G. S.A.',
  sede: 'Tarma',
  fechaCampo: '2025-06-27',
  puestoTrabajo: 'Op. Motoniveladora hasta 190HP MO-1.8',
  dni: '21102801',
  nombreColaborador: 'Aliano Guadalupe Vidal Florencio',
  area: 'Operaciones',
  zonaLabora: 'Cantera cerro Palo',
  horarioTrabajo: '07:00 - 19:00',
  bombaMarcaModelo: 'SKC / AirChek TOUCH',
  bombaSerie: 'B-1234',
  calibradorMarcaModelo: 'SKC / Chek-Mate',
  calibradorSerie: 'C-5678',
  lmp: '0.05',
  flujoEvaluacion: '2.0',
  tiempoExposicion: '480 min',
  cassettes: [
    { codigo: '2450883', horaInicio: '07:05', horaFin: '09:14' },
    { codigo: '2450739', horaInicio: '09:15', horaFin: '11:24' },
    { codigo: '2450917', horaInicio: '11:30', horaFin: '13:39' },
    { codigo: '2450979', horaInicio: '13:40', horaFin: '15:49' },
    { codigo: '2450779', horaInicio: '15:50', horaFin: '17:59' },
  ],
  codigoCassette: 'CS-001',
  horaInicio: '07:10',
  horaFin: '17:10',
  flujoPre,
  flujoPost,
  flujoPromedio: '1.005',
  tareas: [
    { horaInicio: '07:00', horaFin: '12:00', descripcion: 'Nivelación de vías', ubicacion: 'Cantera', fuente: 'Polvo' },
    { horaInicio: '13:00', horaFin: '19:00', descripcion: 'Mantenimiento de accesos', ubicacion: 'Cantera', fuente: 'Polvo' },
  ],
  proteccionRespiratoria: { marca: '3M', modelo: '6200', tipoFiltro: 'P100', usa: true },
  fuenteExposicion: 'Material particulado en vías',
  medidasControl: 'Riego de vías, uso de EPP',
  monitorista: 'Monitorista Prueba',
  firmas: [],
  valoresDesdeArchivo: false,
  generadoEn: '2025-06-27T12:00:00Z',
};

svc.generarAgentesQuimicos(data).then((buf) => {
  writeFileSync(process.argv[2], buf);
  console.log('ok', buf.length);
});
