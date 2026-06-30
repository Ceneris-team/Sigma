// frontend/modules/espacios/mock-data.ts
import type { Espacio } from './types';

export const ESPACIOS_SEED: Espacio[] = [
  {
    id: 'san-martin',
    nombre: 'Proyecto San Martín',
    codigo: 'PRJ-SM-2024-X1',
    icono: 'location_city',
    colorRgb: '232, 179, 255',
    imagenUrl:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuC8X8u6q5gF6QEiPY1uYy34keLJtr-CRVj_O3oGH81x6p9m29O3MqyJxwbR5zOLfuc4LSE8XmvSumRGD-_oIcqc2F0bEqQEYAAxzCp0TjeHzeunVUACc_YVXttLl96dvcagO9sLeo8T7GF8qQPn6BGKKiBQFewIlcbhMR-PDC1i-uUp7mkGu9OSyapY9FREKVep53qAAbwXu8EpTioQJqn6VqsSVflOaaMslJ8wXrmrajHr0JiTRH-DfpKRyDhljRDuR2ILFdFwAqc',
    ubicacion: 'Región Norte, Sector B',
    responsable: 'Elena Rostova',
    estado: 'activo',
    modulos: ['fichas_campo', 'reportes_campo', 'mapa_operativo'],
    usuarios: [
      {
        id: 'u-1',
        nombre: 'Elena Rostova',
        email: 'elena.rostova@sigma.com',
        telefono: '+51 999 111 222',
        fotoUrl: null,
        rol: 'administrador',
      },
      {
        id: 'u-2',
        nombre: 'Carlos Medina',
        email: 'carlos.medina@sigma.com',
        telefono: '+51 999 333 444',
        fotoUrl: null,
        rol: 'monitorista',
      },
      {
        id: 'u-3',
        nombre: 'Ana Quispe',
        email: 'ana.quispe@sigma.com',
        telefono: '+51 999 555 666',
        fotoUrl: null,
        rol: 'lider',
      },
    ],
    notificaciones: [
      {
        id: 'n-1',
        titulo: 'Nueva ficha registrada',
        mensaje: 'Carlos Medina registró una ficha de monitoreo de ruido en Sector B.',
        fecha: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
        leida: false,
      },
      {
        id: 'n-2',
        titulo: 'Usuario añadido',
        mensaje: 'Ana Quispe fue asignada como Líder de Proyecto.',
        fecha: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
        leida: true,
      },
    ],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 60).toISOString(),
  },
  {
    id: 'cerro-verde',
    nombre: 'Proyecto Cerro Verde',
    codigo: 'PRJ-CV-2024-X2',
    icono: 'park',
    colorRgb: '255, 225, 108',
    imagenUrl: null,
    ubicacion: 'Arequipa, Sector Tajo',
    responsable: 'Jorge Salazar',
    estado: 'activo',
    modulos: ['fichas_campo', 'reportes_campo'],
    usuarios: [
      {
        id: 'u-4',
        nombre: 'Jorge Salazar',
        email: 'jorge.salazar@sigma.com',
        telefono: '+51 999 777 888',
        fotoUrl: null,
        rol: 'administrador',
      },
      {
        id: 'u-5',
        nombre: 'Lucía Fernández',
        email: 'lucia.fernandez@sigma.com',
        telefono: '+51 999 222 333',
        fotoUrl: null,
        rol: 'monitorista',
      },
    ],
    notificaciones: [
      {
        id: 'n-3',
        titulo: 'Reporte pendiente de firma',
        mensaje: 'El informe semanal de Cerro Verde está pendiente de firma.',
        fecha: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
        leida: false,
      },
    ],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20).toISOString(),
  },
];
