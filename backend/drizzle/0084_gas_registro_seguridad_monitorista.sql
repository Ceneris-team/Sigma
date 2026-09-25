-- Quién llevó puesto el detector, separado de quién acompañó.
--
-- La tabla nació con un solo campo de persona, `acompanante`, leyendo el
-- §6.1.4.D de SSOst0026 ("el monitoreo se hace acompañado"). En Cerro Verde no
-- se cumple así: el detector lo lleva el propio trabajador durante su jornada y
-- normalmente no hay nadie acompañando. Con un único campo no había dónde
-- anotar a la persona que sí estuvo —la que lleva el equipo— y la jornada
-- nunca podía darse por completa, porque la pantalla exigía el acompañante.
--
-- Así que son dos personas distintas y dos campos distintos: `monitorista` es
-- obligatorio para cerrar la jornada y `acompanante` queda opcional, para los
-- casos en que sí acompaña alguien.
ALTER TABLE gas_registro_seguridad
  ADD COLUMN IF NOT EXISTS monitorista varchar(200);
--> statement-breakpoint

-- Las jornadas ya declaradas tenían el nombre en `acompanante` porque era el
-- único campo disponible: se mueve a `monitorista`, que es lo que de hecho se
-- estaba anotando.
UPDATE gas_registro_seguridad
   SET monitorista = acompanante,
       acompanante = NULL
 WHERE monitorista IS NULL
   AND acompanante IS NOT NULL;
