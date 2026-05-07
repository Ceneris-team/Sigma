import { relations } from "drizzle-orm/relations";
import { roles, rolesPermisos, permisos, usuarios, sesiones, auditoriaAcciones, personal, personalHistorialDisponibilidad, emosSyncLog, emosStaging, emos, ausencias, clientes, proyectos, sedesMineras, tiposEquipo, equipos, certificadosCalibracion, equiposHistorialEstado, proyectoPersonal, proyectoEquipos, cronogramaBloques, cronogramaDias, proyectoMetasMonitoreo, agentesMonitoreo, proyectosHistorial, fichasMonitoreo, fichaArchivosEquipo, fichaFotos, fichaFirmas, informes, informeVersiones } from "./schema";

export const rolesPermisosRelations = relations(rolesPermisos, ({one}) => ({
	role: one(roles, {
		fields: [rolesPermisos.rolId],
		references: [roles.id]
	}),
	permiso: one(permisos, {
		fields: [rolesPermisos.permisoId],
		references: [permisos.id]
	}),
}));

export const rolesRelations = relations(roles, ({many}) => ({
	rolesPermisos: many(rolesPermisos),
	usuarios: many(usuarios),
}));

export const permisosRelations = relations(permisos, ({many}) => ({
	rolesPermisos: many(rolesPermisos),
}));

export const sesionesRelations = relations(sesiones, ({one}) => ({
	usuario: one(usuarios, {
		fields: [sesiones.usuarioId],
		references: [usuarios.id]
	}),
}));

export const usuariosRelations = relations(usuarios, ({one, many}) => ({
	sesiones: many(sesiones),
	auditoriaAcciones: many(auditoriaAcciones),
	role: one(roles, {
		fields: [usuarios.rolId],
		references: [roles.id]
	}),
	personal: one(personal, {
		fields: [usuarios.personalId],
		references: [personal.id]
	}),
	personalHistorialDisponibilidads: many(personalHistorialDisponibilidad),
	emosSyncLogs: many(emosSyncLog),
	emos: many(emos),
	ausencias: many(ausencias),
	proyectos: many(proyectos),
	certificadosCalibracions: many(certificadosCalibracion),
	equiposHistorialEstados: many(equiposHistorialEstado),
	proyectoPersonals: many(proyectoPersonal),
	proyectoEquipos: many(proyectoEquipos),
	cronogramaDias: many(cronogramaDias),
	proyectosHistorials: many(proyectosHistorial),
	fichasMonitoreos: many(fichasMonitoreo),
	fichaArchivosEquipos: many(fichaArchivosEquipo),
	fichaFotos: many(fichaFotos),
	informes_aprobadoPor: many(informes, {
		relationName: "informes_aprobadoPor_usuarios_id"
	}),
	informes_generadoPor: many(informes, {
		relationName: "informes_generadoPor_usuarios_id"
	}),
	informeVersiones_generadoPor: many(informeVersiones, {
		relationName: "informeVersiones_generadoPor_usuarios_id"
	}),
	informeVersiones_aprobadoPor: many(informeVersiones, {
		relationName: "informeVersiones_aprobadoPor_usuarios_id"
	}),
}));

export const auditoriaAccionesRelations = relations(auditoriaAcciones, ({one}) => ({
	usuario: one(usuarios, {
		fields: [auditoriaAcciones.usuarioId],
		references: [usuarios.id]
	}),
}));

export const personalRelations = relations(personal, ({many}) => ({
	usuarios: many(usuarios),
	personalHistorialDisponibilidads: many(personalHistorialDisponibilidad),
	emos: many(emos),
	ausencias: many(ausencias),
	proyectoPersonals: many(proyectoPersonal),
	fichasMonitoreos: many(fichasMonitoreo),
}));

export const personalHistorialDisponibilidadRelations = relations(personalHistorialDisponibilidad, ({one}) => ({
	personal: one(personal, {
		fields: [personalHistorialDisponibilidad.personalId],
		references: [personal.id]
	}),
	usuario: one(usuarios, {
		fields: [personalHistorialDisponibilidad.registradoPor],
		references: [usuarios.id]
	}),
}));

export const emosSyncLogRelations = relations(emosSyncLog, ({one, many}) => ({
	usuario: one(usuarios, {
		fields: [emosSyncLog.ejecutadoPor],
		references: [usuarios.id]
	}),
	emosStagings: many(emosStaging),
}));

export const emosStagingRelations = relations(emosStaging, ({one, many}) => ({
	emosSyncLog: one(emosSyncLog, {
		fields: [emosStaging.syncLogId],
		references: [emosSyncLog.id]
	}),
	emos: many(emos),
}));

