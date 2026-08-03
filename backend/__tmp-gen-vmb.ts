import { writeFileSync } from 'fs';
import { CadenasCustodiaPdfService } from './src/modules/cadenas-custodia/cadenas-custodia-pdf.service';

const svc = new CadenasCustodiaPdfService();

const data: any = {
  codigoDocumento: 'GLO.SM.02-03-26',
  versionDocumento: '02',
  fechaDocumento: '2025-01-15',
  codigoEvaluacion: 'GLO.SM.02-03-26-07',
  empresa: 'San Martin',
  sede: 'Shougang',
  fechaCampo: '2025-10-07',
  puestoTrabajo: 'Maestro - tecnico de llantas MM',
  nombreColaborador: 'Carpio Torres Guzman Orlando',
  area: 'Equipos',
  zonaLabora: 'Taller de llanteria mm',
  dni: '41079814',
  jornadaLaboral: '12h',
  horarioTrabajo: '6:30 - 18:30',
  vibrometroMarcaModelo: 'Larson Davis / HVM200',
  vibrometroSerie: 'S190',
  horaInicio: '17:21',
  horaFin: '17:26',
  tipoAdaptador: '2',
  coefFrecX: 'Wd',
  coefFrecY: 'Wd',
  coefFrecZ: 'Wk',
  factorKX: '1.4',
  factorKY: '1.4',
  factorKZ: '1.0',
  tiempoExpCont: '5min',
  tiempoExpDiaria: '2-3h',
  filasTareas: [
    { horaInicio: '7:00', horaFin: '19:00', descripcion: 'Retiro y colocacion de neumaticos', ubicacion: 'Taller de llanteria mm' },
    { horaInicio: '', horaFin: '', descripcion: 'Ajuste y desajuste de pernos', ubicacion: '' },
    { horaInicio: '', horaFin: '', descripcion: 'de equipos volquetes (llantas)', ubicacion: '' },
  ],
  filasResultados: [
    { aeqx: '', aeqy: '', aeqz: '', aeqt: '', epp: 'Guantes de badana (Cuero)' },
    { aeqx: '1.2468', aeqy: '1.8517', aeqz: '2.2665', aeqt: '3.1813', epp: '' },
    { aeqx: '', aeqy: '', aeqz: '', aeqt: '', epp: '' },
  ],
  descripcionCiclos:
    '22-16 llantas (5min) Durante la jornada procede retirar y/o cambiar entre 22-16 llantas, haciendo uso de la pistola neumatica (5min aprox x llantas)',
  equipoVibracion: {
    equipo: 'Pistola neumatica',
    marca: 'Wurth',
    modelo: '2023090056',
    codigo: '/',
    fechaFabricacion: '2023',
    fechaFuncionamiento: '/',
    frecMantenimiento: 'anual',
    fechaUltMantenimiento: '/',
  },
  descripcionAmbiente:
    'Actividades al aire libre, presencia de volquetes. Zonas de inflado, desenllantado y reparacion de neumaticos.',
  observaciones: '',
  monitorista: 'Monitorista Prueba',
  firmas: [],
};

svc.generarVibracionManoBrazo(data).then((buf) => {
  writeFileSync(process.argv[2], buf);
  console.log('ok', buf.length);
});
