import { Module } from '@nestjs/common';
import { CenerisDbService } from './ceneris-db.service';

@Module({
  providers: [CenerisDbService],
  exports: [CenerisDbService],
})
export class CenerisModule {}
