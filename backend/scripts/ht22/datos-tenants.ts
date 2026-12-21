/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- script de QA: las filas de `postgres` llegan como `any`. */
/**
 * HT-22 · SIG-270: dos tenants con datos en TODAS las tablas de negocio.
 *
 * Los datos no se escriben tabla por tabla: se generan desde el catálogo de
 * PostgreSQL (columnas, tipos, enums y llaves foráneas), así una tabla nueva
 * con `tenant_id` recibe filas sin tocar este archivo. Lo que el catálogo no
 * explica (los CHECK, las filas que necesita la sesión) va en AJUSTES.
 *
 * Dos decisiones hacen que la suite pueda atacar cualquier endpoint sin
 * conocerlo:
 *
 *   1. Todas las filas de un tenant usan EL MISMO id: la fila de B en
 *      `proyectos`, en `fichas_monitoreo` o en `equipos` es `TENANT_B.id`. Un
 *      `:id` o un `proyectoId` puestos a ese valor apuntan siempre a un
 *      recurso de B que existe, sea cual sea la tabla que consulte el
 *      endpoint.
 *   2. Todo texto de B lleva la marca `HT22B`. Si una respuesta pedida por el
 *      usuario de A contiene esa marca o el id de B, hubo fuga.
 *
 * Solo para una base desechable: borra y recrea los datos de los dos tenants
 * y concede a `administrador` todos los permisos del catálogo.
 */
import { createHash } from 'node:crypto';
import { hash } from 'bcrypt';
import type postgres from 'postgres';

export interface Tenant {
  /** Id del programa = organización = id de cada fila del tenant. */
  id: string;
  /** Prefijo de todo texto del tenant. */
  marca: string;
  /** Id numérico para las tablas con llave bigint/serial. */
  numero: number;
  codigo: string;
  /** Usuario con el que se ataca (A) o el dueño de los datos (B). */
  usuario: { id: string; email: string; password: string };
}

const CLAVE = 'Ht22-Aislamiento!';

export const TENANT_A: Tenant = {
  id: 'a22a0000-0000-4000-a000-00000000000a',
  marca: 'HT22A',
  numero: 2201,
  codigo: 'HT22A',
  usuario: {
    id: 'a22a0000-0000-4000-a000-0000000000a1',
    email: 'ht22a-admin@ht22.test',
    password: CLAVE,
  },
};

/**
 * Usuario owner (plataforma, sin programa). Solo para `--autoprueba`: el owner
 * PUEDE entrar a B con X-Programa, así que atacando con él la suite tiene que
 * encontrar fugas. Si no las encuentra, el oráculo está roto.
 */
export const OWNER_AUTOPRUEBA = {
  id: 'a22a0000-0000-4000-a000-0000000000f1',
  email: 'ht22-owner@ht22.test',
  password: 'Ht22-Aislamiento!',
};

/**
 * Roles de programa (todos menos owner y administrador, que ya tiene su
 * usuario). Hay endpoints con @Roles que excluyen al administrador; para
 * atacarlos hace falta entrar con un rol que sí pase la puerta.
 */
export const ROLES_ATACANTE = [
  'lider_proyecto',
  'supervisor',
  'gabinete',
  'monitorista',
  'soporte_tecnico',
  'solo_lectura',
  // SS-43 (DEF-33): firma cadenas y entra a «fichas aprobadas para firmar».
  'aprobador_firmante',
];

/** Usuario de A con el rol indicado (administrador = el atacante principal). */
export function usuarioDeRol(rol: string) {
  const i = ROLES_ATACANTE.indexOf(rol);
  if (rol === 'administrador' || i < 0) return TENANT_A.usuario;
  return {
    id: `a22a0000-0000-4000-a000-0000000001${String(i).padStart(2, '0')}`,
    email: `ht22a-${rol.replace(/_/g, '-')}@ht22.test`,
    password: TENANT_A.usuario.password,
  };
}

