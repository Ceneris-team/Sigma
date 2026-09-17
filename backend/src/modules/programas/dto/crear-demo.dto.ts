import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';

/** Programas que un demo puede tomar como plantilla de estructura y catálogos. */
export const PLANTILLAS_DEMO = ['SM', 'CV'] as const;
export type PlantillaDemo = (typeof PLANTILLAS_DEMO)[number];

export class CrearDemoDto {
  @IsString()
  @Length(1, 200)
  nombre!: string;

  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'El código solo puede contener letras, números y guiones.',
  })
  codigo!: string;

  @IsIn(PLANTILLAS_DEMO, { message: 'La plantilla debe ser SM o CV.' })
  plantilla!: PlantillaDemo;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  ubicacion?: string;
}
