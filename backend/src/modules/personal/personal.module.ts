import { Module } from '@nestjs/common';
import { PersonalController } from './personal.controller';
import { PersonalService } from './personal.service';
import { PersonalSapService } from './personal-sap.service';
import { AuthModule } from '../auth/auth.module';
import { EmosSyncModule } from '../emos-sync/emos-sync.module';
import { PermisosGuard } from '../../common/guards/permisos.guard';

@Module({
  imports: [AuthModule, EmosSyncModule],
  controllers: [PersonalController],
  providers: [PersonalService, PersonalSapService, PermisosGuard],
  exports: [PersonalService, PersonalSapService],
})
export class PersonalModule { }
