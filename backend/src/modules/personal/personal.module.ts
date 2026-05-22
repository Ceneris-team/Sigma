import { Module } from '@nestjs/common';
import { PersonalController } from './personal.controller';
import { PersonalService } from './personal.service';
import { HabilitacionesService } from './habilitaciones.service';
import { AuthModule } from '../auth/auth.module';
import { EmosSyncModule } from '../emos-sync/emos-sync.module';

@Module({
  imports: [AuthModule, EmosSyncModule],
  controllers: [PersonalController],
  providers: [PersonalService, HabilitacionesService],
  exports: [PersonalService, HabilitacionesService],
})
export class PersonalModule { }
