import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ROLES_ADMINISTRAN_PROGRAMA } from '../../common/acceso-programa';
import { PlantillasEntregablesService } from './plantillas-entregables.service';
import { EntregablePdfService } from './entregable-pdf.service';
import {
  ConsultarPlantillaDto,
  GuardarPlantillaDto,
  PrevisualizarPlantillaDto,
} from './plantillas-entregables.dto';
import { aplicarAjustes, basePlantilla } from './plantilla.model';

@Controller('plantillas-entregables')
@UseGuards(RolesGuard)
@Roles(...ROLES_ADMINISTRAN_PROGRAMA)
export class PlantillasEntregablesController {
  constructor(
    private readonly service: PlantillasEntregablesService,
    private readonly pdf: EntregablePdfService,
  ) {}
  @Get(':codigo')
  async obtener(
    @Param('codigo') codigo: string,
    @Query() q: ConsultarPlantillaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const p = await this.service.programa(codigo, user);
    return this.service.resolver(p.id, q.tipo, q.agenteId ?? null);
  }
  @Get(':codigo/historial')
  async historial(
    @Param('codigo') codigo: string,
    @Query() q: ConsultarPlantillaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const p = await this.service.programa(codigo, user);
    return this.service.historial(p.id, q.tipo, q.agenteId ?? null);
  }
  @Put(':codigo')
  async guardar(
    @Param('codigo') codigo: string,
    @Body() dto: GuardarPlantillaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const p = await this.service.programa(codigo, user);
    return this.service.guardar(
      p.id,
      dto.tipo,
      dto.agenteId ?? null,
      dto.ajustes,
      dto.revision,
      user.sub,
    );
  }
  @Post(':codigo/vista-previa')
  async preview(
    @Param('codigo') codigo: string,
    @Body() dto: PrevisualizarPlantillaDto,
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
  ) {
    const p = await this.service.programa(codigo, user);
    const actual = await this.service.resolver(
      p.id,
      dto.tipo,
      dto.agenteId ?? null,
    );
    const plantilla = {
      ...actual.resuelta,
      configuracion: aplicarAjustes(
        dto.agenteId ? actual.heredada : basePlantilla(dto.tipo),
        dto.ajustes,
      ),
    };
    const buffer = await this.pdf.generar(
      plantilla,
      this.pdf.ejemplo(dto.tipo),
      true,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'inline; filename="vista-previa-plantilla.pdf"',
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }
}
