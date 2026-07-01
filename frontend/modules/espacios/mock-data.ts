// frontend/modules/espacios/mock-data.ts
import type { Espacio } from './types';

export const ESPACIOS_SEED: Espacio[] = [
  {
    id: 'san-martin',
    nombre: 'Proyecto San Martín',
    codigo: 'PRJ-SM-2024-X1',
    icono: 'location_city',
    colorRgb: '232, 179, 255',
    imagenUrl: null,
    ubicacion: 'Región Norte, Sector B',
    responsable: 'Elena Rostova',
    estado: 'activo',
    modulos: ['cronograma', 'personal', 'equipos', 'comercial', 'emergencias', 'metas_monitoreo', 'asistencia', 'admin_cliente_sedes'],
    // Usuarios reales (tabla `usuarios`/`roles`): ver `usuarios-api.ts`.
    // Este seed ya no se usa para san-martin (fetchUsuariosEspacio delega al backend).
    usuarios: [],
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
    modulos: ['cronograma', 'personal'],
    usuarios: [
      {
        id: 'u-4',
        nombre: 'Jorge Salazar',
        email: 'jorge.salazar@sigma.com',
        fotoUrl: null,
        rol: 'administrador',
      },
      {
        id: 'u-5',
        nombre: 'Lucía Fernández',
        email: 'lucia.fernandez@sigma.com',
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
