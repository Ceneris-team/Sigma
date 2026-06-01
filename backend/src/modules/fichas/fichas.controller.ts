import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { mkdirSync } from 'fs';
import { randomBytes } from 'crypto';
import { FichasService } from './fichas.service';
import { CrearFichaDto } from './dto/crear-ficha.dto';
import { EditarFichaDto } from './dto/editar-ficha.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('fichas')
@UseGuards(JwtAuthGuard)
export class FichasController {
  constructor(private readonly fichasService: FichasService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  crear(@Body() dto: CrearFichaDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.fichasService.crear(dto, usuarioId);
  }

  @Get('proyecto/:proyectoId')
  listarPorProyecto(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.fichasService.listarPorProyecto(proyectoId);
  }

  @Get('proyecto/:proyectoId/agente/:agenteId')
  listarPorProyectoYAgente(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('agenteId', ParseUUIDPipe) agenteId: string,
  ) {
    return this.fichasService.listarPorProyectoYAgente(proyectoId, agenteId);
  }

  @Get('agentes')
  listarAgentes() {
    return this.fichasService.listarAgentes();
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.fichasService.obtener(id);
  }

  @Patch(':id')
  editar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarFichaDto) {
    return this.fichasService.editar(id, dto);
  }

  @Post(':id/importar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const dir = join(process.cwd(), 'uploads', 'fichas-csv');
          mkdirSync(dir, { recursive: true });
          callback(null, dir);
        },
        filename: (_req, file, callback) => {
          const unique = `${Date.now()}-${randomBytes(8).toString('hex')}`;
          callback(null, `${unique}${extname(file.originalname)}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        const ext = extname(file.originalname).toLowerCase();
        if (!['.csv', '.txt'].includes(ext)) {
          return callback(new Error('Solo se permiten archivos CSV o TXT'), false);
        }
        callback(null, true);
      },
    }),
  )
  importarCsv(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() archivo: Express.Multer.File,
  ) {
    if (!archivo) {
      throw new Error('No se recibió archivo');
    }
    return this.fichasService.importarCsv(id, archivo);
  }

  @Post(':id/firmas')
  @HttpCode(HttpStatus.OK)
  registrarFirma(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any) {
    return this.fichasService.registrarFirma(id, dto);
  }

  @Get(':id/descargar')
  async descargar(@Param('id', ParseUUIDPipe) id: string) {
    const ficha = await this.fichasService.obtener(id);
    const content = generarPdfSimple(ficha);
    return { content };
  }
}

function generarPdfSimple(ficha: any): string {
  return `
FICHA DE MONITOREO
==================
Proyecto: ${ficha.proyectoNombre ?? ficha.proyectoId}
Agente: ${ficha.agenteNombre ?? ficha.agenteId}
Fecha: ${ficha.fechaCampo}
Hora: ${ficha.horaInicio} - ${ficha.horaFin}

Trabajador: ${ficha.nombreEvaluado}
DNI: ${ficha.dniEvaluado}
Puesto: ${ficha.puestoEvaluado ?? '-'}
Área: ${ficha.areaEvaluado ?? '-'}

RESULTADOS
----------
Valor Mín: ${ficha.valorMin ?? '-'} ${ficha.unidad}
Valor Máx: ${ficha.valorMax ?? '-'} ${ficha.unidad}
Valor Pico: ${ficha.valorPico ?? '-'} ${ficha.unidad}
Valor TWA: ${ficha.valorTwa ?? '-'} ${ficha.unidad}
Límite Permisible: ${ficha.limitePermisible ?? '-'} ${ficha.unidad}
Supera Límite: ${ficha.superaLimite ? 'SÍ' : 'NO'}

Punto de Monitoreo: ${ficha.puntoMonitoreo ?? '-'}
Estado: ${ficha.estado}
Notas: ${ficha.notasCampo ?? '-'}
  `.trim();
}