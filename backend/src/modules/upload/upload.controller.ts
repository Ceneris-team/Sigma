import type { Request, Response } from 'express';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { UploadDownloadService } from './upload-download.service';
import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { basename, extname, join } from 'path';
import { randomBytes } from 'crypto'; // nativo de Node — no necesita uuid
import { mkdirSync } from 'fs';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';
import { ROLES_ADMINISTRAN_PROGRAMA } from '../../common/acceso-programa';

const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_PORTADA_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/** La extensión sale del mimetype, no del nombre que manda el cliente. */
const EXTENSION_IMAGEN: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

@UseGuards(JwtAuthGuard, PermisosGuard)
@Controller('uploads')
export class UploadController {
  constructor(private readonly downloads: UploadDownloadService) {}

  @Get('*archivo')
  async descargar(
    @Param('archivo') archivo: string | string[],
    @Req() req: Request & { user: JwtPayload },
    @Res() res: Response,
  ) {
    const ruta = Array.isArray(archivo) ? archivo.join('/') : archivo;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const contenido = await this.downloads.leer(ruta, req.user);
    // Los recursos activos no se ejecutan en el origen de la aplicación.
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    if (
      !['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'].includes(
        contenido.extension.toLowerCase(),
      )
    ) {
      res.attachment(basename(ruta));
    }
    res.type(contenido.extension);
    res.send(contenido.buffer);
  }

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
            new BadRequestException(
              'Solo se aceptan archivos PDF para el sustento documental.',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  uploadSustento(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException(
        'No se recibió ningún archivo. Envía el campo "file".',
      );
    }
    return {
      url: `/uploads/sustentos/${file.filename}`,
      nombre_original: file.originalname,
      tamanio_bytes: file.size,
    };
  }

  /**
   * POST /uploads/portada-espacio — portada de la tarjeta de un espacio.
   *
   * Antes la portada se guardaba como data URI en el localStorage de quien la
   * subía, así que nadie más la veía. Ahora es un archivo servido por
   * /uploads/portadas/ y su URL se guarda en `programas.imagen_url`
   * (PATCH /configuracion-espacio/:codigo).
   *
   * OJO: el proxy de producción corta las peticiones en 1 MB y responde HTML.
   * El cliente comprime la imagen antes de subirla; este límite de 5 MB es
   * solo el techo del backend.
   */
  @Post('portada-espacio')
  // El administrador de un programa también cambia su portada; a qué programa
  // se asigna lo decide PATCH /configuracion-espacio/:codigo, que sí lo comprueba.
  @Roles(...ROLES_ADMINISTRAN_PROGRAMA)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const destino = join(process.cwd(), 'uploads', 'portadas');
          mkdirSync(destino, { recursive: true });
          callback(null, destino);
        },
        filename: (_req, file, callback) => {
          const unique = `${Date.now()}-${randomBytes(8).toString('hex')}`;
          callback(null, `${unique}${EXTENSION_IMAGEN[file.mimetype] ?? ''}`);
        },
      }),
      limits: { fileSize: MAX_PORTADA_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        if (!EXTENSION_IMAGEN[file.mimetype]) {
          return callback(
            new BadRequestException(
              'La portada debe ser una imagen JPG, PNG o WebP.',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  uploadPortadaEspacio(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException(
        'No se recibió ningún archivo. Envía el campo "file".',
      );
    }
    return { url: `/uploads/portadas/${file.filename}` };
  }
}
