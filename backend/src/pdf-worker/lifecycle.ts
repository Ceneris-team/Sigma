import { Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { cerrarClientePdf } from './cliente';
@Injectable()
class CicloPdf implements OnModuleDestroy {
  onModuleDestroy() {
    return cerrarClientePdf();
  }
}
@Module({ providers: [CicloPdf] })
export class PdfWorkerClienteModule {}
