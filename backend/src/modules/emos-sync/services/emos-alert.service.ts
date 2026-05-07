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

    const hoyStr = hoy.toISOString().split('T')[0];
    const treintaDiasStr = treintaDias.toISOString().split('T')[0];

    const emosProximos = await db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
      })
      .from(emos)
      .innerJoin(personal, eq(emos.personalId, personal.id))
      .where(
        and(
          eq(emos.vigente, true),
          gte(emos.fechaVencimiento, hoyStr),
          lte(emos.fechaVencimiento, treintaDiasStr),
        ),
      );

    for (const emo of emosProximos) {
      const vencimiento = new Date(emo.fechaVencimiento);
      const diasRestantes = Math.ceil((vencimiento.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
      const tipoAlerta = diasRestantes <= 14 ? '2_semanas' : '1_mes';
      const nombreCompleto = `${emo.nombres} ${emo.apellidos}`;

      // TODO: reemplazar console.log por nodemailer/SendGrid cuando se configure SMTP
      console.log(
        `[SIGMA ALERTA EMO] Trabajador: ${nombreCompleto} | Vence: ${emo.fechaVencimiento} | Tipo: ${tipoAlerta}`,
      );
    }
  }

  async alertasCesanConNuevoCertificado(personalId: string): Promise<void> {
    // El trigger trg_emo_unico_vigente del schema ya maneja esto automáticamente.
    // Se implementa también en código como salvaguarda explícita.
    await db
      .update(emos)
      .set({ vigente: false, updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(emos.personalId, personalId),
          eq(emos.vigente, true),
          ne(emos.fuenteOrigen, 'sistema_externo'),
        ),
      );
  }
}
