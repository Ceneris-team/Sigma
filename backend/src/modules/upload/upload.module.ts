import { UploadDownloadService } from './upload-download.service';
import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { join } from 'path';
import { UploadController } from './upload.controller';

@Module({
  imports: [
    MulterModule.register({
      dest: join(process.cwd(), 'uploads'),
    }),
  ],
  providers: [UploadDownloadService],
  controllers: [UploadController],
})
export class UploadModule {}