export const TENANT_B: Tenant = {
  id: 'b22b0000-0000-4000-b000-00000000000b',
  marca: 'HT22B',
  numero: 2202,
  codigo: 'HT22B',
  usuario: {
    id: 'b22b0000-0000-4000-b000-0000000000b1',
    email: 'ht22b-admin@ht22.test',
    password: CLAVE,
  },
};

export interface Columna {
  nombre: string;
  tipo: string; // format_type
  udt: string;
  categoria: string; // pg_type.typcategory: S texto, N número, B bool, D fecha, E enum, U uuid/json/bytea, A arreglo
  largo: number | null;
  nulo: boolean;
  defecto: boolean;
  generada: boolean;
  enumValores: string[] | null;
}

export interface Relacion {
  tabla: string;
  columna: string;
  padre: string;
  clave: string;
}

export interface Catalogo {
  /** Tablas con columna tenant_id, en orden de inserción. */
  tablas: string[];
  columnas: Record<string, Columna[]>;
  llaves: Record<string, string[]>;
  relaciones: Relacion[];
}

export async function leerCatalogo(sql: postgres.Sql): Promise<Catalogo> {
  const filas = await sql`
    SELECT c.relname AS tabla, a.attname AS nombre,
           format_type(a.atttypid, a.atttypmod) AS tipo, t.typname AS udt,
           CASE WHEN t.typtype = 'e' THEN 'E' ELSE t.typcategory END AS categoria,
           CASE WHEN a.atttypmod > 4 AND t.typcategory = 'S' THEN a.atttypmod - 4 END AS largo,
           NOT a.attnotnull AS nulo, a.atthasdef AS defecto,
           a.attgenerated <> '' OR a.attidentity <> '' AS generada,
           (SELECT array_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid = t.oid) AS enum_valores,
           EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = c.oid AND x.attname = 'tenant_id' AND NOT x.attisdropped) AS con_tenant
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      JOIN pg_type t ON t.oid = a.atttypid
     WHERE c.relkind IN ('r', 'p')
     ORDER BY c.relname, a.attnum`;
  const columnas: Record<string, Columna[]> = {};
  const conTenant = new Set<string>();
  for (const f of filas) {
    if (f.con_tenant) conTenant.add(f.tabla);
    (columnas[f.tabla] ??= []).push({
      nombre: f.nombre,
      tipo: f.tipo,
      udt: f.udt,
      categoria: f.categoria,
      largo: f.largo,
      nulo: f.nulo,
      defecto: f.defecto,
      generada: f.generada,
      enumValores: f.enum_valores,
    });
  }
  const pk = await sql`
    SELECT c.relname AS tabla, array_agg(a.attname ORDER BY a.attnum)::text[] AS cols
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY (k.conkey)
     WHERE k.contype = 'p' GROUP BY c.relname`;
  const llaves: Record<string, string[]> = {};
  for (const f of pk) llaves[f.tabla] = f.cols;
  const fk = await sql`
    SELECT DISTINCT c.relname AS tabla, a.attname AS columna, p.relname AS padre, pa.attname AS clave
      FROM pg_constraint k
      JOIN pg_class c ON c.oid = k.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_class p ON p.oid = k.confrelid
      CROSS JOIN LATERAL unnest(k.conkey, k.confkey) AS par(columna, referencia)
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = par.columna
      JOIN pg_attribute pa ON pa.attrelid = p.oid AND pa.attnum = par.referencia
     WHERE k.contype = 'f'`;
  const relaciones: Relacion[] = fk.map((f) => ({
    tabla: f.tabla,
    columna: f.columna,
    padre: f.padre,
    clave: f.clave,
  }));

  // Orden topológico por las FK obligatorias (NOT NULL) entre tablas con tenant.
  const pendientes = new Set(conTenant);
  const orden: string[] = [];
  const obligatorias = (t: string) =>
    relaciones.filter(
      (r) =>
        r.tabla === t &&
        r.padre !== t &&
        conTenant.has(r.padre) &&
        r.columna !== 'tenant_id' &&
        !columnas[t].find((c) => c.nombre === r.columna)?.nulo,
    );
  // `programas` primero: crea la organización y todo cuelga de ella.
  orden.push('programas');
  pendientes.delete('programas');
  while (pendientes.size) {
    const listas = [...pendientes].filter((t) =>
      obligatorias(t).every((r) => !pendientes.has(r.padre)),
    );
    if (!listas.length)
      throw new Error(
        `Ciclo de FK obligatorias entre: ${[...pendientes].join(', ')}`,
      );
    for (const t of listas.sort()) {
      orden.push(t);
      pendientes.delete(t);
    }
  }
  return { tablas: orden, columnas, llaves, relaciones };
}

