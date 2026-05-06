import { Injectable } from '@nestjs/common';
import { and, eq, gte, lte, ne } from 'drizzle-orm';
import { db } from '../../../db';
import { emos, personal } from '../../../db/schema';

@Injectable()
export class EmosAlertService {
  async verificarYEnviarAlertas(): Promise<void> {
    const hoy = new Date();

    const treintaDias = new Date(hoy);
    treintaDias.setDate(hoy.getDate() + 30);

    const catorceDias = new Date(hoy);
    catorceDias.setDate(hoy.getDate() + 14);

    const emosProximos = await db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaVencimiento: emos.fechaVencimiento,
        tipoEmo: emos.tipoEmo,
        nombres: personal.nombres,
        apellidoPaterno: personal.apellidoPaterno,
      })
      .from(emos)
      .innerJoin(personal, eq(emos.personalId, personal.id))
      .where(
        and(
          eq(emos.vigente, true),
          gte(emos.fechaVencimiento, hoy),
          lte(emos.fechaVencimiento, treintaDias),
        ),
      );

    for (const emo of emosProximos) {
      const diasRestantes =
        (emo.fechaVencimiento.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24);
      const tipoAlerta = diasRestantes <= 14 ? '2_semanas' : '1_mes';
      const nombreCompleto = `${emo.nombres} ${emo.apellidoPaterno}`;
      const fechaStr = emo.fechaVencimiento.toISOString().split('T')[0];

      // TODO: reemplazar console.log por nodemailer/SendGrid cuando se configure SMTP
      // Destinatario: lider_proyecto (obtener de tabla usuarios con rol = 'lider_proyecto')
      console.log(
        `[SIGMA ALERTA EMO] Trabajador: ${nombreCompleto} | Vence: ${fechaStr} | Tipo: ${tipoAlerta}`,
      );
    }
  }

  async alertasCesanConNuevoCertificado(personalId: string): Promise<void> {
    // El trigger trg_emo_unico_vigente del schema ya maneja esto automáticamente.
    // Se implementa también en código como salvaguarda explícita.
    await db
      .update(emos)
      .set({ vigente: false, updatedAt: new Date() })
      .where(
        and(
          eq(emos.personalId, parseInt(personalId, 10)),
          eq(emos.vigente, true),
          ne(emos.fuenteOrigen, 'sistema_externo'),
        ),
      );
  }
}
