import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { randomBytes } from 'crypto';   // nativo de Node — no necesita uuid
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';

const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

@UseGuards(JwtAuthGuard, PermisosGuard)
@Controller('uploads')
export class UploadController {

  @Post('sustento')
  @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: join(process.cwd(), 'uploads', 'sustentos'),
        filename: (_req, file, callback) => {
          const unique = `${Date.now()}-${randomBytes(8).toString('hex')}`;
          callback(null, `${unique}${extname(file.originalname)}`);
        },
      }),
      limits: { fileSize: MAX_PDF_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        const isPdf =
          file.mimetype === 'application/pdf' &&
          extname(file.originalname).toLowerCase() === '.pdf';
        if (!isPdf) {
          return callback(
            new BadRequestException('Solo se aceptan archivos PDF para el sustento documental.'),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  uploadSustento(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No se recibió ningún archivo. Envía el campo "file".');
    }
    return {
      url: `/uploads/sustentos/${file.filename}`,
      nombre_original: file.originalname,
      tamanio_bytes: file.size,
    };
  }
}