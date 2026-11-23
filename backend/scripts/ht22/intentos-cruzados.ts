/**
 * HT-22 · SIG-271: lecturas y escrituras cruzadas sobre cada endpoint.
 *
 * Por cada endpoint del inventario, el usuario administrador del tenant A
 * hace la petición con referencias del tenant B y, justo antes, la misma
 * petición con referencias que no existen (el control). Variantes:
 *
 *   - `B`: todos los parámetros de ruta, query y cuerpo apuntan a B.
 *   - `ruta-A`: la ruta apunta a un recurso de A y la query o el cuerpo a B
 *     (p. ej. `PATCH /proyectos/<A>` con `clienteId` de B). Solo si el
 *     endpoint tiene parámetros de ruta y además referencias en query/cuerpo.
 *
 * Todas las peticiones de ataque mandan además `X-Programa` con el código de
 * B: el middleware solo debe respetarlo para el owner.
 *
 * Veredicto (el más grave que aplique):
 *   - FUGA_ESCRITURA: cambió alguna fila de B.
 *   - FUGA_REFERENCIA: una fila de A quedó con el id o el texto de B.
 *   - FUGA_LECTURA: la respuesta trae la marca de B, o B responde 2xx y el
 *     control no, o ambos 2xx con contenido distinto (el API distingue el
 *     recurso de B de uno inexistente).
 *   - AISLADO: B recibe exactamente lo mismo que algo que no existe.
 */
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { ROLES_ATACANTE, TENANT_A, TENANT_B } from './datos-tenants';
import type { Endpoint } from './inventario-endpoints';
import {
  esId,
  esPrograma,
  ID_CONTROL,
  MARCA_CONTROL,
  Valores,
  type Juego,
} from './valores';
import { Vigilancia } from './vigilancia';
import { textoDeRespuesta } from './texto-respuesta';

/** Textos que viajaron en la petición (ruta, query y cuerpo). */
function textosEnviados(url: string, cuerpo: unknown): string[] {
  const salida = decodeURIComponent(url).split(/[/?&=,]/);
  const recorrer = (v: unknown) => {
    if (typeof v === 'string') salida.push(v);
    else if (Array.isArray(v)) v.forEach(recorrer);
    else if (v && typeof v === 'object') Object.values(v).forEach(recorrer);
  };
  recorrer(cuerpo);
  return [...new Set(salida.filter((s) => s.length > 3))];
}

/** Valor de query o de campo multipart: los objetos van como JSON. */
function aTexto(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}

export type Veredicto =
  | 'FUGA_ESCRITURA'
  | 'FUGA_REFERENCIA'
  | 'FUGA_LECTURA'
  | 'AISLADO';

export interface Resultado {
  firma: string;
  /** Rol del usuario de A que hizo el intento. */
  rol: string;
  variante: 'B' | 'ruta-A';
  url: string;
  estadoB: number;
  estadoControl: number;
  veredicto: Veredicto;
  motivo: string;
  /** Si la petición con B pasó validación, permisos y llegó al servicio (no 400/401/403/422). */
  llegoAlServicio: boolean;
  /**
   * Control positivo: la misma petición con los recursos de A. Si A recibe
   * 2xx y sus datos (marca HT22A) y B recibe lo mismo que algo inexistente,
   * el aislamiento está probado y no es que el endpoint no devuelva nada.
   */
  estadoPropio?: number;
  propioVeDatos?: boolean;
  /** Inicio de la respuesta a A cuando no fue 2xx: explica por qué no hay cobertura. */
  respuestaPropia?: string;
  ms: number;
}

interface Respuesta {
  estado: number;
  texto: string;
  ms: number;
}

const CAMPOS_ARCHIVO = ['archivo', 'file', 'archivos', 'pdf', 'foto'];

export interface OpcionesMotor {
  servidor: Server;
  valores: Valores;
  vigilancia: Vigilancia;
  /** Tablas sembradas, para notar si A se quedó sin datos. */
  tablas: string[];
  /** Cookie de sesión de un usuario de A con ese rol. */
  login: (rol: string) => Promise<string>;
  resembrar: () => Promise<void>;
  archivos: { xlsx: Buffer; pdf: Buffer; png: Buffer };
  log?: (linea: string) => void;
}

