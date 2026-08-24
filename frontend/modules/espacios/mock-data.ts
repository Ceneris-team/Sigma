// frontend/modules/espacios/mock-data.ts
import type { Espacio } from './types';

export const ESPACIOS_SEED: Espacio[] = [
  {
    id: 'san-martin',
    nombre: 'Proyecto San Martín',
    codigo: 'PRJ-SM-2024-X1',
    icono: 'location_city',
    colorRgb: '232, 179, 255',
    // Portada servida desde `frontend/public/espacios/`. Antes era null y cada
    // quien subía la suya desde Configuración, que la guarda como data URI en
    // el localStorage del navegador — así solo la veía quien la subió y nunca
    // llegaba a producción. Con el archivo en el repo viaja con el deploy.
    imagenUrl: '/espacios/san-martin.jpg',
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
    imagenUrl: '/espacios/cerro-verde.jpg',
    ubicacion: 'Arequipa, Sector Tajo',
    responsable: 'Jorge Salazar',
    estado: 'activo',
    modulos: ['cronograma', 'personal'],
    // Cerro Verde arranca sin usuarios ni notificaciones propios: los datos
    // generales (nombre/código/ubicación/responsable) vienen de la BD vía el
    // programa 'CV' (ver ESPACIO_A_PROGRAMA_CODIGO). No se siembran usuarios ni
    // avisos ficticios para no mostrar registros que nadie creó.
    usuarios: [],
    notificaciones: [],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20).toISOString(),
  },
];
