import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const MAX_SIZE_BYTES = 15 * 1024 * 1024;

const MIME_PERMITIDOS = new Set(['image/jpeg', 'image/jpg', 'image/png']);

@Injectable()
export class FotoCampoFilePipe implements PipeTransform {
  transform(file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Debe adjuntar una fotografía (JPG o PNG).');
    }

    if (!MIME_PERMITIDOS.has(file.mimetype)) {
      throw new BadRequestException(
        `Formato no permitido (${file.mimetype}). Use JPG o PNG (máx. 15 MB).`,
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      const sizeMB = (file.size / 1024 / 1024).toFixed(2);
      throw new BadRequestException(`La imagen pesa ${sizeMB} MB. Máximo 15 MB.`);
    }

    return file;
  }
}
