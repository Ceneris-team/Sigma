import { ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';

@Catch()
export class RetencionFilter extends BaseExceptionFilter {
  constructor(private readonly adapter: HttpAdapterHost) { super(adapter.httpAdapter); }
  catch(exception: unknown, host: ArgumentsHost) {
    let error: any = exception;
    for (let i = 0; error && i < 8; i++, error = error.cause) {
      if (error.code === 'P0001' && String(error.message).startsWith('RETENCION_LEGAL:')) {
        this.adapter.httpAdapter.reply(host.switchToHttp().getResponse(), {
          statusCode: 409, message: 'No se puede eliminar ni reemplazar: existe una retención legal activa.',
        }, 409);
        return;
      }
    }
    super.catch(exception, host);
  }
}
