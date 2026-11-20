import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Matches } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import { CertificadoBajaService } from './certificado-baja.service';

class ConsultarCertificadoDto {
  @Matches(/^[a-f0-9]{64}$/)
  credencial: string;
}

@Controller('certificados-eliminacion')
export class CertificadoBajaController {
  constructor(private readonly certificados: CertificadoBajaService) {}

  @Post('consultar')
  @Public()
  @UseGuards(ThrottlerGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  consultar(@Body() dto: ConsultarCertificadoDto) {
    return this.certificados.consultar(dto.credencial);
  }
}