/** Valores fijos que el catálogo no deduce (CHECK, formatos, semántica). */
const AJUSTES: Record<string, (t: Tenant) => Record<string, unknown>> = {
  programas: (t) => ({
    codigo: t.codigo,
    es_demo: false,
    plantilla_codigo: null,
    personal_sin_programa: false,
  }),
  organizaciones: () => ({}),
  // 0149 (SS-31): un archivo «limpio» exige una url bajo /uploads/.
  almacenamiento_subidas: (t) => ({
    estado: 'limpio',
    url: `/uploads/${t.marca}-archivo.pdf`,
  }),
  alertas_vencimiento: () => ({ tipo_entidad: 'equipo_calibracion' }),
  cadenas_custodia: () => ({ estado: 'borrador' }),
  ficha_conflictos_sync: () => ({
    decision: null,
    version_base: 1,
    version_detectada: 2,
  }),
  ficha_firmas: () => ({ estado_firma: 'capturada' }),
  fichas_monitoreo: () => ({ hora_inicio: '08:00', hora_fin: '16:00' }),
  gas_archivos_originales: (t) => {
    const contenido = Buffer.from(`${t.marca} archivo original`);

    return {
      contenido,
      tamano_bytes: contenido.length,
      sha256: createHash('sha256').update(contenido).digest('hex'),
    };
  },
  gas_registro_seguridad: () => ({ estado: 'borrador', cerrado_en: null }),
  gas_migracion_espacio: () => ({ accion: 'copiada' }),
  historial_ficha: () => ({ accion: 'enviada' }),
  horas_extra_solicitudes: () => ({ horas_solicitadas: 2 }),
  informe_versiones: () => ({ estado: 'borrador', formato: 'pdf' }),
  jornadas_campo: () => ({ horas_jornada: 8 }),
  notificacion_eventos: (t) => ({
    evento: 'calibracion',
    datos: JSON.stringify({ referencia: t.marca, fecha: FECHA }),
    procesado_en: `${FECHA}T13:00:00Z`,
  }),
  notificacion_preferencias: () => ({
    evento: 'calibracion',
    canales: JSON.stringify(['correo']),
  }),
  notificacion_reglas: (t) => ({
    evento: 'calibracion',
    regla: JSON.stringify({
      canales: ['correo'],
      destinatarios: [t.usuario.id],
      autorFicha: false,
      plantillas: {
        correo: { titulo: t.marca, mensaje: t.marca },
        push: { titulo: t.marca, mensaje: t.marca },
      },
    }),
  }),
  notificacion_envios: () => ({ estado: 'aceptado', canal: 'correo' }),
  plantillas_entregables: () => ({
    agente_id: null,
    ambito: 'base',
    tipo: 'informe',
    version: 1,
  }),
  regimenes_laborales: (t) => ({
    codigo: t.id === TENANT_A.id ? '91x1' : '92x1',
  }),
  retencion_bloqueos: () => ({
    tipo: 'fichas',
    fuente: null,
    recurso_id: null,
    liberado_en: null,
    liberado_por: null,
    motivo_liberacion: null,
  }),
  // SS-43 (DEF-32): roles_tenant_nombre_check exige ^[a-z][a-z0-9_]{1,49}$.
  roles_tenant: (t) => ({ nombre: `${t.marca.toLowerCase()}_rol` }),
  // El rol propio se asigna a la «persona» del tenant (id = tenant.id), NO al
  // atacante: con un rol propio el administrador pierde los permisos no
  // delegables y todo endpoint respondería 403.
  roles_tenant_asignaciones: (t) => ({ usuario_id: t.id }),
  lmp_evaluaciones: () => ({ estado: 'conforme' }),
  // SS-43 (DEF-33): los DTO de usuarios, personal y fichas exigen un DNI numérico
  // (7 a 15 dígitos, 8 como máximo en fichas); «HT22A» daba 400 a la petición de A.
  personal: (t) => ({ dni: t.id === TENANT_A.id ? '72000001' : '72000002' }),
  // Una lectura de CO muy alta: genera una alarma real, que es lo que piden
  // PUT /monitoreo/analisis-datos/alarmas/justificaciones y los endpoints de gases.
  gas_lecturas: () => ({ gas: 'CO', unidad: 'ppm', valor: 5000 }),
  gas_umbrales: () => ({
    gas: 'CO',
    unidad: 'ppm',
    evacuacion: 1,
    limite_superior: 1,
  }),
  retencion_ejecuciones: () => ({ origen: 'manual' }),
  retencion_politicas: () => ({ tipo: 'fichas' }),
  retencion_recursos: () => ({ tipo: 'fichas', fuente: 'fichas_monitoreo' }),
  sedes_config_mensual: () => ({ anio_mes: '2026-11' }),
  exportaciones_excel: () => ({ estado: 'lista' }),
};

