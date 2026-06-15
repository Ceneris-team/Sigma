import { Module } from '@nestjs/common';
import { HeadcountsController } from './headcounts.controller';
import { HeadcountsService } from './headcounts.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [HeadcountsController],
  providers: [HeadcountsService],
  exports: [HeadcountsService],
})
export class HeadcountsModule { }
