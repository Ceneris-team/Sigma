import { IdentidadService } from '../identidad/identidad.service';
import { IdentidadDto } from '../identidad/identidad.dto';
import { validarIdentidad, identidadPdf, identidadExcel } from '../identidad/identidad.archivos';
import { PDFDocument } from 'pdf-lib';
import ExcelJS from 'exceljs';
import { Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Put,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { OwnerPlataformaInterceptor } from '../../common/owner-plataforma.interceptor';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { ROL_OWNER, ROLES_ADMINISTRAN_PROGRAMA, esOwner } from '../../common/acceso-programa';
import { ConfiguracionEspacioService } from './configuracion-espacio.service';
import { ActualizarEspacioDto } from './dto/actualizar-espacio.dto';
import { CambiarModuloDto, FijarModulosDto, FijarPoliticaModulosDto } from './dto/modulos-programa.dto';
import { FijarRolesModulosDto } from './dto/roles-modulos.dto';
import { FijarAgentesDto } from './dto/agentes-programa.dto';
import { VersionesAgenteService } from '../agentes/versiones-agente.service';
import { PublicarVersionAgenteDto } from '../agentes/versiones-agente.dto';
import { EditorAgentesService } from '../agentes/editor-agentes.service';
import {
  ClonarAgenteDto,
  CrearAgenteEditorDto,
  PublicarFormularioDto,
  ValidarFormularioDto,
} from '../agentes/editor-agentes.dto';

/**
 * Configuración de espacios: módulos, visibilidad por rol, agentes, preset y
 * datos visuales de cada programa.
 *
 * - El owner configura todos y es el único que lista los programas (selector).
 * - Cualquier miembro del programa lee su marca (GET :codigo/marca).
 * - Un administrador configura SOLO el programa de su sesión (ver
 *   common/acceso-programa). `@Roles` deja pasar a los dos; el servicio
 *   comprueba sobre qué programa con `programaAdministrable`.
 *
 * Fase 2 solo GUARDA la configuración. Que el menú, las rutas y el API la
 * respeten (gating) es la Fase 3.
 */
@Controller('configuracion-espacio')
@UseInterceptors(OwnerPlataformaInterceptor) // HT-21: el owner ve y administra todos los espacios
@UseGuards(JwtAuthGuard, PermisosGuard, RolesGuard)
@Roles(...ROLES_ADMINISTRAN_PROGRAMA)
export class ConfiguracionEspacioController {
  constructor(
    private readonly identidad: IdentidadService,
    private readonly service: ConfiguracionEspacioService,
    private readonly versiones: VersionesAgenteService,
    private readonly editor: EditorAgentesService,
  ) {}

  @Get(':codigo/identidad')
  async obtenerIdentidad(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    const programa = await this.service.programaAdministrable(codigo, user);
    return this.identidad.obtener(programa.id);
  }

  @Put(':codigo/identidad')
  async guardarIdentidad(@Param('codigo') codigo: string, @Body() dto: IdentidadDto, @CurrentUser() user: JwtPayload) {
    const programa = await this.service.programaAdministrable(codigo, user);
    return this.identidad.guardar(programa.id, dto, user.sub);
  }

  @Post(':codigo/identidad/previsualizar/:formato')
  @HttpCode(HttpStatus.OK)
  async previsualizarIdentidad(@Param('codigo') codigo: string, @Param('formato') formato: string, @Body() dto: IdentidadDto, @CurrentUser() user: JwtPayload, @Res() res: Response) {
    await this.service.programaAdministrable(codigo, user);
    const marca = await validarIdentidad(dto);
    if (!['pdf', 'xlsx'].includes(formato)) throw new ForbiddenException('Formato no permitido.');
    let archivo: Buffer;
    if (formato === 'pdf') {
      const doc = await PDFDocument.create();
      const page = doc.addPage();
      page.drawText('Vista previa de identidad - documento de ejemplo', { x: 40, y: 700, size: 14 });
      archivo = await identidadPdf(Buffer.from(await doc.save()), marca);
    } else {
      const wb = new ExcelJS.Workbook();
      wb.addWorksheet('Ejemplo').addRow(['Vista previa', 'Sin guardar']);
      archivo = await identidadExcel(Buffer.from(await wb.xlsx.writeBuffer()), marca);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.type(formato === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment('vista-previa.' + formato).send(archivo);
  }

  // ── HU-28: editor visual de agentes ─────────────────────────────────────

  @Get(':codigo/editor-agentes')
  agentesEditor(
    @Param('codigo') codigo: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.editor.listar(codigo, user);
  }

  @Get(':codigo/editor-agentes/biblioteca')
  bibliotecaAgentes(
    @Param('codigo') codigo: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.editor.biblioteca(codigo, user);
  }

  /** Valida sin guardar. 200 con `{ valido, errores }` aunque el esquema sea inválido. */
  @Post(':codigo/editor-agentes/validar')
  @HttpCode(HttpStatus.OK)
  async validarFormularioAgente(
    @Param('codigo') codigo: string,
    @Body() dto: ValidarFormularioDto,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.service.programaAdministrable(codigo, user);
    const r = this.editor.validar(dto.formulario);
    return { valido: r.valido, errores: r.errores };
  }

  @Post(':codigo/editor-agentes/clonar')
  clonarAgente(
    @Param('codigo') codigo: string,
    @Body() dto: ClonarAgenteDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.editor.clonar(codigo, dto, user);
  }

  @Post(':codigo/editor-agentes')
  crearAgente(
    @Param('codigo') codigo: string,
    @Body() dto: CrearAgenteEditorDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.editor.crear(codigo, dto, user);
  }

  @Get(':codigo/editor-agentes/:id')
  agenteEditor(
    @Param('codigo') codigo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.editor.obtener(codigo, id, user);
  }

  @Post(':codigo/editor-agentes/:id/publicar')
  publicarFormularioAgente(
    @Param('codigo') codigo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublicarFormularioDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.editor.publicar(codigo, id, dto, user);
  }

  @Get(':codigo/agentes/:id/versiones')
  versionesAgente(
    @Param('codigo') codigo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.versiones.historial(codigo, id, user);
  }

  @Post(':codigo/agentes/:id/versiones')
  publicarVersionAgente(
    @Param('codigo') codigo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublicarVersionAgenteDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.versiones.publicar(codigo, id, dto, user);
  }

  /** GET /configuracion-espacio — todos los programas activos (selector de espacios). Solo el owner. */
  @Get()
  @Roles(ROL_OWNER)
  listar() {
    return this.service.listarEspacios();
  }

  /**
   * GET /configuracion-espacio/presets — presets de ficha activos (tabla
   * presets_ficha). Lo que el panel ofrece al crear o configurar un programa.
   */
  @Get('presets')
  presets() {
    return this.service.listarPresets();
  }

  /**
   * GET /configuracion-espacio/normas-gases — normas que un espacio puede
   * elegir en `normaGases` (HU-34): clave, etiqueta y gases que cubre.
   */
  @Get('normas-gases')
  normasGases() {
    return this.service.listarNormasGases();
  }

  /** GET /configuracion-espacio/modulos — catálogo de módulos con sus dependencias. */
  @Get('modulos')
  catalogo() {
    return this.service.catalogoModulos();
  }

  /** GET /configuracion-espacio/:codigo/marca — nombre, icono y color. Cualquier miembro del programa. */
  @Get(':codigo/marca')
  @Roles()
  marca(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    return this.service.marca(codigo, user);
  }

  /** GET /configuracion-espacio/:codigo/navegacion — módulos encendidos y los que ve el rol. Cualquier miembro. */
  @Get(':codigo/navegacion')
  @Roles()
  navegacion(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    return this.service.navegacion(codigo, user);
  }

  @Get(':codigo')
  async obtener(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.obtenerEspacio(codigo);
  }

  /** PATCH /configuracion-espacio/:codigo — portada y estado; icono y color, solo el owner. */
  @Patch(':codigo')
  async actualizar(
    @Param('codigo') codigo: string,
    @Body() dto: ActualizarEspacioDto,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.service.programaAdministrable(codigo, user);
    if (!esOwner(user) && (dto.icono !== undefined || dto.colorRgb !== undefined)) {
      throw new ForbiddenException('El icono y el color del proyecto solo los cambia el owner.');
    }
    if (!esOwner(user) && dto.presetFicha !== undefined) {
      throw new ForbiddenException('El preset de ficha solo lo cambia el owner.');
    }
    return this.service.actualizarEspacio(codigo, dto);
  }

  /** PUT /configuracion-espacio/:codigo/modulos — conjunto completo de módulos encendidos. 422 si rompe una dependencia. */
  @Put(':codigo/modulos')
  async fijarModulos(
    @Param('codigo') codigo: string,
    @Body() dto: FijarModulosDto,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.fijarModulos(codigo, dto.activos);
  }

  /** PATCH /configuracion-espacio/:codigo/modulos/:clave — enciende o apaga uno. 422 si rompe una dependencia. */
  @Patch(':codigo/modulos/:clave')
  async cambiarModulo(
    @Param('codigo') codigo: string,
    @Param('clave') clave: string,
    @Body() dto: CambiarModuloDto,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.cambiarModulo(codigo, clave, dto.activo);
  }

  @Get(':codigo/politica-modulos')
  async politicaModulos(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.politicaModulos(codigo);
  }

  @Put(':codigo/politica-modulos')
  @Roles(ROL_OWNER)
  async guardarPoliticaModulos(@Param('codigo') codigo: string,
    @Body() dto: FijarPoliticaModulosDto, @CurrentUser() user: JwtPayload) {
    return this.service.guardarPoliticaModulos(codigo, dto.plan, dto.permitidos, user);
  }

  @Get(':codigo/roles-modulos')
  async rolesModulos(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.rolesModulos(codigo);
  }

  @Put(':codigo/roles-modulos')
  async fijarRolesModulos(
    @Param('codigo') codigo: string,
    @Body() dto: FijarRolesModulosDto,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.fijarRolesModulos(codigo, dto.asignaciones);
  }

  /** GET /configuracion-espacio/:codigo/notificaciones — las últimas del panel del espacio. */
  @Get(':codigo/notificaciones')
  async notificaciones(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.notificaciones(codigo);
  }

  /** PATCH /configuracion-espacio/:codigo/notificaciones/:id/leida — la marca leída para todo el espacio. */
  @Patch(':codigo/notificaciones/:id/leida')
  @HttpCode(HttpStatus.NO_CONTENT)
  async marcarNotificacionLeida(
    @Param('codigo') codigo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.service.programaAdministrable(codigo, user);
    await this.service.marcarNotificacionLeida(codigo, id, user.sub);
  }

  @Get(':codigo/agentes')
  async agentes(@Param('codigo') codigo: string, @CurrentUser() user: JwtPayload) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.agentes(codigo);
  }

  @Put(':codigo/agentes')
  async fijarAgentes(
    @Param('codigo') codigo: string,
    @Body() dto: FijarAgentesDto,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.service.programaAdministrable(codigo, user);
    return this.service.fijarAgentes(codigo, dto.agentes);
  }
}
