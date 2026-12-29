import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  mixin,
  NestInterceptor,
  Optional,
  Type,
} from '@nestjs/common';
import {
  FileInterceptor as NestFile,
  FilesInterceptor as NestFiles,
} from '@nestjs/platform-express';
import { MULTER_MODULE_OPTIONS } from '@nestjs/platform-express/multer/files.constants';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import type { Request } from 'express';
import {
  diskStorage,
  type DiskStorageOptions,
  type StorageEngine,
} from 'multer';
import { Readable } from 'node:stream';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { AlmacenamientoService } from './almacenamiento.service';
import { archivosBase64, MAX_ARCHIVO, MAX_PETICION, MIB } from './cuotas';

type Solicitud = Request & {
  file?: Express.Multer.File;
  files?: Express.Multer.File[];
  ss31Bytes?: number;
};

/** Acota la suma incluso con transferencia chunked. Nada llega a uploads antes del escaneo. */
function memoriaAcotada(): StorageEngine {
  return {
    _handleFile(req: Solicitud, file, callback) {
      const chunks: Buffer[] = [];
      let size = 0,
        fallo = false;
      file.stream.on('data', (chunk: Buffer) => {
        if (fallo) return;
        size += chunk.length;
        req.ss31Bytes = (req.ss31Bytes ?? 0) + chunk.length;
        if (size > MAX_ARCHIVO || req.ss31Bytes > MAX_PETICION) {
          fallo = true;
          chunks.length = 0;
          callback(
            new HttpException(
              'La subida supera el máximo permitido: 25 MiB por archivo y 100 MiB por solicitud.',
              413,
            ),
          );
          return;
        }
        chunks.push(chunk);
      });
      file.stream.once('error', (error) => {
        if (!fallo) {
          fallo = true;
          callback(error);
        }
      });
      file.stream.once('end', () => {
        if (!fallo) callback(null, { buffer: Buffer.concat(chunks), size });
      });
    },
    _removeFile(_req, file, callback) {
      delete (file as Partial<Express.Multer.File>).buffer;
      callback(null);
    },
  };
}

function seguro(
  Base: Type<NestInterceptor>,
  locales: MulterOptions,
): Type<NestInterceptor> {
  @Injectable()
  class Seguro implements NestInterceptor {
    private readonly destino?: StorageEngine;
    private readonly multipart: NestInterceptor;
    constructor(
      private readonly seguridad: AlmacenamientoService,
      @Optional() @Inject(MULTER_MODULE_OPTIONS) opciones: MulterOptions = {},
    ) {
      this.multipart = new Base(opciones);
      const combinadas = { ...opciones, ...locales };
      this.destino =
        (combinadas.storage as StorageEngine | undefined) ??
        (combinadas.dest
          ? diskStorage({
              destination: combinadas.dest as DiskStorageOptions['destination'],
            })
          : undefined);
    }
    async intercept(
      context: ExecutionContext,
      next: CallHandler,
    ): Promise<Observable<unknown>> {
      try {
        return await this.multipart.intercept(context, {
          handle: () => {
            const req = context.switchToHttp().getRequest<Solicitud>();
            const files = req.file ? [req.file] : (req.files ?? []);
            const archivos = [
              ...files.map((file) => ({
                nombre: file.originalname,
                buffer: file.buffer,
                file,
              })),
              ...archivosBase64(req.body),
            ];
            return from(
              this.seguridad.proteger(
                archivos,
                async () => {
                  if (!this.destino) return;
                  for (const file of files) {
                    file.stream = Readable.from(file.buffer);
                    await new Promise<void>((resolve, reject) =>
                      this.destino!._handleFile(req, file, (err, info) => {
                        if (err)
                          reject(
                            err instanceof Error
                              ? err
                              : new Error('No se pudo guardar el archivo.'),
                          );
                        else {
                          Object.assign(file, info);
                          resolve();
                        }
                      }),
                    );
                  }
                },
                () => lastValueFrom(next.handle()),
              ),
            );
          },
        });
      } catch (error) {
        if (
          error instanceof HttpException &&
          error.getStatus() === 413 &&
          error.message === 'File too large'
        ) {
          const limite = Math.min(
            locales.limits?.fileSize ?? MAX_ARCHIVO,
            MAX_ARCHIVO,
          );
          throw new HttpException(
            `El archivo supera el límite de ${limite / MIB} MiB.`,
            413,
          );
        }
        throw error;
      }
    }
  }
  return mixin(Seguro);
}

function opcionesSeguras(opciones: MulterOptions): MulterOptions {
  return {
    ...opciones,
    storage: memoriaAcotada(),
    limits: {
      ...opciones.limits,
      fileSize: Math.min(opciones.limits?.fileSize ?? MAX_ARCHIVO, MAX_ARCHIVO),
    },
  };
}
export function FileInterceptor(
  campo: string,
  opciones: MulterOptions = {},
): Type<NestInterceptor> {
  return seguro(NestFile(campo, opcionesSeguras(opciones)), opciones);
}
export function FilesInterceptor(
  campo: string,
  cantidad: number,
  opciones: MulterOptions = {},
): Type<NestInterceptor> {
  return seguro(
    NestFiles(campo, cantidad, opcionesSeguras(opciones)),
    opciones,
  );
}
