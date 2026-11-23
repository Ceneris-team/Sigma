/*
  HU-34 · SIG-298: la norma de gases es configuración del espacio.

  Hasta ahora la primera importación sembraba los límites de referencia solo si
  el código del programa era 'MINSUR' (analisis-datos-importacion.ts). Eso
  ataba la norma a un cliente en el código: otro espacio con el módulo de gases
  no podía elegir su norma sin desplegar.

  programas.norma_gases guarda la clave de la norma con la que se siembran los
  límites de un gas la primera vez que se importa en ese espacio. NULL: el gas
  nace sin límites y los completa quien tiene campo:gases_configurar. Las claves
  válidas son las del catálogo NORMAS_GASES (analisis-datos-umbrales.ts) y se
  cambian con PATCH /configuracion-espacio/:codigo.

  La tabla vigente de cada espacio sigue siendo gas_umbrales: la norma solo
  decide con qué valores nace un gas, nunca pisa uno ya configurado.

  Se conserva el comportamiento actual: MINSUR queda con 'SSOst0026 6.1.5.A'.
  Esa cita es la del estándar con que se construyó el módulo (copia de Cerro
  Verde); si Minsur tiene una norma propia se carga y se asigna desde la
  configuración, sin migración.

  ADITIVA: una columna nullable y el valor de MINSUR si aún no tiene uno.
*/
ALTER TABLE programas ADD COLUMN IF NOT EXISTS norma_gases varchar(60);
--> statement-breakpoint
COMMENT ON COLUMN programas.norma_gases IS
  'Clave de NORMAS_GASES con la que se siembran los limites de un gas en su primera importacion. NULL: sin siembra.';
--> statement-breakpoint
UPDATE programas
   SET norma_gases = 'SSOst0026 6.1.5.A', updated_at = now()
 WHERE codigo = 'MINSUR'
   AND norma_gases IS NULL;
