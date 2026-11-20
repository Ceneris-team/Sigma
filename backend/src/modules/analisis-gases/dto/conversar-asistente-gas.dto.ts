import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class MensajeChatDto {
  @IsIn(['usuario', 'asistente'])
  rol: 'usuario' | 'asistente';

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  texto: string;
}

/**
 * Pregunta al asistente sobre un equipo y rango. El historial viaja entero en
 * cada petición (el servidor no guarda conversaciones) y se acota para no
 * gastar cuota del proveedor en un hilo interminable.
 */
export class ConversarAsistenteGasDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  equipo: string;

  /** Gas abierto en la pantalla: orienta al asistente, no lo restringe. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  gas?: string;

  @IsOptional()
  @IsString()
  @MaxLength(19)
  desde?: string;

  @IsOptional()
  @IsString()
  @MaxLength(19)
  hasta?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => MensajeChatDto)
  mensajes: MensajeChatDto[];
}
