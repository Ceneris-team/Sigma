import { BadRequestException, HttpException } from '@nestjs/common';

export const MIB = 1024 * 1024;
export const MAX_ARCHIVO = 25 * MIB;
export const MAX_PETICION = 100 * MIB;
export interface CuotasArchivos {
  cuotaBytes: number;
  maxArchivoBytes: number;
  maxPeticionBytes: number;
}
export const CUOTAS_DEFECTO: CuotasArchivos = {
  cuotaBytes: 1024 * MIB,
  maxArchivoBytes: MAX_ARCHIVO,
  maxPeticionBytes: MAX_PETICION,
};

export function validarCuotas(c: CuotasArchivos): CuotasArchivos {
  if (
    !Object.values(c).every(Number.isSafeInteger) ||
    c.cuotaBytes < MIB ||
    c.cuotaBytes > 1024 * 1024 * MIB ||
    c.maxArchivoBytes < 1 ||
    c.maxArchivoBytes > MAX_ARCHIVO ||
    c.maxPeticionBytes < c.maxArchivoBytes ||
    c.maxPeticionBytes > MAX_PETICION
  )
    throw new BadRequestException(
      'Cuotas inválidas: almacenamiento entre 1 MiB y 1 TiB, archivo hasta 25 MiB y lote hasta 100 MiB (no menor que un archivo).',
    );
  return c;
}

export function exigirCupo(
  c: CuotasArchivos,
  usado: number,
  tamanos: number[],
) {
  const recibidos = tamanos.reduce((n, b) => n + b, 0);
  if (tamanos.some((b) => b > c.maxArchivoBytes))
    throw new HttpException(
      {
        codigo: 'ARCHIVO_DEMASIADO_GRANDE',
        message: `El archivo supera el límite de ${(c.maxArchivoBytes / MIB).toFixed(2)} MiB.`,
        limiteBytes: c.maxArchivoBytes,
      },
      413,
    );
  if (recibidos > c.maxPeticionBytes)
    throw new HttpException(
      {
        codigo: 'LOTE_DEMASIADO_GRANDE',
        message: `La subida supera el límite de ${(c.maxPeticionBytes / MIB).toFixed(2)} MiB por solicitud.`,
        limiteBytes: c.maxPeticionBytes,
      },
      413,
    );
  if (usado + recibidos > c.cuotaBytes)
    throw new HttpException(
      {
        codigo: 'CUOTA_ALMACENAMIENTO_AGOTADA',
        message: `No hay espacio suficiente en esta organización. Disponibles: ${(Math.max(0, c.cuotaBytes - usado) / MIB).toFixed(2)} MiB; la subida necesita ${(recibidos / MIB).toFixed(2)} MiB. Contacta al administrador.`,
        usadosBytes: usado,
        cuotaBytes: c.cuotaBytes,
        solicitadosBytes: recibidos,
      },
      413,
    );
}

/** También protege firmas, logos y gráficos enviados en JSON. No descarga URLs. */
export function archivosBase64(
  body: unknown,
): { nombre: string; buffer: Buffer }[] {
  const resultado: { nombre: string; buffer: Buffer }[] = [];
  let total = 0;
  function visitar(v: unknown, nombre: string, profundidad: number) {
    if (profundidad > 40)
      throw new BadRequestException(
        'El contenido del formulario es demasiado complejo.',
      );
    if (typeof v === 'string') v = v.trim();
    // Monitoreo recibe esta gráfica como base64 puro, sin prefijo data:.
    if (
      typeof v === 'string' &&
      nombre === 'graficaBase64' &&
      v &&
      !v.startsWith('data:')
    )
      return visitar(`data:image/png;base64,${v}`, nombre, profundidad + 1);
    if (typeof v === 'string' && /^data:[^,]*;base64,/i.test(v)) {
      const dato = v.slice(v.indexOf(',') + 1);
      if (dato.length > Math.ceil(MAX_ARCHIVO / 3) * 4)
        exigirCupo(CUOTAS_DEFECTO, 0, [MAX_ARCHIVO + 1]);
      if (dato.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(dato))
        throw new BadRequestException('El archivo en base64 no es válido.');
      const buffer = Buffer.from(dato, 'base64');
      if (buffer.toString('base64') !== dato)
        throw new BadRequestException('El archivo en base64 no es válido.');
      total += buffer.length;
      if (total > MAX_PETICION) exigirCupo(CUOTAS_DEFECTO, 0, [total]);
      resultado.push({ nombre, buffer });
    } else if (Array.isArray(v))
      v.forEach((x: unknown, i) =>
        visitar(x, `${nombre}.${i}`, profundidad + 1),
      );
    else if (v && typeof v === 'object')
      Object.entries(v).forEach(([k, x]) => visitar(x, k, profundidad + 1));
  }
  visitar(body, 'imagen', 0);
  return resultado;
}
