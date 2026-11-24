import { Module } from '@nestjs/common';
import { PlantillasEntregablesModule } from '../plantillas-entregables/plantillas-entregables.module';
import { CadenasCustodiaController, VerificarDocumentoController } from './cadenas-custodia.controller';
import { CadenasCustodiaService } from './cadenas-custodia.service';
import { CadenasCustodiaPdfService } from './cadenas-custodia-pdf.service';
import { CodigosFichaService } from '../monitoreo/codigos-ficha.service';
import { DrizzleModule } from '../../db/drizzle.module';

@Module({
  imports: [DrizzleModule, PlantillasEntregablesModule],
  controllers: [CadenasCustodiaController, VerificarDocumentoController],
  providers: [CadenasCustodiaService, CadenasCustodiaPdfService, CodigosFichaService],
  exports: [CadenasCustodiaService, CadenasCustodiaPdfService],
})
export class CadenasCustodiaModule {}
