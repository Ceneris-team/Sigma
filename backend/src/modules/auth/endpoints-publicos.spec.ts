/**
 * Candado de la superficie pública del API.
 *
 * `JwtAuthGuard` está registrado como APP_GUARD global, así que todo endpoint
 * nace protegido y `@Public()` es la excepción. Antes del cierre de la Fase 0
 * había 150 endpoints alcanzables sin sesión de 375, porque ocho controladores
 * llevaban `@Public()` a NIVEL DE CLASE — entre ellos MonitoreoController, con
 * 64, incluidos los de aprobar y firmar fichas.
 *
 * Este test recorre el código fuente de los controladores y falla si aparece
 * cualquier endpoint público que no esté en la lista blanca. Se hace por
 * análisis estático a propósito: no necesita base de datos ni levantar Nest, y
 * mira exactamente lo que se audita, los decoradores escritos en el archivo.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

/** Los únicos endpoints que pueden responder sin cookie de sesión. */
const LISTA_BLANCA = [
  'POST /auth/login', // emite la cookie; sin él no hay forma de entrar
  'POST /auth/logout', // HU-19: solo cierra la sesión cuyo token presenta, aunque el acceso haya caducado
  'POST /auth/recuperar-contrasena', // HU-19: con límite por IP; responde igual exista o no el correo
  'POST /auth/refresh', // HU-19: su credencial es la cookie sigma_refresh
  'POST /auth/restablecer-contrasena', // HU-19: su credencial es el token del enlace enviado por correo
  'POST /auth/invitaciones/consultar', // HU-18: su credencial es el token del enlace de invitación; con ThrottlerGuard
  'POST /auth/invitaciones/aceptar', // HU-18: su credencial es el token del enlace de invitación, de un solo uso
  'POST /ausencias/sync', // integración RRHH, autenticada con RrhhApiKeyGuard
  'POST /certificados-eliminacion/consultar', // solo lectura, con credencial de enlace y límite por IP
  'POST /notificaciones-organizacion/integracion/emo', // autenticación de la fuente de vencimientos
  'POST /notificaciones-organizacion/integracion/rebote', // autenticación del receptor de rebotes
  'POST /verificar-documento/:token', // HU-31: código opaco y comparación de huella sin exponer la cadena
  'GET /health', // sondeo de nginx/pm2; no devuelve dato de negocio alguno
].sort();

const RAIZ_MODULOS = join(__dirname, '..');
const RAIZ_SRC = join(__dirname, '..', '..');

function controladores(dir: string, acc: string[] = []): string[] {
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) controladores(ruta, acc);
    else if (entrada.name.endsWith('.controller.ts')) acc.push(ruta);
  }
  return acc;
}

interface EndpointPublico {
  firma: string;
  archivo: string;
  origen: 'clase' | 'metodo';
}

const RE_METODO = /^\s*@(Get|Post|Put|Patch|Delete)\(([^)]*)\)/;

function endpointsPublicos(archivo: string): EndpointPublico[] {
  const lineas = readFileSync(archivo, 'utf8').split('\n');
  const encontrados: EndpointPublico[] = [];

  // @Controller() sin indentar, y si su clase lleva @Public() encima.
  const clases: { linea: number; prefijo: string; publica: boolean }[] = [];
  lineas.forEach((l, i) => {
    const m = l.match(/^@Controller\(([^)]*)\)/);
    if (!m) return;
    let publica = false;
    for (let j = i - 1; j >= 0 && j > i - 8; j--) {
      if (/^@Public\(\)/.test(lineas[j])) publica = true;
      if (/^(export\s+)?class/.test(lineas[j])) break;
    }
    clases.push({ linea: i, prefijo: m[1].replace(/['"]/g, ''), publica });
  });

  lineas.forEach((l, i) => {
    const m = l.match(RE_METODO);
    if (!m) return;

    const clase = [...clases].reverse().find((c) => c.linea < i) ?? {
      prefijo: '',
      publica: false,
    };

    // Decoradores contiguos del método, arriba y abajo de la línea de la ruta.
    const alrededor: string[] = [];
    for (let j = i - 1; j >= 0 && /^\s*(@|\/\/|\*|\/\*)/.test(lineas[j]); j--) alrededor.push(lineas[j]);
    for (let j = i + 1; j < lineas.length && /^\s*@/.test(lineas[j]); j++) alrededor.push(lineas[j]);
    const deco = alrededor.join('\n');

    // OJO: dentro de una clase @Public(), un @UseGuards(JwtAuthGuard) por
    // método NO protege — el guard relee la metadata y la encuentra en la
    // clase. Solo @RequiereAuth() lo revierte.
    if (/@RequiereAuth\(\)/.test(deco)) return;
    const porMetodo = /@Public\(\)/.test(deco);
    if (!porMetodo && !clase.publica) return;

    const arg = m[2].replace(/['"[\]]/g, '').split(',')[0].trim();
    const ruta = ('/' + clase.prefijo + '/' + arg).replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
    encontrados.push({
      firma: `${m[1].toUpperCase()} ${ruta}`,
      archivo: archivo.slice(RAIZ_SRC.length + 1).split(sep).join('/'),
      origen: porMetodo ? 'metodo' : 'clase',
    });
  });

  return encontrados;
}

const archivos = [
  ...controladores(RAIZ_MODULOS),
  join(RAIZ_SRC, 'app.controller.ts'),
];
const publicos = archivos.flatMap(endpointsPublicos);

describe('superficie pública del API', () => {
  it('encuentra controladores donde mirar (el test no se apaga solo)', () => {
    // Si un refactor mueve los controladores, este test avisa en vez de pasar
    // en vacío y dar por buena una superficie pública que nadie revisó.
    expect(archivos.length).toBeGreaterThan(20);
  });

  it('solo los endpoints de la lista blanca responden sin sesión', () => {
    const firmas = publicos.map((p) => p.firma).sort();
    expect(firmas).toEqual(LISTA_BLANCA);
  });

  it('ningún controlador vuelve a marcarse @Public() a nivel de clase', () => {
    // Es la forma en que esto se descontroló: un @Public() de clase abre de
    // golpe todos los endpoints presentes y todos los que se añadan después.
    const deClase = publicos.filter((p) => p.origen === 'clase');
    expect(deClase).toEqual([]);
  });

  it('los endpoints públicos que escriben están autenticados de otra forma', () => {
    // Verificar un PDF usa un código aleatorio para consultar su huella.
    const escritura = publicos
      .filter((p) => /^(POST|PATCH|PUT|DELETE)/.test(p.firma))
      .map((p) => p.firma)
      .sort();
    expect(escritura).toEqual([
      'POST /ausencias/sync',
      'POST /auth/invitaciones/aceptar',
      'POST /auth/invitaciones/consultar',
      'POST /auth/login',
      'POST /auth/logout',
      'POST /auth/recuperar-contrasena',
      'POST /auth/refresh',
      'POST /auth/restablecer-contrasena',
      'POST /certificados-eliminacion/consultar',
      'POST /notificaciones-organizacion/integracion/emo',
      'POST /notificaciones-organizacion/integracion/rebote',
      'POST /verificar-documento/:token',
    ]);
  });
});
