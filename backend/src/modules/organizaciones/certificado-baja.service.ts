import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
  sign,
  verify,
} from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { comoPlataforma } from '../../db/contexto-rls';

type Conexion = Pick<typeof db, 'execute'>;

export interface DatosCertificado {
  version: 1;
  emisor: 'Plataforma SIGMA';
  folio: string;
  organizacionId: string;
  solicitadoEn: string;
  elegibleDesde: string;
  verificadoEn: string;
  filasBorradas: Record<string, number>;
  archivos: { borrados: number; ausentes: number; compartidos: number };
  alcance: string;
}

interface DocumentoCertificado {
  datos: DatosCertificado;
  firma: { algoritmo: 'Ed25519'; clavePublicaSpki: string; valor: string };
}

function canonizar(datos: DatosCertificado) {
  return Buffer.from(
    JSON.stringify(datos, (_clave: string, valor: unknown) => {
      if (!valor || typeof valor !== 'object' || Array.isArray(valor))
        return valor;
      return Object.fromEntries(
        Object.entries(valor as Record<string, unknown>).sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0,
        ),
      );
    }),
    'utf8',
  );
}

@Injectable()
export class CertificadoBajaService {
  private readonly privada: KeyObject;
  private readonly publica: string;

  constructor(config: ConfigService) {
    const semilla = config.get<string>('SIGMA_CERTIFICADO_SEMILLA');
    if (semilla && !/^[0-9a-f]{64}$/i.test(semilla)) {
      throw new Error(
        'SIGMA_CERTIFICADO_SEMILLA debe contener 64 caracteres hexadecimales.',
      );
    }
    const clave = semilla
      ? Buffer.from(semilla, 'hex')
      : createHmac('sha256', config.getOrThrow<string>('JWT_SECRET'))
          .update('sigma:hu47:certificado-ed25519:v1')
          .digest();
    // PKCS#8 Ed25519 con una semilla de 32 bytes.
    this.privada = createPrivateKey({
      key: Buffer.concat([
        Buffer.from('302e020100300506032b657004220420', 'hex'),
        clave,
      ]),
      type: 'pkcs8',
      format: 'der',
    });
    this.publica = createPublicKey(this.privada)
      .export({ type: 'spki', format: 'der' })
      .toString('base64url');
  }

  async preparar(tx: Conexion, tenant: string) {
    await tx.execute(sql`INSERT INTO certificados_baja(organizacion_id)
      VALUES (${tenant}::uuid) ON CONFLICT DO NOTHING`);
  }

  async acceso(tenant: string) {
    return comoPlataforma(
      'obtener enlace privado tras autorizar la organización',
      async () => {
        const { rows } = await db.execute<{ credencial: string }>(sql`
        SELECT credencial FROM certificados_baja WHERE organizacion_id=${tenant}::uuid`);
        return rows[0]?.credencial ?? null;
      },
    );
  }

  async emitir(tx: Conexion, tenant: string) {
    await this.preparar(tx, tenant);
    const {
      rows: [fuente],
    } = await tx.execute<{
      folio: string;
      solicitada_en: string;
      elegible_desde: string;
      verificada_en: string;
      filas_borradas: Record<string, number>;
      archivos_borrados: number;
      archivos_ausentes: number;
      archivos_compartidos: number;
    }>(sql`
      SELECT c.folio,b.solicitada_en,b.elegible_desde,b.verificada_en,b.filas_borradas,
        b.archivos_borrados,b.archivos_ausentes,b.archivos_compartidos
      FROM certificados_baja c JOIN bajas_organizacion b USING(organizacion_id)
      WHERE c.organizacion_id=${tenant}::uuid AND c.documento IS NULL AND b.estado='verificada'
      FOR UPDATE OF c`);
    if (!fuente) return;
    const datos: DatosCertificado = {
      version: 1,
      emisor: 'Plataforma SIGMA',
      folio: fuente.folio,
      organizacionId: tenant,
      solicitadoEn: new Date(fuente.solicitada_en).toISOString(),
      elegibleDesde: new Date(fuente.elegible_desde).toISOString(),
      verificadoEn: new Date(fuente.verificada_en).toISOString(),
      filasBorradas: fuente.filas_borradas,
      archivos: {
        borrados: fuente.archivos_borrados,
        ausentes: fuente.archivos_ausentes,
        compartidos: fuente.archivos_compartidos,
      },
      alcance:
        'Base de datos activa y archivos exclusivos gestionados por SIGMA. Se conservan los archivos compartidos y la auditoría inmutable. Las copias de seguridad se rigen por su propia retención.',
    };
    const documento: DocumentoCertificado = {
      datos,
      firma: {
        algoritmo: 'Ed25519',
        clavePublicaSpki: this.publica,
        valor: sign(null, canonizar(datos), this.privada).toString('base64url'),
      },
    };
    await tx.execute(sql`UPDATE certificados_baja SET documento=${JSON.stringify(documento, null, 2) + '\n'},
      clave_publica_spki=${this.publica}
      WHERE organizacion_id=${tenant}::uuid AND documento IS NULL`);
  }

  async emitirAnteriores() {
    await db.execute(sql`INSERT INTO certificados_baja(organizacion_id)
      SELECT b.organizacion_id FROM bajas_organizacion b
      WHERE NOT EXISTS (SELECT 1 FROM certificados_baja c WHERE c.organizacion_id=b.organizacion_id)
      ON CONFLICT DO NOTHING`);
    const { rows } = await db.execute<{ organizacion_id: string }>(sql`
      SELECT c.organizacion_id FROM certificados_baja c JOIN bajas_organizacion b USING(organizacion_id)
      WHERE b.estado='verificada' AND c.documento IS NULL ORDER BY b.verificada_en LIMIT 20`);
    for (const { organizacion_id } of rows) {
      await db.transaction((tx) => this.emitir(tx, organizacion_id));
    }
  }

  async consultar(credencial: string) {
    return comoPlataforma(
      'consultar certificado con credencial de enlace',
      async () => {
        const {
          rows: [registro],
        } = await db.execute<{
          documento: string | null;
          clave_publica_spki: string;
        }>(sql`
        SELECT c.documento,c.clave_publica_spki FROM certificados_baja c JOIN bajas_organizacion b USING(organizacion_id)
         WHERE c.credencial=${credencial}`);
        if (!registro)
          throw new NotFoundException('Enlace de certificado no válido.');
        if (!registro.documento) return { estado: 'pendiente' } as const;
        const { datos, firma } = JSON.parse(
          registro.documento,
        ) as DocumentoCertificado;
        const clave = createPublicKey({
          key: Buffer.from(registro.clave_publica_spki, 'base64url'),
          type: 'spki',
          format: 'der',
        });
        if (
          firma.algoritmo !== 'Ed25519' ||
          firma.clavePublicaSpki !== registro.clave_publica_spki ||
          !verify(
            null,
            canonizar(datos),
            clave,
            Buffer.from(firma.valor, 'base64url'),
          )
        ) {
          throw new Error('Firma del certificado inválida.');
        }
        return {
          estado: 'emitido',
          datos,
          documento: registro.documento,
          sha256: createHash('sha256').update(registro.documento).digest('hex'),
        } as const;
      },
    );
  }
}
