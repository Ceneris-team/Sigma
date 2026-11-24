import { Global, Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { IdentidadService } from './identidad.service';

@Global()
@Module({
  imports: [DrizzleModule],
  providers: [IdentidadService],
  exports: [IdentidadService],
})
export class IdentidadModule {}
