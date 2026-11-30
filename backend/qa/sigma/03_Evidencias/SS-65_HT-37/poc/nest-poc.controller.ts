import { Controller, Get, Query, Body, Post } from '@nestjs/common';
import { exec } from 'child_process';
import { sql } from 'drizzle-orm';
@Controller('qa-poc')
export class QaPocController {
  @Get('cmd')
  comando(@Query('dir') dir: string) {
    exec('ls ' + dir);
    return 'ok';
  }
  @Post('eval')
  evaluar(@Body('expr') expr: string) {
    return eval(expr);
  }
  @Get('sql')
  crudo(@Query('t') t: string) {
    return sql.raw('select * from ' + t);
  }
}