const FECHA = '2026-11-10';

function valorGenerado(t: Tenant, tabla: string, c: Columna): unknown {
  switch (c.categoria) {
    case 'S': {
      if (c.udt === 'bpchar' && c.largo && c.largo < 5)
        return 'x'.repeat(c.largo);
      const base = /email|correo/.test(c.nombre)
        ? `${t.marca.toLowerCase()}-${tabla}@ht22.test`
        : `${t.marca}-${tabla}-${c.nombre}`;
      if (!c.largo || base.length <= c.largo) return base;
      // Las columnas cortas (códigos, siglas) quedan solo con la marca.
      return c.largo >= t.marca.length ? t.marca : t.marca.slice(-c.largo);
    }
    case 'N':
      return /^(int2|int4|int8)$/.test(c.udt) ? 1 : 1.5;
    case 'B':
      return false;
    case 'D':
      if (c.udt === 'date') return FECHA;
      if (c.udt === 'time' || c.udt === 'timetz') return '08:00';
      return `${FECHA}T13:00:00Z`;
    case 'E':
      return c.enumValores?.[0] ?? null;
    case 'A':
      return c.udt === '_text' || c.udt === '_varchar' ? `{${t.marca}}` : '{}';
    case 'T':
      return '1 hour';
    default:
      if (c.udt === 'uuid') return null; // las uuid sin FK se resuelven aparte
      if (c.udt === 'jsonb' || c.udt === 'json')
        return JSON.stringify({ ht22: t.marca });
      if (c.udt === 'bytea') return Buffer.from(t.marca);
      if (c.udt === 'inet') return '127.0.0.1';
      return null;
  }
}

interface Contexto {
  rolAdministrador: string;
  presetId: string | null;
  moduloClave: string;
  /** Norma global (sin tenant) a la que apuntan lmp_configuraciones de A y de B. */
  normaId: string | null;
}

/**
 * Tablas con tenant que la suite NO siembra a propósito, con el motivo. Está
 * vacía: SS-43 (DEF-32) exige 83/83. Si una tabla nueva no se puede sembrar,
 * se corrige datos-tenants.ts; solo se agrega aquí con una razón que lo
 * justifique, y el resumen la lista.
 */
export const SIEMBRA_JUSTIFICADA: Record<string, string> = {};

