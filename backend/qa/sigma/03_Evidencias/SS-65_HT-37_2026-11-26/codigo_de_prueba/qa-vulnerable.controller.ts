// SS-65 (HT-37): casos de prueba de .semgrep/nestjs.yml (`semgrep --test .semgrep`).
// «ruleid» marca la línea que la regla debe detectar; «ok», una que no.
// No es código de la aplicación: ci.yml lo excluye del escaneo.
import { Controller, Get, Query, Res } from '@nestjs/common';
import { exec, execFile } from 'child_process';
import type { Response } from 'express';

declare const db: { unsafe: (q: string) => unknown; execute: (q: unknown) => unknown };
declare const sql: { raw: (q: string) => unknown };

@Controller('casos')
export class CasosController {
  @Get('a')
  comando(@Query('c') c: string) {
    
    exec('ls ' + c);
    
    execFile('ls', [c]);
  }

  @Get('b')
  evaluar(@Query('x') x: string) {
    
    return eval(x);
  }

  @Get('c')
  html(@Query('n') n: string, @Res() res: Response) {
    
    res.send('<h1>Hola ' + n + '</h1>');
  }

  @Get('d')
  archivo(@Query('n') n: string, @Res() res: Response) {
    const buffer = Buffer.from(n);
    res.setHeader('Content-Type', 'application/pdf');
    
    res.send(buffer);
  }

  @Get('e')
  consulta(@Query('id') id: string) {
    
    return db.unsafe(`SELECT * FROM clientes WHERE id = '${id}'`);
  }

  @Get('f')
  consultaRaw(@Query('id') id: string) {
    
    return db.execute(sql.raw(`SELECT * FROM clientes WHERE id = '${id}'`));
  }

  @Get('g')
  constante() {
    
    exec('ls -la');
  }
}
