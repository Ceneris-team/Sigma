/**
 * Contraseña de una cuenta tomada del entorno (HT-16-T02).
 *
 * Los scripts que crean o reponen cuentas ya no traen contraseñas escritas:
 * el repo se comparte y lo que se versiona queda en el historial para
 * siempre. Quien corre el script pasa cada contraseña por variable de
 * entorno, por ejemplo:
 *
 *   CLAVE_ICURIPURI='…' npx ts-node scripts/crear-monitoristas-tarma.ts
 *
 * y la entrega a la persona por un canal privado.
 */
export function claveRequerida(variable: string): string {
  const valor = process.env[variable]?.trim();
  if (!valor) {
    throw new Error(
      `Falta la variable ${variable} con la contraseña de la cuenta. ` +
        'Pásala por el entorno al correr el script; no se escriben contraseñas en el repo.',
    );
  }
  return valor;
}
