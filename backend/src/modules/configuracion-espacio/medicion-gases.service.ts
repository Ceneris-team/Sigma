import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { comoPlataforma } from '../../db/contexto-rls';
import type * as schema from '../../db/schema';
import { DB } from '../../db/tokens';

export type AprobacionPrecioGases = {
  monto: string;
  moneda: string;
  topeDetectores: number;
  aprobadoPor: string;
  referencia: string;
  fechaAprobacion: string;
};

type PrecioRegistrado = AprobacionPrecioGases & { id: string };
type UsoMensual = {
  mes: string;
  importaciones: string;
  lecturas: string;
  consultasIa: string;
};

const columnasPrecio = sql`
  id, monto::text, moneda, tope_detectores AS "topeDetectores",
  aprobado_por AS "aprobadoPor", referencia, fecha_aprobacion::text AS "fechaAprobacion"
`;
const monedas = new Set(Intl.supportedValuesOf('currency'));

@Injectable()
export class MedicionGasesService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async registrarConsultaIa(programaId: string): Promise<void> {
    const [fila] = await this.db.execute<{ programa_id: string }>(sql`
      INSERT INTO gas_uso_mensual (programa_id, tenant_id, mes, consultas_ia)
      SELECT id, tenant_id, date_trunc('month', timezone('UTC', now()))::date, 1
        FROM programas WHERE id = ${programaId}::uuid
      ON CONFLICT (programa_id, mes) DO UPDATE SET consultas_ia = gas_uso_mensual.consultas_ia + 1
      RETURNING programa_id
    `);
    if (!fila) throw new NotFoundException('Espacio no encontrado.');
  }

  resumen(codigo: string) {
    return comoPlataforma('owner: uso del complemento de gases', async () => {
      const [espacio] = await this.db.execute<{
        id: string;
        detectores: number;
        mes: string;
      }>(sql`
        SELECT p.id, (SELECT count(*)::int FROM gas_detectores d WHERE d.programa_id = p.id) AS detectores,
               to_char(timezone('UTC', now()), 'YYYY-MM') AS mes
          FROM programas p WHERE p.codigo = ${codigo.toUpperCase()}
      `);
      if (!espacio) throw new NotFoundException('Espacio no encontrado.');

      const [uso, precios] = await Promise.all([
        this.db.execute<UsoMensual>(sql`
          SELECT to_char(mes, 'YYYY-MM') AS mes, importaciones::text, lecturas::text, consultas_ia::text AS "consultasIa"
            FROM gas_uso_mensual WHERE programa_id = ${espacio.id}::uuid ORDER BY mes DESC LIMIT 12
        `),
        this.db.execute<PrecioRegistrado>(sql`
          SELECT ${columnasPrecio} FROM gas_precios_aprobados
           ORDER BY fecha_aprobacion DESC, registrado_en DESC, id DESC LIMIT 1
        `),
      ]);
      const precio = precios[0] ?? null;
      const actual = uso.find((fila) => fila.mes === espacio.mes) ?? {
        mes: espacio.mes,
        importaciones: '0',
        lecturas: '0',
        consultasIa: '0',
      };
      return {
        uso: actual,
        historial: uso.filter((fila) => fila.mes !== espacio.mes).slice(0, 11),
        detectores: espacio.detectores,
        precio,
        superaTope: precio ? espacio.detectores > precio.topeDetectores : null,
      };
    });
  }

  registrarAprobacion(dto: AprobacionPrecioGases, usuarioId: string) {
    if (!monedas.has(dto.moneda)) {
      throw new BadRequestException('La moneda debe ser un código monetario ISO 4217 reconocido.');
    }
    if (dto.fechaAprobacion > new Date().toISOString().slice(0, 10)) {
      throw new BadRequestException(
        'La fecha de aprobación no puede ser futura.',
      );
    }
    return comoPlataforma(
      'owner: registro de aprobación de gerencia para gases',
      async () => {
        const [precio] = await this.db.execute<PrecioRegistrado>(sql`
        INSERT INTO gas_precios_aprobados
          (monto, moneda, tope_detectores, aprobado_por, referencia, fecha_aprobacion, registrado_por)
        VALUES (${dto.monto}::numeric, ${dto.moneda}, ${dto.topeDetectores}, ${dto.aprobadoPor.trim()},
                ${dto.referencia.trim()}, ${dto.fechaAprobacion}::date, ${usuarioId}::uuid)
        RETURNING ${columnasPrecio}
      `);
        return precio;
      },
    );
  }
}
