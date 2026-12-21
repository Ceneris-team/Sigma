import { IdentidadService } from '../identidad/identidad.service';
import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '../upload/multipart-seguro';
import type { Response } from 'express';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import { ROLES_GESTION_CATALOGOS } from '../../db/rbac-catalogo';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { CatalogosService } from './catalogos.service';
import { CrearOpcionCatalogoDto } from './dto/crear-opcion-catalogo.dto';
import { ActualizarOpcionCatalogoDto } from './dto/actualizar-opcion-catalogo.dto';
import { LIMITE_EXCEL_CATALOGO } from './libro-catalogos';

/**
 * Los formularios de campo leen las opciones de su organización. Los cambios
 * y el intercambio en Excel requieren un rol de gestión de catálogos.
 */

@RequiereModulo('catalogos')
@Controller('catalogos')
export class CatalogosController {
  constructor(
    private readonly identidad: IdentidadService,
    private readonly catalogosService: CatalogosService,
  ) {}

  @RequiereModulo('catalogos', 'campo')
  @Get()
  listarTodos() {
    return this.catalogosService.listarTodos();
  }

  @Get('exportar')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  async exportar(@CurrentUser() user: JwtPayload, @Res() res: Response) {
    const archivo = await this.catalogosService.exportar(user.sub);
    res.setHeader('Cache-Control', 'private, no-store');
    res.attachment('catalogos-maestros.xlsx').send(await this.identidad.aplicar(archivo, 'catalogos.xlsx'));
  }

  @Post('importar')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: LIMITE_EXCEL_CATALOGO, files: 1 } }))
  importar(@UploadedFile() archivo: Express.Multer.File | undefined, @CurrentUser() user: JwtPayload) {
    if (!archivo) throw new BadRequestException('Selecciona el archivo Excel.');
    return this.catalogosService.importar(archivo.buffer, user.sub);
  }

  @RequiereModulo('catalogos', 'campo')
  @Get(':campo')
  listarPorCampo(@Param('campo') campo: string, @Query('incluirInactivas') incluirInactivas?: string) {
    return this.catalogosService.listarPorCampo(campo, incluirInactivas === 'true');
  }

  @Post(':campo')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  crear(@Param('campo') campo: string, @Body() dto: CrearOpcionCatalogoDto, @CurrentUser() user: JwtPayload) {
    return this.catalogosService.crear(campo, dto, user?.sub ?? null);
  }

  @Patch('opciones/:id')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  actualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarOpcionCatalogoDto, @CurrentUser() user: JwtPayload) {
    return this.catalogosService.actualizar(id, dto, user.sub);
  }

  @Delete('opciones/:id')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  eliminar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtPayload) {
    return this.catalogosService.eliminar(id, user.sub);
  }
}