function fila(
  cat: Catalogo,
  ctx: Contexto,
  t: Tenant,
  tabla: string,
  insertadas: Set<string>,
): Record<string, unknown> {
  const valores: Record<string, unknown> = {};
  const pk = cat.llaves[tabla] ?? [];
  for (const c of cat.columnas[tabla]) {
    if (c.generada) continue;
    // El trigger de HU-26 fija la revisión publicada y su definición.
    if (
      tabla === 'fichas_monitoreo' &&
      ['agente_version_id', 'agente_definicion'].includes(c.nombre)
    )
      continue;
    const rel = cat.relaciones.find(
      (r) => r.tabla === tabla && r.columna === c.nombre,
    );
    if (c.nombre === 'tenant_id') {
      valores.tenant_id = t.id;
      continue;
    }
    if (pk.includes(c.nombre) && !rel) {
      valores[c.nombre] =
        c.udt === 'uuid'
          ? t.id
          : c.categoria === 'N'
            ? t.numero
            : valorGenerado(t, tabla, c);
      continue;
    }
    if (rel) {
      if (rel.padre === tabla) continue; // auto-referencia: queda null
      if (rel.padre === 'usuarios') valores[c.nombre] = t.usuario.id;
      else if (rel.padre === 'roles') valores[c.nombre] = ctx.rolAdministrador;
      else if (rel.padre === 'presets_ficha') valores[c.nombre] = ctx.presetId;
      else if (rel.padre === 'modulos') valores[c.nombre] = ctx.moduloClave;
      else if (rel.padre === 'organizaciones') valores[c.nombre] = t.id;
      else if (rel.padre === 'gas_lecturas') valores[c.nombre] = t.numero;
      else if (rel.padre === 'lmp_normas_globales')
        valores[c.nombre] = ctx.normaId;
      else if (insertadas.has(rel.padre)) valores[c.nombre] = t.id;
      else if (!c.nulo)
        throw new Error(`${tabla}.${c.nombre} → ${rel.padre} sin fila previa`);
      continue;
    }
    if (c.defecto) continue;
    if (c.nulo && c.categoria !== 'S') continue;
    if (c.udt === 'uuid') {
      // uuid sin FK declarada (referencias blandas): se apuntan al mismo id.
      valores[c.nombre] = t.id;
      continue;
    }
    valores[c.nombre] = valorGenerado(t, tabla, c);
  }
  Object.assign(valores, AJUSTES[tabla]?.(t) ?? {});
  return valores;
}

export interface ResultadoSiembra {
  tablas: string[];
  /** Tablas en las que no se pudo insertar, con el motivo. */
  omitidas: Record<string, string>;
  catalogo: Catalogo;
}

/** Borra cualquier dato previo de los dos tenants (ON DELETE CASCADE desde programas). */
async function limpiar(sql: postgres.Sql, cat: Catalogo) {
  const ids = [TENANT_A.id, TENANT_B.id];
  const usuariosIds = [
    TENANT_A.usuario.id,
    TENANT_B.usuario.id,
    TENANT_A.id,
    TENANT_B.id,
    OWNER_AUTOPRUEBA.id,
    ...ROLES_ATACANTE.map((r) => usuarioDeRol(r).id),
  ];
  // Varias vueltas: el orden inverso de inserción, y lo que una FK sin
  // cascada deja colgando se borra en la siguiente.
  const tablas = [...cat.tablas].reverse();
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    let errores = 0;
    for (const t of tablas) {
      try {
        await sql.unsafe(
          `DELETE FROM "${t}" WHERE tenant_id = ANY($1::uuid[])`,
          [ids],
        );
      } catch {
        errores++;
      }
    }
    if (!errores) break;
  }
  await sql`DELETE FROM sesiones WHERE usuario_id = ANY(${usuariosIds}::uuid[])`;
  for (const t of Object.keys(cat.columnas)) {
    for (const r of cat.relaciones.filter(
      (x) => x.tabla === t && x.padre === 'usuarios' && t !== 'usuarios',
    )) {
      // auditoria_acciones es inmutable (0110): sus filas se quedan y, por
      // eso, los usuarios de la suite se reutilizan en vez de recrearse.
      if (t === 'auditoria_acciones') continue;
      if (cat.columnas[t].find((c) => c.nombre === r.columna)?.nulo)
        await sql.unsafe(
          `UPDATE "${t}" SET "${r.columna}" = NULL WHERE "${r.columna}" = ANY($1::uuid[])`,
          [usuariosIds],
        );
      else
        await sql.unsafe(
          `DELETE FROM "${t}" WHERE "${r.columna}" = ANY($1::uuid[])`,
          [usuariosIds],
        );
    }
  }
  await sql`DELETE FROM usuarios WHERE id = ANY(${usuariosIds}::uuid[])`.catch(
    () =>
      sql`UPDATE usuarios SET programa_id = NULL WHERE id = ANY(${usuariosIds}::uuid[])`,
  );
  await sql`DELETE FROM organizaciones WHERE id = ANY(${ids}::uuid[])`.catch(
    () => undefined,
  );
}

