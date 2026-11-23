import { Global, Module } from '@nestjs/common';
import { ColaTrabajosService } from './cola-trabajos.service';

/**
 * HT-34-T01: cola de trabajos asíncronos (BullMQ/Redis con reintentos y cola
 * de fallos). Global para que cualquier módulo inyecte `ColaTrabajosService`.
 */
@Global()
@Module({
  providers: [
    {
      provide: ColaTrabajosService,
      useFactory: () => new ColaTrabajosService(),
    },
  ],
  exports: [ColaTrabajosService],
})
export class ColaTrabajosModule {}
