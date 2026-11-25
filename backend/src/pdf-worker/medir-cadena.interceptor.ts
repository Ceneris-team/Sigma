import {
  Injectable,
  type NestInterceptor,
  type ExecutionContext,
  type CallHandler,
} from '@nestjs/common';
import { finalize, tap } from 'rxjs';

/** Duración del caso de uso completo: datos, cola, render, identidad, hash y persistencia. */
@Injectable()
export class MedirCadenaPdfInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    const inicio = performance.now();
    let completo = false;
    return next.handle().pipe(
      tap({
        complete: () => {
          completo = true;
        },
      }),
      finalize(() =>
        console.info(
          JSON.stringify({
            evento: 'cadena_pdf_generada',
            ms: performance.now() - inicio,
            exito: completo,
          }),
        ),
      ),
    );
  }
}