export const emosRelations = relations(emos, ({one}) => ({
	personal: one(personal, {
		fields: [emos.personalId],
		references: [personal.id]
	}),
	emosStaging: one(emosStaging, {
		fields: [emos.stagingId],
		references: [emosStaging.id]
	}),
	usuario: one(usuarios, {
		fields: [emos.registradoPor],
		references: [usuarios.id]
	}),
}));

export const ausenciasRelations = relations(ausencias, ({one}) => ({
	personal: one(personal, {
		fields: [ausencias.personalId],
		references: [personal.id]
	}),
	usuario: one(usuarios, {
		fields: [ausencias.aprobadoPor],
		references: [usuarios.id]
	}),
}));

export const proyectosRelations = relations(proyectos, ({one, many}) => ({
	cliente: one(clientes, {
		fields: [proyectos.clienteId],
		references: [clientes.id]
	}),
	sedesMinera: one(sedesMineras, {
		fields: [proyectos.sedeMineraId],
		references: [sedesMineras.id]
	}),
	usuario: one(usuarios, {
		fields: [proyectos.creadoPor],
		references: [usuarios.id]
	}),
	equipos: many(equipos),
	proyectoPersonals: many(proyectoPersonal),
	proyectoEquipos: many(proyectoEquipos),
	cronogramaBloques: many(cronogramaBloques),
	cronogramaDias: many(cronogramaDias),
	proyectoMetasMonitoreos: many(proyectoMetasMonitoreo),
	proyectosHistorials: many(proyectosHistorial),
	fichasMonitoreos: many(fichasMonitoreo),
	fichaFotos: many(fichaFotos),
	informes: many(informes),
}));

export const clientesRelations = relations(clientes, ({many}) => ({
	proyectos: many(proyectos),
}));

export const sedesMinerasRelations = relations(sedesMineras, ({many}) => ({
	proyectos: many(proyectos),
}));

export const equiposRelations = relations(equipos, ({one, many}) => ({
	tiposEquipo: one(tiposEquipo, {
		fields: [equipos.tipoEquipoId],
		references: [tiposEquipo.id]
	}),
	proyecto: one(proyectos, {
		fields: [equipos.proyectoAsignadoId],
		references: [proyectos.id]
	}),
	certificadosCalibracions: many(certificadosCalibracion),
	equiposHistorialEstados: many(equiposHistorialEstado),
	proyectoEquipos: many(proyectoEquipos),
	fichasMonitoreos: many(fichasMonitoreo),
	fichaArchivosEquipos: many(fichaArchivosEquipo),
}));

export const tiposEquipoRelations = relations(tiposEquipo, ({many}) => ({
	equipos: many(equipos),
}));

export const certificadosCalibracionRelations = relations(certificadosCalibracion, ({one}) => ({
	equipo: one(equipos, {
		fields: [certificadosCalibracion.equipoId],
		references: [equipos.id]
	}),
	usuario: one(usuarios, {
		fields: [certificadosCalibracion.subidoPor],
		references: [usuarios.id]
	}),
}));

export const equiposHistorialEstadoRelations = relations(equiposHistorialEstado, ({one}) => ({
	equipo: one(equipos, {
		fields: [equiposHistorialEstado.equipoId],
		references: [equipos.id]
	}),
	usuario: one(usuarios, {
		fields: [equiposHistorialEstado.registradoPor],
		references: [usuarios.id]
	}),
}));

export const proyectoPersonalRelations = relations(proyectoPersonal, ({one}) => ({
	proyecto: one(proyectos, {
		fields: [proyectoPersonal.proyectoId],
		references: [proyectos.id]
	}),
	personal: one(personal, {
		fields: [proyectoPersonal.personalId],
		references: [personal.id]
	}),
	usuario: one(usuarios, {
		fields: [proyectoPersonal.asignadoPor],
		references: [usuarios.id]
	}),
}));

export const proyectoEquiposRelations = relations(proyectoEquipos, ({one}) => ({
	proyecto: one(proyectos, {
		fields: [proyectoEquipos.proyectoId],
		references: [proyectos.id]
	}),
	equipo: one(equipos, {
		fields: [proyectoEquipos.equipoId],
		references: [equipos.id]
	}),
	usuario: one(usuarios, {
		fields: [proyectoEquipos.asignadoPor],
		references: [usuarios.id]
	}),
}));

export const cronogramaBloquesRelations = relations(cronogramaBloques, ({one}) => ({
	proyecto: one(proyectos, {
		fields: [cronogramaBloques.proyectoId],
		references: [proyectos.id]
	}),
}));

