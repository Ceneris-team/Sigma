import { UploadDownloadService } from './upload-download.service';
import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AlmacenamientoService } from './almacenamiento.service';
import { AntivirusService } from './antivirus.service';
import { AlmacenamientoController } from './almacenamiento.controller';
import { ArchivosJsonInterceptor } from './archivos-json.interceptor';
import { MulterModule } from '@nestjs/platform-express';
import { join } from 'path';
import { UploadController } from './upload.controller';

@Global()
@Module({
  imports: [
    MulterModule.register({
      dest: join(process.cwd(), 'uploads'),
    }),
  ],
  providers: [
    UploadDownloadService,
    AlmacenamientoService,
    AntivirusService,
    { provide: APP_INTERCEPTOR, useClass: ArchivosJsonInterceptor },
  ],
  controllers: [UploadController, AlmacenamientoController],
  exports: [AlmacenamientoService],
})
export class UploadModule {}
