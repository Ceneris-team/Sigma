import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Request,
  Res,
  Query,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { InformesService } from './informes.service';
import { GenerarInformeDto, PrevisualizarInformeDto } from './dto/generar-informe.dto';
import { AprobarInformeDto } from './dto/aprobar-informe.dto';

@Controller('informes')
export class InformesController {
  constructor(private readonly informesService: InformesService) {}

  /* ── LISTAR informes de un proyecto ─────────────────────────────────── */

  @Get('proyecto/:proyectoId')
  @UseGuards(JwtAuthGuard)
  async listarPorProyecto(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.informesService.listarPorProyecto(proyectoId);
  }

  /* ── LISTAR agentes con fichas por proyecto ─────────────────────────── */

  @Get('proyecto/:proyectoId/agentes')
  @UseGuards(JwtAuthGuard)
  async listarAgentesConFichas(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.informesService.listarAgentesConFichas(proyectoId);
  }

  /* ── GENERAR informe PDF ────────────────────────────────────────────── */

  @Post('generar')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async generar(@Body() dto: GenerarInformeDto, @Request() req: any) {
    const usuarioId = req.user.sub as string;
    const usuarioNombre = req.user.email as string;
    return this.informesService.generarInforme(dto, usuarioId, usuarioNombre);
  }

  /* ── PREVISUALIZAR informe PDF (borrador) ───────────────────────────── */

  @Post('previsualizar')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async previsualizar(@Body() dto: PrevisualizarInformeDto, @Request() req: any, @Res() res: Response) {
    const usuarioNombre = req.user.email as string;
    const { pdfBuffer } = await this.informesService.previsualizarInforme(dto, usuarioNombre);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="previsualizacion.pdf"');
    res.send(pdfBuffer);
  }

  /* ── APROBAR informe ────────────────────────────────────────────────── */

  @Patch('aprobar')
  @UseGuards(JwtAuthGuard)
  async aprobar(@Body() dto: AprobarInformeDto, @Request() req: any) {
    const usuarioId = req.user.sub as string;
    return this.informesService.aprobarInforme(dto, usuarioId);
  }

  /* ── DESCARGAR versión PDF ──────────────────────────────────────────── */

  @Get('version/:versionId/descargar')
  @UseGuards(JwtAuthGuard)
  async descargar(@Param('versionId', ParseUUIDPipe) versionId: string, @Res() res: Response) {
    const { buffer, fileName, contentType } = await this.informesService.descargarVersion(versionId);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  }

  /* ── OBTENER versión específica (metadata) ──────────────────────────── */

  @Get('version/:versionId')
  @UseGuards(JwtAuthGuard)
  async obtenerVersion(@Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.informesService.obtenerVersion(versionId);
  }

  /* ── RESULTADOS consolidados por proyecto + agente ────────────────── */
  // GET /informes/proyecto/:proyectoId/agente/:agenteId/resultados

  @Get('proyecto/:proyectoId/agente/:agenteId/resultados')
  @UseGuards(JwtAuthGuard)
  async obtenerResultadosAgente(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('agenteId', ParseUUIDPipe) agenteId: string,
  ) {
    return this.informesService.obtenerResultadosAgente(proyectoId, agenteId);
  }

  @Get('proyecto/:proyectoId/agente/:agenteId/resultados/export/word')
  @UseGuards(JwtAuthGuard)
  async exportarResultadosWord(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('agenteId', ParseUUIDPipe) agenteId: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.informesService.exportarResultadosWord(proyectoId, agenteId);
    res.setHeader('Content-Type', 'application/msword');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }
}