export const cronogramaDiasRelations = relations(cronogramaDias, ({one}) => ({
	proyecto: one(proyectos, {
		fields: [cronogramaDias.proyectoId],
		references: [proyectos.id]
	}),
	usuario: one(usuarios, {
		fields: [cronogramaDias.registradoPor],
		references: [usuarios.id]
	}),
}));

export const proyectoMetasMonitoreoRelations = relations(proyectoMetasMonitoreo, ({one}) => ({
	proyecto: one(proyectos, {
		fields: [proyectoMetasMonitoreo.proyectoId],
		references: [proyectos.id]
	}),
	agentesMonitoreo: one(agentesMonitoreo, {
		fields: [proyectoMetasMonitoreo.agenteId],
		references: [agentesMonitoreo.id]
	}),
}));

export const agentesMonitoreoRelations = relations(agentesMonitoreo, ({many}) => ({
	proyectoMetasMonitoreos: many(proyectoMetasMonitoreo),
	fichasMonitoreos: many(fichasMonitoreo),
}));

export const proyectosHistorialRelations = relations(proyectosHistorial, ({one}) => ({
	proyecto: one(proyectos, {
		fields: [proyectosHistorial.proyectoId],
		references: [proyectos.id]
	}),
	usuario: one(usuarios, {
		fields: [proyectosHistorial.registradoPor],
		references: [usuarios.id]
	}),
}));

export const fichasMonitoreoRelations = relations(fichasMonitoreo, ({one, many}) => ({
	proyecto: one(proyectos, {
		fields: [fichasMonitoreo.proyectoId],
		references: [proyectos.id]
	}),
	personal: one(personal, {
		fields: [fichasMonitoreo.personalId],
		references: [personal.id]
	}),
	equipo: one(equipos, {
		fields: [fichasMonitoreo.equipoId],
		references: [equipos.id]
	}),
	agentesMonitoreo: one(agentesMonitoreo, {
		fields: [fichasMonitoreo.agenteId],
		references: [agentesMonitoreo.id]
	}),
	usuario: one(usuarios, {
		fields: [fichasMonitoreo.creadoPor],
		references: [usuarios.id]
	}),
	fichaArchivosEquipos: many(fichaArchivosEquipo),
	fichaFotos: many(fichaFotos),
	fichaFirmas: many(fichaFirmas),
}));

export const fichaArchivosEquipoRelations = relations(fichaArchivosEquipo, ({one}) => ({
	fichasMonitoreo: one(fichasMonitoreo, {
		fields: [fichaArchivosEquipo.fichaId],
		references: [fichasMonitoreo.id]
	}),
	equipo: one(equipos, {
		fields: [fichaArchivosEquipo.equipoId],
		references: [equipos.id]
	}),
	usuario: one(usuarios, {
		fields: [fichaArchivosEquipo.subidoPor],
		references: [usuarios.id]
	}),
}));

export const fichaFotosRelations = relations(fichaFotos, ({one}) => ({
	fichasMonitoreo: one(fichasMonitoreo, {
		fields: [fichaFotos.fichaId],
		references: [fichasMonitoreo.id]
	}),
	proyecto: one(proyectos, {
		fields: [fichaFotos.proyectoId],
		references: [proyectos.id]
	}),
	usuario: one(usuarios, {
		fields: [fichaFotos.subidoPor],
		references: [usuarios.id]
	}),
}));

export const fichaFirmasRelations = relations(fichaFirmas, ({one}) => ({
	fichasMonitoreo: one(fichasMonitoreo, {
		fields: [fichaFirmas.fichaId],
		references: [fichasMonitoreo.id]
	}),
}));

export const informesRelations = relations(informes, ({one, many}) => ({
	proyecto: one(proyectos, {
		fields: [informes.proyectoId],
		references: [proyectos.id]
	}),
	usuario_aprobadoPor: one(usuarios, {
		fields: [informes.aprobadoPor],
		references: [usuarios.id],
		relationName: "informes_aprobadoPor_usuarios_id"
	}),
	usuario_generadoPor: one(usuarios, {
		fields: [informes.generadoPor],
		references: [usuarios.id],
		relationName: "informes_generadoPor_usuarios_id"
	}),
	informeVersiones: many(informeVersiones),
}));

export const informeVersionesRelations = relations(informeVersiones, ({one}) => ({
	informe: one(informes, {
		fields: [informeVersiones.informeId],
		references: [informes.id]
	}),
	usuario_generadoPor: one(usuarios, {
		fields: [informeVersiones.generadoPor],
		references: [usuarios.id],
		relationName: "informeVersiones_generadoPor_usuarios_id"
	}),
	usuario_aprobadoPor: one(usuarios, {
		fields: [informeVersiones.aprobadoPor],
		references: [usuarios.id],
		relationName: "informeVersiones_aprobadoPor_usuarios_id"
	}),
}));