async function insertar(
  sql: postgres.Sql | postgres.TransactionSql,
  tabla: string,
  valores: Record<string, unknown>,
) {
  const cols = Object.keys(valores);
  await sql.unsafe(
    `INSERT INTO "${tabla}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols
      .map((_, i) => `$${i + 1}`)
      .join(',')}) ON CONFLICT DO NOTHING`,
    cols.map((c) => valores[c]) as never[],
  );
}

/**
 * Siembra los dos tenants. Las tablas en las que no se pudo insertar no
 * detienen la siembra: se devuelven en `omitidas` y la suite las informa como
 * huecos de cobertura.
 */
export async function sembrarDosTenants(
  sql: postgres.Sql,
  modulosRequeridos: string[] = [],
  permisosRequeridos: string[] = [],
): Promise<ResultadoSiembra> {
  const cat = await leerCatalogo(sql);
  await limpiar(sql, cat);

  // La base del CI sale de `drizzle-kit push` y no trae el catálogo de
  // módulos (lo siembran migraciones). Se crean los que piden los endpoints.
  for (const clave of modulosRequeridos)
    await sql`INSERT INTO modulos (clave, etiqueta) VALUES (${clave}, ${clave}) ON CONFLICT DO NOTHING`;

  // Igual con los permisos: el CI siembra el RBAC base, no todo lo que piden
  // los @RequierePermiso. Un permiso que falta es un 403 que no prueba nada.
  for (const clave of permisosRequeridos) {
    const [modulo, accion] = clave.split(':');
    await sql`INSERT INTO permisos (modulo, accion) SELECT ${modulo}, ${accion}
      WHERE NOT EXISTS (SELECT 1 FROM permisos WHERE modulo = ${modulo} AND accion = ${accion})`;
  }

  const [rol] = await sql`SELECT id FROM roles WHERE nombre = 'administrador'`;
  if (!rol)
    throw new Error(
      'Falta el rol administrador (scripts/ci-preparar-base.ts).',
    );
  const [preset] = await sql`SELECT id FROM presets_ficha ORDER BY 1 LIMIT 1`;
  const [modulo] = await sql`SELECT clave FROM modulos ORDER BY 1 LIMIT 1`;
  // Las normas LMP son globales (sin tenant): lmp_configuraciones de cada
  // organización apunta a una. Se crea una de prueba si no hay ninguna.
  const [norma] = await sql`
    INSERT INTO lmp_normas_globales (codigo, version, agente_clave, parametro, campo, unidad, comparador, valor, fuente)
    VALUES ('HT22', '1', 'ht22', 'ht22', 'ht22', 'mg/m3', 'maximo', 1, 'HT22 norma de prueba')
    ON CONFLICT (codigo, version, agente_clave, campo) DO UPDATE SET activo = true
    RETURNING id`.catch(() => [] as { id: string }[]);
  const ctx: Contexto = {
    rolAdministrador: rol.id,
    presetId: preset?.id ?? null,
    moduloClave: modulo?.clave ?? 'proyectos',
    normaId: norma?.id ?? null,
  };

  // El administrador de la base desechable recibe todo el catálogo de
  // permisos: así cada endpoint con @RequierePermiso llega al servicio y el
  // intento cruzado se prueba de verdad, en vez de cortarse en un 403.
  await sql`
    INSERT INTO roles_permisos (rol_id, permiso_id)
    SELECT r.id, p.id FROM permisos p CROSS JOIN roles r
     WHERE r.nombre = ANY(${['administrador', ...ROLES_ATACANTE]})
       AND NOT EXISTS (SELECT 1 FROM roles_permisos x WHERE x.rol_id = r.id AND x.permiso_id = p.id)`;

  // La base del CI no siembra el rol owner (no es de ningún programa).
  await sql`INSERT INTO roles (nombre, etiqueta) SELECT 'owner', 'Owner' WHERE NOT EXISTS (SELECT 1 FROM roles WHERE nombre = 'owner')`;
  const [owner] = await sql`SELECT id FROM roles WHERE nombre = 'owner'`;
  if (owner)
    await sql`
      INSERT INTO usuarios (id, rol_id, nombres, apellidos, email, password_hash)
      VALUES (${OWNER_AUTOPRUEBA.id}, ${owner.id}, 'HT22-owner', 'HT22-owner',
              ${OWNER_AUTOPRUEBA.email}, ${await hash(OWNER_AUTOPRUEBA.password, 10)})
        ON CONFLICT (id) DO UPDATE SET rol_id = excluded.rol_id, password_hash = excluded.password_hash,
          email = excluded.email, activo = true, bloqueado_hasta = NULL, intentos_fallidos = 0, programa_id = NULL`;

  const omitidas: Record<string, string> = {};
  const hechasPor = new Map<string, Set<string>>();
  const passwordHash = await hash(CLAVE, 10);

  for (const tenant of [TENANT_A, TENANT_B]) {
    const insertadas = new Set<string>();
    // Usuarios del tenant (identidad global): el que ataca o es atacado y uno
    // con id = tenant.id, para que `/usuarios/:id` también apunte a una
    // persona del otro tenant. Van antes que el programa, que los referencia
    // como responsable; su programa_id se completa en cuanto existe.
    for (const [id, email] of [
      [tenant.usuario.id, tenant.usuario.email],
      [tenant.id, `${tenant.marca.toLowerCase()}-persona@ht22.test`],
    ]) {
      await sql`
        INSERT INTO usuarios (id, rol_id, nombres, apellidos, email, password_hash)
        VALUES (${id}, ${rol.id}, ${tenant.marca + '-nombres'}, ${tenant.marca + '-apellidos'},
                ${email}, ${passwordHash})
        ON CONFLICT (id) DO UPDATE SET rol_id = excluded.rol_id, password_hash = excluded.password_hash,
          email = excluded.email, activo = true, bloqueado_hasta = NULL, intentos_fallidos = 0, programa_id = NULL`;
    }
    insertadas.add('usuarios');
    for (const tabla of cat.tablas) {
      if (omitidas[tabla]) continue;
      try {
        await sql.begin(async (tx) => {
          if (tabla === 'agente_definicion_versiones') {
            const [vigente] =
              await tx`SELECT id FROM agente_definicion_versiones WHERE tenant_id = ${tenant.id} AND agente_id = ${tenant.id}`;
            if (!vigente)
              throw new Error(
                'El agente de prueba no tiene versión publicada.',
              );
          } else {
            await insertar(
              tx,
              tabla,
              fila(cat, ctx, tenant, tabla, insertadas),
            );
          }
        });
        insertadas.add(tabla);
      } catch (e) {
        omitidas[tabla] = `${tenant.marca}: ${(e as Error).message}`;
        if (tabla === 'programas')
          throw new Error(
            `No se pudo crear el programa ${tenant.marca}: ${(e as Error).message}`,
          );
      }
      if (tabla === 'programas')
        await sql`UPDATE usuarios SET programa_id = ${tenant.id} WHERE id IN (${tenant.usuario.id}, ${tenant.id})`;
    }
    hechasPor.set(tenant.id, insertadas);

    // Segunda pasada: FK opcionales hacia tablas que se llenaron después.
    for (const r of cat.relaciones) {
      if (
        !insertadas.has(r.tabla) ||
        !insertadas.has(r.padre) ||
        r.tabla === 'usuarios' ||
        r.padre === r.tabla ||
        r.columna === 'tenant_id'
      )
        continue;
      const col = cat.columnas[r.tabla].find((c) => c.nombre === r.columna);
      if (!col?.nulo || col.udt !== 'uuid') continue;
      try {
        await sql.begin((tx) =>
          tx.unsafe(
            `UPDATE "${r.tabla}" SET "${r.columna}" = $1 WHERE tenant_id = $1 AND "${r.columna}" IS NULL`,
            [tenant.id],
          ),
        );
      } catch {
        // Una FK opcional que no se puede enlazar no impide el resto.
      }
    }

    // Membresía, módulos y visibilidad: sin esto el usuario recibe 403 antes
    // de llegar al servicio y la prueba no prueba nada.
    await sql`
      INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo)
      VALUES (${tenant.usuario.id}, ${tenant.id}, ${rol.id}, true),
             (${tenant.id}, ${tenant.id}, ${rol.id}, true)
      ON CONFLICT DO NOTHING`;
    if (tenant === TENANT_A) {
      for (const nombre of ROLES_ATACANTE) {
        const [r] = await sql`SELECT id FROM roles WHERE nombre = ${nombre}`;
        if (!r) continue;
        const u = usuarioDeRol(nombre);
        await sql`
          INSERT INTO usuarios (id, rol_id, nombres, apellidos, email, password_hash, programa_id)
          VALUES (${u.id}, ${r.id}, ${'HT22A-' + nombre}, 'HT22A', ${u.email}, ${passwordHash}, ${tenant.id})
          ON CONFLICT (id) DO UPDATE SET rol_id = excluded.rol_id, password_hash = excluded.password_hash,
            activo = true, bloqueado_hasta = NULL, intentos_fallidos = 0, programa_id = excluded.programa_id`;
        await sql`
          INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo)
          VALUES (${u.id}, ${tenant.id}, ${r.id}, true) ON CONFLICT DO NOTHING`;
        await sql`
          INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible, tenant_id)
          SELECT ${tenant.id}, ${r.id}, m.clave, true, ${tenant.id} FROM modulos m
          ON CONFLICT DO NOTHING`;
      }
    }
    await sql`
      INSERT INTO programa_modulos (programa_id, modulo_clave, tenant_id)
      SELECT ${tenant.id}, m.clave, ${tenant.id} FROM modulos m
      ON CONFLICT DO NOTHING`;
    await sql`UPDATE programa_modulos SET activo = true WHERE programa_id = ${tenant.id}`.catch(
      () => undefined,
    );
    await sql`UPDATE programa_rol_modulos SET visible = true WHERE programa_id = ${tenant.id}`;
    await sql`
      INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible, tenant_id)
      SELECT ${tenant.id}, ${rol.id}, m.clave, true, ${tenant.id} FROM modulos m
      ON CONFLICT DO NOTHING`;
  }

  // SS-43 (DEF-32): una tabla está sembrada solo si tiene filas de A Y de B.
  const deA = hechasPor.get(TENANT_A.id) ?? new Set<string>();
  const deB = hechasPor.get(TENANT_B.id) ?? new Set<string>();
  const tablas = cat.tablas.filter((t) => deA.has(t) && deB.has(t));
  for (const t of cat.tablas)
    if (!omitidas[t] && !(deA.has(t) && deB.has(t)))
      omitidas[t] = 'sin filas de A o de B';
  return { tablas, omitidas, catalogo: cat };
}
