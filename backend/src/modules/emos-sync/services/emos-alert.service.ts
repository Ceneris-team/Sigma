import { Injectable } from '@nestjs/common';
import { and, eq, gte, lte, isNotNull } from 'drizzle-orm';
import { db } from '../../../db';
import { emos, personal as personalTbl, alertasEmo } from '../../../db/schema';
import { EmailService } from './email.service';

@Injectable()
export class EmosAlertService {
  constructor(private readonly emailService: EmailService) {}

  async verificarYEnviarAlertas(): Promise<void> {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const fechaHoyStr = hoy.toISOString().split('T')[0];

    const treintaDias = new Date(hoy);
    treintaDias.setDate(hoy.getDate() + 30);
    const treintaDiasStr = treintaDias.toISOString().split('T')[0];

    const quinceDias = new Date(hoy);
    quinceDias.setDate(hoy.getDate() + 15);
    const quinceDiasStr = quinceDias.toISOString().split('T')[0];

    const candidatos = await db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        nombres: personalTbl.nombres,
        apellidos: personalTbl.apellidos,
        dni: personalTbl.dni,
      })
      .from(emos)
      .innerJoin(personalTbl, eq(emos.personalId, personalTbl.id))
      .where(
        and(
          eq(emos.vigente, true),
          eq(personalTbl.activo, true),
          isNotNull(emos.fechaVencimiento),
          gte(emos.fechaVencimiento, fechaHoyStr),
          lte(emos.fechaVencimiento, treintaDiasStr),
        ),
      );

    for (const c of candidatos) {
      if (!c.fechaVencimiento) continue;
      const fechaVencimiento = new Date(c.fechaVencimiento + 'T00:00:00');
      const diffMs = fechaVencimiento.getTime() - hoy.getTime();
      const diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

      const diasAnticipacion = diasRestantes <= 15 ? 15 : 30;
      if (diasRestantes <= 0 || diasRestantes > 30) continue;

      try {
        const yaAlertada = await db
          .select()
          .from(alertasEmo)
          .where(
            and(
              eq(alertasEmo.personalId, c.personalId),
              eq(alertasEmo.diasAnticipacion, diasAnticipacion),
              eq(alertasEmo.leida, false),
            ),
          );

        if (yaAlertada.length > 0) {
          console.log(
            `[SIGMA:AlertaEMO] Ya existe alerta ${diasAnticipacion}d para personal ${c.personalId} — omitiendo`,
          );
          continue;
        }

        const [inserted] = await db
          .insert(alertasEmo)
          .values({
            tipoEntidad: 'personal_emo',
            entidadId: c.id,
            diasAnticipacion,
            personalId: c.personalId,
          })
          .returning();

        await this.emailService.enviarAlertaEmo({
          nombres: c.nombres,
          apellidos: c.apellidos,
          dni: c.dni,
          fechaVencimiento: c.fechaVencimiento,
          estadoAptitud: c.estadoAptitud ?? '—',
          dias: diasRestantes,
        });

        await db
          .update(alertasEmo)
          .set({ enviadaEn: new Date().toISOString() })
          .where(eq(alertasEmo.id, inserted.id));

        console.log(
          `[SIGMA:AlertaEMO] Alerta ${diasAnticipacion}d enviada para ${c.dni} — quedan ${diasRestantes} días`,
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.error(
          `[SIGMA:AlertaEMO] Error procesando alerta para ${c.dni} (${diasAnticipacion}d): ${msg}`,
        );
      }
    }
  }

  async alertasCesanConNuevoCertificado(personalId: string): Promise<void> {
    try {
      await db
        .update(alertasEmo)
        .set({ leida: true })
        .where(eq(alertasEmo.personalId, personalId));

      console.log(
        `[SIGMA:AlertaEMO] Alertas previas marcadas como leídas para personal ${personalId}`,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(
        `[SIGMA:AlertaEMO] Error marcando alertas como leídas para ${personalId}: ${msg}`,
      );
    }
  }
}
