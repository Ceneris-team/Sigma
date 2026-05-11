// src/modules/equipos/pipes/pdf-file.pipe.ts
import {
  PipeTransform,
  Injectable,
  BadRequestException,
} from '@nestjs/common';

const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

@Injectable()
export class PdfFilePipe implements PipeTransform {
  transform(file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('El archivo PDF es obligatorio');
    }

    if (file.mimetype !== 'application/pdf') {
      throw new BadRequestException(
        `Formato inválido: se recibió "${file.mimetype}". Solo se aceptan archivos PDF`,
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      const sizeMB = (file.size / 1024 / 1024).toFixed(2);
      throw new BadRequestException(
        `El archivo pesa ${sizeMB} MB. El tamaño máximo permitido es 10 MB`,
      );
    }

    return file;
  }
}