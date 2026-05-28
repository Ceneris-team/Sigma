import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const MAX_SIZE_BYTES = 5 * 1024 * 1024;

const MIME_PERMITIDOS = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

@Injectable()
export class RespaldoAusenciaFilePipe implements PipeTransform {
  transform(file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Debe adjuntar un documento de respaldo (PDF o imagen).');
    }

    if (!MIME_PERMITIDOS.has(file.mimetype)) {
      throw new BadRequestException(
        `Formato no permitido (${file.mimetype}). Use PDF, JPG o PNG (máx. 5 MB).`,
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      const sizeMB = (file.size / 1024 / 1024).toFixed(2);
      throw new BadRequestException(`El archivo pesa ${sizeMB} MB. Máximo 5 MB.`);
    }

    return file;
  }
}
