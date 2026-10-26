-- Datos SOLO para la base local sigma_qa_local (SIG-197 · HT-17-T04). Idempotente.
-- Segundo programa (SM) para probar que un archivo de MINSUR no se descarga desde otro programa.
INSERT INTO programas (nombre, codigo, ubicacion, color_rgb)
SELECT 'San Martín (entorno local)', 'SM', 'Prueba local', '52, 120, 235'
WHERE NOT EXISTS (SELECT 1 FROM programas WHERE codigo = 'SM');

-- Cuentas nuevas con la misma contraseña local que las de seed-minsur-access-local.mjs.
INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash, activo)
SELECT (SELECT id FROM roles WHERE nombre = 'soporte_tecnico'), (SELECT id FROM programas WHERE codigo = 'MINSUR'),
       'Sofía', 'Soporte', 'minsur.soporte@local.test', m.password_hash, TRUE
FROM usuarios m WHERE m.email = 'minsur.admin@local.test'
ON CONFLICT (email) DO NOTHING;

INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash, activo)
SELECT (SELECT id FROM roles WHERE nombre = 'administrador'), (SELECT id FROM programas WHERE codigo = 'SM'),
       'Pablo', 'Otro Programa', 'sm.admin@local.test', m.password_hash, TRUE
FROM usuarios m WHERE m.email = 'minsur.admin@local.test'
ON CONFLICT (email) DO NOTHING;

-- La firma de Mario pertenece a MINSUR: usuarios.firma_imagen_url + su rol activo en el programa.
UPDATE usuarios SET firma_imagen_url = '/uploads/firmas/qa-sig197-firma-mario.png'
WHERE email = 'minsur.admin@local.test';

INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo, created_at, updated_at)
SELECT u.id, u.programa_id, u.rol_id, TRUE, now(), now() FROM usuarios u
WHERE u.email IN ('minsur.admin@local.test', 'minsur.higienista@local.test', 'minsur.soporte@local.test', 'sm.admin@local.test')
  AND NOT EXISTS (SELECT 1 FROM usuario_programa_rol x WHERE x.usuario_id = u.id AND x.programa_id = u.programa_id);
