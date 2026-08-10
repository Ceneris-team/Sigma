import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const MAX_SIZE_BYTES = 15 * 1024 * 1024;

// Se admite PDF además de imágenes: algunos formatos (p. ej. Sonometría CV,
// columna "SUBIR PDF" de cada punto) adjuntan el reporte del equipo por punto
// como PDF. Se guarda por el mismo mecanismo de fotos, identificado por su
// `fotoNombre`, así que nunca se renderiza como imagen en ningún lado.
const MIME_PERMITIDOS = new Set(['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']);

@Injectable()
export class FotoCampoFilePipe implements PipeTransform {
  transform(file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Debe adjuntar una fotografía (JPG o PNG) o un PDF.');
    }

    if (!MIME_PERMITIDOS.has(file.mimetype)) {
      throw new BadRequestException(
        `Formato no permitido (${file.mimetype}). Use JPG, PNG o PDF (máx. 15 MB).`,
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      const sizeMB = (file.size / 1024 / 1024).toFixed(2);
      throw new BadRequestException(`El archivo pesa ${sizeMB} MB. Máximo 15 MB.`);
    }

    return file;
  }
}
