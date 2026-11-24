import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RolesTenantController } from './roles-tenant.controller';
import { RolesTenantService } from './roles-tenant.service';
@Module({
  imports: [AuthModule],
  controllers: [RolesTenantController],
  providers: [RolesTenantService],
})
export class RolesTenantModule {}