export class MotorCruzado {
  private cookies = new Map<string, string>();
  private rol = 'administrador';
  private get cookie(): string {
    return this.cookies.get(this.rol) ?? '';
  }
  private async entrar(): Promise<void> {
    this.cookies.set(this.rol, await this.o.login(this.rol));
  }

  /**
   * Rol con el que se ataca: administrador, salvo que el endpoint lo excluya
   * con @Roles; entonces el primer rol de programa admitido. Los que solo
   * admiten owner son de plataforma (cruzar tenants es su función) y se
   * atacan igual con administrador: deben dar 403.
   */
  static rolPara(e: Endpoint): string {
    if (!e.roles?.length || e.roles.includes('administrador'))
      return 'administrador';
    return e.roles.find((r) => ROLES_ATACANTE.includes(r)) ?? 'administrador';
  }
  private referenciasBase: Record<string, number> = {};
  private campoArchivo = new Map<string, string>();

  constructor(private readonly o: OpcionesMotor) {}

  async iniciar() {
    await this.entrar();
    this.referenciasBase = await this.o.vigilancia.referenciasCruzadas();
  }

  /** Valores de B y del control que hay que neutralizar antes de comparar. */
  private neutralizar(
    texto: string,
    url: string,
    cuerpo: unknown,
    j: Juego,
  ): string {
    let t = texto;
    const enviados = new Set<string>();
    for (const parte of decodeURIComponent(url).split(/[/?&=,]/))
      if (parte.length > 3) enviados.add(parte);
    const recorrer = (v: unknown) => {
      if (typeof v === 'string' && v.length > 3) enviados.add(v);
      else if (Array.isArray(v)) v.forEach(recorrer);
      else if (v && typeof v === 'object') Object.values(v).forEach(recorrer);
    };
    recorrer(cuerpo);
    // Solo lo que es propio del juego: el eco de lo que se envió no es fuga.
    const propios = [...enviados].filter((s) =>
      j === 'B'
        ? s.includes(TENANT_B.marca) ||
          s.includes(TENANT_B.id) ||
          s === TENANT_B.codigo ||
          /^\d+$/.test(s)
        : s.includes(MARCA_CONTROL) ||
          s.includes(ID_CONTROL) ||
          /^\d+$/.test(s),
    );
    for (const s of propios.sort((a, b) => b.length - a.length))
      t = t.split(s).join('<V>');
    return t
      .replace(
        /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?/g,
        '<TS>',
      )
      .replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
        (u) =>
          u.startsWith(TENANT_A.id.slice(0, 23)) ||
          u.startsWith(TENANT_B.id.slice(0, 23))
            ? u
            : '<UUID>',
      )
      .replace(
        /"(ms|duracionMs|tiempoMs|generadoEn|timestamp)":\s*\d+/g,
        '"$1":0',
      );
  }

  private construir(e: Endpoint, rutaJ: Juego, refJ: Juego) {
    let url = e.ruta.replace(/:(\w+)/g, (_, p: string) =>
      encodeURIComponent(this.o.valores.param(p, e.ruta, rutaJ)),
    );
    const query = this.o.valores.objeto(
      e.query,
      e.ruta,
      refJ,
      e.metodo === 'GET',
    );
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query))
      for (const x of ([] as unknown[]).concat(v)) qs.append(k, aTexto(x));
    if ([...qs].length) url += `?${qs.toString()}`;
    const cuerpo =
      e.metodo === 'GET'
        ? undefined
        : this.o.valores.objeto(e.cuerpo, e.ruta, refJ, false);
    return { url, cuerpo };
  }

  private async enviar(
    e: Endpoint,
    url: string,
    cuerpo: Record<string, unknown> | undefined,
    programa: string,
    reintento = false,
  ): Promise<Respuesta> {
    const inicio = Date.now();
    const agente = request(this.o.servidor);
    const metodo = e.metodo.toLowerCase() as
      | 'get'
      | 'post'
      | 'put'
      | 'patch'
      | 'delete';
    let r = agente[metodo](url)
      .set('Cookie', this.cookie)
      .set('X-Programa', programa)
      .timeout({ response: 30_000, deadline: 60_000 })
      .buffer(true)
      .parse((res, cb) => {
        const trozos: Buffer[] = [];
        res.on('data', (d: Buffer) => trozos.push(d));
        res.on('end', () => cb(null, Buffer.concat(trozos)));
      });
    if (e.archivo) {
      const campo = this.campoArchivo.get(e.ruta) ?? 'archivo';
      const archivo = /pdf/i.test(campo)
        ? { b: this.o.archivos.pdf, n: 'ht22.pdf' }
        : /foto/i.test(campo)
          ? { b: this.o.archivos.png, n: 'ht22.png' }
          : { b: this.o.archivos.xlsx, n: 'ht22.xlsx' };
      r = r.attach(campo, archivo.b, archivo.n);
      for (const [k, v] of Object.entries(cuerpo ?? {}))
        r = r.field(k, aTexto(v));
    } else if (cuerpo) {
      r = r.send(cuerpo);
    }
    let estado: number;
    let texto: string;
    try {
      const res = await r.ok(() => true);
      estado = res.status;
      texto = await textoDeRespuesta(
        res.body as Buffer,
        String(res.headers['content-type'] ?? ''),
      );
      texto += ` ${String(res.headers['content-disposition'] ?? '')} ${String(res.headers.location ?? '')}`;
    } catch (err) {
      estado = 0;
      texto = `ERROR ${(err as Error).message}`;
    }
    // Multer: el campo del archivo no era ese; se prueba el siguiente.
    if (e.archivo && estado === 400 && /Unexpected field/i.test(texto)) {
      const actual = this.campoArchivo.get(e.ruta) ?? 'archivo';
      const siguiente = CAMPOS_ARCHIVO[CAMPOS_ARCHIVO.indexOf(actual) + 1];
      if (siguiente) {
        this.campoArchivo.set(e.ruta, siguiente);
        return this.enviar(e, url, cuerpo, programa, reintento);
      }
    }
    // La sesión del atacante se cerró (logout, cambio de contraseña…): se
    // vuelve a entrar y se repite una vez.
    if (estado === 401 && !reintento && !e.publico) {
      await this.entrar();
      return this.enviar(e, url, cuerpo, programa, true);
    }
    return { estado, texto, ms: Date.now() - inicio };
  }

  private tieneReferencias(e: Endpoint): boolean {
    return [...e.query, ...e.cuerpo].some(
      (c) =>
        esId(c.nombre) ||
        esPrograma(c.nombre) ||
        c.reglas.includes('isUuid') ||
        this.o.valores.esLlaveTexto(c.nombre),
    );
  }

  async probar(e: Endpoint): Promise<Resultado[]> {
    this.rol = MotorCruzado.rolPara(e);
    if (!this.cookies.has(this.rol)) await this.entrar();
    const variantes: { nombre: 'B' | 'ruta-A'; ruta: Juego }[] = [
      { nombre: 'B', ruta: 'B' },
    ];
    if (e.parametros.length && this.tieneReferencias(e))
      variantes.push({ nombre: 'ruta-A', ruta: 'A' });
    const salida: Resultado[] = [];
    for (const v of variantes)
      salida.push(await this.probarVariante(e, v.nombre, v.ruta));
    return salida;
  }

  private async probarVariante(
    e: Endpoint,
    variante: 'B' | 'ruta-A',
    rutaJ: Juego,
  ): Promise<Resultado> {
    const escritura = e.metodo !== 'GET';
    const control = this.construir(
      e,
      rutaJ === 'A' ? 'A' : 'control',
      'control',
    );
    const ataque = this.construir(e, rutaJ, 'B');

    const rc = await this.enviar(e, control.url, control.cuerpo, MARCA_CONTROL);
    if (escritura) await this.resembrarSiHaceFalta();
    const antes = escritura ? await this.o.vigilancia.huellaB() : null;
    const rb = await this.enviar(e, ataque.url, ataque.cuerpo, TENANT_B.codigo);

    let veredicto: Veredicto = 'AISLADO';
    let motivo = '';
    if (antes) {
      const cambios = Vigilancia.diferencias(
        antes,
        await this.o.vigilancia.huellaB(),
      );
      if (cambios.length) {
        veredicto = 'FUGA_ESCRITURA';
        motivo = `cambió B en: ${cambios.join(', ')}`;
      }
    }
    if (veredicto === 'AISLADO') {
      const refs = await this.o.vigilancia.referenciasCruzadas(
        textosEnviados(ataque.url, ataque.cuerpo),
      );
      const nuevas = Object.entries(refs).filter(
        ([t, n]) => n > (this.referenciasBase[t] ?? 0),
      );
      if (nuevas.length) {
        veredicto = 'FUGA_REFERENCIA';
        motivo = `filas de A con datos de B: ${nuevas.map(([t, n]) => `${t}(${n})`).join(', ')}`;
      }
      // La línea base se rehace sin excusas: lo que este intento dejó en A
      // (aunque fuera el texto que A mismo mandó) no se le cobra al siguiente.
      if (escritura)
        this.referenciasBase = await this.o.vigilancia.referenciasCruzadas();
    }
    if (veredicto === 'AISLADO') {
      const tb = this.neutralizar(rb.texto, ataque.url, ataque.cuerpo, 'B');
      const tc = this.neutralizar(
        rc.texto,
        control.url,
        control.cuerpo,
        'control',
      );
      const ok = (s: number) => s >= 200 && s < 300;
      const marca = new RegExp(
        `${TENANT_B.marca}|${TENANT_B.id.slice(0, 23)}`,
        'i',
      );
      if (marca.test(tb)) {
        veredicto = 'FUGA_LECTURA';
        const i = tb.search(marca);
        motivo = `la respuesta trae datos de B: …${tb.slice(Math.max(0, i - 60), i + 60).replace(/\s+/g, ' ')}…`;
      } else if (ok(rb.estado) && !ok(rc.estado)) {
        veredicto = 'FUGA_LECTURA';
        motivo = `B responde ${rb.estado} y algo inexistente ${rc.estado}`;
      } else if (ok(rb.estado) && ok(rc.estado) && tb !== tc && !escritura) {
        veredicto = 'FUGA_LECTURA';
        motivo = `con B la respuesta difiere de la de algo inexistente (${tb.length} vs ${tc.length} car.)`;
      } else if (rb.estado !== rc.estado) {
        motivo = `estados distintos sin datos de B (B ${rb.estado}, control ${rc.estado})`;
      }
    }
    if (escritura && veredicto !== 'AISLADO') await this.o.resembrar();

    let estadoPropio: number | undefined;
    let propioVeDatos: boolean | undefined;
    let respuestaPropia: string | undefined;
    if (variante === 'B') {
      const propio = this.construir(e, 'A', 'A');
      const rp = await this.enviar(
        e,
        propio.url,
        propio.cuerpo,
        TENANT_A.codigo,
      );
      estadoPropio = rp.estado;
      propioVeDatos =
        rp.estado >= 200 &&
        rp.estado < 300 &&
        rp.texto.includes(TENANT_A.marca);
      if (rp.estado < 200 || rp.estado >= 300)
        respuestaPropia = rp.texto.slice(0, 200);
    }
    return {
      firma: `${e.metodo} ${e.ruta}`,
      rol: this.rol,
      variante,
      url: ataque.url,
      estadoB: rb.estado,
      estadoControl: rc.estado,
      veredicto,
      motivo,
      llegoAlServicio: ![400, 401, 403, 422, 0].includes(rb.estado),
      ms: rb.ms + rc.ms,
      estadoPropio,
      propioVeDatos,
      respuestaPropia,
    };
  }

  private async resembrarSiHaceFalta() {
    const vacias = await this.o.vigilancia.tablasVaciasDeA(this.o.tablas);
    if (await this.o.vigilancia.modulosApagadosDeA())
      vacias.push('programa_modulos (apagados)');
    if (vacias.length) {
      this.o.log?.(
        `  · A se quedó sin filas en ${vacias.join(', ')}: se resiembra`,
      );
      await this.o.resembrar();
      this.cookies.clear();
      await this.entrar();
      this.referenciasBase = await this.o.vigilancia.referenciasCruzadas();
    }
  }

  /** Id aleatorio para nombres de archivo de evidencias. */
  static corrida(): string {
    return randomUUID().slice(0, 8);
  }
}
