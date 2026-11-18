import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { OrganizacionesController } from './organizaciones.controller';
import { OrganizacionesService } from './organizaciones.service';

@Module({
  imports: [DrizzleModule],
  controllers: [OrganizacionesController],
  providers: [OrganizacionesService],
})
export class OrganizacionesModule {}
