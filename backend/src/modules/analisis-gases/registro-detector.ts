import { BadRequestException } from '@nestjs/common';
import type { EntradaDetector } from './analisis-datos.contrato';

/** SS-83: límites del registro manual, iguales a las columnas de gas_detectores. */
export const LIMITES_REGISTRO_DETECTOR = {
  serie: 60,
  marca: 100,
  modelo: 150,
} as const;

// PostgreSQL no admite el año cero. Solo se reciben fechas civiles, sin zona horaria.
export const FECHA_DETECTOR = /^(?!0000)\d{4}-\d{2}-\d{2}$/;
export const INSTANTE_LOCAL_DETECTOR =
  /^(?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

export const hoyLima = () =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' });

/** No convierte números ni objetos a texto para evitar identidades accidentales. */
export function recortarTextoDetector(valor: unknown): unknown {
  return typeof valor === 'string' ? valor.trim() : valor;
}

function fechaValida(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !FECHA_DETECTOR.test(valor)) return false;
  const instante = Date.parse(`${valor}T00:00:00Z`);
  return (
    Number.isFinite(instante) &&
    new Date(instante).toISOString().slice(0, 10) === valor
  );
}

/**
 * Registro manual: todos los campos del certificado son obligatorios.
 * Se aplica también sin DTO, antes de cualquier INSERT/UPDATE.
 * Los detectores parciales de una importación conservan su flujo independiente.
 */
export function validarDetector(entrada: unknown): EntradaDetector {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada))
    throw new BadRequestException('Envía los datos del detector.');
  const datos = entrada as Record<string, unknown>;
  const texto = (campo: keyof typeof LIMITES_REGISTRO_DETECTOR): string => {
    const valor = recortarTextoDetector(datos[campo]);
    const max = LIMITES_REGISTRO_DETECTOR[campo];
    if (typeof valor !== 'string' || !valor || valor.length > max)
      throw new BadRequestException(
        `Completa ${campo} (máximo ${max} caracteres).`,
      );
    return valor;
  };
  const serie = texto('serie');
  const marca = texto('marca');
  const modelo = texto('modelo');
  const fechaCalibracion = recortarTextoDetector(datos.fechaCalibracion);
  const fechaVencimiento = recortarTextoDetector(datos.fechaVencimiento);
  if (
    !fechaValida(fechaCalibracion) ||
    !fechaValida(fechaVencimiento) ||
    fechaVencimiento < fechaCalibracion
  )
    throw new BadRequestException(
      'La calibración y el vencimiento deben ser fechas válidas y el vencimiento no puede ser anterior a la calibración.',
    );
  const hoy = hoyLima();
  if (fechaCalibracion > hoy)
    throw new BadRequestException(
      'La calibración no puede estar en el futuro.',
    );

  const bump = recortarTextoDetector(datos.ultimoBump);
  const ultimoBump =
    bump === undefined || bump === null || bump === '' ? null : bump;
  if (
    ultimoBump !== null &&
    (typeof ultimoBump !== 'string' ||
      !INSTANTE_LOCAL_DETECTOR.test(ultimoBump) ||
      !fechaValida(ultimoBump.slice(0, 10)) ||
      ultimoBump.slice(0, 10) > hoy)
  )
    throw new BadRequestException(
      'El último bump debe tener fecha y hora válidas, sin fecha futura.',
    );

  return {
    serie,
    marca,
    modelo,
    fechaCalibracion,
    fechaVencimiento,
    ultimoBump,
  };
}
