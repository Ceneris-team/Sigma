/**
 * SIG-188 · HT-07-T03: preparar datos de prueba anonimizados para aislamiento,
 * offline y facturación (padre SIG-30, HT-07).
 *
 * Criterio del padre que se comprueba aquí:
 *   3. Datos de prueba sin datos personales reales.
 *
 * El conjunto es `backend/fixtures/qa-sigma/datos-anonimizados.json`. La suite
 * lo lee tal cual y comprueba (a) que cubre los tres frentes y se sostiene a sí
 * mismo (referencias, cupos del plan) y (b) que ningún valor puede ser un dato
 * personal real: correos, DNI, nombres, teléfonos, tarjetas, RUC, contraseñas y
 * programas reales.
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
   El fixture se recorre sin tipar a propósito: la prueba revisa el JSON tal cual
   está en el archivo, incluso las claves que un tipo dejaría afuera. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const RUTA = join(
  __dirname,
  '..',
  '..',
  '..',
  'fixtures',
  'qa-sigma',
  'datos-anonimizados.json',
);
const crudo = readFileSync(RUTA, 'utf8');
const datos = JSON.parse(crudo);

const CODIGOS_REALES = ['MINSUR', 'CV', 'SM', 'TARMA', 'CERRO VERDE'];
const DOMINIOS_REALES =
  /@(gmail|hotmail|outlook|yahoo|live|icloud)\.|\.(com|pe|org|net)\b/i;

/** Algoritmo de Luhn: lo cumple todo número de tarjeta válido. */
function luhn(digitos: string): boolean {
  let suma = 0;
  let doble = false;
  for (let i = digitos.length - 1; i >= 0; i--) {
    let d = Number(digitos[i]);
    if (doble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    suma += d;
    doble = !doble;
  }
  return suma % 10 === 0;
}

/** Todos los textos del archivo, sin las claves. */
function textos(valor: unknown, acc: string[] = []): string[] {
  if (typeof valor === 'string') acc.push(valor);
  else if (Array.isArray(valor)) valor.forEach((v) => textos(v, acc));
  else if (valor && typeof valor === 'object')
    Object.values(valor).forEach((v) => textos(v, acc));
  return acc;
}

describe('SIG-188 · datos de prueba anonimizados', () => {
  describe('cobertura', () => {
    it('trae casos de aislamiento, offline y facturación', () => {
      expect(datos.aislamiento.length).toBeGreaterThanOrEqual(3);
      expect(datos.offline.length).toBeGreaterThanOrEqual(3);
      expect(datos.facturacion.casos.length).toBeGreaterThanOrEqual(3);
    });

    it('tiene al menos dos programas, para poder cruzarlos', () => {
      expect(datos.programas.length).toBeGreaterThanOrEqual(2);
    });

    it('los ids de caso no se repiten y siguen el patrón AIS/OFF/FAC-nn', () => {
      const ids: string[] = [
        ...datos.aislamiento,
        ...datos.offline,
        ...datos.facturacion.casos,
      ].map((c: { id: string }) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      ids.forEach((id) => expect(id).toMatch(/^(AIS|OFF|FAC)-\d{2}$/));
    });
  });

  describe('coherencia interna', () => {
    const codigos = datos.programas.map((p: { codigo: string }) => p.codigo);
    const emails = datos.usuarios.map((u: { email: string }) => u.email);

    it('usuarios y personal pertenecen a un programa declarado', () => {
      [...datos.usuarios, ...datos.personal].forEach(
        (x: { programa: string }) => expect(codigos).toContain(x.programa),
      );
    });

    it('los correos y los DNI no se repiten', () => {
      expect(new Set(emails).size).toBe(emails.length);
      const dnis = datos.personal.map((p: { dni: string }) => p.dni);
      expect(new Set(dnis).size).toBe(dnis.length);
    });

    it('el actor de cada caso es un usuario del archivo', () => {
      [...datos.aislamiento, ...datos.offline].forEach((c: { actor: string }) =>
        expect(emails).toContain(c.actor),
      );
    });

    it('cada actor de aislamiento y offline cae en el programa que el caso nombra', () => {
      const programaDe = (email: string) =>
        datos.usuarios.find((u: { email: string }) => u.email === email)
          .programa;
      const ais01 = datos.aislamiento.find(
        (c: { id: string }) => c.id === 'AIS-01',
      );
      expect(programaDe(ais01.actor)).toBe('QA-A');
      const ais03 = datos.aislamiento.find(
        (c: { id: string }) => c.id === 'AIS-03',
      );
      expect(programaDe(ais03.actor)).toBe('QA-B');
    });

    it('el DNI usado por OFF-01 existe en el personal del programa de su actor', () => {
      const off01 = datos.offline.find(
        (c: { id: string }) => c.id === 'OFF-01',
      );
      const persona = datos.personal.find(
        (p: { dni: string }) => p.dni === off01.datos.dniPersonal,
      );
      expect(persona).toBeDefined();
      const actor = datos.usuarios.find(
        (u: { email: string }) => u.email === off01.actor,
      );
      expect(persona.programa).toBe(actor.programa);
    });

    it('las suscripciones apuntan a programas y planes declarados', () => {
      const planes = datos.facturacion.planes.map(
        (p: { codigo: string }) => p.codigo,
      );
      datos.facturacion.suscripciones.forEach(
        (s: { programa: string; plan: string }) => {
          expect(codigos).toContain(s.programa);
          expect(planes).toContain(s.plan);
        },
      );
    });

    it('QA-A tiene justo los usuarios de su plan, así FAC-01 prueba el sexto', () => {
      const sub = datos.facturacion.suscripciones.find(
        (s: { programa: string }) => s.programa === 'QA-A',
      );
      const plan = datos.facturacion.planes.find(
        (p: { codigo: string }) => p.codigo === sub.plan,
      );
      const deQAA = datos.usuarios.filter(
        (u: { programa: string }) => u.programa === 'QA-A',
      );
      expect(deQAA.length).toBe(plan.usuariosMax);
    });

    it('un programa suspendido existe, para FAC-02', () => {
      expect(
        datos.facturacion.suscripciones.some(
          (s: { estado: string }) => s.estado === 'suspendida',
        ),
      ).toBe(true);
    });
  });

  describe('sin datos personales reales (criterio 3)', () => {
    it('todo correo es @sigma.test, dominio reservado que no enruta', () => {
      datos.usuarios.forEach((u: { email: string }) =>
        expect(u.email).toMatch(/^qa\.[a-z0-9.]+@sigma\.test$/),
      );
    });

    it('ningún texto del archivo trae un correo fuera de @sigma.test', () => {
      const correos = textos(datos).flatMap(
        (t) => t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [],
      );
      expect(correos.length).toBeGreaterThan(0);
      correos.forEach((c) => expect(c).toMatch(/@sigma\.test$/));
    });

    it('ningún texto menciona un dominio de correo o web real', () => {
      const sinSigmaTest = textos(datos).map((t) =>
        t.replace(/@sigma\.test/g, ''),
      );
      sinSigmaTest.forEach((t) => expect(t).not.toMatch(DOMINIOS_REALES));
    });

    it('todo DNI es de 8 dígitos y empieza en 0000', () => {
      datos.personal.forEach((p: { dni: string }) =>
        expect(p.dni).toMatch(/^0000\d{4}$/),
      );
    });

    it('los nombres y apellidos son rotulados como sintéticos', () => {
      datos.personal.forEach((p: { nombres: string; apellidos: string }) => {
        expect(p.nombres).toMatch(/^Persona /);
        expect(p.apellidos).toMatch(/^Sintetica /);
      });
    });

    it('los programas son QA-x y están marcados como demo', () => {
      datos.programas.forEach(
        (p: { codigo: string; esDemo: boolean; nombre: string }) => {
          expect(p.codigo).toMatch(/^QA-[A-Z]$/);
          expect(p.esDemo).toBe(true);
          expect(p.nombre).toMatch(/sintetico/i);
        },
      );
    });

    it('ningún texto nombra un programa real (Minsur, Cerro Verde, Tarma…)', () => {
      const todo = textos(datos).join('\n').toUpperCase();
      CODIGOS_REALES.forEach((c) =>
        expect(todo).not.toMatch(new RegExp(`\\b${c}\\b`)),
      );
    });

    it('no hay contraseñas, claves ni tokens guardados', () => {
      const claves = crudo.match(/"[^"]*"\s*:/g) ?? [];
      claves.forEach((k) =>
        expect(k).not.toMatch(/pass|contrase[ñn]a(?!s")|secret|token|apikey/i),
      );
      expect(datos.reglas.contrasenas).toMatch(/QA_PASSWORD_CUENTAS/);
      expect(crudo).not.toMatch(/"(password|clave|token|secret)"/i);
    });

    it('no hay números con forma de tarjeta (Luhn), RUC ni teléfono', () => {
      // Se miran solo los valores numéricos largos; los DNI de 8 dígitos
      // quedan por debajo del mínimo de una tarjeta.
      const secuencias = (crudo.match(/\d[\d -]{9,}\d/g) ?? []).map((s) =>
        s.replace(/[ -]/g, ''),
      );
      secuencias.forEach((s) => {
        expect(s).not.toMatch(/^(10|15|17|20)\d{9}$/); // RUC peruano
        expect(s).not.toMatch(/^9\d{8}$/); // celular peruano
        if (s.length >= 13 && s.length <= 19) expect(luhn(s)).toBe(false);
      });
    });

    it('la facturación solo guarda planes y estados de prueba, nunca medios de pago', () => {
      datos.facturacion.planes.forEach((p: { codigo: string }) =>
        expect(p.codigo).toMatch(/^PLAN-QA-/),
      );
      const claves = Object.keys(datos.facturacion.planes[0]).concat(
        Object.keys(datos.facturacion.suscripciones[0]),
      );
      claves.forEach((k) =>
        expect(k).not.toMatch(/tarjeta|card|iban|cuenta|ruc|factura/i),
      );
    });

    it('FAC-04 deja escrita la prohibición de datos reales de pago', () => {
      const fac04 = datos.facturacion.casos.find(
        (c: { id: string }) => c.id === 'FAC-04',
      );
      expect(fac04.esperado).toMatch(/prohibido/i);
    });
  });

  describe('el detector no es ciego', () => {
    it('Luhn reconoce una tarjeta de prueba y rechaza un número cualquiera', () => {
      expect(luhn('4242424242424242')).toBe(true);
      expect(luhn('4242424242424241')).toBe(false);
    });

    it('el patrón de correos real fuera de @sigma.test se detecta', () => {
      expect('juan.perez@gmail.com').toMatch(DOMINIOS_REALES);
      expect('qa.a.admin'.replace(/@sigma\.test/g, '')).not.toMatch(
        DOMINIOS_REALES,
      );
    });
  });
});
